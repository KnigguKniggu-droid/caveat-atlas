import test from 'node:test';
import assert from 'node:assert/strict';
import { load, paper, row, span } from './helpers.mjs';

const { caveat, signed } = await load('src/check/caveat.ts');
const claim = 'Handwriting helps children remember 40% more.';
const differs = row('population', span(claim, 'children'), '36 university students'), missing = row('value', span(claim, '40%'), null, 'not-stated');

test('no difference gives no caveat', () => {
  assert.equal(caveat([], paper([])), '');
  assert.equal(caveat([row('population', span(claim, 'children'), 'children', 'same'), missing], paper([])), '');
});

test('the caveat holds the exact words of the claim and the paper', () => {
  const out = caveat([differs], paper([]));
  assert.match(out, /\u201cchildren\u201d.*\u201c36 university students\u201d/);
  assert.doesNotMatch(out, /undefined|null|not confirm/);
});

test('a quote that ends its sentence gives one full stop', () => {
  const out = caveat([row('population', span(claim, 'children'), 'We tested 36 university students.')], paper([]));
  assert.match(out, /\u201cWe tested 36 university students\u201d\.$/);
});

test('a missing condition is "could not confirm", with what was read', () => {
  assert.match(caveat([differs, missing], paper([])), /could not confirm \u201c40%\u201d in the text we read\./);
  assert.match(caveat([differs, missing], paper([], { coverage: 'abstract' })), /could not confirm \u201c40%\u201d in the abstract\./);
});

test('the caveat never judges the claim or the paper', () => {
  assert.doesNotMatch(caveat([differs, missing], paper([])), /\b(?:false|wrong|true|contradict\w*|incorrect|prove[sn]?)\b/i);
});

test('the copied text names the paper and says that an AI tool helped', () => {
  const out = signed('Text.', paper([], { journal: 'PLOS One', year: '2024' }));
  assert.match(out, /\(PLOS One, 2024, https:\/\/doi\.org\/10\.1000\/x\)/);
  assert.match(out, /AI-assisted/);
  assert.doesNotMatch(signed('Text.', paper([], { doi: undefined, url: '' })), /undefined|\(\)/);
});
