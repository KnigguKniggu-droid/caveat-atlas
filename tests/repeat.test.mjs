// The worker keeps the last answers of the models. A second check of the same claim and paper must not run a model again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bundle } from './helpers.mjs';

const FAKE = `export class Model { static async load() { return new Model(); }
  async score(pairs) { self.runs.push(pairs.length); return pairs.map(([, b]) => b.length / 100); }
  async answer(pairs) { self.runs.push(pairs.length); return pairs.map(() => ({ text: '', at: -1, score: 0, none: 10 })); } }`;
const code = await bundle('engine/worker.mjs', { platform: 'browser', format: 'iife', plugins: [{ name: 'fake-runtime', setup(b) {
  b.onResolve({ filter: /\/runtime\.mjs$/ }, () => ({ path: 'runtime', namespace: 'fake' }));
  b.onLoad({ filter: /.*/, namespace: 'fake' }, () => ({ contents: FAKE }));
} }] });
const sections = [{ title: 'Methods', type: 'methods', sentences: ['We recruited 36 university students.', 'They drank coffee.', 'Memory was measured with a recall test after coffee.', 'Memory was tested again after one day.'].map((text, i) => ({ id: `s${i}`, text })) }];

test('the same claim and paper a second time gives the same answer without a model run', async () => {
  const sent = [], self = { runs: [], postMessage: m => m.type !== 'progress' && sent.push(m) };
  new Function('self', 'console', code)(self, { ...console, error() {} });
  const ask = async (id, claim) => { self.onmessage({ data: { id, type: 'check', claim, sections } }); while (!sent.some(m => m.id === id)) await new Promise(r => setTimeout(r, 5)); return sent.find(m => m.id === id); };
  const first = await ask(1, 'Coffee improves memory in children'), used = self.runs.length, second = await ask(2, 'Coffee improves memory in children');
  assert.equal(first.type, 'result'); assert.ok(used > 0);
  assert.equal(self.runs.length, used); assert.deepEqual(second.result.rows, first.result.rows);
  await ask(3, 'Coffee improves memory in nurses after a week'); assert.ok(self.runs.length > used);
});
