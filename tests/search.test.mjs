// Paper search, with the databases replaced by fixed answers.
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';
registerHooks({ resolve: (name, context, next) => next(name.startsWith('@/') ? new URL(`../src/${name.slice(2)}.ts`, import.meta.url).href : name, context) });
const { closestSentence, europeQueries, fromEurope, fromOpenAlex, merge, searchPapers } = await import('../src/check/find.ts');
const { POST } = await import('../src/app/api/search/route.ts');

const europe = { id: '1', source: 'MED', pmid: '1', pmcid: 'PMC1', doi: '10.1/ABC', title: 'Handwriting and <i>memory</i> in children: a classroom trial of recall.', pubYear: '2020', journalInfo: { journal: { title: 'J Test' } }, isOpenAccess: 'Y', license: 'cc by', citedByCount: 5, abstractText: '<h4>Background</h4>Typing is common in schools today. <h4>Results</h4>Children who used handwriting showed better memory than children who typed (p &lt; 0.05).', pubTypeList: { pubType: ['Journal Article'] } };
const openalex = { id: 'https://openalex.org/W1', doi: 'https://doi.org/10.1/abc', title: 'Handwriting and memory in children: a classroom trial of recall', publication_year: 2020, is_retracted: true, cited_by_count: 9, ids: {}, open_access: { is_oa: true }, abstract_inverted_index: { Handwriting: [0], helped: [1], memory: [2] } };
const answer = body => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
const ask = (claim, type = 'application/json') => POST(new Request('http://x/api/search', { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify({ claim }) }));
const using = async (fake, run) => { const real = globalThis.fetch; globalThis.fetch = async url => fake(String(url)); try { return await run(); } finally { globalThis.fetch = real; } };

test('the same paper from two databases becomes one, and a retraction flag from either one stays', () => {
  const [one, ...rest] = merge([fromEurope(europe), fromOpenAlex(openalex)]);
  assert.equal(rest.length, 0); assert.equal(one.retracted, true); assert.equal(one.citedBy, 9); assert.deepEqual(one.sources, ['Europe PMC', 'OpenAlex']); assert.equal(one.openFullText, true);
});
test('the shown sentence is word for word from the abstract', () => {
  const { abstract } = fromEurope(europe), sentence = closestSentence('Handwriting helps children remember: better memory', abstract);
  assert.equal(sentence, 'Children who used handwriting showed better memory than children who typed (p < 0.05).'); assert.ok(abstract.includes(sentence));
});
test('OpenAlex records are read as they are really written', () => {
  const r = fromOpenAlex({ ...openalex, ids: { pmid: 'https://pubmed.ncbi.nlm.nih.gov/123', pmcid: 'https://www.ncbi.nlm.nih.gov/pmc/articles/7025157' }, best_oa_location: { license: 'cc-by-nc-nd' } });
  assert.equal(r.pmcid, 'PMC7025157'); assert.equal(r.pmid, '123'); assert.equal(r.licence, 'CC BY-NC-ND'); assert.equal(r.openFullText, true); assert.equal(r.abstract, 'Handwriting helped memory');
  assert.equal(fromOpenAlex({ ...openalex, best_oa_location: { license: 'other-oa' } }).licence, null);
});
test('a retraction notice in Europe PMC marks the paper', () => {
  assert.equal(fromEurope({ ...europe, pubTypeList: { pubType: ['Retracted Publication'] } }).retracted, true);
  assert.equal(fromEurope({ ...europe, commentCorrectionList: { commentCorrection: [{ type: 'Retraction in' }] } }).retracted, true);
  assert.equal(fromEurope({ ...europe, title: 'RETRACTED: Handwriting and memory' }).retracted, true);
  assert.equal(fromEurope(europe).retracted, false);
});
test('retraction and correction notices are not offered as studies', () => {
  for (const title of ['Retraction--Handwriting and memory', 'Correction to: Handwriting and memory', 'Erratum: Handwriting']) { assert.equal(fromEurope({ ...europe, title }), null, title); assert.equal(fromOpenAlex({ ...openalex, title }), null, title); }
  assert.ok(fromEurope({ ...europe, title: 'Correction of refractive error in children' }));
});
test('queries stay few and short', () => {
  for (const claim of ['Handwriting helps children remember more than typing', 'BRCA1 mutation', 'x'.repeat(300) + ' memory', Array.from({ length: 60 }, (_, i) => 'longword' + String.fromCharCode(97 + i % 26) + 'abcdef').join(' ')]) { const q = europeQueries(claim); assert.ok(q.length >= 1 && q.length <= 5); assert.ok(q.every(x => x.length < 4000)); }
});
test('OpenAlex out of free searches: the Europe PMC list still comes back, marked partial', () => using(url => (url.includes('openalex') ? new Response('{}', { status: 429 }) : answer({ resultList: { result: [europe] } })), async () => {
  const body = await (await ask('Handwriting helps children remember')).json();
  assert.equal(body.ok, true); assert.equal(body.partial, true); assert.equal(body.sources.openAlex, 'rate_limited'); assert.equal(body.candidates.length, 1); assert.match(body.note, /candidates/); assert.ok(!('abstract' in body.candidates[0]));
}));
test('both databases down is an error, not an empty list', () => using(() => { throw new TypeError('network'); }, async () => { const r = await ask('Coffee prevents dementia in mice'); assert.equal(r.status, 503); assert.equal((await r.json()).retryable, true); }));
test('no match is an empty list, not an error', () => using(url => answer(url.includes('openalex') ? { results: [] } : { resultList: { result: [] } }), async () => { const body = await (await ask('Zebrafish enjoy opera music')).json(); assert.equal(body.ok, true); assert.deepEqual(body.candidates, []); assert.equal(body.partial, false); }));
test('never more than eight', () => using(url => answer(url.includes('openalex') ? { results: [] } : { resultList: { result: Array.from({ length: 30 }, (_, i) => ({ ...europe, doi: '10.1/' + i, pmid: String(i), pmcid: null, title: `Handwriting paper number ${i}` })) } }), async () => assert.equal((await (await ask('Handwriting improves spelling of pupils')).json()).candidates.length, 8)));
test('bad input is refused', async () => {
  assert.equal((await ask('Handwriting helps children', 'text/plain')).status, 415); assert.equal((await ask('')).status, 400); assert.equal((await ask('the of and')).status, 400); assert.equal((await ask('word '.repeat(300))).status, 413);
  assert.equal((await POST(new Request('http://x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' }))).status, 400);
});
test('a slow database does not hold back the list, and a list that was cut short is not kept', async () => {
  const slow = (_, { signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason))), real = globalThis.fetch;
  globalThis.fetch = (url, init) => (String(url).includes('openalex') ? slow(url, init) : Promise.resolve(answer({ resultList: { result: [europe] } })));
  try { const found = await searchPapers('Handwriting helps children remember', { ms: 1500, soft: 50 }); assert.equal(found.candidates.length, 1); assert.equal(found.sources.openAlex, 'timeout'); assert.equal(found.partial, true); assert.ok(found.ms < 1000, String(found.ms)); } finally { globalThis.fetch = real; }
  let calls = 0; // one of the Europe PMC queries fails: the next visitor asks again
  await using(url => { calls++; return url.includes('openalex') ? answer({ results: [] }) : calls === 2 ? new Response('', { status: 500 }) : answer({ resultList: { result: [europe] } }); }, async () => { const claim = 'Handwriting helps pupils remember spelling'; assert.equal((await (await ask(claim)).json()).candidates.length, 1); const before = calls; await ask(claim); assert.ok(calls > before); });
});
