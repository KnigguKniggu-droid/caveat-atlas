// Turns a claim into database queries, merges the answers and orders them. Results are candidates to open, never a verdict.

export type Candidate = {
  title: string; year: string | null; journal: string | null;
  doi: string | null; pmid: string | null; pmcid: string | null; licence: string | null; url: string;
  /** Marked open access, so the paper route can read it. False with a pmcid means it may still be readable. */
  openFullText: boolean;
  retracted: boolean;
  citedBy: number;
  /** The abstract sentence closest to the claim, copied word for word. */
  sentence: string | null;
  sources: string[];
};
export type Found = Omit<Candidate, 'sentence'> & { abstract: string };
type Word = { text: string; key: string; weight: number };

const set = (words: string) => new Set(words.split(' '));
const STOP = set('a an the and or but nor of in on at to for from by with without within into onto over under between among against during after before while when where which who whom whose that this these those there their its it is are was were be been being has have had having do does did done can could may might must shall should will would not no than then so as if such both either neither each every all any some more most less least very much many few other another same own only also just about via per versus vs we they he she you i our your them us his her what how why because due through across toward towards upon up down out off again further once non');
// Words found in every field say little about which paper is meant.
const COMMON = set('increase increases increased increasing decrease decreases decreased decreasing reduce reduces reduced reducing reduction high higher highest low lower lowest large larger largest small smaller smallest greater greatest significant significantly associated association associations effect effects affect affects affected role roles risk risks rate rates level levels number numbers cause causes caused causing lead leads leading result results resulting improve improves improved improving improvement show shows shown study studies patient patients people person individual individuals human humans adult adults disease diseases disorder disorders treatment treatments treated therapy therapies use uses used using development develop develops developing important likely unlikely first new different similar common type types form forms function functions functional activity activities active activation activate activates activated expression expressed express expresses regulate regulates regulated regulation regulating control controls controlled promote promotes promoted promoting inhibit inhibits inhibited inhibition inhibiting induce induces induced inducing prevent prevents prevented require requires required response responses process processes cell cells cellular protein proteins gene genes genetic mechanism mechanisms factor factors group groups population populations year years day days time times percent two three one normal positive negative presence absence present absent change changes changed compared primary early late long short term good better best worse contribute contributes participate participates involved play plays help helps make makes enhance enhances enhanced impact related specific independent dependent known exposure production produce produces produced health clinical medical care system systems evidence data analysis model models found multiple several various major minor total average mean effective effectiveness efficacy strong strongly receive received indicate indicates solely derived like type mediated');
const GLUED = /-(?:like|derived|related|positive|negative|dependent|independent|mediated|induced|activated|associated|free|specific|based|type|deficient)$/i;

