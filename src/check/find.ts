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
/** What kind of paper it is. Anything but a study is placed a little lower, because it does not test the claim itself. */
export type Kind = 'study' | 'pooled' | 'review' | 'comment';
export type Found = Omit<Candidate, 'sentence'> & { abstract: string; kind?: Kind; preprint?: boolean };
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

// Everyday words that a claim needs but a paper on it may not use. claimWords keeps their weight, because the page lists the words that it did not check.
const PLAIN = set('add adds added adding put puts putting take takes took taken taking get gets got getting give gives gave given giving go goes going went come comes came coming keep keeps kept keeping let lets find finds finding found feel feels feeling felt think thinks write writes wrote try tries tried want wants need needs start starts started stop stops stopped begin begins finish finishes finished turn turns set sets work works working say says thing things way ways back hard harder hardest easy easier easily faster fastest slower slowest quick quicker quickly stronger strongest weaker bigger biggest smarter healthier longer shorter cut cuts cutting raise raises raised raising drop drops dropped rise rises rising boost boosts boosted lower lowers lowered lowering slow slows expose exposes exposed really actually often always never ever usually even still around away well much lot lots kind sort amount amounts today now modern scientists researchers second seconds minute minutes hour hours week weeks month months');
// The word a journalist or a student writes, and the words that papers use for it.
const ALSO: Record<string, string> = {
  job: 'employment', jobs: 'employment', wages: 'wage earnings', kid: 'child children', kids: 'children', teen: 'adolescent', teens: 'adolescents', teenager: 'adolescent', teenagers: 'adolescents', babies: 'infants newborns', baby: 'infant newborn', seniors: 'elderly older',
  grateful: 'gratitude', thankful: 'gratitude', happy: 'happiness well-being', happier: 'happiness well-being', sad: 'depressive', worried: 'anxiety', stressed: 'stress', tired: 'fatigue', lonely: 'loneliness',
  remember: 'memory recall retention', remembering: 'memory recall', forget: 'forgetting memory', handwriting: 'longhand', lecture: 'classroom', lectures: 'classroom', homework: 'assignments',
  drink: 'consumption intake', drinking: 'consumption intake', eat: 'consumption intake', eating: 'consumption intake', lose: 'loss', losing: 'loss', fat: 'obesity adiposity', childbed: 'puerperal', cancer: 'tumor carcinoma', drug: 'medication', drugs: 'medication', shots: 'vaccination', doctors: 'physicians', heartburn: 'reflux',
  bee: 'honeybee bumblebee', bees: 'honeybees bumblebees', hive: 'colony', bug: 'insect', bugs: 'insects', concrete: 'cement cementitious', sprinters: 'sprint', runners: 'running', developers: 'programmers', coders: 'programmers', car: 'vehicle', cars: 'vehicles', solar: 'photovoltaic pv', twitter: 'tweets', fake: 'false',
};
// Phrases whose words mean something else on their own: the phrase, the word that stands for it, and the words that papers use.
const PHRASES: [RegExp, string, string][] = [
  [/\bby hand\b/i, 'hand', 'longhand handwriting'], [/\bfind(?:ing|s)? (?:their|its|the) way\b/i, 'way', 'homing navigation'], [/\bwash(?:ed|ing|es)? (?:their |your )?hands\b/i, 'hands', 'handwashing hygiene'],
];
/** The same words, weighed for a search. */
export const searchWords = (claim: string) => claimWords(claim).map(w => {
  const phrase = PHRASES.find(([seen, word]) => word === w.key && seen.test(claim))?.[2], also = phrase ?? (Object.hasOwn(ALSO, w.key) ? ALSO[w.key] : '');
  return { ...w, weight: phrase ? 2.5 : PLAIN.has(w.key) || /^\d{3,4}s$/.test(w.key) ? 1 : w.weight, also: also ? also.split(' ') : [] };
});

const stem = (key: string) => {
  if (/^[a-z]{3,4}s$/.test(key) && !/[sui]s$/.test(key)) return key.slice(0, -1); // bees, notes
  if (key.length < 6 || /[^a-z]/.test(key)) return key;
  const cut = key.replace(/(?:isations?|izations?|ations?|ating|ated|ates?|ities|ity|ically|ical|ings?|ies|ied|ers?|ions?|ely|ed|es|al|ly|ic|s|e|y)$/, '');
  return cut.length >= 5 ? cut : key.replace(/(?:es|s)$/, '');
};
const choose = <T,>(list: T[], n: number, from = 0): T[][] => (n === 0 ? [[]] : list.slice(from).flatMap((x, i) => choose(list, n - 1, from + i + 1).map(rest => [x, ...rest])));

/**
 * From strict to loose: all key words, then fewer, then any two of them in the title.
 * Europe PMC matches exact word forms, so long words become stems with a wildcard and short ones are asked for with and without their s.
 */
