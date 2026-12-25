// arXiv, DOAJ and ERIC in the claim search. Run: node --test tests/more-search.test.mjs
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';
registerHooks({ resolve: (name, context, next) => next(name.startsWith('@/') ? new URL(`../src/${name.slice(2)}.ts`, import.meta.url).href : name, context) });
const { order, searchPapers, share } = await import('../src/check/find.ts');
let copy = 0; // every test gets its own copy, because the module remembers when it last asked
const fresh = () => import(`../src/check/more.ts?${copy++}`);
const { fromArxiv, fromDoaj, fromEric, moreQueries } = await fresh();

const atom = '<feed><entry><id>http://arxiv.org/abs/1502.03167v3</id><title>Handwriting &amp;\n memory in children</title><published>2015-02-11T01:44:18Z</published><summary>Handwriting raised memory\n in children.</summary></entry><entry><id>http://arxiv.org/api/errors</id><title>Error</title></entry></feed>';
const doaj = { results: [{ bibjson: { title: 'Handwriting and memory', abstract: 'Handwriting raised memory.', year: '2019', identifier: [{ type: 'eissn', id: '1' }, { type: 'doi', id: '10.2222/ABC' }] } }, { bibjson: { title: 'Handwriting without a DOI', identifier: [] } }] };
const eric = { response: { docs: [{ title: 'Handwriting, memory and pupils.', description: 'Handwriting raised memory.', url: 'http://dx.doi.org/10.3333/x', publicationdateyear: 2011 }, { title: 'A report on handwriting', description: 'Memory.', url: 'https://example.org/report' }] } };
const work = doi => ({ id: 'https://openalex.org/W1', doi: 'https://doi.org/' + doi, title: 'Handwriting and memory, ' + doi, publication_year: 2019, cited_by_count: 7, type: 'article', abstract_inverted_index: { Handwriting: [0], raised: [1], their: [2], memory: [3], clearly: [4] } });
const europe = { source: 'MED', pmid: '1', doi: '10.1/main', title: 'Handwriting and memory in the classroom', pubYear: '2020', abstractText: 'Handwriting raised memory.', citedByCount: 5 };
const claim = 'Handwriting improves memory';
const reply = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const slow = signal => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)));
const world = change => (url, init) => { const u = String(url); return Promise.resolve(change(u, init) ?? (u.includes('export.arxiv.org') ? reply(atom) : u.includes('doaj.org') ? reply(doaj) : u.includes('api.ies.ed.gov') ? reply(eric) : u.includes('/works/doi:') ? reply(work(decodeURIComponent(u.split('/works/doi:')[1].split('?')[0]))) : u.includes('openalex') ? reply('', 429) : reply({ resultList: { result: [europe] } }))); };
const using = async (change, work) => { const real = globalThis.fetch, seen = []; globalThis.fetch = (url, init) => { seen.push([String(url), init]); return world(change)(url, init); }; try { return await work(seen); } finally { globalThis.fetch = real; } };

