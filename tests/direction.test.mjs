import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { chances, readDirection, tokens } from '../engine/direction.mjs';
import { direction, notes, towards } from '../engine/reader.mjs';
const file = new URL('../engine/direction.weights.json', import.meta.url), model = JSON.parse(fs.readFileSync(file, 'utf8'));
const read = (s, o, i) => readDirection(s, o, i, model).direction, own = (...list) => list.map((text, i) => ({ id: `s${i}`, type: 'abstract', text }));

test('reads which way the outcome went', () => {
  assert.equal(read('Handwriting improved recall compared with typing (p = 0.01).', 'recall', 'handwriting'), 'up');
  assert.equal(read('Systolic blood pressure fell by 4 mmHg in the beetroot group.', 'blood pressure', 'beetroot juice'), 'down');
  assert.equal(read('Anxiety did not change.', 'anxiety', 'music'), 'none');
});
test('the same sentence turns around for the other group', () => {
  const s = 'Recall was lower with coffee than with tea.';
  assert.equal(read(s, 'recall', 'coffee'), 'down'); assert.ok(chances(s, 'recall', 'tea', model).down < chances(s, 'recall', 'coffee', model).down);
});
test('a sentence without a result stays unsure', () => assert.equal(read('We measured anxiety with a questionnaire.', 'anxiety', 'music'), 'unsure'));
test('chances add up to one, and empty input does not fail', () => {
  const p = chances('Pain was lower.', 'pain', 'yoga', model); assert.ok(Math.abs(Object.values(p).reduce((a, b) => a + b) - 1) < 1e-9);
  assert.equal(read('', '', ''), 'unsure');
});
test('text between two p-values is kept', () => assert.ok(tokens('lower (P < 0.05) but memory was similar (P > 0.05)').includes('memory')));
test('the note asks about an opposite claim and stays silent for a fitting one', () => {
  const s = own('Handwriting improved recall compared with typing (p = 0.01).');
  assert.equal(towards('Handwriting improves recall', s), null);
  const n = notes('Handwriting reduces recall', s, s).find(x => x.kind === 'direction'); assert.equal(n.quote, s[0].text); assert.equal(n.sentenceId, 's0');
});
test('"improves" means less when less is better', () => {
  const s = own('Anxiety was significantly lower in the yoga group than in the control group (p < 0.001).');
  assert.equal(towards('Yoga improves anxiety', s), null); assert.equal(towards('Yoga increases anxiety', s)?.kind, 'direction');
});
test('"lower-body" is not the verb of a claim', () => assert.equal(direction('Vibration is good for lower-body muscle strength', own('Muscle strength was greater in the vibration group.')), null));
test('only known note kinds leave the engine', () => {
  const s = own('Handwriting improved recall compared with typing (p = 0.01).', 'Recall was measured after one week.');
  for (const c of ['Handwriting improves recall', 'Handwriting reduces recall', 'Handwriting increases sleep']) for (const n of notes(c, s, s)) assert.ok(['none', 'direction', 'unsure', 'cause', 'comparison', 'review'].includes(n.kind), n.kind);
});
test('the weights stay under 300 KB', () => assert.ok(fs.statSync(file).size < 300_000));
