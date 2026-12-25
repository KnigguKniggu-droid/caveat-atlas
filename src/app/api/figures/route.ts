// GET /api/figures?id=<DOI | PMC number>
// Every figure and table of one paper in the PubMed Central open-access collection on AWS.
import { floats } from '@/figures/jats';
import type { PaperFigures } from '@/figures/types';

export const runtime = 'nodejs';
export const maxDuration = 20;

const BUCKET = 'https://pmc-oa-opendata.s3.amazonaws.com/';
const HOSTS = new Set(['pmc-oa-opendata.s3.amazonaws.com', 'www.ebi.ac.uk', 'pmc.ncbi.nlm.nih.gov']);
const MAX_BYTES = 12_000_000;

class Miss extends Error {}

async function text(url: string, ms: number): Promise<string> {
  if (!HOSTS.has(new URL(url).hostname)) throw new Error('host_not_allowed');
  // A redirect could leave the allowlist, so it counts as a failure.
  const response = await fetch(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'caveat-atlas/1.0' } });
  if (response.status === 404) throw new Miss('missing_file');
  if (!response.ok || !response.body) throw new Error(`http_${response.status}`);
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
    if ((size += part.byteLength) > MAX_BYTES) throw new Error('too_large');
    parts.push(part);
  }
  return new TextDecoder().decode(Buffer.concat(parts));
}

function readId(raw: string): { pmcid?: string; doi?: string } | null {
  const id = raw.trim().replace(/^doi:\s*/i, '').replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').replace(/[.,;]+$/, '');
  const pmc = /^(?:https?:\/\/(?:www\.ncbi\.nlm\.nih\.gov\/pmc|pmc\.ncbi\.nlm\.nih\.gov)\/articles\/)?(PMC[1-9]\d{0,9})(?:\.\d+)?\/?$/i.exec(id);
  if (pmc) return { pmcid: pmc[1].toUpperCase() };
  return /^10\.\d{4,9}\/[^\s"\\\u0000-\u001f\u007f]{1,250}$/.test(id) ? { doi: id.toLowerCase() } : null;
}

async function pmcidOf(doi: string): Promise<string> {
  try {
    const found = JSON.parse(await text('https://www.ebi.ac.uk/europepmc/webservices/rest/search?' + new URLSearchParams({ query: `DOI:"${doi}"`, format: 'json', pageSize: '5' }), 6_000));
    const match = found?.resultList?.result?.find((r: { doi?: string; pmcid?: string }) => r.doi?.toLowerCase() === doi && /^PMC\d+$/.test(r.pmcid ?? ''));
    if (match) return match.pmcid;
  } catch { /* NCBI answers below */ }
  const record = JSON.parse(await text('https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/?' + new URLSearchParams({ ids: doi, format: 'json', tool: 'caveat-atlas' }), 5_000))?.records?.[0];
  if (!/^PMC\d+$/.test(record?.pmcid ?? '')) throw new Miss('not_in_pmc');
  return record.pmcid;
}

type Info = { is_manuscript?: boolean; license_code?: string; media_urls?: string[] };

async function load(pmcid: string): Promise<PaperFigures> {
  const file = (version: number, kind: string) => text(`${BUCKET}${pmcid}.${version}/${pmcid}.${version}.${kind}`, 9_000);
  const info = async (version: number) => ({ version, info: JSON.parse(await file(version, 'json')) as Info });
  // Nearly every paper has only version 1, so ask for it while the listing is on its way.
  const early = file(1, 'xml'), first = info(1);
  early.catch(() => {}); first.catch(() => {});
  const listing = await text(`${BUCKET}?list-type=2&delimiter=/&prefix=${pmcid}.`, 6_000);
  const versions = [...listing.matchAll(/<Prefix>PMC\d+\.(\d{1,3})\/<\/Prefix>/g)].map(m => Number(m[1])).sort((a, b) => b - a).slice(0, 4);
  if (!versions.length) throw new Miss('not_in_open_data');
  const records = await Promise.all(versions.map(v => (v === 1 ? first : info(v))));
  const chosen = records.find(r => !r.info.is_manuscript) ?? records[0];
  const files = (chosen.info.media_urls ?? []).map(u => decodeURIComponent(u.split('?')[0].split('/').pop() ?? '')).filter(f => /\.(jpe?g|png|gif|webp)$/i.test(f));
  const stem = (f: string) => f.replace(/\.(jpe?g|png|gif|webp|tiff?|eps|svg)$/i, '').toLowerCase();
  const byStem = new Map(files.map(f => [stem(f), f]));
  const paper = floats(await (chosen.version === 1 ? early : file(chosen.version, 'xml')), href => {
    const found = byStem.get(stem(href.split('/').pop() ?? ''));
    return found ? `/api/figure-image?file=${encodeURIComponent(`${pmcid}.${chosen.version}/${found}`)}` : null;
  });
  return { pmcid, licence: chosen.info.license_code ?? 'UNKNOWN', url: `https://pmc.ncbi.nlm.nih.gov/articles/${pmcid}/`, source: 'PubMed Central open data', ...paper };
}

const fail = (status: number, code: string, error: string) => Response.json({ code, error }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  // An extra parameter would create a second cache entry for the same paper.
  const id = [...query.keys()].join() === 'id' ? readId(query.get('id') ?? '') : null;
  if (!id) return fail(400, 'bad_input', 'Send one DOI or PMC number.');
  try {
    const paper = await load(id.pmcid ?? await pmcidOf(id.doi!));
    if (id.doi && paper.doi && paper.doi !== id.doi) throw new Miss('different_paper');
    return Response.json(paper, { headers: { 'Cache-Control': 'public, max-age=300, s-maxage=86400, stale-while-revalidate=604800' } });
  } catch (error) {
    if (error instanceof Miss) return fail(404, error.message, 'This paper is not in the open-access collection, so its figures and tables cannot be shown here.');
    return fail(503, 'source_unavailable', 'PubMed Central did not answer. Try again.');
  }
}
