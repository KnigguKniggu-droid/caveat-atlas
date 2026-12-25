// The quality gate: runs the engine on 108 labelled practice claims and fails when it does worse than its record. No browser.
//   npm run gate                       compare with tests/sets/practice-record.json
//   npm run gate -- --record           write a new record; refuses when a number got worse
//   npm run gate -- --record --lower   write it even then
//   more options: --site <address> for the paper text, --engine <folder> for another copy of engine/, --workers <n>
// Exit code 1: the engine got worse. Exit code 2: the gate could not run, for example because a paper did not load.
import fs from 'node:fs';
import path from 'node:path';
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const self = fileURLToPath(import.meta.url), at = p => fileURLToPath(new URL(`../${p}`, import.meta.url));
const RECORD = at('tests/sets/practice-record.json'), CACHE = at('.gate/papers'), ANSWERS = at('.gate/answers'), KEYS = ['population', 'method', 'setting', 'measure', 'value'];
const SLOWER = 3; // a check may take this many times its recorded time

if (process.argv[2] === '--child') await child(process.argv[3]); else await main();

// ---------- one process: loads the models once, then checks every claim of the papers it is given ----------
async function child(engine) {
  const web = globalThis.fetch; let script = '';
  globalThis.fetch = async (u, o) => { const s = String(u?.url ?? u); if (!s.startsWith('file:')) return web(u, o); if (s.endsWith('.mjs')) script = s; return new Response(fs.readFileSync(new URL(s)), { headers: { 'Content-Type': s.endsWith('.wasm') ? 'application/wasm' : 'text/javascript' } }); };
  URL.createObjectURL = () => script;
  const { Model, ort } = await import('../engine/runtime.mjs'), { MODELS } = await import('../engine/models.mjs'), { check } = await import(pathToFileURL(path.join(engine, 'check.mjs')).href);
  ort.env.wasm.numThreads = 1; // the processes share the cores
  const disk = u => at(`public${u}`), read = { bytes: async u => new Uint8Array(fs.readFileSync(disk(u))), json: async u => JSON.parse(fs.readFileSync(disk(u), 'utf8')) };
  const [R, A] = [await Model.load(MODELS[0], () => {}, read), await Model.load(MODELS[1], () => {}, read)];
  // The same question to the same model always gives the same answer, so answers stay on disk with the time they took. That time counts in every later run.
  const code = `${ort.env.versions.web} ${fs.readFileSync(at('engine/runtime.mjs'), 'utf8')}`; let saved = 0;
  const keep = (base, run) => async pairs => {
    const file = path.join(ANSWERS, `${createHash('sha256').update(JSON.stringify([code, base, pairs])).digest('hex').slice(0, 32)}.json`);
    if (fs.existsSync(file)) { const { ms, answers } = JSON.parse(fs.readFileSync(file, 'utf8')); saved += ms; return answers; }
    const t = performance.now(), answers = await run(pairs), ms = performance.now() - t;
    if (answers.every(a => Number.isFinite(a.score ?? a) && Number.isFinite(a.none ?? 0))) { fs.writeFileSync(`${file}.${process.pid}`, JSON.stringify({ ms, answers })); fs.renameSync(`${file}.${process.pid}`, file); }
    return answers;
  };
  const rank = keep(MODELS[0].base, p => R.score(p)), qaAll = keep(MODELS[1].base, p => A.answer(p));
  const models = { rank, qaAll, qa: async (q, c) => { const [a] = await qaAll([[q, c]]); return { answer: a.text, noAnswer: 1 / (1 + Math.exp(a.score - a.none)) }; } };
  // One fixed job shows how fast this computer is now, so a slow computer gets a longer limit.
  const job = Array.from({ length: 8 }, () => ['Who took part in the study?', 'Sixty people between 18 and 30 years old took part in the study, and each of them slept in the laboratory for two nights in a row. '.repeat(3)]), speed = [];
  for (let i = 0; i < 4; i++) { const t = performance.now(); await A.answer(job); speed.push(performance.now() - t); }
  process.on('message', async ({ paper, claims }) => {
    const { sections } = JSON.parse(fs.readFileSync(paper, 'utf8')), input = sections.map(({ heading, ...s }) => ({ ...s, title: heading })), text = new Map(sections.flatMap(s => s.sentences.map(x => [x.id, x.text]))), out = [];
    for (const { id, claim } of claims) {
      saved = 0; const t = performance.now(), r = await check({ claim, sections: input }, models).catch(e => ({ error: e.stack })), ms = performance.now() - t + saved;
      if (r.error) { out.push({ id, error: r.error }); continue; }
      const exact = q => q.quote.trim().length > 1 && !!text.get(q.sentenceId)?.includes(q.quote), bad = [];
      for (const x of r.rows) if (x.paper?.quote ? !exact(x.paper) : x.claim && x.status !== 'not-stated') bad.push(`${x.key}: ${x.paper?.quote ? `“${x.paper.quote}” is not in the paper` : `${x.status} without a quote`}`);
      for (const n of r.notes ?? []) if (n.quote && !exact(n)) bad.push(`note (${n.kind}): “${n.quote}” is not in the paper`);
      out.push({ id, ms, bad, marks: KEYS.map(k => { const x = r.rows.find(x => x.key === k); return !x?.claim ? '-' : x.status === 'same' ? 'S' : x.status === 'different' ? 'D' : '?'; }).join('') });
    }
    process.send({ out });
  });
  process.send({ ready: Math.min(...speed) });
}

