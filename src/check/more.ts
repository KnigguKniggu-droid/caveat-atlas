// Three more free databases for the claim search: arXiv, DOAJ and ERIC. None needs a key. The server asks them; a page never does.
// Each gets one request per search. A paper counts only when OpenAlex also has its abstract under a DOI, because the paper route reads it from there.
import { clean, fromOpenAlex, kindOf, order, searchWords, share, smallText, why, type Found, type SourceState } from '@/check/find';

export type MoreName = 'arxiv' | 'doaj' | 'eric';
/** `papers` and `states` fill up while the sources answer, so a caller can stop waiting at any time. */
export type More = { papers: Found[]; states: Record<MoreName, SourceState>; done: Promise<unknown>; stop: () => void };

const UA = { 'User-Agent': 'caveat-atlas/1.0' }; // no personal data in any header
const MS = 2_500, REST = 60_000; // after a refusal, leave that database alone for a minute
// Published limits: arXiv one request every 3 s, DOAJ two a second. ERIC names none, so it gets DOAJ's. They hold per server instance.
const GAP: Record<MoreName, number> = { arxiv: 3_000, doaj: 500, eric: 500 };
const next: Record<MoreName, number> = { arxiv: 0, doaj: 0, eric: 0 };

async function ask(url: string, signal: AbortSignal): Promise<string> {
  const response = await fetch(url, { signal, redirect: 'error', cache: 'no-store', credentials: 'omit', headers: UA });
  if (response.ok && Number(response.headers.get('content-length') ?? 0) < 8_000_000) return smallText(response);
  await response.body?.cancel();
  throw new Error([403, 429, 503].includes(response.status) ? 'rate_limited' : 'failed');
}

const DOI = /^10\.\d{4,9}\/\S+$/;
const paper = (title: unknown, abstract: unknown, doi: unknown, year: unknown, types = ''): Found | null => {
  const name = clean(title).replace(/\.$/, ''), id = String(doi ?? '').trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').toLowerCase();
  return name && DOI.test(id) ? { title: name, abstract: clean(abstract), doi: id, year: year ? String(year).slice(0, 4) : null, journal: null, pmid: null, pmcid: null, licence: null, url: `https://doi.org/${encodeURI(id)}`, openFullText: false, retracted: false, citedBy: 0, sources: [], kind: kindOf(name, types) } : null;
};
const there = (list: (Found | null)[]) => list.filter((r): r is Found => r !== null);

/** arXiv answers in Atom XML. Every arXiv paper has a DOI made from its number. */
export const fromArxiv = (xml: string): Found[] => there([...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => {
  const tag = (name: string) => new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`).exec(e)?.[1] ?? '';
  const id = /arxiv\.org\/abs\/(.+?)(?:v\d+)?$/.exec(tag('id').trim())?.[1];
  return id ? paper(tag('title'), tag('summary'), '10.48550/arxiv.' + id, tag('published')) : null;
}));
export const fromDoaj = (body: any): Found[] => there((body?.results ?? []).map(({ bibjson: b }: any) => paper(b?.title, b?.abstract, b?.identifier?.find((x: any) => /^doi$/i.test(x?.type))?.id, b?.year)));
export const fromEric = (body: any): Found[] => there((body?.response?.docs ?? []).map((d: any) => paper(d?.title, d?.description, d?.url, d?.publicationdateyear)));

/** One query for each database, from the words that say what the claim is about. */
export function moreQueries(claim: string): Record<MoreName, string> {
  const words = searchWords(claim).sort((a, b) => b.weight - a.weight), telling = words.filter(w => w.weight > 1), use = (telling.length > 1 ? telling : words).slice(0, 6);
  const plain = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), forms = use.map(w => [...new Set([w.text, ...w.also].map(plain).filter(Boolean))]).filter(f => f.length);
  const any = (list: string[], field = '') => { const all = list.map(x => field + (x.includes(' ') ? `"${x}"` : x)); return all.length > 1 ? `(${all.join(' OR ')})` : all[0]; };
  const pairs = (field: string) => forms.flatMap((a, i) => forms.slice(i + 1).map(b => `(${any(a, field)} AND ${any(b, field)})`)).join(' OR ') || forms.map(f => any(f, field)).join(' OR ');
  return { arxiv: `${pairs('ti:')} OR ${pairs('abs:')}`, doaj: pairs('title:'), eric: `(${forms.flat().map(x => (x.includes(' ') ? `"${x}"` : x)).join(' OR ')}) AND url:*doi.org* AND publicationtype:"Reports - Research"` };
}

/** The paper as OpenAlex holds it, with the DOI that the paper route can open. A lookup of one paper is free there. A title in raw LaTeX is left out. */
async function confirm(r: Found, name: string, signal: AbortSignal, key?: string): Promise<Found | null> {
  const work = fromOpenAlex(JSON.parse(await ask(`https://api.openalex.org/works/doi:${encodeURIComponent(r.doi!)}?select=id,doi,title,type,publication_year,is_retracted,cited_by_count,open_access,best_oa_location,primary_location,ids,abstract_inverted_index${key ? '&api_key=' + encodeURIComponent(key) : ''}`, signal)));
  return work?.doi && work.abstract && !work.title.includes('$$') ? { ...work, sources: [name] } : null;
}

// OpenAlex answers 10 requests a second without a key and 30 with a free one, so fewer papers are looked up without it.
export function searchMore(claim: string, openAlexKey = process.env.OPENALEX_API_KEY): More {
  const pick = openAlexKey ? 8 : 3;
  const query = moreQueries(claim), all = new AbortController(), papers: Found[] = [];
  const states: More['states'] = { arxiv: 'timeout', doaj: 'timeout', eric: 'timeout' };
  const run = async (key: MoreName, name: string, url: string, read: (text: string) => Found[]) => {
    if (Date.now() < next[key]) { states[key] = 'rate_limited'; return; } // the last visitor just asked: leave it out, do not queue
    next[key] = Date.now() + GAP[key];
    try {
      const signal = AbortSignal.any([all.signal, AbortSignal.timeout(MS)]);
      const best = order(claim, read(await ask(url, signal)).filter(r => share(claim, r) >= 0.5)).slice(0, pick);
      let found = 0;
      await Promise.all(best.map(r => confirm(r, name, signal, openAlexKey).then(p => { if (p && !signal.aborted) { papers.push(p); found++; } }, () => {})));
      if (!signal.aborted || found) states[key] = found ? 'ok' : 'empty';
    } catch (error) { states[key] = why(error); if (states[key] === 'rate_limited') next[key] = Date.now() + REST; }
  };
  const done = Promise.all([
    run('arxiv', 'arXiv', 'https://export.arxiv.org/api/query?' + new URLSearchParams({ search_query: query.arxiv, max_results: '40', sortBy: 'relevance' }), fromArxiv),
    run('doaj', 'DOAJ', `https://doaj.org/api/search/articles/${encodeURIComponent(query.doaj)}?pageSize=50`, text => fromDoaj(JSON.parse(text))),
    run('eric', 'ERIC', 'https://api.ies.ed.gov/eric/?' + new URLSearchParams({ search: query.eric, format: 'json', rows: '30', fields: 'title,description,url,publicationdateyear' }), text => fromEric(JSON.parse(text))),
  ]);
  return { papers, states, done, stop: () => all.abort() };
}
