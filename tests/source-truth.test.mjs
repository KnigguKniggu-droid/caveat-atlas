import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers.mjs';

// Each sentence must carry the section it stands in. No test goes online.
const { GET } = await load('src/app/api/paper/route.ts');
const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });

const sec = (title, inner, type = '') => `<sec${type && ` sec-type="${type}"`}><title>${title}</title>${inner}</sec>`;
/** Answers like the open data on AWS and like Europe PMC, for one paper. */
function serve(body, { info = {}, record = {}, title = 'A study of sleep' } = {}) {
  const xml = `<article><front><article-meta><article-id pub-id-type="doi">10.1000/x</article-id><title-group><article-title>${title}</article-title></title-group><abstract><p>We studied sleep in adults.</p></abstract></article-meta></front><body>${body}</body></article>`;
  globalThis.fetch = async url => {
    const at = new URL(url);
    if (at.hostname === 'www.ebi.ac.uk') return Response.json({ resultList: { result: [{ doi: '10.1000/x', pmcid: 'PMC1', title: 'A study of sleep', pubYear: '2020', ...record }] } });
    if (at.search) return new Response('<Prefix>PMC1.1/</Prefix>');
    if (at.pathname.endsWith('.json')) return Response.json({ doi: '10.1000/x', is_retracted: false, ...info });
    return new Response(xml);
  };
}
const read = async (...args) => { serve(...args); return (await GET(new Request('http://localhost/api/paper?id=10.1000/x'))).json(); };
const typeOf = (paper, words) => paper.sections.find(s => s.sentences.some(x => x.text.includes(words)))?.type;

test('a box inside a paragraph keeps its headings, and what others found is not the study\u2019s own text', async () => {
  const box = `<boxed-text>${sec('Evidence before this study', '<p>Smith and colleagues gave 900 children melatonin.</p>')}${sec('Added value of this study', '<p>We add a trial in adults.</p>')}</boxed-text>`;
  const got = await read(`<p>${box}</p>${sec('Methods', '<p>We recruited 40 adults.</p>')}`);
  const home = got.sections.find(s => s.sentences.some(x => x.text.includes('900 children')));
  assert.equal(home.heading, 'Evidence before this study');
  assert.equal(home.type, 'intro');
  assert.equal(got.sections.flatMap(s => s.sentences).filter(x => x.text.includes('900 children')).length, 1);
  assert.equal(typeOf(got, 'We recruited 40'), 'methods');
});

test('a table inside such a box is read once', async () => {
  const got = await read(`<p><boxed-text><p>Key points.</p><table-wrap><label>Table 1</label><table><tr><td>Dose</td><td>5 mg</td></tr></table></table-wrap></boxed-text></p>`);
  assert.equal(got.sections.filter(s => s.kind === 'table').length, 1);
});

test('a note about supplementary material is not the methods', async () => {
  const got = await read(sec('Methods', '<p>We recruited 40 adults.</p>') + sec('Electronic supplementary material', '<p>The online version has more files.</p>', 'supplementary-material') + sec('Supplementary Information', '<p>Another file is online.</p>'));
  assert.equal(typeOf(got, 'online version'), 'other');
  assert.equal(typeOf(got, 'Another file'), 'other');
});

test('a part of the introduction, methods or discussion keeps the label of its parent', async () => {
  const got = await read(
    sec('Introduction', sec('Results of earlier trials', '<p>Jones found that 300 rats slept longer.</p>'))
    + sec('Materials and methods', sec('Introduction of the YOLO series', '<p>We used the YOLO network.</p>') + sec('Reporting summary', '<p>More is in the linked summary.</p>') + sec('The results of extraction', '<p>We dried the extract.</p>') + sec('Results', '<p>Sleep rose by 40 minutes.</p>'))
    + sec('Results', sec('Summary of findings', '<p>Adults slept longer.</p>') + sec('Literature review', '<p>We found 12 trials.</p>'))
    + sec('Discussion', sec('Comparison of methods', '<p>Lee used 700 patients.</p>') + sec('Conclusions', '<p>Melatonin helps adults.</p>')));
  assert.equal(typeOf(got, '300 rats'), 'intro');
  assert.equal(typeOf(got, 'YOLO network'), 'methods');
  assert.equal(typeOf(got, 'linked summary'), 'methods');
  assert.equal(typeOf(got, 'dried the extract'), 'methods');
  assert.equal(typeOf(got, '40 minutes'), 'results');
  assert.equal(typeOf(got, 'Adults slept'), 'results');
  assert.equal(typeOf(got, '12 trials'), 'results');
  assert.equal(typeOf(got, '700 patients'), 'discussion');
  assert.equal(typeOf(got, 'Melatonin helps'), 'conclusion');
});

test('a chapter on related work is about other studies', async () => {
  const got = await read(sec('2. Related Work', '<p>Kim tested 5000 images.</p>') + sec('Literature review and hypotheses', '<p>Others asked 800 students.</p>') + sec('Methods', sec('Literature review', '<p>We searched PubMed.</p>')));
  assert.equal(typeOf(got, '5000 images'), 'intro');
  assert.equal(typeOf(got, '800 students'), 'intro');
  assert.equal(typeOf(got, 'searched PubMed'), 'methods');
});
