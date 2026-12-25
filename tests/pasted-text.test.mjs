import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers.mjs';

const { isPasted, pastedPaper } = await load('src/check/pasted.ts');
const text = 'We gave 36 university students a pen. They wrote each word twice.\nThen they typed the words.\n\nThe mean time was 2.5 s. Was it faster? Yes!';
const all = p => p.sections.flatMap(s => s.sentences);

test('text splits into paragraphs and sentences, and no word is lost', () => {
  const p = pastedPaper(text);
  assert.deepEqual(p.sections.map(s => s.sentences.map(x => x.text)), [
    ['We gave 36 university students a pen.', 'They wrote each word twice.', 'Then they typed the words.'],
    ['The mean time was 2.5 s.', 'Was it faster?', 'Yes!'],
  ]);
  assert.equal(p.coverage, 'pasted');
  assert.equal(p.truncated, false);
});

test('every sentence has its own ID', () => { const ids = all(pastedPaper(text)).map(s => s.id); assert.equal(new Set(ids).size, ids.length); });
test('Windows line ends give the same sentences', () => assert.deepEqual(pastedPaper(text.replace(/\n/g, '\r\n')).sections, pastedPaper(text).sections));
test('blank text gives no sentences', () => { for (const value of ['', '  \n\n \n']) assert.deepEqual(pastedPaper(value).sections, []); });

test('very long text is cut at 200,000 characters, and the paper says so', () => {
  const p = pastedPaper('They wrote each word twice. '.repeat(10_000));
  assert.equal(p.truncated, true);
  assert.ok(all(p).reduce((n, s) => n + s.text.length + 1, 0) <= 200_001);
});

test('a short note is not taken for a paper', () => {
  assert.equal(isPasted('We gave students a pen.'), false);
  assert.equal(isPasted(text), true);
});