test('each database is read, and a record without a DOI is left out', () => {
  assert.deepEqual(fromArxiv(atom).map(r => [r.title, r.doi, r.year, r.abstract]), [['Handwriting & memory in children', '10.48550/arxiv.1502.03167', '2015', 'Handwriting raised memory in children.']]);
  assert.deepEqual(fromDoaj(doaj).map(r => r.doi), ['10.2222/abc']); assert.deepEqual(fromEric(eric).map(r => [r.title, r.doi]), [['Handwriting, memory and pupils', '10.3333/x']]);
  assert.deepEqual([fromArxiv(''), fromDoaj({}), fromEric(null)], [[], [], []]);
});
test('the queries hold only words of the claim, so a sign cannot change them', () => {
  const q = moreQueries('Handwriting) OR (title:x improves "memory" && recall'); assert.doesNotMatch(q.doaj + q.arxiv, /title:x|&&|"memory"|\)\)\)\)/); assert.match(q.doaj, /title:Handwriting/); assert.match(q.arxiv, /ti:.*abs:/); assert.match(q.eric, /url:\*doi\.org\*/);
});
test('papers of all sources reach the list, each with a DOI and an abstract', async () => using(() => undefined, async () => {
  const { searchMore } = await fresh(), found = await searchPapers(claim, { more: searchMore });
  assert.deepEqual([found.sources.arxiv, found.sources.doaj, found.sources.eric], ['ok', 'ok', 'ok']);
  assert.deepEqual(new Set(found.candidates.flatMap(c => c.sources)), new Set(['Europe PMC', 'arXiv', 'DOAJ', 'ERIC'])); assert.ok(found.candidates.every(c => c.doi && c.sentence));
}));
test('the claim goes only to the fixed hosts, and no header holds personal data', async () => using(() => undefined, async seen => {
  const { searchMore } = await fresh(); await searchMore(claim).done;
  assert.deepEqual(new Set(seen.map(([u]) => new URL(u).hostname)), new Set(['export.arxiv.org', 'doaj.org', 'api.ies.ed.gov', 'api.openalex.org']));
  for (const [u, init] of seen) { assert.equal(new URL(u).protocol, 'https:'); assert.deepEqual(init.headers, { 'User-Agent': 'caveat-atlas/1.0' }); assert.equal(init.redirect, 'error'); assert.equal(init.credentials, 'omit'); }
}));
test('a paper that OpenAlex does not hold with an abstract is not shown', async () => using(u => (u.includes('/works/doi:') ? (u.includes('10.2222') ? reply({ ...work('10.2222/abc'), abstract_inverted_index: null }) : reply('', 404)) : undefined), async () => {
  const { searchMore } = await fresh(), more = searchMore(claim); await more.done; assert.deepEqual(more.papers, []); assert.equal(more.states.doaj, 'empty');
}));
test('the same work from two sources is one paper', async () => using(u => (u.includes('/works/doi:') ? reply(work('10.1/main')) : undefined), async () => {
  const { searchMore } = await fresh(), found = await searchPapers(claim, { more: searchMore }); assert.equal(found.candidates.length, 1); assert.ok(found.candidates[0].sources.length >= 2);
}));
test('a slow or broken source neither delays nor empties the list', async () => using((u, init) => (u.includes('doaj.org') ? slow(init.signal) : u.includes('api.ies') ? reply('', 500) : u.includes('export.arxiv') ? reply('<html>') : undefined), async () => {
  const { searchMore } = await fresh(), found = await searchPapers(claim, { more: searchMore, first: 100 });
  assert.equal(found.candidates.length, 1); assert.ok(found.ms < 1_000, String(found.ms)); assert.equal(found.sources.doaj, 'timeout'); assert.equal(found.sources.eric, 'failed'); assert.equal(found.sources.arxiv, 'empty'); assert.equal(found.cut, true); // so the short list is not kept
}));
test('arXiv gets at most one request in three seconds, and a source that refuses is left alone', async () => {
  await using(() => undefined, async seen => { const { searchMore } = await fresh(); await searchMore(claim).done; const again = searchMore(claim); await again.done; assert.equal(seen.filter(([u]) => u.includes('export.arxiv')).length, 1); assert.equal(again.states.arxiv, 'rate_limited'); });
  await using(u => (u.includes('doaj.org') ? reply('', 429) : undefined), async seen => { const { searchMore } = await fresh(); await searchMore(claim).done; await new Promise(r => setTimeout(r, 600)); await searchMore(claim).done; assert.equal(seen.filter(([u]) => u.includes('doaj.org')).length, 1); });
});
test('OpenAlex is asked for at most three papers of each source without a key, and for eight with one', async () => {
  const many = { results: Array.from({ length: 30 }, (_, i) => ({ bibjson: { title: 'Handwriting and memory ' + i, abstract: 'Handwriting raised memory.', identifier: [{ type: 'doi', id: '10.2222/' + i }] } })) };
  const count = key => using(u => (u.includes('doaj.org') ? reply(many) : undefined), async seen => { const { searchMore } = await fresh(); await searchMore(claim, key).done; return seen.filter(([u]) => u.includes('/works/doi:10.2222')).length; });
  assert.deepEqual([await count(''), await count('k')], [3, 8]);
});
test('a title that holds the whole claim beats a cited paper on half of it', () => {
  const paper = (title, abstract, citedBy) => ({ title, abstract, citedBy, year: '2015', journal: null, doi: '10.1/' + title.length, pmid: null, pmcid: null, licence: null, url: '', openFullText: false, retracted: false, sources: ['DOAJ'] });
  const good = paper('Stretching and injuries in men undertaking running training', 'Stretching did not change injuries in running.', 3), other = paper('Hamstring mechanics in running', 'Hamstring injuries in running and stretch of the hamstring in running.', 400);
  assert.equal(order('Stretching before running prevents injuries.', [other, good])[0].title, good.title); assert.equal(share('Stretching before running prevents injuries.', good), 1);
});
test('a slow Europe PMC is waited for, also when the smaller databases already answered', async () => using(u => (u.includes('ebi.ac.uk') ? new Promise(ok => setTimeout(() => ok(reply({ resultList: { result: [europe] } })), 400)) : undefined), async () => {
  const { searchMore } = await fresh(), found = await searchPapers(claim, { more: searchMore, soft: 100, first: 100 }); assert.equal(found.sources.europePmc, 'ok'); assert.ok(found.candidates.some(c => c.sources.includes('Europe PMC')));
}));
test('a smaller database that refuses or rests does not stop the list from being kept', async () => using(u => (u.includes('export.arxiv') ? reply('', 403) : undefined), async () => {
  const { searchMore } = await fresh(), found = await searchPapers(claim, { more: searchMore }); assert.equal(found.sources.arxiv, 'rate_limited'); assert.equal(found.cut, false);
}));
