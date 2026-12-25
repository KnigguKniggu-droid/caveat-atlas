import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers.mjs';

// The journals of Copernicus give the whole paper as XML. The DOI alone names the address. No test goes online.
const { GET } = await load('src/app/api/paper/route.ts');
const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });
const DOI = '10.5194/gmd-10-4477-2017', LICENCE = '<permissions><license><license-p><ext-link href="https://creativecommons.org/licenses/by/3.0/">CC</ext-link></license-p></license></permissions>';
const sup = '<inline-formula><mml:math><mml:mrow><mml:mn>2</mml:mn><mml:mo>\u00d7</mml:mo><mml:msup><mml:mn>10</mml:mn><mml:mn>5</mml:mn></mml:msup></mml:mrow></mml:math></inline-formula>';
const xml = ({ doi = DOI, licence = LICENCE } = {}) => `<article><front><article-meta><article-id pub-id-type="doi">${doi}</article-id><title-group><article-title>Rain</article-title></title-group>${licence}<abstract><p>We model rain.</p></abstract></article-meta></front><body>
<sec><title>Methods</title><p>We ran ${sup} cells. The flux is <disp-formula><mml:math><mml:mi>F</mml:mi><mml:mo>=</mml:mo><mml:mn>77</mml:mn></mml:math></disp-formula> where F is small.</p></sec><sec><title>Summary and conclusions</title><p>Rain fell.</p></sec></body><back><ref-list><ref>Old paper 1999.</ref></ref-list></back></article>`;
let asked;
async function read(body, { status = 200, id = DOI } = {}) {
  asked = [];
  globalThis.fetch = async url => {
    const at = new URL(url); asked.push(at.href);
    if (at.hostname.endsWith('copernicus.org')) return new Response(body, { status });
    if (at.hostname === 'api.openalex.org') return Response.json({ doi: `https://doi.org/${id}`, title: 'Rain', abstract_inverted_index: { Short: [0] }, locations: [] });
    return Response.json({ resultList: { result: [] } });
  };
  return (await GET(new Request(`http://localhost/api/paper?id=${encodeURIComponent(id)}`))).json();
}

test('the whole paper is read, with readable numbers and no formula inside a sentence', async () => {
  const got = await read(xml()), all = got.sections.flatMap(s => s.sentences.map(x => [s.type, x.text]));
  assert.equal(got.coverage, 'full_text'); assert.equal(got.paper.license, 'CC BY 3.0');
  assert.ok(asked.includes('https://gmd.copernicus.org/articles/10/4477/2017/gmd-10-4477-2017.xml'));
  assert.deepEqual(all, [['abstract', 'We model rain.'], ['methods', 'We ran 2 \u00d7 10\u2075 cells.'], ['methods', 'The flux is'], ['methods', 'where F is small.'], ['conclusion', 'Rain fell.']]);
});

test('no open licence, another paper or no file: only the abstract', async () => {
  for (const [body, extra] of [[xml({ licence: '' })], [xml({ doi: '10.5194/gmd-1-1-2008' })], ['<article><front/><body/></article>'], ['<html>no</html>'], ['', { status: 404 }], ['', { status: 500 }]]) assert.equal((await read(body, extra)).coverage, 'abstract_only');
});

test('a DOI cannot name another host', async () => {
  for (const id of ['10.5194/evil.example-1-2-2020', '10.5194/www-1-2-2020', '10.5194/gmd-10-4477-2017/../../x', '10.5194/isprs-archives-xlvi-4-171-2022']) { await read(xml(), { id }); assert.equal(asked.filter(x => x.includes('copernicus')).length, 0, id); }
});

test('a full text is kept for a day, also when OpenAlex failed on the way', async () => {
  globalThis.fetch = async url => { const at = new URL(url).hostname; return at.endsWith('copernicus.org') ? new Response(xml()) : at === 'www.ebi.ac.uk' ? Response.json({ resultList: { result: [{ doi: DOI, title: 'Rain', abstractText: 'We model rain.' }] } }) : new Response('', { status: 429 }); };
  const answer = await GET(new Request(`http://localhost/api/paper?id=${DOI}`)), got = await answer.json();
  assert.equal(got.coverage, 'full_text'); assert.equal(got.retryable, false); assert.match(answer.headers.get('cache-control'), /s-maxage=86400/);
});
