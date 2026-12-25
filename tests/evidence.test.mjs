import test from 'node:test';
import assert from 'node:assert/strict';
import { load, row } from './helpers.mjs';

const { evidence } = await load('src/check/evidence.ts');
const claim = 'Running helps older mice', spot = { start: 19, end: 24, text: 'mice' };
const line = (id, title, rows, more = {}) => ({ id, title, journal: 'J', year: 2020, coverage: 'full-text', state: 'done', rows, ...more });

test('one row for each paper, with the mark and the exact quote', () => {
  const t = evidence(claim, [line('10.1000/abc', 'A', [row('population', spot, 'Forty\nrats ran.', 'different')]), line('PMC123', 'B', [row('population', spot, null, 'not-stated')], { retracted: true, coverage: 'abstract' })], ['population'], 'December 25, 2026');
  const [head, a, b, note] = t.text.split('\n');
  assert.equal(head, 'Paper\tJournal\tYear\tLink\tText read\tWho or what');
  assert.equal(a, 'A\tJ\t2020\thttps://doi.org/10.1000/abc\tfull text\tDifferent: “Forty rats ran.”');
  assert.equal(b, 'B (RETRACTED)\tJ\t2020\thttps://pmc.ncbi.nlm.nih.gov/articles/PMC123/\tabstract only\tNot confirmed');
  assert.match(note, /AI-assisted/);
});
test('a title can not become a formula, a tag or a new cell', () => {
  const t = evidence(claim, [line('x', '=HYPERLINK("http://a.b")\t<img src=x onerror=alert(1)>', [row('population', spot, 'Mice.', 'same')])], ['population'], 'today');
  assert.ok(t.text.split('\n')[1].startsWith(`'=HYPERLINK`)); assert.equal(t.text.split('\n')[1].split('\t').length, 6);
  assert.doesNotMatch(t.html, /<img/);
});
test('a paper that could not be read is left out', () => assert.equal(evidence(claim, [{ id: 'y', title: 'C', state: 'failed', error: 'no' }], ['population'], 'today').text.split('\n').length, 2));
