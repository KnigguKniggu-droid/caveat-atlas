#!/usr/bin/env node
// One command that tests everything a visitor can reach.
//   node scripts/audit.mjs [address] [--only=code,papers,quotes,browser] [--out=folder] [--shots]
// The address is http://localhost:3000 unless given. Exit code 1 means a check failed.
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserChecks } from './audit/browser.mjs';
import { sleep } from './audit/chrome.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.env.AUDIT_ROOT ?? path.join(here, '..'));
const flags = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--')).map(a => a.slice(2).split('=')));
const base = new URL(process.argv.slice(2).find(a => !a.startsWith('--')) ?? 'http://localhost:3000').href;
const local = /^(localhost|127\.)/.test(new URL(base).hostname);
const only = flags.only?.split(',') ?? ['code', 'papers', 'quotes', 'browser'];
const out = path.resolve(flags.out ?? path.join(root, 'audit-report'));
const started = Date.now();
const checks = [], notes = {};

function check(area, name, ok, detail = []) {
  checks.push({ area, name, ok: Boolean(ok), detail: ok ? (Array.isArray(detail) ? '' : detail) : [detail].flat().filter(Boolean).slice(0, 12), at: Date.now() - started });
}
check.note = (name, value) => { notes[name] = value; };

function command(args, env = {}) {
  return new Promise(done => {
    let text = '';
    const p = spawn(process.execPath, args, { cwd: root, env: { ...process.env, ...env } });
    p.stdout.on('data', d => (text += d)); p.stderr.on('data', d => (text += d));
    const timer = setTimeout(() => p.kill(), 120_000);
    p.on('close', code => { clearTimeout(timer); done({ code, text }); });
  });
}

