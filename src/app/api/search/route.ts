// POST /api/search  { "claim": "..." }  ->  up to eight papers that may be the one behind the claim.
// The answer is a list of candidates, not a verdict. The search itself is searchPapers in src/check/find.ts.
// POST keeps the claim out of request logs and stops other sites from spending the free allowance.
import { broken, claimWords, searchPapers, smallJson, type FoundPapers } from '@/check/find';
import { searchMore } from '@/check/more';

export const runtime = 'nodejs';
export const maxDuration = 15;

const cache = new Map<string, FoundPapers>(); // lives as long as this server instance
const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const fail = (status: number, code: string, message: string) => Response.json({ ok: false, code, message, retryable: status === 503 }, { status, headers: HEADERS });

/** Crossref holds the title and the DOI of nearly every journal article. It answers "which DOI has this title", nothing more. */
async function titles(title: string) {
  const query = new URLSearchParams({ rows: '20', select: 'DOI,title', 'query.bibliographic': title });
  const answer = await fetch(`https://api.crossref.org/works?${query}`, { headers: { 'User-Agent': 'caveat-atlas/1.0' }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8_000) }).then(r => (r.ok ? smallJson(r, 2_000_000) : null)).catch(() => null);
  const items: { DOI?: string; title?: string[] }[] = Array.isArray(answer?.message?.items) ? answer.message.items : [];
  return items.flatMap(x => (typeof x.DOI === 'string' && typeof x.title?.[0] === 'string' ? [{ title: x.title[0].replace(/<\/?[a-z][^<>]*>/gi, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'), doi: x.DOI }] : []));
}

export async function POST(request: Request): Promise<Response> {
  if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) return fail(415, 'bad_input', 'Send the claim as JSON.');
  if (Number(request.headers.get('content-length') ?? 0) > 16_000) return fail(413, 'too_long', 'Shorten the claim to one sentence.');
  const raw = await request.text();
  if (raw.length > 4_000) return fail(413, 'too_long', 'Shorten the claim to one sentence.');
  let claim: unknown, title: unknown;
  try { ({ claim, title } = JSON.parse(raw) ?? {}); } catch { return fail(400, 'bad_input', 'Send the claim as JSON.'); }
  if (typeof title === 'string') return title.trim().length < 15 || title.length > 400 ? fail(400, 'bad_input', 'Send the whole title.') : Response.json({ ok: true, candidates: await titles(title.trim()) }, { headers: HEADERS });
  const text = typeof claim === 'string' ? claim.replace(/\s+/g, ' ').trim() : '';
  if (text.length > 600) return fail(413, 'too_long', 'Shorten the claim to one sentence.');
  if (claimWords(text).length < 2) return fail(400, 'too_short', 'Write the claim as a full sentence, so there is something to search for.');

  const key = text.toLowerCase(), known = cache.get(key);
  if (known) return Response.json({ ok: true, ...known }, { headers: { ...HEADERS, 'X-Search-Cache': 'hit' } });

  // Without a key, OpenAlex gives each network address about 100 free searches a day. The list still works when they are used up.
  const found = await searchPapers(text, { openAlexKey: process.env.OPENALEX_API_KEY, headers: { 'User-Agent': 'caveat-atlas/1.0' }, more: searchMore });
  if (!found.candidates.length && broken(found.sources.europePmc)) return fail(503, 'sources_unavailable', 'The paper databases did not answer. Try again, or paste a DOI.');
  // A timeout may pass, so only a settled answer is kept.
  if (!found.cut && !broken(found.sources.europePmc) && (!broken(found.sources.openAlex) || found.sources.openAlex === 'rate_limited')) { if (cache.size >= 300) cache.delete(cache.keys().next().value!); cache.set(key, found); }
  return Response.json({ ok: true, ...found }, { headers: HEADERS });
}
