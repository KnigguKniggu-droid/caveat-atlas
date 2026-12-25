// The page sends "warm" when it opens and "check" as soon as the visitor presses the button, often before "warm" is done.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bundle } from './helpers.mjs';

// Stands in for engine/runtime.mjs. Like a real ONNX session, a model refuses a second run while one is going.
const FAKE = `
  const wait = ms => new Promise(done => setTimeout(done, ms));
  export class Model {
    static async load(spec, onBytes) { self.loads.push(spec.base); await wait(20); if (self.breakNext) { self.breakNext = false; throw new Error('no network'); } onBytes(spec.bytes); return new Model(); }
    async run(make) { if (this.busy) throw new Error('Session already started'); this.busy = true; await wait(5); this.busy = false; return make(); }
    score(pairs) { return this.run(() => pairs.map(() => 0)); }
    answer(pairs) { return this.run(() => pairs.map(() => ({ text: '', at: -1, score: 0, none: 10 }))); }
  }`;
const code = await bundle('engine/worker.mjs', { platform: 'browser', format: 'iife', plugins: [{ name: 'fake-runtime', setup(b) {
  b.onResolve({ filter: /\/runtime\.mjs$/ }, () => ({ path: 'runtime', namespace: 'fake' }));
  b.onLoad({ filter: /.*/, namespace: 'fake' }, () => ({ contents: FAKE }));
} }] });

function start(extra = {}) {
  const sent = [], self = { loads: [], postMessage: m => sent.push(m), ...extra };
  new Function('self', 'console', code)(self, { ...console, error() {} });
  const send = data => self.onmessage({ data });
  const answers = async n => { const end = Date.now() + 5_000, done = () => sent.filter(m => m.type !== 'progress'); while (done().length < n) { if (Date.now() > end) throw new Error(`${done().length} of ${n} answers: ${JSON.stringify(done())}`); await new Promise(r => setTimeout(r, 5)); } return done(); };
  return { self, sent, send, answers };
}
const sections = [{ title: 'Methods', type: 'methods', sentences: [{ id: 'a', text: 'We recruited 36 university students.' }, { id: 'b', text: 'They drank coffee.' }, { id: 'c', text: 'Memory was measured with a recall test after coffee.' }, { id: 'd', text: 'Memory was tested again after one day.' }] }];
const claim = 'Coffee improves memory in children';

test('"warm" and "check" sent together both finish, in order, and the models load once', async () => {
  const w = start();
  w.send({ id: 1, type: 'warm' }); w.send({ id: 2, type: 'check', claim, sections });
  const [warm, check] = await w.answers(2);
  assert.deepEqual([warm.id, warm.type, check.id, check.type], [1, 'result', 2, 'result']);
  assert.equal(warm.result, null);
  assert.equal(check.result.rows.find(r => r.key === 'population').status, 'different');
  assert.equal(w.self.loads.length, 2);
  assert.equal(new Set(w.self.loads).size, 2);
});

test('five checks sent at once each get their own answer', async () => {
  const w = start(); for (let id = 1; id <= 5; id++) w.send({ id, type: 'check', claim, sections });
  assert.deepEqual((await w.answers(5)).map(m => [m.id, m.type]), [1, 2, 3, 4, 5].map(id => [id, 'result']));
});

test('download progress never goes past 100%', async () => {
  const w = start(); w.send({ id: 1, type: 'warm' }); await w.answers(1);
  const steps = w.sent.filter(m => m.type === 'progress').map(m => m.progress);
  assert.ok(steps.length > 0); for (const p of steps) assert.ok(p.done <= p.total);
});

test('after a failed download, the next check loads the models again', async () => {
  const w = start({ breakNext: true });
  w.send({ id: 1, type: 'warm' }); w.send({ id: 2, type: 'check', claim, sections });
  const [first, second] = await w.answers(2);
  assert.equal(first.type, 'error'); assert.doesNotMatch(first.message, /no network/);
  assert.deepEqual([second.id, second.type], [2, 'result']);
});
