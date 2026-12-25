import test from 'node:test';
import assert from 'node:assert/strict';
import { byFit } from '../src/check/find.ts';
test('a paper about the whole claim comes before one that shares a single word', () => {
  const list = [{ title: 'High-performance brain-to-text communication via handwriting', sentence: 'Handwriting or touch typing might be fast.' }, { title: 'The impact of handwriting and typing practice in children', sentence: 'Children in the handwriting groups were more accurate.' }];
  assert.match(byFit('Handwriting helps children remember more than typing', list)[0].title, /practice in children/);
});