// ---------- the run ----------
async function main() {
  const args = process.argv.slice(2), option = (name, or) => { const i = args.indexOf(name); return i < 0 ? or : args[i + 1]; };
  const stop = text => { console.error(`The gate could not run: ${text}`); process.exit(2); };
  const site = option('--site', 'https://caveat-atlas.vercel.app').replace(/\/$/, ''), engine = path.resolve(option('--engine', at('engine'))), workers = Number(option('--workers', 4));
  const began = performance.now(), { claims } = JSON.parse(fs.readFileSync(at('tests/sets/practice.json'), 'utf8')), ids = [...new Set(claims.map(c => c.paper))];
  if (!fs.existsSync(at('public/models/v1'))) stop('the AI models are missing. Run npm run models first.');

  const file = id => path.join(CACHE, `${id}.json`), queue = ids.filter(id => !fs.existsSync(file(id))), wait = ms => new Promise(done => setTimeout(done, ms));
  for (const folder of [CACHE, ANSWERS]) fs.mkdirSync(folder, { recursive: true }); if (queue.length) console.log(`Reading ${queue.length} papers from ${site}`);
  const load = async id => {
    for (let n = 1; ; n++) try {
      const d = await (await fetch(`${site}/api/paper?id=${id}`, { signal: AbortSignal.timeout(40_000) })).json();
      // A source that is down for a moment gives only the abstract. That must not stay in the cache.
      if (!d.ok || d.coverage !== 'full_text') throw new Error(d.message ?? 'only the abstract came back');
      return fs.writeFileSync(file(id), JSON.stringify({ sections: d.sections }));
    } catch (error) { if (n === 4) stop(`${id} did not load: ${error.message}`); await wait(2000 * n); }
  };
  await Promise.all([1, 2, 3].map(async () => { while (queue.length) await load(queue.shift()); }));

  const work = ids.map(id => ({ paper: file(id), claims: claims.filter(c => c.paper === id).map(({ id, claim }) => ({ id, claim })) })), got = {}, speeds = [];
  await Promise.all(Array.from({ length: Math.min(workers, work.length) }, () => new Promise(done => {
    const p = fork(self, ['--child', engine]); let finished = false;
    p.on('message', m => { if (m.ready) speeds.push(m.ready); for (const r of m.out ?? []) got[r.id] = r; const next = work.shift(); if (next) p.send(next); else { finished = true; p.kill(); done(); } });
    p.on('exit', code => { if (!finished) stop(`a process ended early (${code}).`); });
  })));
  const broken = claims.filter(c => got[c.id].error); if (broken.length) stop(`the engine threw an error on ${broken.map(c => c.id).join(', ')}\n${got[broken[0].id].error}`);

  // ---------- counting ----------
  const LETTER = { same: 'S', different: 'D', 'not-confirmed': '?', 'not-in-claim': '-' }, NAME = { S: 'Same', D: 'Different', '?': 'Not confirmed', '-': 'not read in the claim' };
  const middle = list => list.toSorted((a, b) => a - b)[list.length >> 1], gold = (c, i) => LETTER[c.labels[KEYS[i]].status];
  const tally = keys => { const n = { real: 0, found: 0, saidDifferent: 0, wrongDifferent: 0, saidSame: 0, rightSame: 0 }; for (const c of claims) for (const i of keys) { const g = gold(c, i), m = got[c.id].marks[i]; if (g === 'D') { n.real++; if (m === 'D') n.found++; } if (m === 'D') { n.saidDifferent++; if (g !== 'D') n.wrongDifferent++; } if (m === 'S') { n.saidSame++; if (g === 'S') n.rightSame++; } } return n; };
  const all = tally([0, 1, 2, 3, 4]), conditions = Object.fromEntries(KEYS.map((k, i) => [k, tally([i])])), times = claims.map(c => got[c.id].ms);
  const now = { date: new Date().toISOString().slice(0, 10), ...all, middleMs: Math.round(middle(times)), slowestMs: Math.round(Math.max(...times)), fixedJobMs: Math.round(middle(speeds)) };
  const papers = Object.fromEntries(ids.map(id => [id, createHash('sha256').update(fs.readFileSync(file(id))).digest('hex').slice(0, 12)])), marks = Object.fromEntries(claims.map(c => [c.id, got[c.id].marks]));
  const old = fs.existsSync(RECORD) ? JSON.parse(fs.readFileSync(RECORD, 'utf8')) : null;

  const row = (name, n, o) => [name, `${n.found} of ${n.real}`, o ? `${o.found}` : '-', `${n.wrongDifferent} of ${n.saidDifferent}`, o ? `${o.wrongDifferent}` : '-', `${n.rightSame} of ${n.saidSame}`, o ? `${o.rightSame} of ${o.saidSame}` : '-'];
  const table = [['Condition', 'Differences found', 'record', 'Different, but wrong', 'record', 'Same, and right', 'record'], ...KEYS.map(k => row(k, conditions[k], old?.conditions[k])), row('all', all, old)];
  const wide = table[0].map((_, i) => Math.max(...table.map(r => r[i].length)));
  console.log(`\n${claims.length} practice claims, ${ids.length} papers, engine ${path.relative(process.cwd(), engine) || engine}\n`); for (const r of table) console.log(r.map((x, i) => x.padEnd(wide[i])).join('  ').trimEnd());
  console.log(`\nOne check: middle ${now.middleMs} ms, slowest ${now.slowestMs} ms${old ? ` (record ${old.middleMs} and ${old.slowestMs} ms)` : ''}. Fixed model job: ${now.fixedJobMs} ms${old ? ` (record ${old.fixedJobMs} ms)` : ''}. Whole run: ${Math.round((performance.now() - began) / 1000)} s.`);

  // ---------- the verdict ----------
  const fails = [], lower = [], quotes = claims.flatMap(c => got[c.id].bad.map(b => `${c.id} ${b}`));
  if (quotes.length) fails.push(`${quotes.length} quotes are not word for word in the paper:\n    ${quotes.join('\n    ')}`);
  if (old) {
    if (old.found > all.found) lower.push(`${all.found} real differences found, the record is ${old.found}.`);
    if (old.wrongDifferent < all.wrongDifferent) lower.push(`${all.wrongDifferent} Different labels are wrong, the record is ${old.wrongDifferent}.`);
    if (old.rightSame > all.rightSame) lower.push(`${all.rightSame} Same labels are right, the record is ${old.rightSame}.`);
    const limit = SLOWER * Math.max(1, now.fixedJobMs / old.fixedJobMs);
    for (const [k, name] of [['middleMs', 'The middle check'], ['slowestMs', 'The slowest check']]) if (now[k] > old[k] * limit) lower.push(`${name} takes ${now[k]} ms. The limit on this computer is ${Math.round(old[k] * limit)} ms.`);
    const missing = claims.filter(c => !old.marks[c.id]).length + Object.keys(old.marks).filter(id => !marks[id]).length; if (missing) lower.push(`The practice set changed: ${missing} claims are not in both the set and the record.`);
    fails.push(...lower);
    // Right is 0, an answer left open is 1, a wrong Same or Different is 2. A row got worse when its number went up.
    const harm = (g, m) => g === m ? 0 : m === 'S' || m === 'D' ? 2 : 1, worse = [], better = [];
    for (const c of claims) if (old.marks[c.id]) KEYS.forEach((k, i) => { const g = gold(c, i), a = old.marks[c.id][i], b = marks[c.id][i], d = harm(g, b) - harm(g, a); if (d) (d > 0 ? worse : better).push(`  ${c.id} ${k}: ${NAME[a]} -> ${NAME[b]}, the label is ${NAME[g]}${c.labels[k].claim_words ? ` (“${c.labels[k].claim_words}”)` : ''}`); });
    console.log(worse.length ? `\nRows that got worse than the record (${worse.length}):\n${worse.join('\n')}` : '\nNo row got worse than the record.'); if (better.length) console.log(`${better.length} rows got better.`);
    const moved = ids.filter(id => old.papers[id] !== papers[id]); if (moved.length) console.log(`Note: the text of ${moved.length} papers is not the text of the record, so a change can come from the paper: ${moved.join(', ')}`);
  }
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Quality gate: ${fails.length ? 'failed' : 'passed'}\n\n${table.map((r, i) => `| ${r.join(' | ')} |${i ? '' : `\n|${'---|'.repeat(r.length)}`}`).join('\n')}\n\n${fails.map(f => `- ${f}`).join('\n')}\n`);

  if (args.includes('--record')) {
    if (quotes.length) { console.log(`\nNOT RECORDED. ${fails[0]}`); process.exit(1); }
    if (lower.length && !args.includes('--lower')) { console.log(`\nNOT RECORDED. This run is worse than the record. Add --lower if you want that.\n  ${lower.join('\n  ')}`); process.exit(1); }
    fs.writeFileSync(RECORD, `${JSON.stringify({ about: 'Written by npm run gate -- --record. The engine must do at least this well. marks: one letter for each of population, method, setting, measure and value. S Same, D Different, ? Not confirmed, - not read in the claim. papers: a short hash of the text we used.', ...now, conditions, marks, papers }, null, 1)}\n`);
    console.log(`\nRECORDED in ${path.relative(process.cwd(), RECORD)}`); process.exit(0);
  }
  if (!old) stop('there is no record yet. Run npm run gate -- --record first.');
  console.log(fails.length ? `\nFAIL\n  ${fails.join('\n  ')}` : '\nPASS'); process.exit(fails.length ? 1 : 0);
}
