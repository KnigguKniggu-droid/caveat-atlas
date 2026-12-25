import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers.mjs';

// Text from outside must not stop the server, and an answer from outside must not be read without a limit. No test goes online.
const paper = await load('src/app/api/paper/route.ts'), { formula } = await load('src/app/api/paper/arxiv.ts');
const { parse } = await load('src/figures/jats.ts'), { fromEurope, smallJson } = await load('src/check/find.ts');
const search = await load('src/app/api/search/route.ts'), { default: config } = await load('next.config.ts');
const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });

/** Old code needed more than 6 seconds for each of these. The limit is wide, because a build machine can be slow. */
function quick(name, work) { const began = performance.now(); work(); const ms = performance.now() - began; assert.ok(ms < 3_000, `${name} took ${ms.toFixed(0)} ms`); }

test('a deeply nested formula is read once per part, and still reads the same', () => {
  const nest = (n, open, close, inner = '<mi>x</mi>') => `<math>${open.repeat(n)}${inner}${close.repeat(n)}</math>`;
  assert.equal(formula(nest(3, '<mrow><mo>,</mo>', '</mrow>')), ', , , x');
  assert.equal(formula(nest(2, '<msup><mi>a</mi>', '</msup>')), 'a^(a^x)');
  assert.equal(formula('<math><msubsup><mi>x</mi><mi>i</mi><mn>2</mn></msubsup></math>'), 'x_i\u00b2');
  quick('commas', () => formula(nest(200, '<mrow><mo>,</mo>', '</mrow>')));
  quick('marks', () => formula(nest(200, '<mover><mi>x</mi>', '</mover>', '<mi>y</mi>')));
  quick('powers', () => formula(nest(200, '<msup><mi>a</mi>', '</msup>')));
});

test('broken XML is refused quickly, and good XML reads as before', () => {
  const good = parse('<?xml version="1.0"?><!DOCTYPE a [<!ENTITY b "c">]><!-- < > --><a k="1 > 0" l=\'2\'>x &lt; y &constructor;<b/><![CDATA[<z>]]></a>');
  assert.deepEqual(good.children.filter(x => x.name).map(({ name, attrs, children }) => [name, attrs, children.map(x => x.name ?? x)]), [['a', { k: '1 > 0', l: '2' }, ['x < y &constructor;', 'b', '<z>']]]);
  assert.equal(parse('<a>5 < 6 and 7</a>').children[0].children.join(''), '5  6 and 7'); // a few stray signs are still skipped
  for (const bad of ['<!--', '<![CDATA[', '<?', '<a "', '<a ']) quick(bad, () => assert.throws(() => parse(bad.repeat(200_000 / bad.length)), /bad_xml/));
  quick('a long attribute', () => parse(`<a ${'b'.repeat(200_000)}></a>`));
});

test('the paper route answers quickly when its source sends broken XML', async () => {
  globalThis.fetch = async url => {
    const at = String(url);
    if (at.includes('list-type')) return new Response('<Prefix>PMC1.1/</Prefix>');
    if (at.endsWith('.json')) return Response.json({});
    if (at.endsWith('.xml')) return new Response('<a '.repeat(66_000));
    return Response.json({ resultList: { result: [{ pmcid: 'PMC1', title: 'A title', abstractText: 'One short abstract.' }] } });
  };
  const began = performance.now(), body = await (await paper.GET(new Request('http://localhost/api/paper?id=PMC1'))).json();
  assert.equal(body.coverage, 'abstract_only'); assert.ok(performance.now() - began < 3_000);
});

test('tags without an end do not slow down the search', () => {
  for (const tag of ['<a', '<p ', '<h4>']) quick(tag, () => fromEurope({ title: 'x', abstractText: tag.repeat(200_000 / tag.length) }));
  assert.equal(fromEurope({ title: 'A <i>big</i> title', abstractText: '<h4>Results</h4>We saw <b class="x">p</b> < 0.05.' }).abstract, 'We saw p < 0.05.');
});

test('an answer that hides its size is cut off, and a redirect is not followed', async () => {
  let sent = 0;
  const endless = () => new Response(new ReadableStream({ pull(c) { sent += 1_000_000; c.enqueue(new Uint8Array(1_000_000).fill(32)); } }));
  await assert.rejects(smallJson(endless(), 3_000_000), /failed/); assert.ok(sent < 6_000_000);
  assert.deepEqual(await smallJson(new Response('{"a":"\u00e9"}')), { a: '\u00e9' });
  let init; globalThis.fetch = async (_, options) => { init = options; return endless(); };
  const ask = (body, headers = {}) => search.POST(new Request('http://localhost/api/search', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body }));
  assert.deepEqual((await (await ask(JSON.stringify({ title: 'A title that is long enough' }))).json()).candidates, []);
  assert.equal(init.redirect, 'error');
  assert.equal((await ask('{}', { 'content-length': '4000000' })).status, 413);
});

test('every page and route carries the safety headers', async () => {
  const all = (await config.headers()).find(x => x.source === '/:path*').headers, value = key => all.find(h => h.key === key)?.value ?? '';
  const policy = Object.fromEntries(value('Content-Security-Policy').split('; ').map(x => [x.split(' ')[0], x.split(' ').slice(1).join(' ')]));
  assert.equal(policy['default-src'], "'self'"); assert.equal(policy['connect-src'], "'self' data: blob:"); assert.equal(policy['script-src'], "'self' 'unsafe-inline' 'wasm-unsafe-eval'");
  for (const none of ['object-src', 'frame-src', 'base-uri', 'frame-ancestors']) assert.equal(policy[none], "'none'");
  // The PDF worker keeps its own, tighter policy. The last matching entry wins, so it must stay behind the general one.
  const entries = await config.headers(), worker = entries.findIndex(x => x.source.endsWith('/pdf.worker.min.mjs'));
  assert.ok(worker > entries.findIndex(x => x.source === '/:path*')); assert.match(entries[worker].headers.find(h => h.key === 'Content-Security-Policy').value, /^default-src 'none'; script-src 'self'/);
  assert.equal(value('X-Content-Type-Options'), 'nosniff'); assert.equal(value('Referrer-Policy'), 'no-referrer'); assert.match(value('Permissions-Policy'), /camera=\(\), microphone=\(\)/);
  assert.equal(value('Cross-Origin-Embedder-Policy'), 'require-corp'); assert.equal(value('Cross-Origin-Opener-Policy'), 'same-origin'); // the AI threads need both
});
