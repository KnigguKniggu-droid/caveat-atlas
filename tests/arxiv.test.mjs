import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers.mjs';

// A paper on arXiv is read in full only when its own licence is open. No test goes online.
const { GET } = await load('src/app/api/paper/route.ts');
const { arxivId, readArxiv, formula } = await load('src/app/api/paper/arxiv.ts');
const { loadPaper, mayShow } = await load('src/check/load.ts');
const { findId } = await load('src/check/pasted.ts');
const real = globalThis.fetch, clock = Date.now;
let later = 0, asked = [];
beforeEach(() => { later += 3_600_000; Date.now = () => clock() + later; asked = []; }); // arXiv gets one request in 15 seconds, so each test starts an hour later
afterEach(() => { globalThis.fetch = real; Date.now = clock; });

const math = (inner, tex) => `<math class="ltx_Math" alttext="${tex}" display="inline"><semantics><mrow>${inner}</mrow><annotation encoding="application/x-tex">${tex}</annotation></semantics></math>`;
const p = text => `<div class="ltx_para"><p class="ltx_p">${text}</p></div>`;
const sec = (n, title, inner, kind = 'section') => `<section class="ltx_${kind}"><h2 class="ltx_title ltx_title_${kind}"><span class="ltx_tag ltx_tag_${kind}">${n} </span>${title}</h2>${inner}</section>`;
const filler = Array.from({ length: 30 }, (_, i) => p(`We repeated the whole training run with seed number ${i + 1} and saw no change.`)).join('');
const BODY = sec(1, 'Introduction', p('Large models are slow <cite class="ltx_cite">[<a href="#bib.bib1" class="ltx_ref">4</a>]</cite>.') + sec('1.1', 'Main results', p('Others saw a gain of 9%.'), 'subsection'))
  + sec(2, 'Our Approach', p(`We use a rate of ${math('<mn>3</mn><mo>×</mo><msup><mn>10</mn><mrow><mo>−</mo><mn>4</mn></mrow></msup>', '3\\times 10^{-4}')} and ${math('<mi>k</mi><mo>=</mo><mn>8</mn>', 'k=8')} heads<span class="ltx_note ltx_role_footnote"><sup class="ltx_note_mark">1</sup><span class="ltx_note_content">A hidden footnote with 77 words.</span></span>. The loss is`
    ) + '<table class="ltx_equation ltx_eqn_table"><tr><td><math display="block"><mi>L</mi><mo>=</mo><mn>99</mn></math></td></tr></table>' + p(', where L is small.'))
  + sec(3, 'Experiments', sec('3.1', 'Datasets', p('We train on 10,000 clips.'), 'subsection') + '<figure class="ltx_table"><figcaption class="ltx_caption">Table 1: A caption that is no sentence.</figcaption><table class="ltx_tabular"><tr><td>Cell 55</td></tr></table></figure>' + sec('3.2', 'Accuracy', p('Accuracy rose by 12%.') + filler, 'subsection'))
  + sec(4, 'Summary', p('Our model is faster.')) + sec('', 'Acknowledgments', p('We thank grant 123.')) + '<section class="ltx_bibliography"><h2 class="ltx_title">References</h2><ul><li class="ltx_bibitem">A. Smith. A cited title. 2019.</li></ul></section>';
const page = ({ licence = 'CC BY 4.0', id = '2401.00001', title = 'Faster models for sound', body = BODY } = {}) => `<!DOCTYPE html><html><head><title>x</title><script>document.write('<p>Script text 1.</p>')</script></head><body><nav class="ltx_TOC">Contents</nav>
<div id="infobox"><a id="license-tr" href="#">License: ${licence}</a><div id="watermark-tr">arXiv:${id}v2 [cs.SD] 03 Jan 2024</div></div><article class="ltx_document"><p class="ltx_p">left over</p><h1 class="ltx_title ltx_title_document">${title}</h1>
<div class="ltx_authors">Ann Bee, a@b.org</div><img src=x onerror="alert('<p>5</p>')"><div class="ltx_abstract"><h6 class="ltx_title">Abstract</h6><p class="ltx_p">We make models faster.</p></div>${p('Ann Bee\u00b9, Cy Dee\u00b2')}${p('\u00b9 School of Sound, Some University, UK')}${p('Index Terms: sound, speed.')}${body}<script>var a = "<p class='ltx_p'>Script text 2.</p>";</script></article></body></html>`;
/** OpenAlex knows the paper and its copy on arXiv; Europe PMC does not. */
function serve(html, { status = 200, headers = { 'content-type': 'text/html; charset=utf-8' }, locations = [{ landing_page_url: 'http://arxiv.org/abs/2401.00001' }], title = 'Faster models for sound', doi = '10.1000/x' } = {}) {
  globalThis.fetch = async (url, init) => {
    const at = new URL(url); asked.push({ at, init });
    if (at.hostname === 'arxiv.org') return new Response(status === 200 ? html : 'no', { status, headers });
    if (at.hostname === 'api.openalex.org') return Response.json({ doi: `https://doi.org/${doi}`, title, publication_year: 2024, is_retracted: false, abstract_inverted_index: { Short: [0], 'abstract.': [1] }, open_access: {}, locations });
    return Response.json({ resultList: { result: [] } });
  };
}
const read = async (id = '10.1000/x') => { const response = await GET(new Request(`http://localhost/api/paper?id=${encodeURIComponent(id)}`)); return { cache: response.headers.get('cache-control'), ...(await response.json()) }; };
const texts = paper => paper.sections.flatMap(s => s.sentences.map(x => x.text));
const home = (paper, words) => paper.sections.find(s => s.sentences.some(x => x.text.includes(words)));

