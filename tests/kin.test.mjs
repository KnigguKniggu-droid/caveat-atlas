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
