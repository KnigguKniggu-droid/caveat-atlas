// POST /api/search  { "claim": "..." }  ->  up to eight papers that may be the one behind the claim.
// The answer is a list of candidates, not a verdict. The search itself is searchPapers in src/check/find.ts.
// POST keeps the claim out of request logs and stops other sites from spending the free allowance.
import { broken, claimWords, searchPapers, type FoundPapers } from '@/check/find';

export const runtime = 'nodejs';
export const maxDuration = 15;

const cache = new Map<string, FoundPapers>(); // lives as long as this server instance
const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const fail = (status: number, code: string, message: string) => Response.json({ ok: false, code, message, retryable: status === 503 }, { status, headers: HEADERS });

export async function POST(request: Request): Promise<Response> {
  if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) return fail(415, 'bad_input', 'Send the claim as JSON.');
  const raw = await request.text();
  if (raw.length > 4_000) return fail(413, 'too_long', 'Shorten the claim to one sentence.');
  let claim: unknown;
  try { claim = JSON.parse(raw)?.claim; } catch { return fail(400, 'bad_input', 'Send the claim as JSON.'); }
  const text = typeof claim === 'string' ? claim.replace(/\s+/g, ' ').trim() : '';
  if (text.length > 600) return fail(413, 'too_long', 'Shorten the claim to one sentence.');
  if (claimWords(text).length < 2) return fail(400, 'too_short', 'Write the claim as a full sentence, so there is something to search for.');

  const key = text.toLowerCase(), known = cache.get(key);
  if (known) return Response.json({ ok: true, ...known }, { headers: { ...HEADERS, 'X-Search-Cache': 'hit' } });

  // Without a key, OpenAlex gives each network address about 100 free searches a day. The list still works when they are used up.
  const found = await searchPapers(text, { openAlexKey: process.env.OPENALEX_API_KEY, headers: { 'User-Agent': 'caveat-atlas/1.0' } });
  if (!found.candidates.length && broken(found.sources.europePmc)) return fail(503, 'sources_unavailable', 'The paper databases did not answer. Try again, or paste a DOI.');
  // A timeout may pass, so only a settled answer is kept.
  if (!broken(found.sources.europePmc) && (!broken(found.sources.openAlex) || found.sources.openAlex === 'rate_limited')) { if (cache.size >= 300) cache.delete(cache.keys().next().value!); cache.set(key, found); }
  return Response.json({ ok: true, ...found }, { headers: HEADERS });
}
