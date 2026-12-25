// Tests the checker on random new papers from many fields. Nothing is hand-picked: each paper's own findings are the answer key.
//   node scripts/fresh-papers.mjs [papers=40] [seed] [site=http://localhost:3123]
// Own finding: must not be called Different or backwards. Then we change one thing and see if the checker notices:
// the direction, the people or animals, the number, and the paper itself.
import fs from 'node:fs';
import { check } from '../engine/check.mjs';
import { Model } from '../engine/runtime.mjs';
import { MODELS } from '../engine/models.mjs';

const count = Number(process.argv[2] ?? 40), site = process.argv[4] ?? 'http://localhost:3123';
let seed = Number(process.argv[3] ?? Math.floor(Date.now() / 1000)); const first = seed;
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = list => list[Math.floor(random() * list.length)];

const FIELDS = ['coral reef', 'soil microbial community', 'battery electrode', 'graphene', 'deep learning segmentation', 'language model', 'stroke rehabilitation', 'type 2 diabetes', 'breast cancer', 'malaria', 'vaccination', 'working memory', 'depression symptoms', 'reading comprehension', 'online learning', 'teacher burnout', 'air pollution', 'rainfall', 'crop yield', 'honey bees', 'zebrafish', 'mice', 'rats', 'gut microbiota', 'antibiotic resistance', 'physical activity', 'muscle strength', 'sleep quality', 'dietary fibre', 'obesity', 'pregnancy', 'older adults', 'adolescents', 'social media', 'income inequality', 'consumer behaviour', 'traffic accidents', 'solar cells', 'concrete', 'wastewater', 'protein structure', 'gene expression', 'forest', 'fish', 'dogs', 'cattle', 'music', 'pain', 'surgery', 'nurses'];

// ---------- models, the same files and code as the site ----------
const web = globalThis.fetch; let script = '';
globalThis.fetch = async (u, o) => { const s = String(u?.url ?? u); if (!s.startsWith('file:')) return web(u, o); if (s.endsWith('.mjs')) script = s; return new Response(fs.readFileSync(new URL(s)), { headers: { 'Content-Type': s.endsWith('.wasm') ? 'application/wasm' : 'text/javascript' } }); };
URL.createObjectURL = () => script;
const disk = u => new URL(`../public${u}`, import.meta.url), read = { bytes: async u => new Uint8Array(fs.readFileSync(disk(u))), json: async u => JSON.parse(fs.readFileSync(disk(u), 'utf8')) };
const [R, A] = [await Model.load(MODELS[0], () => {}, read), await Model.load(MODELS[1], () => {}, read)];
const models = { rank: p => R.score(p), qaAll: p => A.answer(p), qa: async (q, c) => { const [a] = await A.answer([[q, c]]); return { answer: a.text, noAnswer: 1 / (1 + Math.exp(a.score - a.none)) }; } };