export function europeQueries(claim: string): string[] {
  const words = searchWords(claim).sort((a, b) => b.weight - a.weight), telling = words.filter(w => w.weight > 1).length;
  const form = (text: string, name = false) => { const key = text.toLowerCase(), s = stem(key); return !name && s.length >= 5 && !/[^a-z]/.test(s) ? [s + '*'] : !name && /^[a-z]{3,5}$/.test(key) ? [`"${text}"`, s !== key ? `"${s}"` : `"${key}s"`] : [`"${text}"`]; };
  const all = words.map(w => { const any = [...new Set([...form(w.text, w.weight >= 4), ...w.also.flatMap(x => form(x))])]; return any.length > 1 ? `(${any.join(' OR ')})` : any[0]; });
  const main = all.slice(0, Math.min(6, telling)), use = all.slice(0, Math.min(6, Math.max(4, telling))); // a short claim also needs its common words
  if (!use.length) return [];
  const out: string[] = [], any = (sets: string[][]) => `(${sets.map(s => `(${s.join(' AND ')})`).join(' OR ')})`;
  for (let n = use.length; n >= Math.min(2, use.length) && out.length < 4; n--)
    out.push('TITLE_ABS:' + any(n > main.length ? choose(use.slice(main.length), n - main.length).map(extra => [...main, ...extra]) : choose(main, n)));
  if (use.length > 2) out.push('TITLE:' + any(choose(main.length > 1 ? main : use, 2)));
  return out;
}

