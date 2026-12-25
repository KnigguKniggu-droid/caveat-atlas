// The switch "Use my graphics card": who sees it, what the page remembers, which worker opens, and what the page says afterwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers.mjs';

const { CHECKED, NEXT, READY, hasCard, remember, remembered, where } = await load('src/check/card.ts');
const { Engine } = await load('src/check/engine.ts');

const adapter = (extra = {}) => ({ requestAdapter: async () => ({ info: {}, features: new Set(['shader-f16']), ...extra }) });
test('only a real card with 16-bit floats shows the switch', async () => {
  assert.equal(await hasCard(adapter()), true);
  assert.equal(await hasCard(adapter({ features: new Set() })), false);
  assert.equal(await hasCard(adapter({ info: { isFallbackAdapter: true } })), false);
  assert.equal(await hasCard({ requestAdapter: async () => null }), false);
  assert.equal(await hasCard({ requestAdapter: async () => { throw new Error('blocked'); } }), false);
  assert.equal(await hasCard(undefined), false);
});

test('the choice is off until it is turned on, and a blocked store is off', () => {
  const m = new Map(), store = () => ({ getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }), blocked = () => { throw new Error('SecurityError'); };
  assert.equal(remembered(store), false); remember(true, store); assert.equal(remembered(store), true); remember(false, store); assert.equal(remembered(store), false); assert.equal(m.size, 0);
  assert.equal(remembered(blocked), false); assert.doesNotThrow(() => remember(true, blocked));
});

test('the words say where the check ran', () => {
  assert.equal(CHECKED[where(false, false)], 'Checked on this device');
  assert.equal(READY[where(false, false)], 'The AI is ready: run it live on this device.');
  assert.equal(NEXT[where(false, false)], '');
  assert.match(CHECKED[where(true, true)], /on your graphics card/);
  assert.match(CHECKED[where(true, false)], /could not run the AI models, so your processor did this check/);
});

/** A stand-in for the browser's Worker. */
function workers() {
  const all = []; globalThis.Worker = class { constructor(url) { this.url = url; this.got = []; all.push(this); } postMessage(m) { this.got.push(m); } terminate() { this.dead = true; } answer(id, card) { if (card !== undefined) this.onmessage({ data: { id, type: 'path', card } }); this.onmessage({ data: { id, type: 'result', result: { rows: [] } } }); } };
  return all;
}
const paper = { sections: [] };

test('with the switch off, only the normal worker opens', async () => {
  const all = workers(), e = new Engine(); e.use(false); const job = e.check('a claim', paper);
  assert.deepEqual(all.map(w => w.url), ['/engine/worker.js']); all[0].answer(1); await job; assert.equal(e.card, false); assert.equal(e.ready, true);
});
test('with the switch on, the graphics worker opens and the page learns that the card did the work', async () => {
  const all = workers(), e = new Engine(); e.use(true); assert.equal(all.length, 0); const job = e.check('a claim', paper);
  assert.deepEqual(all.map(w => w.url), ['/engine/gpu-worker.js']); all[0].answer(1, true); await job; assert.equal(e.card, true);
});
test('a check that runs while the switch moves goes on in the new worker', async () => {
  const all = workers(), e = new Engine(), warm = e.warm(() => {}), job = e.check('a claim', paper); e.use(true);
  await assert.rejects(warm, { name: 'AbortError' }); assert.equal(all[0].dead, true); assert.equal(all[1].url, '/engine/gpu-worker.js');
  assert.deepEqual(all[1].got.map(m => [m.id, m.type, m.claim]), [[2, 'check', 'a claim']]); all[1].answer(2, true); await job;
});
test('when the graphics worker cannot start, the normal worker takes its work', async () => {
  const all = workers(), e = new Engine(); e.use(true); const job = e.check('a claim', paper);
  all[0].onerror({ preventDefault() {} }); assert.equal(all[1].url, '/engine/worker.js'); assert.equal(all[1].got[0].claim, 'a claim');
  all[1].answer(1); await job; assert.equal(e.card, false); assert.equal(e.asked, true);
  all[1].onerror({ preventDefault() {} }); const next = e.check('another', paper); assert.equal(all[2].url, '/engine/worker.js'); all[2].onerror({ preventDefault() {} }); await assert.rejects(next, /could not start/);
});
