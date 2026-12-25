// gpu-worker.js: the graphics card may only make a check faster. When it is missing or fails, the 8-bit models answer, and the visitor sees one normal answer.
// worker.js: it never touches the graphics card, even when there is one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bundle } from './helpers.mjs';
import { GPU_MODELS } from '../engine/gpu-models.mjs';
import { MODELS } from '../engine/models.mjs';
import { GPU_FILES, MODEL_FILES } from '../engine/model-files.mjs';

const RUNTIME = `
  export class Model {
    constructor(on) { this.on = on; }
    static async load(spec, onBytes) { self.loads.push(spec.file ?? 'cpu'); onBytes(spec.bytes); return new Model('cpu'); }
    async score(pairs) { self.runs.push(this.on); if (this.on === 'gpu' && self.gpu === 'stops') throw new Error('Device lost'); return pairs.map(p => p[1].length); }
    async answer(pairs) { self.runs.push(this.on); if (this.on === 'gpu' && self.gpu === 'stops') throw new Error('Device lost'); return pairs.map(() => ({ text: '', at: -1, score: 0, none: 10 })); }
  }`;
const GPU = `
  import { Model } from './runtime.mjs';
  export const usable = async () => { if (self.gpu === 'throws') throw new Error('No adapter'); return self.gpu !== 'software'; };
  export const loadOnGpu = async () => { self.loads.push('gpu'); if (self.gpu === 'wrong') throw new Error('Wrong answers'); return [new Model('gpu'), new Model('gpu')]; };`;
const make = on => bundle('engine/worker.mjs', { platform: 'browser', format: 'iife', minifySyntax: true, define: { USE_GPU: String(on) }, plugins: [{ name: 'fakes', setup(b) {
  b.onResolve({ filter: /\/(?:runtime|gpu)\.mjs$/ }, a => ({ path: /runtime/.test(a.path) ? 'runtime' : 'gpu', namespace: 'fake' }));
  b.onLoad({ filter: /.*/, namespace: 'fake' }, a => ({ contents: a.path === 'gpu' ? GPU : RUNTIME }));
} }] });
const sections = [{ title: 'Methods', type: 'methods', sentences: [{ id: 'a', text: 'We recruited 36 university students.' }, { id: 'b', text: 'They drank coffee.' }, { id: 'c', text: 'Memory was measured with a recall test after coffee.' }, { id: 'd', text: 'Memory was tested again after one day.' }] }];

const [normal, graphics] = [await make(false), await make(true)];
async function run(gpu, messages = [{ id: 1, type: 'check', claim: 'Coffee improves memory in children', sections }], code = graphics) {
  const sent = [], self = { gpu, loads: [], runs: [], postMessage: m => sent.push(m) }, done = () => sent.filter(m => m.type === 'result' || m.type === 'error');
  new Function('self', 'navigator', 'console', code)(self, gpu ? { gpu: {} } : {}, { ...console, warn() {}, error() {} });
  for (const data of messages) self.onmessage({ data });
  for (const end = Date.now() + 5_000; done().length < messages.length;) { if (Date.now() > end) throw new Error('No answer'); await new Promise(r => setTimeout(r, 5)); }
  await new Promise(r => setTimeout(r, 20)); return { sent, card: sent.filter(m => m.type === 'path').map(m => m.card), answers: done(), loads: self.loads, runs: self.runs };
}
const rows = r => r.answers.map(a => [a.id, a.type, a.result?.rows]);
const plain = await run('works', undefined, normal);

test('with the switch off, a graphics card is not used and the worker holds no code for it', () => {
  assert.doesNotMatch(normal, /loadOnGpu|model_gpu/); assert.deepEqual(plain.card, []); assert.deepEqual(plain.loads, ['cpu', 'cpu']); assert.equal(plain.answers[0].type, 'result'); assert.ok(plain.runs.length > 0);
});
test('with the switch on and a graphics card, the 8-bit models are not downloaded, and the worker says so', async () => {
  const r = await run('works'); assert.deepEqual(r.card, [true]); assert.deepEqual(r.loads, ['gpu']); assert.ok(r.runs.every(x => x === 'gpu')); assert.deepEqual(rows(r), rows(plain));
});
for (const [why, gpu, loads] of [['the adapter request fails', 'throws', ['cpu', 'cpu']], ['the adapter is software', 'software', ['cpu', 'cpu']], ['the card computes wrongly', 'wrong', ['gpu', 'cpu', 'cpu']]]) test(`when ${why}, the 8-bit models give the same answer`, async () => {
  const r = await run(gpu); assert.deepEqual(r.card, [false]); assert.deepEqual(r.loads, loads); assert.ok(r.runs.every(x => x === 'cpu')); assert.deepEqual(rows(r), rows(plain));
});
test('when the card stops during a check, that check runs again on the processor and later checks stay there', async () => {
  const check = id => ({ id, type: 'check', claim: 'Coffee improves memory in children', sections }), r = await run('stops', [check(1), check(2)]);
  assert.deepEqual(r.card, [true, false, false]); assert.deepEqual(r.loads, ['gpu', 'cpu', 'cpu']); assert.equal(r.runs.filter(x => x === 'gpu').length >= 1, true);
  assert.deepEqual(rows(r), [1, 2].map(id => [id, 'result', plain.answers[0].result.rows]));
});
test('the sizes for the download bar are the real sizes', () => {
  const small = files => Object.entries(files).reduce((n, [name, [size]]) => name.endsWith('.onnx') ? n : n + size, 0);
  assert.deepEqual(GPU_MODELS.map(m => [m.base, m.file, m.bytes]), MODELS.map((m, i) => { const name = Object.keys(MODEL_FILES)[i], [file, size] = GPU_FILES[name].file; return [m.base, file, small(MODEL_FILES[name].files) + size]; }));
});
