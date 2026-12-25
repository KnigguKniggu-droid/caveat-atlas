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
test('women are not proved by a sentence about men', async () => {
  const { people } = await import('../engine/reader.mjs');
  const own = lines('methods', 'In other trials, 12 middle-aged men completed ten weeks.', 'Twenty-five postmenopausal women with prediabetes took part.');
  const { found } = people('NMN improved insulin sensitivity in postmenopausal women', own);
  assert.ok(found.length); for (const f of found) for (const s of f.lines) assert.match(s.text, /women/);
});
test("adolescent mice are not adolescents, and the paper's own sentence is never questioned", async () => {
  const { people, towards } = await import('../engine/reader.mjs');
  const own = lines('methods', 'Forty adolescents with autism took part in the training.');
  assert.ok(people('Training supported adolescent mice with autism', own).found.every(f => f.status !== 'same'));
  assert.ok(people('Training supported adolescents with autism', own).found.some(f => f.status === 'same'));
  const said = 'O3 trends are complex with a small overall increase by 2030 and a decrease by 2040.';
  assert.equal(towards(said, lines('abstract', said)), null);
});
test('mice are not confirmed by a study that names only people', () => {
  const own = lines('methods', 'We asked 400 adults in 200 households about their influenza vaccination.');
  assert.equal(illness('Targeted strategies support mice with cognitive decline', own)?.text, 'mice');
  assert.equal(illness('Targeted strategies support adults', own), null);
});
test('rice husk ash is not an animal that the study forgot', () => {
  const own = lines('methods', 'Concrete cylinders with ash were tested by the authors and 3 individuals.');
  assert.equal(illness('Adding rice husk ash to concrete did not lower its compressive strength', own), null);
});
test('twelve percent in words counts like 12%, but an increase does not confirm a decrease', async () => {
  const { amount } = await import('../engine/reader.mjs');
  const said = t => amount('Exercise reduced blood pressure by 12%', lines('abstract', t))?.status;
  assert.equal(said('Exercise reduced blood pressure by 12 percent after eight weeks.'), 'same');
  assert.notEqual(said('Exercise increased blood pressure by 12% after eight weeks.'), 'same');
});
test('third-grade students are not second-grade students', async () => {
  const { people } = await import('../engine/reader.mjs');
  const own = lines('methods', 'Eighty second-grade students took part in the program.');
  assert.ok(people('Reading aloud helped third-grade students', own).found.some(f => f.status === 'different'));
});
test('patients are not confirmed by a survey of football fans', () => {
  assert.equal(illness('Patients had better quality of life one year later', lines('methods', 'Survey participants were assigned to one of four vignettes.'))?.text, 'Patients');
  assert.equal(illness('Patients had better quality of life one year later', lines('methods', 'Sixty adults with chronic kidney disease took part.')), null);
});
