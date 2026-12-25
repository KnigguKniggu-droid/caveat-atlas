import test from 'node:test';
import assert from 'node:assert/strict';
import { load, paper, row, span } from './load.mjs';

const { caveat, signed } = await load('caveat.ts');
const claim = 'Handwriting helps children remember ChatGPT facts from Norwegian schools at 5 mg.';
const pop = (quote, words = 'children') => row('population', span(claim, words), quote);

test('nothing to warn about gives no caveat', () => {
  assert.equal(caveat([], paper(['x'])), '');
  assert.equal(caveat([row('population', span(claim, 'children'), 'x', 'same')], paper(['x'])), '');
  assert.equal(caveat([row('population', null, 'x', 'not-in-claim')], paper(['x'])), '');
});

test('both sides are copied character for character', () => {
  const quote = '36 \u201cuniversity\u201d students, <b>n</b> = 36 & p < 0.05';
  assert.ok(caveat([pop(quote)], paper([quote])).includes(quote));
  for (const words of ['ChatGPT', 'Norwegian schools', 'Handwriting']) assert.ok(caveat([pop('GPT-4', words)], paper(['GPT-4'])).includes(words), words);
});

test('every condition type reads as a sentence', () => {
  for (const key of ['population', 'method', 'setting', 'measure', 'value']) {
    const out = caveat([row(key, span(claim, '5 mg'), '50 mg')], paper(['50 mg']));
    assert.match(out, /^[A-Z].*\u201c5 mg\u201d.*\u201c50 mg\u201d.*\.$/);
    assert.doesNotMatch(out, /undefined|null|\s{2}/);
  }
});

test('a missing condition says what was read, and never says the study lacks it', () => {
  const rows = [pop('36 students'), row('setting', span(claim, '5 mg'), null, 'not-stated')];
  assert.match(caveat(rows, paper(['x'], { coverage: 'abstract' })), /could not confirm \u201c5 mg\u201d in the abstract/);
  assert.match(caveat(rows, paper(['x'])), /could not confirm \u201c5 mg\u201d in the text we read/);
});

test('the copied version names its source, by DOI when there is one, and says that a tool made it', () => {
  assert.match(signed('Text.', paper(['x'], { journal: 'Nature', year: '2024' })), /^Caveat: Text\. \(Nature, 2024, https:\/\/doi\.org\/10\.1\/x\).*AI/);
  assert.match(signed('Text.', paper(['x'], { doi: undefined, url: 'https://pmc.example/1' })), /\(https:\/\/pmc\.example\/1\)/);
  assert.doesNotMatch(signed('Text.', paper(['x'], { doi: undefined, url: '' })), /\(\)|undefined|null|\s{2}/);
});