test('an open licence gives the full text, with chapters, and says that the arXiv version was read', async () => {
  serve(page()); const got = await read();
  assert.equal(got.coverage, 'full_text'); assert.equal(got.paper.license, 'CC BY 4.0'); assert.equal(got.source.name, 'arXiv version (arXiv:2401.00001v2)');
  assert.match(got.paper.arxiv.note, /arXiv version .* journal version may differ/);
  for (const [words, type, heading] of [['make models faster', 'abstract', 'Abstract'], ['Large models', 'intro', 'Introduction'], ['gain of 9%', 'intro', 'Introduction > Main results'], ['a rate of', 'methods', 'Our Approach'], ['10,000 clips', 'methods', 'Experiments > Datasets'], ['rose by 12%', 'results', 'Experiments > Accuracy'], ['is faster', 'conclusion', 'Summary']])
    assert.deepEqual([home(got, words)?.type, home(got, words)?.heading], [type, heading], words);
});

test('numbers and short formulas stay readable; everything around the text stays out', async () => {
  serve(page()); const all = texts(await read()), whole = all.join('\n');
  assert.ok(all.includes('We use a rate of 3 \u00d7 10\u207b\u2074 and k = 8 heads.'), whole.slice(0, 600));
  assert.ok(all.includes('The loss is')); assert.ok(all.includes('where L is small.'));
  assert.doesNotMatch(whole, /Script|left over|Ann Bee|Some University|Index Terms|footnote|99|caption|Cell 55|grant 123|cited title|Contents|times|alert/);
});

for (const licence of ['arXiv.org perpetual non-exclusive license', 'Assumed arXiv.org perpetual non-exclusive license', 'All rights reserved', 'CC BY 4.0 for the figures only', ''])
  test(`the licence ${JSON.stringify(licence)} keeps the text closed`, async () => {
    serve(page({ licence })); const got = await read();
    assert.equal(got.coverage, 'abstract_only'); assert.deepEqual(texts(got), ['Short abstract.']);
    assert.match(got.message, /open on arXiv, but its licence does not let us copy .* Paste its text/); assert.equal(got.paper.license, null);
    assert.doesNotMatch(JSON.stringify(got), /Large models|10,000 clips/);
  });

test('the page is told which copy was read, and a no-derivatives licence shows only the sentences used', async () => {
  const ask = async licence => { serve(page({ licence })); const answer = await GET(new Request('http://localhost/api/paper?id=10.1000/x')); globalThis.fetch = async () => answer; return loadPaper('10.1000/x'); };
  const open = await ask('CC BY-SA 4.0'); assert.equal(mayShow(open), true); assert.match(open.note.text, /arXiv version/); assert.equal(open.note.url, 'https://arxiv.org/abs/2401.00001');
  later += 3_600_000; assert.equal(mayShow(await ask('CC BY-NC-ND 4.0')), false);
  later += 3_600_000; const closed = await ask('arXiv.org perpetual non-exclusive license'); assert.equal(closed.coverage, 'abstract'); assert.match(closed.note.text, /licence/);
});

test('only the fixed address is asked, once, and a redirect is refused', async () => {
  serve('', { status: 302, headers: { location: 'https://evil.example/' } }); const got = await read();
  const sent = asked.filter(x => x.at.hostname.includes('arxiv'));
  assert.deepEqual(sent.map(x => x.at.href), ['https://arxiv.org/html/2401.00001']); assert.equal(sent[0].init.redirect, 'manual');
  assert.ok(asked.every(x => !x.at.hostname.includes('evil'))); assert.equal(got.coverage, 'abstract_only'); assert.match(got.cache, /s-maxage=600$/);
});

