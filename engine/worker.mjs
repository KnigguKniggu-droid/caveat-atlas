import { Model } from './runtime.mjs';
import { check } from './check.mjs';
import { MODELS } from './models.mjs';

/** The same pairs in the same order give the same numbers, so the last answers are kept. Whole lists only: 8-bit scores move when a batch changes. */
const keep = (run, most = 96) => { const seen = new Map(); return pairs => { const key = JSON.stringify(pairs), hit = seen.get(key) ?? run(pairs); seen.delete(key); seen.set(key, hit); hit.catch(() => seen.delete(key)); if (seen.size > most) seen.delete(seen.keys().next().value); return hit; }; };

let loading = null, watchers = new Set();
// build.mjs makes two workers from this file. worker.js has USE_GPU false and holds no graphics code. The page opens gpu-worker.js only when the visitor turns the switch on.
// There, one failure on the graphics card moves the worker to the 8-bit models on the processor for good.
let noCard = false, onCard = false;
function load() {
  if (loading) return loading;
  const total = MODELS.reduce((n, m) => n + m.bytes, 0); let done = 0;
  const onBytes = n => { done += n; for (const f of watchers) f({ step: 'models', done: Math.min(done, total), total }); };
  loading = (async () => {
    if (USE_GPU && !noCard) try {
      const gpu = await import('./gpu.mjs');
      if (await gpu.usable()) { const both = await gpu.loadOnGpu(onBytes); onCard = true; return both; }
    } catch (error) { noCard = true; done = 0; console.warn('The graphics card is not used:', error); }
    const out = []; for (const m of MODELS) out.push(await Model.load(m, onBytes)); return out; })().then(([rank, qa]) => ({
    rank: keep(pairs => rank.score(pairs)), qaAll: keep(pairs => qa.answer(pairs)),
    qa: async (question, context) => { const [a] = await qa.answer([[question, context]]); return { answer: a.text, noAnswer: 1 / (1 + Math.exp(a.score - a.none)) }; },
  }));
  loading.catch(() => { loading = null; });
  return loading;
}

// One job at a time: the models keep state between runs and cannot be shared by two checks.
let tail = Promise.resolve();
self.onmessage = event => { tail = tail.then(() => handle(event.data)); };

async function handle(data) {
  const progress = p => self.postMessage({ id: data.id, type: 'progress', progress: p });
  try {
    watchers.add(progress);
    const models = await load(); watchers.delete(progress);
    if (USE_GPU) self.postMessage({ id: data.id, type: 'path', card: onCard });
    if (data.type === 'warm') {
      // The first run of each model compiles and allocates. Do it before the visitor asks.
      await Promise.all([models.rank([['warm up', 'Warm up.']]), models.qaAll([['What?', 'Warm up.']])]);
      return self.postMessage({ id: data.id, type: 'result', result: null });
    }
    self.postMessage({ id: data.id, type: 'result', result: await check(data, models, progress) });
  } catch (error) {
    watchers.delete(progress);
    if (USE_GPU && onCard) { console.warn('The graphics card stopped, so this runs again on the processor:', error); noCard = true; onCard = false; loading = null; return handle(data); }
    console.error(error);
    self.postMessage({ id: data.id, type: 'error', message: navigator.onLine === false ? 'You are offline, so the AI models could not load.' : 'The AI models could not finish on this device. Try again, or use a desktop browser.' });
  }
}
