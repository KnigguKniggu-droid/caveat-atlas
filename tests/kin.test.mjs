import test from 'node:test';
import assert from 'node:assert/strict';
import { outcome, parse, reversed } from '../engine/reader.mjs';

const lines = (type, ...texts) => texts.map((text, i) => ({ id: `${type}${i}`, type, text }));
test('a paper on cognitive performance does not prove that memory was not tested', () => {
  const own = lines('abstract', 'We measured cognitive performance in 500 adults.', 'Cognitive capacity was lower with a phone nearby.', 'Cognitive tests showed an effect.', 'The effect on cognition was found again.', 'Cognitive scores were assessed twice.');
  const row = outcome(parse('A phone on the desk lowers the memory of students'), own, own);
  assert.equal(row.status, 'not-stated');
});
test('a direction word in brackets does not raise a warning', () => {
  const own = lines('results', 'Nuanced thinking of teachers about students was linked to greater student engagement and burnout.');
  assert.equal(reversed('Teachers thinking (along with lower student engagement) was linked to burnout of students.', own), null);
});
test('a denied finding gets a warning, and the honest version does not', () => {
  const own = lines('abstract', 'Handwriting practice significantly increased word recall in the older group.');
  assert.equal(reversed('Handwriting practice did not increase word recall in the older group.', own)?.kind, 'direction');
  assert.equal(reversed('Handwriting practice increased word recall in the older group.', own), null);
  const flat = lines('abstract', 'Handwriting practice did not increase word recall in the older group.');
  assert.equal(reversed('Handwriting practice increased word recall in the older group.', flat)?.kind, 'direction');
  assert.equal(reversed('Handwriting practice did not increase word recall in the older group.', flat), null);
  const both = lines('abstract', 'Handwriting practice not only increased word recall but also reduced errors in the older group.');
  assert.equal(reversed('Handwriting practice increased word recall in the older group.', both), null);
});
