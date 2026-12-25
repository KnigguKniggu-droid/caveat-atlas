import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bm25, rankSentences, reportsOthers } from '../engine/rank.mjs';

test('sentences that only report other work are recognised', () => {
  for (const s of ['Smith et al. (2014) found that notes help recall.', 'Previous studies have linked sleep to memory.', 'Fasting can promote autophagy [28].', 'It has been shown that phones distract students (Ward et al., 2017).']) assert.equal(reportsOthers(s), true, s);
  for (const s of ['We found that notes help recall.', 'Our results agree with Smith et al. (2014).', 'Mice were kept at 22 °C.', 'Fat mass fell by 16.4% (p = 0.04) [Table 2].']) assert.equal(reportsOthers(s), false, s);
});
test('a result beats a cited result that the model likes equally', async () => {
  const lines = [{ id: 'a', type: 'intro', text: 'Handwriting improved recall (Mueller and Oppenheimer, 2014).' }, { id: 'b', type: 'results', text: 'Handwriting improved recall in 36 students.' }, { id: 'c', type: 'methods', text: 'Data were stored.' }];
  const out = await rankSentences('Handwriting improves recall', lines, async pairs => pairs.map(([, s]) => (/recall/.test(s) ? 5 : -5)));
  assert.deepEqual(out.map(x => x.id), ['b', 'a', 'c']); assert.equal(out[1].others, true);
});
test('empty paper and one sentence do not break', async () => {
  assert.deepEqual(await rankSentences('x', [], async () => []), []);
  assert.equal((await rankSentences('x', [{ id: 'a', text: 'One.' }], async () => [1]))[0].score, 0); assert.deepEqual(bm25('claim', []), []);
});
