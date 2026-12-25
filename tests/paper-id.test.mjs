import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers.mjs';

const { isId, isPasted } = await load('src/check/pasted.ts');
const { GET } = await load('src/app/api/paper/route.ts');
const real = globalThis.fetch;
let asked = [];
// Every database answers "not found". No test goes online.
beforeEach(() => { asked = []; globalThis.fetch = async url => { asked.push(new URL(url)); return new Response('{}', { status: 404 }); }; });
afterEach(() => { globalThis.fetch = real; });
const get = query => GET(new Request(`http://localhost/api/paper${query}`));
const byId = id => get(`?id=${encodeURIComponent(id)}`);

const DOI = '10.3389/fpsyg.2023.1219945';
for (const id of [DOI, `doi:${DOI}`, `https://doi.org/${DOI}`, `http://dx.doi.org/${DOI}`, ` ${DOI} `, `https://doi.org/${DOI}.`, 'PMC10853352', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10853352/'])
  test(`the page and the server both accept ${JSON.stringify(id)}`, async () => {
    assert.equal(isId(id), true);
    assert.equal(isPasted(id), false);
    assert.notEqual((await byId(id)).status, 400);
    assert.ok(asked.length > 0, 'no database was asked');
    assert.ok(asked.some(u => decodeURIComponent(u.href).includes(/PMC/.test(id) ? 'PMC10853352' : DOI)), asked.join('\n'));
  });

for (const id of ['', 'handwriting', '10.12/x', 'PMC', 'PMC0', 'https://example.com/paper', 'http://localhost:3000/', `10.1000/${'a'.repeat(400)}`, '10.1000/a b', '%E0%A4%A'])
  test(`the server refuses ${JSON.stringify(id.slice(0, 40))} and asks nobody`, async () => {
    assert.equal((await byId(id)).status, 400);
    assert.deepEqual(asked, []);
  });

test('an extra or repeated parameter is refused', async () => {
  for (const query of ['', `?id=${DOI}&x=1`, `?id=${DOI}&id=${DOI}`]) assert.equal((await get(query)).status, 400);
  assert.deepEqual(asked, []);
});

test('a sentence is not an ID', () => { for (const value of ['Handwriting helps children remember', 'We gave 36 students a pen.']) assert.equal(isId(value), false); });

test('an abstract keeps "< 5 h" and "p < 0.001", and loses only its tags', async () => {
  const abstractText = '<h4>Results</h4>Those sleeping < 5 h (OR = 4.50) or 5 to 6 h (OR = 4.24) were at greater risk than those sleeping > 7 h per night (<i>P</i><0.05). CO<sub>2</sub> rose (p<.001) in <span class="x">both</span> groups.';
  globalThis.fetch = async url => /europepmc/.test(String(url)) ? Response.json({ resultList: { result: [{ doi: '10.1000/x', title: 'Sleep of <i>Mus</i> under < 5 h and > 7 h', abstractText }] } }) : new Response('{}', { status: 404 });
  const body = await (await byId('10.1000/x')).json();
  assert.equal(body.paper.title, 'Sleep of Mus under < 5 h and > 7 h');
  assert.equal(body.sections.flatMap(s => s.sentences).map(s => s.text).join(' '), 'Those sleeping < 5 h (OR = 4.50) or 5 to 6 h (OR = 4.24) were at greater risk than those sleeping > 7 h per night (P<0.05). CO2 rose (p<.001) in both groups.');
});
