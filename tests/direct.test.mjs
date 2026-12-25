import test from 'node:test';
import assert from 'node:assert/strict';
import { direct, outcome, parse, unnamed } from '../engine/reader.mjs';

const holds = claim => { const p = parse(claim), first = p.outcomes[0]; return !!first && direct(p, first.claim, claim); };

test('the word is what the verb acts on', () => {
  for (const claim of ['Handwriting helps children remember more than typing', 'Green tea shrinks tumours in women', 'Staring at screens damages people\'s eyesight', 'Music lessons raise exam grades', 'Players were 40% less likely to develop dementia four years later'])
    assert.equal(holds(claim), true, claim);
});
test('the word only describes something else', () => {
  for (const claim of ['Higher waist circumference is associated with obstructive sleep apnea', 'The farmers were ill informed about the new rules', 'He had seen pigmented cells in the blood of a person who died of malaria', 'The oil has been shown to be effective in a model of Alzheimer\'s disease in mice', 'These programmes improved claims for safety education'])
    assert.equal(holds(claim), false, claim);
});
test('a word that only describes something else never gives Different', () => {
  const own = Array.from({ length: 6 }, (_, i) => ({ text: `Body weight was measured and increased by ${i + 1} kg in the test group.`, type: 'results' }));
  const a = 'Exercise improves sleep', b = 'Exercise is associated with obstructive sleep apnea';
  assert.equal(outcome(parse(a), own, own, a).status, 'different'); assert.notEqual(outcome(parse(b), own, own, b)?.status, 'different');
});
test('the name of an organisation is not the study group', () => {
  assert.equal(unnamed('With support from Children\'s Cancer Research Fund, a team found a gene').includes('Children'), false);
  assert.equal(unnamed('Students at Stanford University sleep less').startsWith('Students at '), true);
  for (const claim of ['Children learn faster than adults', 'Black South African Women have a higher risk', 'Older women in Boston walk more']) assert.equal(unnamed(claim), claim);
});
