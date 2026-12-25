import { Model } from './runtime.mjs';
import { check } from './check.mjs';
import { MODELS } from './models.mjs';

let loading = null, watchers = new Set();
function load() {
  if (loading) return loading;
  const total = MODELS.reduce((n, m) => n + m.bytes, 0); let done = 0;
  const onBytes = n => { done += n; for (const f of watchers) f({ step: 'models', done: Math.min(done, total), total }); };
  loading = (async () => { const out = []; for (const m of MODELS) out.push(await Model.load(m, onBytes)); return out; })().then(([rank, qa, nli]) => ({
    rank: pairs => rank.score(pairs), nli: pairs => nli.classify(pairs), qaAll: pairs => qa.answer(pairs),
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
    if (data.type === 'warm') {
      // The first run of each model compiles and allocates. Do it before the visitor asks.
      await Promise.all([models.rank([['warm up', 'Warm up.']]), models.nli([['Warm up.', 'warm up']]), models.qaAll([['What?', 'Warm up.']])]);
      return self.postMessage({ id: data.id, type: 'result', result: null });
    }
    self.postMessage({ id: data.id, type: 'result', result: await check(data, models, progress) });
  } catch (error) {
    watchers.delete(progress); console.error(error);
    self.postMessage({ id: data.id, type: 'error', message: navigator.onLine === false ? 'You are offline, so the AI models could not load.' : 'The AI models could not finish on this device. Try again, or use a desktop browser.' });
  }
}