test('arXiv gets one request in 15 seconds, and none for ten minutes after it refuses', async () => {
  const count = () => asked.filter(x => x.at.hostname === 'arxiv.org').length;
  serve(page()); await read(); const second = await read(); assert.equal(count(), 1); assert.equal(second.coverage, 'abstract_only'); assert.equal(second.retryable, true); assert.match(second.message, /could not read it just now/);
  later += 16_000; assert.equal((await read()).coverage, 'full_text');
  later += 16_000; serve('', { status: 429 }); await read(); later += 60_000; serve(page()); await read(); assert.equal(count(), 3);
  later += 600_000; assert.equal((await read()).coverage, 'full_text');
});

test('another paper, another title or a page without the paper is not used', async () => {
  for (const [html, extra] of [[page({ id: '2401.00002' })], [page({ title: 'Seaweed farming along northern coasts' })], ['<html><body><h1>Sign in</h1></body></html>'], [page({ body: p('Too short.') })]]) {
    later += 3_600_000; serve(html, extra); const got = await read(); assert.equal(got.coverage, 'abstract_only'); assert.deepEqual(texts(got), ['Short abstract.']);
  }
  later += 3_600_000; asked = []; serve(page(), { locations: [{ landing_page_url: 'https://example.org/arxiv.org/abs/2401.00001' }, { landing_page_url: 'https://arxiv.org.evil.example/abs/2401.00001' }] });
  await read(); assert.equal(asked.filter(x => /arxiv/.test(x.at.hostname)).length, 0);
});

test('OpenAlex names the copy on arXiv, so an answer without OpenAlex is kept for ten minutes only', async () => {
  globalThis.fetch = async url => new URL(url).hostname === 'www.ebi.ac.uk' ? Response.json({ resultList: { result: [{ doi: '10.1000/x', title: 'A', abstractText: 'We ran.' }] } }) : new Response('', { status: 429 });
  const got = await read(); assert.equal(got.coverage, 'abstract_only'); assert.match(got.cache, /s-maxage=600$/); assert.equal(got.retryable, true); assert.match(got.message, /did not answer/);
});

test('no HTML version: the reader learns that the paper is open on arXiv, and the answer is kept', async () => {
  serve('', { status: 404 }); const got = await read();
  assert.equal(got.coverage, 'abstract_only'); assert.match(got.message, /open on arXiv/); assert.match(got.cache, /s-maxage=86400/);
});

test('arXiv numbers are read from links and DOIs, and nothing else passes', () => {
  assert.equal(arxivId('10.48550/arXiv.2310.06825v2'), '2310.06825'); assert.equal(arxivId('http://arxiv.org/abs/hep-th/0605178'), 'hep-th/0605178'); assert.equal(arxivId('https://doi.org/10.48550/arxiv.math.AG/0601001'), 'math/0601001');
  for (const bad of ['10.1000/arxiv.2310.06825', 'https://arxiv.org/abs/../user', 'https://arxiv.org/abs/2310.06825/../../user', 'http://evil.example/arxiv.org/abs/2310.06825', null, 5]) assert.equal(arxivId(bad), null);
  assert.equal(findId('https://arxiv.org/abs/hep-th/0605178v2'), '10.48550/arXiv.hep-th/0605178'); assert.equal(findId('https://arxiv.org/pdf/2310.06825'), '10.48550/arXiv.2310.06825');
});

test('broken or hostile HTML ends quickly', () => {
  const start = performance.now();
  for (const junk of ['<div '.repeat(200_000), '<a href="'.repeat(200_000), '<!--'.repeat(200_000), '<script>'.repeat(100_000), '</p>'.repeat(200_000), '&#x'.repeat(200_000)]) assert.equal(readArxiv(junk, '2401.00001'), null);
  assert.throws(() => readArxiv('<b>'.repeat(100_000), '2401.00001'), /too_deep/);
  assert.ok(performance.now() - start < 5_000);
});

/** arXiv answers 404 in three cases, and its page says which one. */
const gone = (words, record) => { globalThis.fetch = async url => { const at = new URL(url); asked.push({ at }); return at.hostname === 'arxiv.org' ? new Response(`<html><title>x</title><h1>${words}</h1></html>`, { status: 404 }) : at.hostname === 'api.openalex.org' ? record ? Response.json(record) : new Response('', { status: 404 }) : Response.json({ resultList: { result: [] } }); }; };
const RECORD = { doi: 'https://doi.org/10.1000/journal.7', title: 'Faster models for sound', is_retracted: false, abstract_inverted_index: { Short: [0], 'abstract.': [1] }, open_access: {}, locations: [{ landing_page_url: 'https://doi.org/10.1000/journal.7' }, { landing_page_url: 'http://arxiv.org/abs/2401.00001' }] };

