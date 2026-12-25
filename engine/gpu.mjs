// Runs the same two models on the visitor's graphics card. Only gpu-worker.js holds this file, and the page opens that worker only when the switch is on.
import * as ort from 'onnxruntime-web/webgpu';
import { Tokenizer } from '@huggingface/tokenizers';
import { Model, bytes, json } from './runtime.mjs';
import { GPU_MODELS } from './gpu-models.mjs';

ort.env.logLevel = 'error';
ort.env.wasm.wasmPaths = { mjs: '/vendor/ort-wasm-simd-threaded.asyncify.mjs', wasm: '/vendor/ort-wasm-simd-threaded.asyncify.wasm' };
ort.env.webgpu.powerPreference = 'high-performance';

/** A real graphics card with 16-bit floats. A software adapter would be slower than the 8-bit models. */
export async function usable() {
  const adapter = await within(Promise.resolve(navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })), STUCK);
  return !!adapter && !adapter.info?.isFallbackAdapter && adapter.features.has('shader-f16');
}

const STUCK = 20_000;
const within = (promise, ms) => { let timer; return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Error('The graphics card did not answer in time.')), ms); })]).finally(() => clearTimeout(timer)); };
// Both models share one runtime, and the WebGPU runtime cannot run two sessions at the same time.
let line = Promise.resolve();
const alone = run => { const next = line.then(() => within(run(), STUCK)); line = next.catch(() => {}); return next; };

async function create(weights) {
  const session = await within(ort.InferenceSession.create(weights, { executionProviders: ['webgpu'], graphOptimizationLevel: 'all' }), 3 * STUCK);
  return { inputNames: session.inputNames, run: feeds => alone(() => session.run(feeds)) };
}

async function load(spec, onBytes) {
  const [config, tokenizer, settings, weights] = await Promise.all([json(`${spec.base}/config.json`, onBytes), json(`${spec.base}/tokenizer.json`, onBytes), json(`${spec.base}/tokenizer_config.json`, onBytes), bytes(`${spec.base}/${spec.file}`, onBytes)]);
  return new Model(await create(weights), new Tokenizer(tokenizer, settings), config, spec.maxLength);
}

// Fixed questions with the answers that these model files gave on a processor. A graphics driver that computes wrongly fails here, before any claim is checked.
const PROOF = { pairs: [['Coffee improves memory in students', 'Memory was better in the students who drank coffee.'], ['Coffee improves memory in students', 'The samples were stored at minus 80 degrees.']], question: ['Who took part in the study?', 'We recruited 36 university students for the memory test.'], scores: [8.4536, -11.0538], text: '36 university students', score: 7.0117 };
const near = (a, b, by) => Math.abs(a - b) < by;

/** Loads both models on the graphics card, or throws. */
export async function loadOnGpu(onBytes) {
  const [rank, qa] = [await load(GPU_MODELS[0], onBytes), await load(GPU_MODELS[1], onBytes)];
  const scores = await rank.score(PROOF.pairs), [answer] = await qa.answer([PROOF.question]);
  if (!scores.every((s, i) => near(s, PROOF.scores[i], 0.5)) || answer.text !== PROOF.text || !near(answer.score, PROOF.score, 1)) throw new Error(`The graphics card gave wrong answers: ${JSON.stringify([scores, answer])}`);
  return [rank, qa];
}
