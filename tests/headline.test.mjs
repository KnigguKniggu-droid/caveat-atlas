import test from 'node:test';
import assert from 'node:assert/strict';
import { load, row } from './helpers.mjs';

const { headline, unrelated } = await load('src/check/verify.ts');
const rows = (...list) => list.map(status => row('population', null, null, status));

test('the headline gives every count', () => {
  const cases = [
    [['different', 'same', 'different', 'not-stated', 'not-in-claim'], '2 differ, 1 same, 1 not confirmed'],
    [['different', 'same', 'same', 'same', 'same'], '1 differs, 4 same'],
    [['same', 'same', 'same', 'same', 'same'], '5 same'],
    [['not-stated', 'not-stated', 'not-in-claim', 'not-in-claim', 'not-in-claim'], '2 not confirmed'],
  ];
  for (const [list, want] of cases) assert.equal(headline(rows(...list), 'full-text'), want);
});

test('an abstract is named in the headline', () => assert.equal(headline(rows('same'), 'abstract'), '1 same (abstract only)'));
test('a claim with no condition is not called a match', () => assert.doesNotMatch(headline(rows('not-in-claim', 'not-in-claim'), 'full-text'), /same|differ|\d/));

test('only a paper with no match and three open conditions looks like the wrong paper', () => {
  assert.equal(unrelated(rows('different', 'not-stated', 'not-stated', 'not-in-claim')), true);
  assert.equal(unrelated(rows('different', 'not-stated', 'not-stated', 'same')), false);
  assert.equal(unrelated(rows('different', 'not-stated', 'not-in-claim')), false);
});
test('one matching word out of many does not look like a checked claim', () => {
  assert.equal(headline(rows('same'), 'full-text', 4), 'We could read only one part of this claim: 1 same');
  assert.equal(headline(rows('same'), 'full-text', 1), '1 same');
  assert.equal(headline(rows('same', 'different'), 'full-text', 6), '1 differs, 1 same');
});
