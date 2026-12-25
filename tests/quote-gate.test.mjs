import test from 'node:test';
import assert from 'node:assert/strict';
import { load, paper, result, row, span } from './helpers.mjs';

const { verify } = await load('src/check/verify.ts');
const text = 'We recorded EEG in 36 university students at 21 \u00b0C.', claim = 'Handwriting helps children remember.';
const child = span(claim, 'children');
const one = (r, p = paper([text, 'No mice were used.'])) => verify(result(r), claim, p).rows[0];

test('a quote that is in the sentence is kept', () => {
  assert.deepEqual(one(row('population', child, '36 university students')).paper, { quote: '36 university students', sentenceId: 's0', section: 'Methods' });
});

for (const [name, quote, id] of [
  ['one changed digit', '35 university students'], ['one changed letter', '36 University students'], ['an added space', '36  university students'],
  ['words left out', 'EEG in university students'], ['words the paper never uses', 'primary school children'],
  ['the wrong sentence', '36 university students', 's1'], ['a sentence that does not exist', '36 university students', 's99'],
]) test(`a quote with ${name} is dropped, and the row no longer says Same or Different`, () => {
  for (const status of ['same', 'different']) {
    const out = one(row('population', child, quote, status, id));
    assert.equal(out.paper, null);
    assert.equal(out.status, 'not-stated');
  }
});

test('Same and Different both need a quote', () => {
  for (const status of ['same', 'different']) assert.equal(one(row('population', child, null, status)).status, 'not-stated');
});

test('words that are not in the claim are never shown as the claim', () => {
  const out = one(row('population', { text: 'teenagers', start: 0, end: 9 }, '36 university students'));
  assert.equal(out.claim, null);
  assert.equal(out.status, 'not-in-claim');
});

test('a note with an invented quote is dropped', () => {
  const notes = [{ kind: 'review', words: '', quote: 'systematic review', sentenceId: 's0' }, { kind: 'review', words: '', quote: 'EEG', sentenceId: 's0' }, { kind: 'comparison', words: 'more than typing' }];
  assert.deepEqual(verify({ ...result(), notes }, claim, paper([text])).notes, notes.slice(1));
});

test('an abstract is never described as the full paper', () => {
  assert.match(one(row('population', child, null, 'not-stated'), paper([text], { coverage: 'abstract' })).why, /only the abstract/);
});
