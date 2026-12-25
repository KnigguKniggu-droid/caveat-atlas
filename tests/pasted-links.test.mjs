import test from 'node:test';
import assert from 'node:assert/strict';
import { findId } from '../src/check/pasted.ts';
test('a Nature article link gives the DOI', () => {
  assert.equal(findId('https://www.nature.com/articles/nature08221'), '10.1038/nature08221');
  assert.equal(findId('https://www.nature.com/articles/s41586-020-2649-2?fromPaywallRec=true'), '10.1038/s41586-020-2649-2');
  assert.equal(findId('https://www.nature.com/subjects/ecology'), null);
});
