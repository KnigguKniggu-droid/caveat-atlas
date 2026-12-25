// Runs the small ONNX models. Works in a browser worker and in Node, so tests use the same code as the site.
import * as ort from 'onnxruntime-web/wasm';
import { Tokenizer } from '@huggingface/tokenizers';
export { ort };

const CACHE = 'caveat-atlas-models-1';
const inBrowser = typeof WorkerGlobalScope !== 'undefined';

ort.env.logLevel = 'error';
if (inBrowser) ort.env.wasm.wasmPaths = { mjs: '/vendor/ort-wasm-simd-threaded.mjs', wasm: '/vendor/ort-wasm-simd-threaded.wasm' };
// Without cross-origin isolation the browser forbids shared memory, so one thread is the only option.
export const threads = !inBrowser ? 4 : self.crossOriginIsolated ? Math.max(1, Math.min(8, Math.ceil((navigator.hardwareConcurrency || 4) / 2))) : 1;
ort.env.wasm.numThreads = threads;

/** Reads a file once from the network, then from the browser's own cache. `onBytes` gets each new chunk size. */
export async function bytes(url, onBytes) {
  const store = inBrowser && 'caches' in self ? await caches.open(CACHE).catch(() => null) : null;
  const hit = await store?.match(url);
  if (hit) { const buffer = await hit.arrayBuffer(); onBytes(buffer.byteLength); return new Uint8Array(buffer); }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Model file failed to load (${response.status}).`);
  const chunks = []; let size = 0;
  for (const reader = response.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); size += value.length; onBytes(value.length);
  }
  const data = new Uint8Array(size); let at = 0;
  for (const chunk of chunks) { data.set(chunk, at); at += chunk.length; }
  // A full or blocked cache must not stop the check.
  await store?.put(url, new Response(data, { headers: { 'Content-Type': 'application/octet-stream' } })).catch(() => {});
  return data;
}
export const json = async (url, onBytes) => JSON.parse(new TextDecoder().decode(await bytes(url, onBytes)));

export class Model {
  /** @param {{ base: string, file?: string, maxLength?: number }} spec */
  static async load(spec, onBytes = () => {}, read = { bytes, json }) {
    const [config, tokenizer, settings, weights] = await Promise.all([
      read.json(`${spec.base}/config.json`, onBytes), read.json(`${spec.base}/tokenizer.json`, onBytes),
      read.json(`${spec.base}/tokenizer_config.json`, onBytes), read.bytes(`${spec.base}/${spec.file ?? 'onnx/model_quantized.onnx'}`, onBytes),
    ]);
    const session = await ort.InferenceSession.create(weights, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    return new Model(session, new Tokenizer(tokenizer, settings), config, spec.maxLength ?? 256);
  }

  constructor(session, tokenizer, config, maxLength) {
    Object.assign(this, { session, tokenizer, config, maxLength });
    this.pad = config.pad_token_id ?? 0;
    this.sep = tokenizer.token_to_id('[SEP]') ?? tokenizer.token_to_id('</s>');
  }

  encode(text, pair) {
    const { ids, token_type_ids } = this.tokenizer.encode(text, { text_pair: pair ?? null, return_token_type_ids: true });
    if (ids.length <= this.maxLength) return { ids, types: token_type_ids };
    return { ids: [...ids.slice(0, this.maxLength - 1), this.sep], types: token_type_ids.slice(0, this.maxLength) };
  }

  /** Runs encoded rows in batches of similar length, so short sentences do not pay for long ones. */
  async run(rows, onBatch, batchSize = 16) {
    const order = rows.map((_, i) => i).sort((a, b) => rows[a].ids.length - rows[b].ids.length), out = new Array(rows.length);
    for (let i = 0; i < order.length; i += batchSize) {
      const batch = order.slice(i, i + batchSize), width = Math.max(...batch.map(j => rows[j].ids.length)), n = batch.length * width;
      const ids = new BigInt64Array(n).fill(BigInt(this.pad)), mask = new BigInt64Array(n), types = new BigInt64Array(n);
      batch.forEach((j, r) => rows[j].ids.forEach((id, c) => { const k = r * width + c; ids[k] = BigInt(id); mask[k] = 1n; types[k] = BigInt(rows[j].types?.[c] ?? 0); }));
      const all = { input_ids: ids, attention_mask: mask, token_type_ids: types };
      const feeds = Object.fromEntries(this.session.inputNames.map(name => [name, new ort.Tensor('int64', all[name], [batch.length, width])]));
      const result = await this.session.run(feeds);
      onBatch(batch, width, result, out);
      for (const tensor of Object.values(result)) tensor.dispose();
    }
    return out;
  }

  /** One relevance number for each [claim, sentence]. */
  score(pairs) {
    return this.run(pairs.map(([a, b]) => this.encode(a, b)), (batch, _, { logits }, out) => batch.forEach((j, r) => { out[j] = logits.data[r]; }), 32);
  }

  /** Class probabilities for each [premise, hypothesis] pair, keyed by the model's own label names. */
  classify(pairs) {
    const labels = Object.values(this.config.id2label);
    return this.run(pairs.map(([a, b]) => this.encode(a, b)), (batch, _, { logits }, out) => batch.forEach((j, r) => {
      const row = Array.from(logits.data.subarray(r * labels.length, (r + 1) * labels.length)), top = Math.max(...row), e = row.map(x => Math.exp(x - top)), sum = e.reduce((x, y) => x + y);
      out[j] = Object.fromEntries(labels.map((name, i) => [name, e[i] / sum]));
    }));
  }

  /** Best answer span for each [question, context]. `none` is the score of "no answer"; `score > none` means an answer. */
  answer(pairs, maxTokens = 24) {
    const rows = pairs.map(([q, c]) => this.encode(q, c));
    return this.run(rows, (batch, width, result, out) => {
      const start = result.start_logits.data, end = result.end_logits.data;
      batch.forEach((j, r) => {
        const { ids } = rows[j], first = ids.indexOf(this.sep) + 2, last = ids.length - 1, o = r * width;
        let best = { score: -Infinity, a: 0, b: 0 };
        for (let a = first; a < last; a++) for (let b = a; b < Math.min(last, a + maxTokens); b++) { const score = start[o + a] + end[o + b]; if (score > best.score) best = { score, a, b }; }
        const text = this.tokenizer.decode(ids.slice(best.a, best.b + 1), { skip_special_tokens: true }).trim();
        const at = text ? pairs[j][1].indexOf(text) : -1;
        out[j] = { text: at < 0 ? '' : text, at, score: best.score, none: start[o] + end[o] };
      });
    }, 8);
  }
}