// ---------- papers ----------
async function find() {
  const field = pick(FIELDS), month = 1 + Math.floor(random() * 11), year = pick([2023, 2024, 2025, 2026]), two = n => String(n).padStart(2, '0');
  const query = `TITLE_ABS:"${field}" AND OPEN_ACCESS:y AND IN_EPMC:y AND LANG:eng AND PUB_TYPE:"research-article" AND FIRST_PDATE:[${year}-${two(month)}-01 TO ${year}-${two(month + 1)}-01]`;
  const r = await web(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&pageSize=25&query=${encodeURIComponent(query)}`, { signal: AbortSignal.timeout(15_000) });
  const hit = pick((await r.json()).resultList?.result?.filter(x => x.pmcid) ?? []); if (!hit) return null;
  const d = await (await web(`${site}/api/paper?id=${hit.pmcid}`, { signal: AbortSignal.timeout(30_000) })).json();
  if (!d.ok || d.coverage !== 'full_text') return null;
  return { field, id: hit.pmcid, title: d.paper.title, sections: d.sections.map(({ heading, ...s }) => ({ ...s, title: heading })) };
}
const FINDING = /\b(?:increas|decreas|reduc|improv|higher|lower|greater|associated|significant|enhanc|show(?:ed|s)|found|led to|result(?:ed|s) in|outperform)/i;
/** The paper's own finding: a late sentence of the abstract that reports a result and fits the claim box. */
function finding(paper) {
  const lines = paper.sections.filter(s => s.type === 'abstract').flatMap(s => s.sentences.map(x => x.text)).filter(t => t.length > 50 && t.length <= 300 && FINDING.test(t) && !/\b(?:aim|objective|purpose|investigat|hypothes|however|although|but|whereas|while|respectively|no significant|not significant)\b/i.test(t));
  return lines.at(-1) ?? null;
}

// ---------- one change at a time ----------
const FLIP = [['increased', 'decreased'], ['increases', 'decreases'], ['reduced', 'increased'], ['reduces', 'increases'], ['decreased', 'increased'], ['decreases', 'increases'], ['improved', 'worsened'], ['improves', 'worsens'], ['enhanced', 'impaired'], ['enhances', 'impairs']];
const flip = t => { for (const [a, b] of FLIP) { const rx = new RegExp(`\\b${a}\\b`); if (rx.test(t)) return t.replace(rx, b); } return null; };
const WHO = [[/\b(?:mice|rats)\b/, 'children'], [/\bchildren\b/, 'mice'], [/\badolescents\b/, 'rats'], [/\b(?:older adults|adults)\b/, 'children'], [/\bpatients\b/, 'mice'], [/\bstudents\b/, 'infants'], [/\bwomen\b/, 'men'], [/\bdogs\b/, 'cats']];
const swap = t => { for (const [rx, b] of WHO) if (rx.test(t)) return t.replace(rx, b); return null; };
const renumber = t => { const m = /(?<![\d.])(\d{1,2}(?:\.\d+)?)\s?%/.exec(t); if (!m) return null; const v = +m[1], n = v > 55 ? v * .6 : v * 1.6 + 1; return t.slice(0, m.index) + (m[1].includes('.') ? n.toFixed(1) : String(Math.round(n))) + '%' + t.slice(m.index + m[0].length); };

/** The same amount in another unit. The answer must not turn into Different. */
const reunit = t => { const m = /\b(\d{1,2})[ -]weeks?\b/.exec(t); return m ? t.replace(m[0], `${m[1] * 7} days`) : null; };
/** The finding denied. The quote about the finding must be shown as a warning. */
const deny = t => { const m = /\b(?:significantly )?(increased|decreased|reduced|improved|enhanced)\b/.exec(t); return m && !/\b(?:was|were|is|are|been|be|not|by|with|of|the|an?|on|for|to|in|from|and|or|cause|causes|show|showed|shows|had|have|has|its|their|that|which|also)\s+$/i.test(t.slice(0, m.index)) ? `${t.slice(0, m.index)}did not ${{ increased: 'increase', decreased: 'decrease', reduced: 'reduce', improved: 'improve', enhanced: 'enhance' }[m[1]]}${t.slice(m.index + m[0].length)}` : null; };

const tally = {}, bad = [], times = [];
const note = (test, right, detail) => { const t = tally[test] ??= [0, 0]; t[1]++; if (right) t[0]++; else bad.push({ test, ...detail }); };
const run = async (claim, paper) => { const t = performance.now(), r = await check({ claim, sections: paper.sections }, models); times.push(performance.now() - t); return r; };
const row = (r, key) => r.rows.find(x => x.key === key), said = r => r.rows.filter(x => x.claim).map(x => `${x.key}:${x.status} [${x.claim.text}] ${x.paper?.quote?.slice(0, 110) ?? ''}`);

let last = null, seen = 0;
const until = Date.now() + Number(process.env.MINUTES ?? 4) * 60_000, ahead = Array.from({ length: 4 }, () => find().catch(() => null));
while (seen < count && Date.now() < until) {
  ahead.push(find().catch(() => null)); const paper = await ahead.shift(), claim = paper && finding(paper); if (!claim) continue;
  seen++; const about = { field: paper.field, id: paper.id, claim };
  const own = await run(claim, paper), red = own.rows.filter(x => x.status === 'different'), back = own.notes.find(n => n.kind === 'direction');
  note('own finding, no Different', !red.length, { ...about, said: said(own) });
  note('own finding, not called backwards', !back, { ...about, quote: back?.quote, words: back?.words });
  const flipped = flip(claim); if (flipped) { const r = await run(flipped, paper); note('direction changed, warned', r.notes.some(n => n.kind === 'direction'), { ...about, claim: flipped, notes: r.notes.map(n => n.kind) }); }
  const other = swap(claim); if (other) { const r = await run(other, paper), s = row(r, 'population').status; note('people changed, not called Same', s !== 'same', { ...about, claim: other, said: said(r) }); note('people changed, called Different', s === 'different', { ...about, claim: other, said: said(r) }); }
  const digits = renumber(claim); if (digits) { const r = await run(digits, paper); note('number changed, not called Same', row(r, 'value').status !== 'same', { ...about, claim: digits, said: said(r) }); }
  const unit = reunit(claim); if (unit) { const r = await run(unit, paper); note('same amount in another unit, not Different', row(r, 'value').status !== 'different', { ...about, claim: unit, said: said(r) }); }
  const denied = deny(claim); if (denied) { const r = await run(denied, paper); note('finding denied, warned', r.notes.some(n => n.kind === 'direction'), { ...about, claim: denied, notes: r.notes.map(n => n.kind) }); }
  if (last && last.field !== paper.field) { const r = await run(last.claim, paper), same = r.rows.filter(x => x.status === 'same').length; note('wrong paper, at most one Same', same <= 1, { ...about, claim: last.claim, title: paper.title, said: said(r) }); }
  last = { field: paper.field, claim };
}
times.sort((a, b) => a - b);
console.log(`${seen} random papers, seed ${first}, ${times.length} checks, middle ${times[times.length >> 1] | 0} ms`);
for (const [k, [a, n]] of Object.entries(tally)) console.log(`${String(a).padStart(4)} of ${String(n).padEnd(4)} ${k}`);
fs.mkdirSync('audit-report', { recursive: true }); fs.writeFileSync('audit-report/fresh-papers.json', JSON.stringify({ seed: first, papers: seen, tally, bad }, null, 1));
// The job fails when true findings are questioned too often. Everything else is a report to learn from.
const [fine, total] = tally['own finding, no Different'] ?? [0, 0];
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${seen} random papers, seed ${first}\n\n| Test | Right |\n|---|---|\n${Object.entries(tally).map(([k, [a, n]]) => `| ${k} | ${a} of ${n} |`).join('\n')}\n`);
if (!seen) console.log('No paper was read. Is the app running at the address above?');
process.exit(!seen || (total >= 10 && fine / total < 0.85) ? 1 : 0);