/** OpenAlex knows word forms and ranks by match and citations, so a plain list of the telling words is enough. */
export function openAlexQuery(claim: string): string {
  const words = searchWords(claim), telling = words.filter(w => w.weight > 1);
  return 'title_and_abstract.search:' + (telling.length > 1 ? telling : words).flatMap(w => [w.text, ...w.also]).map(w => w.replace(/[^\p{L}\p{N}.'-]/gu, ' ')).join(' OR ');
}

const parts = (text: string) => (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map(stem);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Splits an abstract into sentences. Each one is an exact substring of the text. */
export function abstractSentences(text: string): string[] {
  const split = new Intl.Segmenter('en', { granularity: 'sentence' });
  return text.split('\n').flatMap(part => Array.from(split.segment(part), s => s.segment.trim())).filter(s => s.length > 25);
}

// Chosen on 12 everyday claims and checked on 170 SciFact claims.
export const WEIGHTS = { title: 1, cited: 0.8, both: 0.5, whole: 1, pair: 1, named: 2 };
const LOWER: Record<Kind, number> = { study: 0, pooled: 0.3, review: 0.8, comment: 1.2 };

const asked = (claim: string) => searchWords(claim).map(w => ({ weight: w.weight, forms: [w.key, ...w.also].map(parts) }));

/**
 * Orders candidates by how many of the claim's telling words they hold. Words that are rare among the candidates count more.
 * Citations count only when a paper holds at least 40% of the telling words, so a famous paper that shares one word stays low.
 */
export function order(claim: string, records: Found[], w = WEIGHTS): Found[] {
  const ask = asked(claim);
  const docs = records.map(r => ({ title: new Set(parts(r.title)), body: parts(r.title + ' ' + r.abstract) }));
  const bodies = docs.map(d => { const m = new Map<string, number>(); for (const p of d.body) m.set(p, (m.get(p) ?? 0) + 1); return m; });
  const mean = docs.reduce((n, d) => n + d.body.length, 0) / (docs.length || 1) || 1;
  const count = (i: number, forms: string[][]) => Math.max(0, ...forms.map(f => (f.length ? Math.min(...f.map(s => bodies[i].get(s) ?? 0)) : 0)));
  const rare = ask.map(a => { const n = bodies.filter((_, i) => count(i, a.forms)).length; return Math.log(1 + (docs.length - n + 0.5) / (n + 0.5)) + 0.5; });
  const telling = ask.filter(a => a.weight > 1), all = (telling.length ? telling : ask).reduce((n, a) => n + a.weight, 0) || 1;
  // Two telling words side by side in the claim ("minimum wage") are one idea.
  const pairs = ask.flatMap((a, j) => (ask[j + 1] && a.weight > 1 && ask[j + 1].weight > 1 ? [{ words: a.forms[0].concat(ask[j + 1].forms[0]).join(' '), worth: (a.weight * rare[j] + ask[j + 1].weight * rare[j + 1]) / 2 }] : []));
  const whole = records.map((_, i) => (telling.length ? telling : ask).reduce((n, a) => n + (count(i, a.forms) ? a.weight : 0), 0) / all);
  // A title that holds most of the claim's telling words is about the claim, even when few papers cite it yet.
  const named = records.map((_, i) => Math.max(0, (telling.length ? telling : ask).reduce((n, a) => n + (a.forms.some(f => f.length > 0 && f.every(s => docs[i].title.has(s))) ? a.weight : 0), 0) / all - 0.5) * 2);
  const score = records.map((_, i) => {
    const text = ` ${docs[i].body.join(' ')} `;
    return pairs.reduce((n, p) => n + (text.includes(` ${p.words} `) ? p.worth * w.pair : 0), 0) + ask.reduce((sum, a, j) => {
      const n = count(i, a.forms);
      return n ? sum + a.weight * rare[j] * (n * 2.2 / (n + 1.2 * (0.25 + 0.75 * docs[i].body.length / mean)) + (a.forms.some(f => f.length > 0 && f.every(s => docs[i].title.has(s))) ? w.title : 0)) : sum;
    }, 0);
  });
  const best = Math.max(...score, 1e-9);
  const total = records.map((r, i) => score[i] / best * 4 + w.whole * whole[i] + w.named * named[i] + Math.min(1, Math.max(0, whole[i] - 0.4) / 0.35) * (w.cited * Math.log10(1 + r.citedBy) + (r.sources.length > 1 ? w.both : 0)) - LOWER[r.kind ?? 'study'] - (r.preprint || r.retracted ? 0.5 : 0) - (r.abstract ? 0 : 0.5));
  return records.map((r, i) => ({ r, s: total[i] })).sort((a, b) => b.s - a.s).map(x => x.r);
}

/** How much of the claim's telling words a paper holds, from 0 to 1. */
export function share(claim: string, r: Pick<Found, 'title' | 'abstract'>): number {
  const ask = asked(claim), telling = ask.filter(a => a.weight > 1), use = telling.length ? telling : ask, have = new Set(parts(r.title + ' ' + r.abstract));
  return use.reduce((n, a) => n + (a.forms.some(f => f.length > 0 && f.every(s => have.has(s))) ? a.weight : 0), 0) / (use.reduce((n, a) => n + a.weight, 0) || 1);
}

export function closestSentence(claim: string, abstract: string): string | null {
  const ask = asked(claim);
  let best: string | null = null, top = 0;
  for (const text of abstractSentences(abstract)) {
    const have = new Set(parts(text)), hit = ask.reduce((sum, a) => sum + (a.forms.some(f => f.length > 0 && f.every(s => have.has(s))) ? a.weight : 0), 0) / (1 + text.length / 1200);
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
      if ((into.kind ?? 'study') === 'study') into.kind = r.kind;
      into.preprint &&= r.preprint; // a journal version exists
      into.openFullText ||= r.openFullText; into.retracted ||= r.retracted; into.citedBy = Math.max(into.citedBy, r.citedBy);
      into.sources = [...new Set([...into.sources, ...r.sources])];
    }
    for (const k of keys) at.set(k, into);
  }
  return out;
}

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const clean = (html: unknown) => squash(String(html ?? '').replace(/<\/?(?:h\d|p|br)\b[^<>]*>/gi, ' ').replace(/<\/?[a-z][^<>]*>/gi, '')
  .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (all, code: string) => (code[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, parseInt(code.slice(code[1].toLowerCase() === 'x' ? 2 : 1), code[1].toLowerCase() === 'x' ? 16 : 10) || 32)) : ENTITY[code.toLowerCase()] ?? all)));
const list = (value: any): any[] => (Array.isArray(value) ? value : value ? [value] : []);

// A retraction or correction notice is not a study.
const NOTICE = /^(?:retraction|erratum|corrigendum|correction|expression of concern)\b(?: to| of| notice)?\s*(?:[:.\u2013\u2014-]|for\b|$)/i;
/** Reads the kind from the database's own labels first, then from the title. */
export const kindOf = (title: string, types: string): Kind =>
  /meta-analysis|systematic review/i.test(types + ' ' + title) ? 'pooled'
    : /\b(?:editorial|comment|letter|news|paratext)\b/i.test(types) || /\b(?:commentary|protocol)\b/i.test(title) ? 'comment'
      : /\breview/i.test(types) || /\b(?:review|overview|perspectives?)\b/i.test(title) ? 'review' : 'study';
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
    citedBy: Number(h.citedByCount) || 0, abstract: String(h.abstractText ?? '').split(/<h\d\b[^<>]*>.{0,500}?<\/h\d>/i).map(clean).filter(Boolean).join('\n'), sources: ['Europe PMC'],
    kind: kindOf(title, types), preprint: h.source === 'PPR' || /preprint/i.test(types),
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
    kind: kindOf(title, String(w.type ?? '')), preprint: w.type === 'preprint',
  };
}