/** The words that say what the claim is about, most telling first. */
export function claimWords(claim: string): Word[] {
  const out: Word[] = [], seen = new Set<string>();
  const add = (text: string) => {
    const key = text.toLowerCase();
    if (seen.has(key) || STOP.has(key) || (key.length < 2 && !/\d/.test(key)) || /^\d+(?:[.,]\d+)*(?:mg|mcg|µg|g|kg|ml|l|mm|cm|nm|h|d|th|st|nd|rd)?$/.test(key)) return;
    seen.add(key);
    const name = /\p{L}/u.test(text) && (/\d/.test(text) || /\p{Lu}/u.test(text.slice(1))); // a gene, drug or test name: GAPDH, CK-666
    out.push({ text, key, weight: COMMON.has(key) ? 1 : name ? 4 : key.length >= 9 ? 3 : 2.5 });
  };
  for (const [raw] of claim.normalize('NFKC').matchAll(/[\p{L}\p{N}]+(?:[-'’.][\p{L}\p{N}]+)*/gu)) {
    const word = raw.replace(/['’]s$/, '').replace(GLUED, ''), parts = word.split('-');
    if (parts.length > 1 && !/^\d+-\d+$/.test(word) && parts.every(p => p.length > 2 && !/\d/.test(p))) parts.forEach(add);
    else if (!/^\d+-\d+$/.test(word)) add(word);
  }
  return out;
}

const stem = (key: string) => {
  if (key.length < 6 || /[^a-z]/.test(key)) return key;
  const cut = key.replace(/(?:isations?|izations?|ations?|ating|ated|ates?|ities|ity|ically|ical|ings?|ies|ied|ers?|ions?|ely|ed|es|al|ly|ic|s|e|y)$/, '');
  return cut.length >= 5 ? cut : key.replace(/(?:es|s)$/, '');
};
const choose = <T,>(list: T[], n: number, from = 0): T[][] => (n === 0 ? [[]] : list.slice(from).flatMap((x, i) => choose(list, n - 1, from + i + 1).map(rest => [x, ...rest])));

/**
 * From strict to loose: all key words, then fewer, then the most telling word with any other.
 * Europe PMC matches exact word forms, so long words become stems with a wildcard.
 */
export function europeQueries(claim: string): string[] {
  const words = claimWords(claim).sort((a, b) => b.weight - a.weight), telling = words.filter(w => w.weight > 1).length;
  const all = words.map(w => { const s = stem(w.key); return w.weight < 4 && s.length >= 5 && !/[^a-z]/.test(s) ? s + '*' : `"${w.text}"`; });
  const main = all.slice(0, Math.min(7, telling)), use = all.slice(0, Math.min(7, Math.max(4, telling))); // a short claim also needs its common words
  if (!use.length) return [];
  const out: string[] = [];
  for (let n = use.length; n >= Math.min(2, use.length) && out.length < 4; n--) {
    const sets = n > main.length ? choose(use.slice(main.length), n - main.length).map(extra => [...main, ...extra]) : choose(main, n);
    out.push(`TITLE_ABS:(${sets.map(s => `(${s.join(' AND ')})`).join(' OR ')})`);
  }
  const rest = all.slice(0, 9);
  if (use.length > 2) out.push(`TITLE_ABS:(${use[0]} AND (${rest.filter(w => w !== use[0]).join(' OR ')}))`);
  return out;
}

/** OpenAlex knows word forms and ranks by match and citations, so a plain list of the telling words is enough. */
export function openAlexQuery(claim: string): string {
  const words = claimWords(claim), telling = words.filter(w => w.weight > 1);
  return 'title_and_abstract.search:' + (telling.length > 1 ? telling : words).map(w => w.text.replace(/[^\p{L}\p{N}.'-]/gu, ' ')).join(' OR ');
}

const parts = (text: string) => (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map(stem);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Splits an abstract into sentences. Each one is an exact substring of the text. */
export function abstractSentences(text: string): string[] {
  const split = new Intl.Segmenter('en', { granularity: 'sentence' });
  return text.split('\n').flatMap(part => Array.from(split.segment(part), s => s.segment.trim())).filter(s => s.length > 25);
}

// Chosen on 70 SciFact training claims.
export const WEIGHTS = { title: 0.5, cited: 0.5, both: 0.5 };

/** Orders candidates by how many of the claim's telling words they hold. Words that are rare among the candidates count more. */
export function order(claim: string, records: Found[], w = WEIGHTS): Found[] {
  const ask = claimWords(claim).map(x => ({ weight: x.weight, stems: parts(x.key) }));
  const docs = records.map(r => ({ title: new Set(parts(r.title)), body: parts(r.title + ' ' + r.abstract) }));
  const bodies = docs.map(d => { const m = new Map<string, number>(); for (const p of d.body) m.set(p, (m.get(p) ?? 0) + 1); return m; });
  const mean = docs.reduce((n, d) => n + d.body.length, 0) / (docs.length || 1) || 1;
  const rare = ask.map(a => { const n = bodies.filter(b => a.stems.every(s => b.has(s))).length; return Math.log(1 + (docs.length - n + 0.5) / (n + 0.5)) + 0.5; });
  const score = records.map((r, i) => ask.reduce((sum, a, j) => {
    const n = Math.min(...a.stems.map(s => bodies[i].get(s) ?? 0));
    if (!n || !Number.isFinite(n)) return sum;
    return sum + a.weight * rare[j] * (n * 2.2 / (n + 1.2 * (0.25 + 0.75 * docs[i].body.length / mean)) + (a.stems.every(s => docs[i].title.has(s)) ? w.title : 0));
  }, 0));
  const best = Math.max(...score, 1e-9);
  const total = records.map((r, i) => score[i] / best * 4 + w.cited * Math.log10(1 + r.citedBy) + (r.sources.length > 1 ? w.both : 0));
  return records.map((r, i) => ({ r, s: total[i] })).sort((a, b) => b.s - a.s).map(x => x.r);
}

export function closestSentence(claim: string, abstract: string): string | null {
  const ask = claimWords(claim).map(x => ({ weight: x.weight, stems: parts(x.key) }));
  let best: string | null = null, top = 0;
  for (const text of abstractSentences(abstract)) {
    const have = new Set(parts(text)), hit = ask.reduce((sum, a) => sum + (a.stems.every(s => have.has(s)) ? a.weight : 0), 0) / (1 + text.length / 1200);
    if (hit > top) { top = hit; best = text; }
  }
  return best && abstract.includes(best) ? best : null;
}

const titleKey = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** One entry per paper. Two records are the same paper when they share a DOI, a PubMed number or a long title. */
export function merge(records: Found[]): Found[] {
  const out: Found[] = [], at = new Map<string, Found>();
  for (const r of records) {
    const title = titleKey(r.title), keys = [r.doi && 'd' + r.doi, r.pmid && 'p' + r.pmid, r.pmcid && 'c' + r.pmcid, title.length > 40 && 't' + title].filter(Boolean) as string[];
    const old = keys.map(k => at.get(k)).find(Boolean);
    const into = old ?? { ...r, sources: [...r.sources] };
    if (!old) out.push(into);
    else {
      for (const k of ['year', 'journal', 'doi', 'pmid', 'pmcid', 'licence'] as const) into[k] ??= r[k];
      if (!into.abstract) into.abstract = r.abstract;
      into.openFullText ||= r.openFullText; into.retracted ||= r.retracted; into.citedBy = Math.max(into.citedBy, r.citedBy);
      into.sources = [...new Set([...into.sources, ...r.sources])];
    }
    for (const k of keys) at.set(k, into);
  }
  return out;
}

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const clean = (html: unknown) => squash(String(html ?? '').replace(/<\/?(?:h\d|p|br)\b[^>]*>/gi, ' ').replace(/<\/?[a-z][^>]*>/gi, '')
  .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (all, code: string) => (code[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, parseInt(code.slice(code[1].toLowerCase() === 'x' ? 2 : 1), code[1].toLowerCase() === 'x' ? 16 : 10) || 32)) : ENTITY[code.toLowerCase()] ?? all)));
const list = (value: any): any[] => (Array.isArray(value) ? value : value ? [value] : []);

// A retraction or correction notice is not a study.
const NOTICE = /^(?:retraction|erratum|corrigendum|correction|expression of concern)\b(?: to| of| notice)?\s*(?:[:.\u2013\u2014-]|for\b|$)/i;
// A heading inside an abstract ("Results") starts a new line, so it never becomes part of a quoted sentence.
export function fromEurope(h: any): Found | null {
  const title = clean(h?.title).replace(/\.$/, ''), types = list(h?.pubTypeList?.pubType).join('|');
  if (!title || NOTICE.test(title) || /retraction of publication|published erratum/i.test(types)) return null;
  const doi = h.doi ? String(h.doi).toLowerCase() : null, pmcid = /^PMC\d+$/.test(h.pmcid ?? '') ? h.pmcid : null;
  return {
    title, doi, pmcid, pmid: h.pmid ? String(h.pmid) : null, year: h.pubYear ? String(h.pubYear) : null,
    journal: h.journalInfo?.journal?.title ?? h.bookOrReportDetails?.publisher ?? null, licence: h.license ? String(h.license).toUpperCase() : null,
    url: doi ? `https://doi.org/${encodeURI(doi)}` : `https://europepmc.org/article/${h.source}/${h.id}`,
    openFullText: Boolean(pmcid) && h.isOpenAccess === 'Y',
    retracted: /retracted publication/i.test(types) || /^retracted\b/i.test(title) || list(h.commentCorrectionList?.commentCorrection).some(c => /^retraction in$/i.test(c?.type ?? '')),
    citedBy: Number(h.citedByCount) || 0, abstract: String(h.abstractText ?? '').split(/<h\d\b[^>]*>.*?<\/h\d>/i).map(clean).filter(Boolean).join('\n'), sources: ['Europe PMC'],
  };
}

export function fromOpenAlex(w: any): Found | null {
  const title = clean(w?.title).replace(/\.$/, '');
  if (!title || NOTICE.test(title)) return null;
  const place: string[] = []; // OpenAlex stores an abstract as word -> positions
  for (const [word, spots] of Object.entries(w.abstract_inverted_index ?? {})) for (const i of spots as number[]) place[i] = word;
  const doi = w.doi ? String(w.doi).replace(/^https?:\/\/doi\.org\//i, '').toLowerCase() : null;
  const pmc = /(\d+)\/?$/.exec(w.ids?.pmcid ?? '')?.[1], pmcid = pmc ? 'PMC' + pmc : null, licence = w.best_oa_location?.license ?? null;
  return {
    title, doi, pmcid, pmid: /\d+$/.exec(w.ids?.pmid ?? '')?.[0] ?? null, year: w.publication_year ? String(w.publication_year) : null,
    journal: w.primary_location?.source?.display_name ?? null, licence: /^cc/i.test(licence ?? '') ? String(licence).replace('-', ' ').toUpperCase() : null,
    url: doi ? `https://doi.org/${encodeURI(doi)}` : String(w.id), openFullText: Boolean(pmcid && w.open_access?.is_oa),
    retracted: w.is_retracted === true || /^retracted\b/i.test(title), citedBy: Number(w.cited_by_count) || 0, abstract: clean(place.filter(Boolean).join(' ').replace(/^abstract\s+/i, '')), sources: ['OpenAlex'],
  };
}

export type SourceState = 'ok' | 'empty' | 'timeout' | 'rate_limited' | 'failed';
export type FoundPapers = { candidates: Candidate[]; note: string; partial: boolean; sources: { europePmc: SourceState; openAlex: SourceState }; ms: number;
  /** True when a query was still running or failed, so the list may be shorter than it could be. */
  cut: boolean };

const NOTE = 'These are candidates found by matching words. A match does not mean the paper supports the claim.';
export const broken = (s: SourceState) => s !== 'ok' && s !== 'empty';

async function json(url: string, ms: number, headers: Record<string, string>): Promise<any> {
  const response = await fetch(url, { signal: AbortSignal.timeout(ms), redirect: 'error', cache: 'no-store', credentials: 'omit', headers });
  if (response.ok && Number(response.headers.get('content-length') ?? 0) < 8_000_000) return response.json();
  await response.body?.cancel();
  throw new Error(response.status === 429 || response.status === 403 ? 'rate_limited' : 'failed');
}
const why = (error: any): SourceState => (error?.name === 'TimeoutError' ? 'timeout' : error?.message === 'rate_limited' ? 'rate_limited' : 'failed');
const keep = (items: unknown, read: (x: any) => Found | null) => list(items).map(read).filter((r): r is Found => r !== null);

/** Waits for every answer, but after `soft` ms the first papers are enough. A database that is still busy then counts as timed out. */
async function settle(jobs: Promise<any>[], soft: number): Promise<PromiseSettledResult<any>[]> {
  const out: PromiseSettledResult<any>[] = jobs.map(() => ({ status: 'rejected', reason: { name: 'TimeoutError' } }));
  await new Promise<void>(done => {
    let left = jobs.length, late = false, some = false;
    const timer = setTimeout(() => { late = true; if (some) done(); }, soft);
    jobs.forEach(async (job, i) => {
      try { const value = await job; out[i] = { status: 'fulfilled', value }; some ||= Boolean(value?.resultList?.result?.length || value?.results?.length); } catch (reason) { out[i] = { status: 'rejected', reason }; }
      if (!--left || (late && some)) { clearTimeout(timer); done(); }
    });
  });
  return [...out];
}

/**
 * Asks both databases side by side and returns at most eight candidates.
 * Runs in the browser and on the server. In the browser each visitor has a free OpenAlex allowance of their own.
 */
export async function searchPapers(claim: string, { openAlexKey, headers = {}, ms = 7_000, soft = 2_500 }: { openAlexKey?: string; headers?: Record<string, string>; ms?: number; soft?: number } = {}): Promise<FoundPapers> {
  const started = Date.now();
  // Most cited first: Europe PMC's own relevance order favours this month's papers.
  const europe = europeQueries(claim).map(query => json('https://www.ebi.ac.uk/europepmc/webservices/rest/search?'
    + new URLSearchParams({ query, format: 'json', resultType: 'core', pageSize: '50', sort: 'CITED desc' }), ms, headers));
  const params = new URLSearchParams({ filter: openAlexQuery(claim), 'per-page': '50', select: 'id,doi,title,publication_year,is_retracted,cited_by_count,open_access,best_oa_location,primary_location,ids,abstract_inverted_index' });
  if (openAlexKey) params.set('api_key', openAlexKey);
  const [b, ...a] = await settle([json('https://api.openalex.org/works?' + params, ms, headers), ...europe], soft);

  const first = a.flatMap(s => (s.status === 'fulfilled' ? keep(s.value?.resultList?.result, fromEurope) : [])), second = b.status === 'fulfilled' ? keep(b.value?.results, fromOpenAlex) : [];
  const lost = a.find(s => s.status === 'rejected');
  const europePmc: SourceState = first.length ? 'ok' : lost?.status === 'rejected' ? why(lost.reason) : 'empty';
  const openAlex: SourceState = b.status === 'rejected' ? why(b.reason) : second.length ? 'ok' : 'empty';
  const candidates = order(claim, merge([...first, ...second])).slice(0, 8).map(({ abstract, ...r }): Candidate => ({ ...r, sentence: closestSentence(claim, abstract) }));
  return { candidates, note: NOTE, partial: broken(europePmc) || broken(openAlex), sources: { europePmc, openAlex }, ms: Date.now() - started, cut: Boolean(lost) };
}

/** Puts papers about the whole claim first. A word in the title counts twice, a word in the closest sentence once. */
export function byFit(claim: string, list: Candidate[]): Candidate[] {
  const keys = claimWords(claim).map(w => w.key.slice(0, 6)), has = (text: string, key: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).some(w => w.startsWith(key));
  const score = (c: Candidate) => keys.reduce((n, k) => n + (has(c.title, k) ? 2 : 0) + (has(c.sentence ?? '', k) ? 1 : 0), 0);
  return list.map((c, i) => ({ c, i, s: score(c) })).sort((a, b) => b.s - a.s || a.i - b.i).map(x => x.c);
}
