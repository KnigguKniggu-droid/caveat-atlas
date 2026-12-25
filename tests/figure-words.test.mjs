// The caption helps the image model name a figure. These are made-up scores. The README gives the counts for the real model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SURE, SURE_WITH_WORDS, decide, named } from '../engine/figure-words.mjs';
import { FigureModel } from '../engine/figure.mjs';

const KINDS = ['bar', 'line', 'scatter', 'box', 'heat', 'photo', 'gel', 'diagram', 'table', 'forest', 'other'];
const scores = given => { const rest = (1 - Object.values(given).reduce((a, b) => a + b, 0)) / (KINDS.length - Object.keys(given).length); return Object.fromEntries(KINDS.map(k => [k, given[k] ?? rest])); };

test('without a caption the old rule stands', () => {
  assert.equal(decide(scores({ bar: SURE + 0.01 }), '', 1).kind, 'bar');
  assert.equal(decide(scores({ bar: SURE - 0.01 }), '', 1).kind, null);
  assert.equal(decide(scores({ other: 0.95 }), '', 1).kind, null);
  assert.equal(decide(scores({ scatter: 0.95 }), '', 1).kind, null);
});

test('a caption that names the same kind turns a weak guess into an answer', () => {
  assert.equal(decide(scores({ gel: 0.6 }), 'Figure 2. Western blot of LC3 in treated cells.', 1).kind, 'gel');
  assert.equal(decide(scores({ forest: 0.6 }), 'Figure 3. Forest plot of the pooled odds ratios.', 1).kind, 'forest');
  assert.equal(decide(scores({ diagram: 0.6 }), 'Figure 1. PRISMA flow diagram.', 4).kind, 'diagram');
});

test('a caption that names another kind silences a middling guess', () => {
  const seen = scores({ photo: 0.81, gel: 0.1 });
  assert.equal(decide(seen, '', 1).kind, 'photo');
  assert.equal(decide(seen, 'Figure 2. Western blot of LC3 in treated cells.', 1).kind, null);
});

test('with several panels the caption never replaces what the model saw', () => {
  const seen = scores({ bar: 0.3, gel: 0.25 }), words = 'Figure 4. (A) Western blot. (B) Agarose gel electrophoresis.';
  const { guess, kind } = decide(seen, words, 6);
  assert.equal(guess, 'gel'); assert.equal(kind, null);
});

test('scatter plots stay hidden, with any caption', () => {
  assert.equal(decide(scores({ scatter: 0.95 }), 'Figure 5. Scatter plot of age and score.', 1).kind, null);
});

test('scores of zero and long captions give a finite score', () => {
  const flat = Object.fromEntries(KINDS.map(k => [k, 0])); flat.line = 1;
  const { score, kind } = decide(flat, 'Kaplan-Meier survival curves. '.repeat(400), 1);
  assert.ok(score > 0.99 && score <= 1); assert.equal(kind, 'line');
});

test('words are found as whole words, in several spellings', () => {
  for (const [words, kind] of [['Western blotting', 'gel'], ['Kaplan–Meier curves', 'line'], ['Box-and-whisker plots', 'box'], ['Heatmap of genes', 'heat'], ['Scale bar, 50 µm', 'photo'], ['Flowchart of the trial', 'diagram'], ['Bar graph of means', 'bar']]) assert.ok(named(words).includes(kind), words);
  assert.deepEqual(named('Barriers to care among tabletop groups'), []);
});

test('with a caption a name is shown from 0.82 on, and not below', () => {
  let shown = 0, close = 0;
  for (let p = 0.4; p < 0.95; p += 0.001) {
    const { score, kind } = decide(scores({ line: p }), 'Figure 1. Results.', 1);
    assert.equal(kind, score >= SURE_WITH_WORDS ? 'line' : null);
    if (kind) shown++; else if (score >= SURE) close++;
  }
  assert.ok(shown > 0 && close > 0, `${shown} shown, ${close} between the two limits`);
});

// Stands in for the trained net: every panel gets these image scores.
const net = given => Object.assign(new FigureModel(), { session: { run: async () => ({ logits: { data: Float32Array.from([...KINDS, ...KINDS], k => Math.log(scores(given)[k])), dispose() {} } }) } });
const blank = { data: new Uint8ClampedArray(40 * 30 * 4).fill(255), width: 40, height: 30 };

test('the model hands the caption and the number of panels to the rule', async () => {
  const words = 'Figure 2. Western blot of LC3 in treated cells.', whole = [0, 0, 40, 30], model = net({ gel: 0.6, photo: 0.2 });
  const [silent] = await model.classify(blank, [whole]), [helped] = await model.classify(blank, [whole], words);
  assert.equal(silent.kind, null); assert.equal(silent.name, 'Not sure');
  assert.equal(helped.kind, 'gel'); assert.equal(helped.name, 'Gel or blot'); assert.ok(helped.check);
  assert.ok(Math.abs(helped.scores.gel - 0.6) < 1e-4, 'the image scores stay as the model gave them');
  const seen = { photo: 0.4, gel: 0.3 }, one = await net(seen).classify(blank, [whole], words), many = await net(seen).classify(blank, [whole, whole], words);
  assert.equal(one[0].guess, 'gel'); assert.equal(one[0].kind, decide(scores(seen), words, 1).kind);
  assert.deepEqual(many.map(p => p.kind), [null, null], 'with two panels the caption may not rename a photo');
});
