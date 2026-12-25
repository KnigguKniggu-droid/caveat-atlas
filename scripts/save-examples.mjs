// Runs the shipped engine on the example claims in a real browser and saves its output.
// Needs the dev server and Chrome: npm run dev, then node scripts/save-examples.mjs
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { chrome, open } from './browser.mjs';

const base = process.env.BASE || 'http://localhost:3000', source = readFileSync('src/check/examples.ts', 'utf8');
const list = [...source.matchAll(/\{ name: '([^']+)', slug: '([^']+)', claim: '([^']+)', paperId: '([^']+)'/g)].map(([, name, slug, claim, paperId]) => ({ name, slug, claim, paperId }));
const commit = execSync('git rev-parse --short HEAD').toString().trim(), date = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
const browser = await chrome(), page = await open(browser, base);
const out = await page.evaluate(async list => { const run = []; for (const x of list) run.push(await window.checkLive(x.claim, x.paperId)); return run; }, list);
const lines = await page.evaluate(claim => window.compareLive(claim), list[0].claim);
const draft = 'Handwriting helps children remember more than typing (10.3389/fpsyg.2023.1219945). Sleeping well the night before an exam gives college students better test scores (10.1038/s41539-019-0055-z). In trained men, eating within eight hours a day for eight weeks lowered fat mass (10.1186/s12967-016-1044-0).';
const pairs = await page.evaluate(text => window.draftLive(text), draft);
await browser.close();
for (const [i, x] of list.entries()) {
  const { paper, result } = out[i];
  if (!result?.ms?.total || !/^CC (?:BY|0)/i.test(paper.licence ?? '')) throw new Error(`${x.slug}: no real run, or the licence does not allow a copy`);
  const text = JSON.stringify({ ...x, saved: { date, commit }, paper, result });
  writeFileSync(`public/examples/${x.slug}.json`, text);
  if (!i) writeFileSync('src/check/first-example.json', text);
  console.log(x.slug, result.rows.map(r => `${r.key}:${r.status}`).join(' '), `${Math.round(text.length / 1024)} kB`);
}
if (lines.filter(l => l.state === 'done').length < 4) throw new Error('The comparison did not finish: ' + JSON.stringify(lines.map(l => l.error)));
writeFileSync('src/check/first-comparison.json', JSON.stringify({ claim: list[0].claim, saved: { date, commit }, lines }));
for (const l of lines) console.log(l.state, l.coverage, l.title.slice(0, 80), (l.rows ?? []).map(r => r.status).join(' '), l.error ?? '');

if (pairs.length !== 3 || pairs.some(p => p.state !== 'done')) throw new Error('The draft did not finish: ' + JSON.stringify(pairs.map(p => p.error)));
writeFileSync('src/draft/first-draft.json', JSON.stringify({ text: draft, saved: { date, commit }, pairs }));
for (const p of pairs) console.log('draft', p.rows.map(r => `${r.key}:${r.status}`).join(' '), p.none ?? '');
