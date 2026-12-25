// POST /api/search  { "claim": "..." }  ->  up to eight papers that may be the one behind the claim.
// Asks Europe PMC and OpenAlex side by side. The answer is a list of candidates, not a verdict.
// POST keeps the claim out of request logs and stops other sites from spending the free quota.
import { closestSentence, claimWords, europeQueries, fromEurope, fromOpenAlex, merge, openAlexQuery, order, type Candidate, type Found } from '@/check/find';

export const runtime = 'nodejs';
export const maxDuration = 15;

const MOST = 8, EUROPE_MS = 7_000, OPENALEX_MS = 5_000, MAX_BYTES = 8_000_000;
const NOTE = 'These are candidates found by matching words. A match does not mean the paper supports the claim.';
type State = 'ok' | 'empty' | 'timeout' | 'rate_limited' | 'failed';
type Answer = { ok: true; candidates: Candidate[]; note: string; partial: boolean; sources: { europePmc: State; openAlex: State }; ms: number };

const cache = new Map<string, Answer>(); // lives as long as this server instance

async function json(url: string, ms: number): Promise<any> {
  const response = await fetch(url, { signal: AbortSignal.timeout(ms), redirect: 'error', cache: 'no-store', headers: { Accept: 'application/json', 'User-Agent': 'caveat-atlas/1.0' } });
  if (!response.ok) { await response.body?.cancel(); throw new Error(response.status === 429 || response.status === 403 ? 'rate_limited' : 'failed'); }
  if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) { await response.body?.cancel(); throw new Error('failed'); }
  return response.json();
}
const why = (error: unknown): State => {
  const e = error as { name?: string; message?: string };
  return e?.name === 'TimeoutError' ? 'timeout' : e?.message === 'rate_limited' ? 'rate_limited' : 'failed';
};
const keep = (list: unknown, read: (x: any) => Found | null) => (Array.isArray(list) ? list.map(read).filter((r): r is Found => r !== null) : []);

async function europe(claim: string): Promise<{ state: State; records: Found[] }> {
  // Most cited first: Europe PMC's own relevance order favours this month's papers.
  const settled = await Promise.allSettled(europeQueries(claim).map(query => json('https://www.ebi.ac.uk/europepmc/webservices/rest/search?'
    + new URLSearchParams({ query, format: 'json', resultType: 'core', pageSize: '50', sort: 'CITED desc' }), EUROPE_MS)));
  const records = settled.flatMap(s => (s.status === 'fulfilled' ? keep(s.value?.resultList?.result, fromEurope) : []));
  const failed = settled.find(s => s.status === 'rejected');
  return { state: records.length ? 'ok' : failed ? why((failed as PromiseRejectedResult).reason) : 'empty', records };
}

async function openAlex(claim: string): Promise<{ state: State; records: Found[] }> {
  const params = new URLSearchParams({
    filter: openAlexQuery(claim), 'per-page': '50',
    select: 'id,doi,title,publication_year,is_retracted,cited_by_count,open_access,best_oa_location,primary_location,ids,abstract_inverted_index',
  });
  // Without a key, OpenAlex gives each network address about 100 free searches a day. The list still works when they are used up.
  if (process.env.OPENALEX_API_KEY) params.set('api_key', process.env.OPENALEX_API_KEY);
  try {
    const records = keep((await json('https://api.openalex.org/works?' + params, OPENALEX_MS))?.results, fromOpenAlex);
    return { state: records.length ? 'ok' : 'empty', records };
  } catch (error) { return { state: why(error), records: [] }; }
}

const fail = (status: number, code: string, message: string) => Response.json({ ok: false, code, message, retryable: status === 503 }, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

export async function POST(request: Request) {
  const started = Date.now();
  if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) return fail(415, 'not_json', 'Send the claim as JSON.');
  const raw = await request.text();
  if (raw.length > 4_000) return fail(413, 'too_long', 'Shorten the claim to one sentence.');
  let claim: unknown;
  try { claim = JSON.parse(raw)?.claim; } catch { return fail(400, 'not_json', 'Send the claim as JSON.'); }
  const text = typeof claim === 'string' ? claim.replace(/\s+/g, ' ').trim() : '';
  if (text.length > 600) return fail(413, 'too_long', 'Shorten the claim to one sentence.');
  if (claimWords(text).length < 2) return fail(400, 'too_short', 'Write the claim as a full sentence, so there is something to search for.');

  const key = text.toLowerCase(), known = cache.get(key);
  if (known) return Response.json(known, { headers: { 'Cache-Control': 'no-store', 'X-Search-Cache': 'hit' } });

  const [a, b] = await Promise.all([europe(text), openAlex(text)]);
  const broken = (s: State) => s !== 'ok' && s !== 'empty';
  if (!a.records.length && !b.records.length && (broken(a.state) || broken(b.state))) return fail(503, 'sources_unavailable', 'The paper databases did not answer. Try again, or paste a DOI.');
  const candidates = order(text, merge([...a.records, ...b.records])).slice(0, MOST).map(({ abstract, ...r }): Candidate => ({ ...r, sentence: closestSentence(text, abstract) }));
  const answer: Answer = { ok: true, candidates, note: NOTE, partial: broken(a.state) || broken(b.state), sources: { europePmc: a.state, openAlex: b.state }, ms: Date.now() - started };
  if (!broken(a.state)) { if (cache.size >= 300) cache.delete(cache.keys().next().value!); cache.set(key, answer); }
  return Response.json(answer, { headers: { 'Cache-Control': 'no-store' } });
}