async function code() {
  const tests = path.join(here, '..', 'tests');
  const files = readdirSync(tests).filter(f => f.endsWith('.test.mjs')).map(f => path.join(tests, f));
  await Promise.all([
    command([path.join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--incremental', 'false']).then(r => check('code', 'Types are correct', r.code === 0, r.text.trim().split('\n').slice(0, 12))),
    command(['--test', '--test-reporter=tap', ...files], { AUDIT_ROOT: root, NODE_NO_WARNINGS: '1' }).then(r => {
      const failed = [...r.text.matchAll(/^not ok \d+ - (.+)$/gm)].map(m => m[1]);
      check('code', 'Unit tests pass', r.code === 0, failed.length ? failed : r.code ? r.text.slice(-600) : `${r.text.match(/^# pass (\d+)/m)?.[1]} tests`);
    }),
  ]);
}

/** Asks the paper service the way the page does. */
async function ask(id, query = `?id=${encodeURIComponent(id)}`, method = 'GET') {
  const t0 = Date.now();
  const response = await fetch(new URL(`/api/paper${query}`, base), { method, signal: AbortSignal.timeout(35_000) });
  const text = await response.text();
  let body = null; try { body = JSON.parse(text); } catch { /* an HTML error page */ }
  const sections = body?.sections ?? body?.paper?.sections ?? [], sentences = sections.flatMap(s => s.sentences ?? []);
  return { status: response.status, ms: Date.now() - t0, body, text, sections, sentences, title: body?.title ?? body?.paper?.title ?? '', coverage: body?.coverage ?? body?.paper?.coverage ?? '', error: body?.error ?? body?.message ?? '' };
}

async function papers() {
  const list = JSON.parse(readFileSync(path.join(here, 'audit/papers.json'), 'utf8')), times = [];
  const each = async (kind, item, judge) => {
    const id = item.id ?? item;
    try {
      const r = await ask(id);
      times.push(r.ms);
      const bad = judge(r).filter(Boolean);
      check('papers', `${kind}: ${id.trim() || '(empty)'}`, !bad.length, bad.length ? bad : `${r.status}, ${r.coverage || r.error}, ${r.sentences.length} sentences, ${r.ms} ms`);
    } catch (error) { check('papers', `${kind}: ${id}`, false, error.message); }
    await sleep(350); // NCBI allows three requests a second
  };
  const right = (r, item) => [r.status !== 200 && `status ${r.status} ${r.error || r.text.slice(0, 60)}`, item.title && !r.title.toLowerCase().includes(item.title.toLowerCase()) && `wrong title: "${r.title}"`];
  const sound = r => {
    const ids = r.sentences.map(s => s.id);
    return [new Set(ids).size !== ids.length && 'two sentences share an id', r.sentences.some(s => !s.text?.trim()) && 'an empty sentence', r.sentences.some(s => /<\/?[a-z][^>]*>/i.test(s.text) && /<\/(p|i|b|sup|sub|xref)>/i.test(s.text)) && 'markup left in a sentence',
      r.sentences.some(s => /&(amp|lt|gt|#\d+);/.test(s.text)) && 'an undecoded character code'];
  };
  await Promise.all([
    (async () => {
      for (const item of list.open) await each('open', item, r => [...right(r, item), !/full/.test(r.coverage) && `coverage "${r.coverage}"`, r.sentences.length < 40 && `${r.sentences.length} sentences`, item.says && !r.sentences.some(s => s.text.includes(item.says)) && `does not contain "${item.says}"`, ...sound(r)]);
      for (const item of list.retracted) await each('retracted', item, r => [...right(r, item), !/"(is_?)?retracted"\s*:\s*(true|"[^"]+)|retraction/i.test(JSON.stringify({ ...r.body, sections: 0, title: 0, attempts: 0, paper: { ...r.body?.paper, sections: 0, title: 0 } })) && 'nothing says that the paper was retracted', ...sound(r)]);
    })(),
    (async () => {
      for (const item of list.closed) await each('closed', item, r => r.status >= 400 && r.status < 500 ? [r.error.length < 15 && 'no clear message'] : [...right(r, item), /full/.test(r.coverage) && 'says full text for a paper that is not open', ...sound(r)]);
      for (const id of list.wrong) await each('wrong', id, r => [(r.status < 400 || r.status >= 500) && `status ${r.status}, not 4xx`, r.error.length < 15 && 'no clear message']);
      for (const id of list.hostile) await each('hostile', id, r => [(r.status < 400 || r.status >= 500) && `status ${r.status}, not 4xx`, !r.body && 'the answer is not JSON', /at \w+ \(|node_modules|\.ts:\d/.test(r.text) && 'shows a stack trace', r.ms > 3000 && `${r.ms} ms`]);
    })(),
  ]);
  for (const [name, query, method] of [
    ['no ID', ''], ['the same field twice', '?id=PMC4267717&id=PMC4272305'], ['an extra field, which would dodge the cache', '?id=PMC4267717&x=1'],
    ['a broken escape', '?id=%E0%A4%A'], ['a null character', '?id=10.1371%2Fjournal%00'], ['9,000 characters', `?id=10.1371%2F${'a'.repeat(9000)}`], ['a POST', '?id=PMC4267717', 'POST'],
  ]) {
    try { const r = await ask('', query, method); check('papers', `hostile: ${name}`, r.status >= 400 && r.status < 500, [`status ${r.status}`]); } catch (error) { check('papers', `hostile: ${name}`, false, error.message); }
  }
  const search = (body, type = 'application/json') => fetch(new URL('/api/search', base), { method: 'POST', headers: { 'content-type': type }, body, signal: AbortSignal.timeout(20_000) });
  if ((await search('{}')).status !== 404) {
    try {
      const r = await search(JSON.stringify({ claim: 'Handwriting helps children remember more than typing' })), b = await r.json();
      check('papers', 'search: a normal claim finds papers', r.status === 200 && b.candidates?.length > 2 && b.candidates.every(c => c.title && (c.doi || c.pmcid || c.url)), r.status === 200 ? `${b.candidates?.length} papers, sources ${JSON.stringify(b.sources)}` : `status ${r.status} ${b.message}`);
      if (b.sources) check.note('search sources', Object.entries(b.sources).map(([k, v]) => `${k} ${v}`).join(', '));
    } catch (error) { check('papers', 'search: a normal claim finds papers', false, error.message); }
    for (const [name, body, type] of [['nothing', '{}'], ['broken JSON', '{"claim":'], ['null', 'null'], ['a list', '{"claim":["a","b"]}'], ['one word', '{"claim":"tea"}'], ['another type', 'claim=tea', 'text/plain'], ['100,000 characters', JSON.stringify({ claim: 'tea '.repeat(25_000) })]]) {
      const r = await search(body, type), b = await r.json().catch(() => null);
      check('papers', `search, hostile: ${name}`, r.status >= 400 && r.status < 500 && b?.message?.length > 10, `status ${r.status}`);
    }
  }
  const get = query => fetch(new URL(query, base), { signal: AbortSignal.timeout(30_000) }), image = '/api/figure-image?file=';
  if ((await get('/api/figures')).status !== 404) {
    try {
      const r = await get('/api/figures?id=PMC4272305'), text = await r.text(), links = [...new Set(text.match(/\/api\/figure-image\?file=[^"\\]+/g) ?? [])];
      check('papers', 'figures: an open paper lists its images', r.status === 200 && links.length > 0, `status ${r.status}, ${links.length} images`);
      if (links.length) {
        const one = await get(links[0]), bytes = (await one.arrayBuffer()).byteLength;
        check('papers', 'figures: the first image loads', one.status === 200 && /^image\/(jpeg|png|gif|webp)$/.test(one.headers.get('content-type')) && /nosniff/.test(one.headers.get('x-content-type-options')) && bytes > 2000, `status ${one.status}, ${one.headers.get('content-type')}, ${bytes} bytes`);
      }
      const closed = await get('/api/figures?id=10.1109/cvpr.2016.90');
      // NCBI limits requests per address, so a 503 here can be true. It is noted, not failed.
      if (closed.status === 503) check.note('figures of a closed paper', 'status 503, a source refused or did not answer');
      else check('papers', 'figures: a closed paper has a clear answer', closed.status === 404, `status ${closed.status}`);
    } catch (error) { check('papers', 'figures: an open paper lists its images', false, error.message); }
    // This route fetches for the visitor, so it must reach nothing but the one public bucket.
    for (const [name, query] of [['another site', `${image}https://example.com/a.png`], ['a private address', `${image}http://169.254.169.254/latest/a.png`], ['a path upwards', `${image}PMC4272305.1/../../a.png`], ['an escaped path upwards', `${image}PMC4272305.1/%252e%252e%252fa.png`],
      ['an @ address', `${image}PMC4272305.1@example.com/a.png`], ['a script in an SVG', `${image}PMC4272305.1/a.svg`], ['a text file', `${image}PMC4272305.1/PMC4272305.1.txt`], ['a missing image', `${image}PMC4272305.1/none.png`], ['an extra field', `${image}PMC4272305.1/a.png&x=1`], ['a web address as an ID', '/api/figures?id=http://169.254.169.254/']]) {
      const r = await get(query), type = r.headers.get('content-type') ?? '';
      check('papers', `figures, hostile: ${name}`, r.status >= 400 && r.status < 500 && /json/.test(type), `status ${r.status} ${type}`);
    }
  }
  const page = await fetch(base), need = { 'cross-origin-opener-policy': /same-origin/, 'cross-origin-embedder-policy': /require-corp|credentialless/, 'x-content-type-options': /nosniff/ };
  check('papers', 'Page headers are set', Object.entries(need).every(([k, v]) => v.test(page.headers.get(k) ?? '')), Object.keys(need).map(k => `${k}: ${page.headers.get(k)}`));
  times.sort((a, b) => a - b);
  if (times.length) check.note('paper service, all requests', `middle ${times[times.length >> 1]} ms, slowest ${times.at(-1)} ms, ${times.length} requests`);
}

/** Every saved example must quote its own text and the live paper word for word, and must come from the engine. */
async function quotes() {
  const found = [];
  const look = dir => { for (const f of readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, f.name); if (f.isDirectory()) { if (!/node_modules|models|vendor|\.next/.test(f.name)) look(p); } else if (f.name.endsWith('.json')) try { const data = JSON.parse(readFileSync(p, 'utf8')); for (const x of [data].flat()) if (x?.claim && x.result?.rows && x.paper?.sections) found.push([f.name, x]); } catch { check('quotes', `${f.name} can be read`, false, 'broken JSON'); } } };
  for (const dir of ['src', 'public']) look(path.join(root, dir));
  check('quotes', 'Saved examples exist', found.length, found.length ? `${found.length} examples` : 'no JSON file with a claim, a paper and a result');
  for (const [file, x] of found) {
    const text = new Map(x.paper.sections.flatMap(s => s.sentences.map(t => [t.id, t.text]))), bad = [];
    for (const r of x.result.rows) {
      if (r.claim && (!r.claim.text.trim() || x.claim.slice(r.claim.start, r.claim.end) !== r.claim.text)) bad.push(`${r.key}: claim words are not at ${r.claim.start} to ${r.claim.end}`);
      if (r.paper && (!r.paper.quote.trim() || !text.get(r.paper.sentenceId)?.includes(r.paper.quote))) bad.push(`${r.key}: "${r.paper.quote.slice(0, 60)}" is not in sentence ${r.paper.sentenceId}`);
      if (/same|different/.test(r.status) && !(r.claim && r.paper)) bad.push(`${r.key}: says ${r.status} without both quotes`);
    }
    for (const n of x.result.notes ?? []) if (n.quote && !text.get(n.sentenceId)?.includes(n.quote)) bad.push(`note ${n.kind}: "${n.quote.slice(0, 60)}" is not in sentence ${n.sentenceId}`);
    check('quotes', `${file}: every quote is in its own text`, !bad.length, bad);
    check('quotes', `${file}: the result came from the engine`, x.result.ms?.total > 0, 'its run time is 0 ms, so it was written by hand');
    try {
      const r = await ask(x.paperId), missing = x.result.rows.filter(q => q.paper && !r.sentences.some(s => s.text.includes(q.paper.quote))).map(q => `${q.key}: "${q.paper.quote.slice(0, 70)}"`);
      check('quotes', `${file}: every quote is in the live paper`, r.status === 200 && !missing.length, r.status === 200 ? missing : `status ${r.status}`);
    } catch (error) { check('quotes', `${file}: every quote is in the live paper`, false, error.message); }
  }
}

mkdirSync(out, { recursive: true });
const shots = 'shots' in flags ? async (tab, name) => writeFileSync(path.join(out, `${name}.png`), await tab.shot()) : null;
const jobs = { code, papers, quotes, browser: () => browserChecks({ base, check, shots, liveMs: Number(process.env.AUDIT_LIVE_MS) || (local ? 45_000 : 150_000) }) };
await Promise.all(only.map(async name => { try { await jobs[name](); } catch (error) { check(name, `${name} checks ran to the end`, false, error.message); } }));

const failed = checks.filter(c => !c.ok), seconds = Math.round((Date.now() - started) / 100) / 10;
const areas = [...new Set(checks.map(c => c.area))].map(a => ({ area: a, passed: checks.filter(c => c.area === a && c.ok).length, failed: failed.filter(c => c.area === a).length }));
const report = { base, started: new Date(started).toISOString(), seconds, command: `node scripts/audit.mjs ${process.argv.slice(2).join(' ')}`, passed: checks.length - failed.length, failed: failed.length, areas, notes, checks };
const summary = [
  `${failed.length ? 'FAILED' : 'PASSED'}  ${base}  ${report.passed} passed, ${failed.length} failed, ${seconds} s`, '',
  ...areas.map(a => `  ${a.area.padEnd(9)} ${String(a.passed).padStart(3)} passed  ${String(a.failed).padStart(3)} failed`), '',
  ...failed.flatMap(c => [`x ${c.area}: ${c.name}`, ...c.detail.map(d => `    ${String(d).replace(/\s+/g, ' ').slice(0, 220)}`)]),
  ...Object.entries(notes).map(([k, v]) => `- ${k}: ${v}`), '',
].join('\n');
writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
writeFileSync(path.join(out, 'summary.txt'), summary);
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`\n${summary}\n\`\`\`\n`, { flag: 'a' });
process.exit(failed.length || !checks.length ? 1 : 0);
