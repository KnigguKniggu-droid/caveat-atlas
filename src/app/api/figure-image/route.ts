// GET /api/figure-image?file=PMC4272305.1/pone.0115069.g004.jpg
// The page is cross-origin isolated and the bucket sends no CORS header, so images pass through here.

export const runtime = 'nodejs';
export const maxDuration = 20;

const MAX_BYTES = 10_000_000;
const PATH = /^(PMC[1-9]\d{0,9}\.\d{1,3})\/([A-Za-z0-9_][\w .,()+@=~-]{0,200}\.(?:jpe?g|png|gif|webp))$/i;

/** The bucket labels every file binary/octet-stream, so the first bytes decide the type. */
function typeOf(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'image/gif';
  if (String.fromCharCode(...b.subarray(0, 4), ...b.subarray(8, 12)) === 'RIFFWEBP') return 'image/webp';
  return null;
}

const fail = (status: number, error: string) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const path = [...query.keys()].join() === 'file' ? PATH.exec(query.get('file') ?? '') : null;
  if (!path || path[2].includes('..')) return fail(400, 'Send one image file name from /api/figures.');
  try {
    const stop = AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]);
    const upstream = await fetch(`https://pmc-oa-opendata.s3.amazonaws.com/${path[1]}/${encodeURIComponent(path[2])}`, { redirect: 'error', cache: 'no-store', signal: stop });
    if (upstream.status === 404 || upstream.status === 403) return fail(404, 'PubMed Central has no such image.');
    if (!upstream.ok || !upstream.body) return fail(502, 'PubMed Central did not answer.');
    if (Number(upstream.headers.get('content-length') ?? 0) > MAX_BYTES) { await upstream.body.cancel(); return fail(413, 'This image is too large to show here.'); }
    const reader = upstream.body.getReader();
    let head = new Uint8Array(0);
    while (head.length < 12) {
      const { done, value } = await reader.read();
      if (done) break;
      head = new Uint8Array(Buffer.concat([head, value]));
    }
    const type = typeOf(head);
    if (!type) { await reader.cancel(); return fail(415, 'This file is not a JPEG, PNG, GIF or WebP image.'); }
    let size = head.length;
    const body = new ReadableStream<Uint8Array>({
      start: c => c.enqueue(head),
      async pull(c) {
        const { done, value } = await reader.read();
        if (done) return c.close();
        if ((size += value.length) > MAX_BYTES) { await reader.cancel(); return c.error(new Error('too_large')); }
        c.enqueue(value);
      },
      cancel: reason => reader.cancel(reason),
    });
    return new Response(body, { headers: {
      'Content-Type': type, 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff',
      // The path holds the article version, so the bytes behind it do not change.
      'Cache-Control': 'public, max-age=604800, s-maxage=2592000, immutable',
    } });
  } catch { return fail(504, 'PubMed Central did not answer in time.'); }
}
