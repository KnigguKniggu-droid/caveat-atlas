// Records what the two models really did in one check, sentence by sentence, for the page that explains it.
//   node scripts/trace.mjs            writes public/examples/trace/<example>.json for the built-in examples
import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { check } from '../engine/check.mjs';
import { Model } from '../engine/runtime.mjs';
import { MODELS } from '../engine/models.mjs';
import { load } from '../tests/helpers.mjs';

// The runtime asks for its files with fetch. In Node they are on the disk.
const web = globalThis.fetch; let script = '';
globalThis.fetch = async (u, o) => { const s = String(u?.url ?? u); if (!s.startsWith('file:')) return web(u, o); if (s.endsWith('.mjs')) script = s; return new Response(readFileSync(new URL(s)), { headers: { 'Content-Type': s.endsWith('.wasm') ? 'application/wasm' : 'text/javascript' } }); };
URL.createObjectURL = () => script;
const read = { bytes: async p => new Uint8Array(await readFile(`public${p}`)), json: async p => JSON.parse(await readFile(`public${p}`, 'utf8')) };
const [rank, qa] = [await Model.load(MODELS[0], () => {}, read), await Model.load(MODELS[1], () => {}, read)];
const round = (n, by = 100) => Math.round(n * by) / by, to = 'public/examples/trace';
const { verify } = await load('src/check/verify.ts');
await mkdir(to, { recursive: true });
for (const slug of ['handwriting', 'fasting', 'blue-light', 'phone', 'learning-styles']) {
  const { claim, paper } = JSON.parse(await readFile(`public/examples/${slug}.json`, 'utf8')), calls = [];
  const sentences = paper.sections.flatMap(s => s.sentences.map(x => ({ id: x.id, text: x.text, type: s.type, kind: s.kind, section: s.title ?? s.heading ?? '' })));
  const id = text => sentences.find(s => s.text === text)?.id ?? null;
  const models = {
    rank: async pairs => { const out = Array.from(await rank.score(pairs)); calls.push({ model: 'ranker', question: pairs[0][0], sentences: pairs.map(([, t], i) => ({ id: id(t), score: round(out[i]) })) }); return out; },
    qaAll: async pairs => { const out = await qa.answer(pairs); calls.push({ model: 'reader', question: pairs[0][0], sentences: pairs.map(([, t], i) => ({ id: id(t), words: out[i].text, sure: round(out[i].score - out[i].none) })) }); return out; },
  };
  // The page shows a row only after this gate: the quote must be in the paper word for word.
  const result = verify(await check({ claim, sections: paper.sections }, models), claim, paper);
  // For the picture only: the ranker's score of every sentence against the whole claim. The check itself scores only the sentences listed in `calls`.
  const scores = []; for (let i = 0; i < sentences.length; i += 16) scores.push(...await rank.score(sentences.slice(i, i + 16).map(s => [claim, s.text])));
  sentences.forEach((s, i) => { s.score = round(scores[i]); });
  await writeFile(`${to}/${slug}.json`, JSON.stringify({ claim, title: paper.title, doi: paper.doi, licence: paper.licence, read: result.sentences, sentences, calls, rows: result.rows, notes: result.notes }));
  const top = [...sentences].sort((a, b) => b.score - a.score).slice(0, 2);
  console.log(slug, sentences.length, 'sentences,', result.sentences, 'compared,', calls.length, 'model calls,', result.rows.map(r => `${r.key}:${r.status}`).join(' '), '| top:', top.map(t => `${t.score} ${t.text.slice(0, 80)}`).join(' / '));
}
process.exit(0);