test('a paper that its authors withdrew from arXiv is not called open, and not "no retraction notice"', async () => {
  gone('This version of 2401.00001 has been withdrawn and is unavailable', { ...RECORD, doi: 'https://doi.org/10.48550/arxiv.2401.00001' }); const got = await read('10.48550/arXiv.2401.00001');
  assert.equal(got.coverage, 'abstract_only'); assert.equal(got.paper.isRetracted, null); assert.match(got.message, /authors withdrew this paper/); assert.doesNotMatch(got.message, /is open on arXiv/); assert.match(got.cache, /s-maxage=86400/);
});

test('a preprint that OpenAlex keeps under its journal version is found, but only when the record lists the same arXiv number', async () => {
  gone("No HTML for '2401.00001'", RECORD); const got = await read('10.48550/arXiv.2401.00001v2');
  assert.equal(got.coverage, 'abstract_only'); assert.deepEqual(texts(got), ['Short abstract.']); assert.match(got.message, /open on arXiv/);
  assert.ok(asked.some(x => x.at.href.includes(encodeURIComponent('10.48550/arxiv.2401.00001') + '?')));
  later += 3_600_000; gone("No HTML for '2401.00001'", { ...RECORD, locations: [{ landing_page_url: 'http://arxiv.org/abs/2401.00002' }] }); assert.equal((await read('10.48550/arXiv.2401.00001')).ok, false);
  later += 3_600_000; const pageOf = page(); gone('', RECORD); const other = globalThis.fetch; globalThis.fetch = async url => new URL(url).hostname === 'arxiv.org' ? new Response(pageOf, { headers: { 'content-type': 'text/html' } }) : other(url);
  const full = await read('10.48550/arXiv.2401.00001'); assert.equal(full.coverage, 'full_text'); assert.match(full.paper.arxiv.note, /journal version may differ/);
});

test('"no such paper" is said only when arXiv says so', async () => {
  gone("No document for '2401.99999'"); const none = await read('10.48550/arXiv.2401.99999'); assert.equal(none.ok, false); assert.match(none.message, /No paper with this ID/);
  later += 3_600_000; gone("No HTML for '2401.00001'"); const there = await read('10.48550/arXiv.2401.00001'); assert.equal(there.ok, false); assert.match(there.message, /open on arXiv/);
  later += 3_600_000; const quiet = globalThis.fetch; globalThis.fetch = async url => new URL(url).hostname === 'arxiv.org' ? new Response('', { status: 500 }) : quiet(url);
  for (const _ of ['refused', 'busy']) { const down = await read('10.48550/arXiv.2401.00001'); assert.equal(down.code, 'sources_unavailable'); assert.equal(down.retryable, true); }
});

test('two numbers side by side stay two numbers, and deep formulas end quickly', () => {
  const m = inner => formula(`<math>${inner}</math>`), half = '<mfrac><mn>1</mn><mn>2</mn></mfrac>', big = '<msup><mn>10</mn><mn>5</mn></msup>';
  assert.equal(m(`<mn>3</mn>${half}`), '3 1/2'); assert.equal(m(`${half}<mn>0</mn>`), '1/2 0'); assert.equal(m(`<mn>2</mn><mo>\u2062</mo>${big}`), '2 10\u2075'); assert.equal(m('<mn>0.0</mn><mn>5</mn>'), '0.05'); assert.equal(m(`<mn>2</mn><mo>\u00d7</mo>${big}`), '2 \u00d7 10\u2075');
  const start = performance.now(), deep = 100;
  for (const [open, inside, close] of [['<msubsup><mi>x</mi><mn>1</mn>', '<mi>y</mi>', '</msubsup>'], ['<msub>', '<mi>x</mi>', '<mn>1</mn></msub>'], ['<mover><mi>x</mi>', '<mo>a</mo>', '</mover>'], ['<mrow><mo>,</mo>', '<mi>x</mi>', '</mrow>']]) assert.ok(m(open.repeat(deep) + inside + close.repeat(deep)).length > 0);
  assert.ok(performance.now() - start < 2_000);
});

test('an old arXiv link with a subject class gives the DOI that exists', () => assert.equal(findId('https://arxiv.org/abs/math.DG/0211159v1'), '10.48550/arXiv.math/0211159'));