export type SourceState = 'ok' | 'empty' | 'timeout' | 'rate_limited' | 'failed';
export type FoundPapers = { candidates: Candidate[]; note: string; partial: boolean; sources: { europePmc: SourceState; openAlex: SourceState; arxiv?: SourceState; doaj?: SourceState; eric?: SourceState }; ms: number;
  /** True when a query was still running or failed, so the list may be shorter than it could be. */
  cut: boolean };

const NOTE = 'These are candidates found by matching words. A match does not mean the paper supports the claim.';
export const broken = (s: SourceState) => s !== 'ok' && s !== 'empty';

/** Reads an answer and stops at `most` bytes, also when the answer does not say how large it is. */
export async function smallText(response: Response, most = 8_000_000): Promise<string> {
  const parts: BlobPart[] = [], reader = response.body?.getReader();
  let size = 0;
  for (let next = await reader?.read(); next && !next.done; next = await reader?.read()) {
    if ((size += next.value.byteLength) > most) { await reader?.cancel(); throw new Error('failed'); }
    parts.push(next.value as BlobPart);
  }
  return new Blob(parts).text();
}
export const smallJson = async (response: Response, most?: number): Promise<any> => JSON.parse(await smallText(response, most));

async function json(url: string, ms: number, headers: Record<string, string>): Promise<any> {
  const response = await fetch(url, { signal: AbortSignal.timeout(ms), redirect: 'error', cache: 'no-store', credentials: 'omit', headers });
  if (response.ok && Number(response.headers.get('content-length') ?? 0) < 8_000_000) return smallJson(response);
  await response.body?.cancel();
  throw new Error(response.status === 429 || response.status === 403 ? 'rate_limited' : 'failed');
}
export const why = (error: any): SourceState => (error?.name === 'TimeoutError' ? 'timeout' : error?.message === 'rate_limited' ? 'rate_limited' : 'failed');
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
 * Asks all databases side by side and returns at most eight candidates.
 * `more` starts the smaller databases (src/check/more.ts). They have until `first` ms from the start, or until the two main ones are done if that is later, so a slow one never holds back the list.
 */
export async function searchPapers(claim: string, { openAlexKey, headers = {}, ms = 7_000, soft = 2_500, more, first: least = 1_500 }: { openAlexKey?: string; headers?: Record<string, string>; ms?: number; soft?: number; first?: number;
  more?: (claim: string) => { papers: Found[]; states: Record<'arxiv' | 'doaj' | 'eric', SourceState>; done: Promise<unknown>; stop: () => void } } = {}): Promise<FoundPapers> {
  const started = Date.now(), extra = more?.(claim);
  // Most cited first: Europe PMC's own relevance order favours this month's papers.
  const europe = europeQueries(claim).map(query => json('https://www.ebi.ac.uk/europepmc/webservices/rest/search?'
    + new URLSearchParams({ query, format: 'json', resultType: 'core', pageSize: '50', sort: 'CITED desc' }), ms, headers));
  const params = new URLSearchParams({ filter: openAlexQuery(claim), 'per-page': '50', select: 'id,doi,title,type,publication_year,is_retracted,cited_by_count,open_access,best_oa_location,primary_location,ids,abstract_inverted_index' });
  if (openAlexKey) params.set('api_key', openAlexKey);
  const [b, ...a] = await settle([json('https://api.openalex.org/works?' + params, ms, headers), ...europe], soft);
  if (extra) { let timer; await Promise.race([extra.done, new Promise(late => { timer = setTimeout(late, Math.max(0, started + least - Date.now())); })]); clearTimeout(timer); extra.stop(); }

  const first = a.flatMap(s => (s.status === 'fulfilled' ? keep(s.value?.resultList?.result, fromEurope) : [])), second = b.status === 'fulfilled' ? keep(b.value?.results, fromOpenAlex) : [];
  const lost = a.find(s => s.status === 'rejected');
  const europePmc: SourceState = first.length ? 'ok' : lost?.status === 'rejected' ? why(lost.reason) : 'empty';
  const openAlex: SourceState = b.status === 'rejected' ? why(b.reason) : second.length ? 'ok' : 'empty';
  const every = merge([...first, ...second, ...(extra?.papers ?? [])]), readable = every.filter(r => (r.doi || r.pmcid) && (r.abstract || r.pmcid)); // the paper route can open these with text
  const candidates = order(claim, readable.length ? readable : every).slice(0, 8).map(({ abstract, kind, preprint, ...r }): Candidate => ({ ...r, sentence: closestSentence(claim, abstract) }));
  return { candidates, note: NOTE, partial: broken(europePmc) || broken(openAlex), sources: { europePmc, openAlex, ...extra?.states }, ms: Date.now() - started, cut: Boolean(lost) || Object.values(extra?.states ?? {}).includes('timeout') };
}
