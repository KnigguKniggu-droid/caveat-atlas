import test from 'node:test';
import assert from 'node:assert/strict';
import { illness, outcome, parse, reversed } from '../engine/reader.mjs';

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
test('an illness that the study never names is not confirmed', () => {
  const own = lines('methods', 'Forty university students with ADHD read a text.', 'Obese adults took part.');
  assert.equal(illness('Recalling the text helped students with dyslexia remember more', own)?.text, 'students with dyslexia');
  assert.equal(illness('Recalling the text helped students with ADHD remember more', own), null);
  assert.equal(illness('Running improves memory in people with obesity', own), null);
});
test('a describing word that the study never uses leaves the group open', () => {
  const own = lines('methods', 'Forty elderly patients with chronic schizophrenia played games.', 'Trained athletes ran.');
  assert.equal(illness('Healthy pensioners who played console games got better memory scores', own)?.words, 'Healthy');
  assert.equal(illness('Games help novice nurses', own)?.text, 'novice nurses');
  assert.equal(illness('Eating within eight hours lowered fat mass in trained men', own), null);
});
