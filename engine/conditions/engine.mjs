// Study-condition checker. Dependency-free. Models are optional and injected (see models.mjs).
// Policy: "different" comes only from typed rules with a value on both sides. Models choose sentences and can veto; they never create a flag.
import * as L from './lexicon.mjs';
import { annotate, quoteOf, terms, stem } from './text.mjs';
import { quantities, near, plainNumbers } from './numbers.mjs';

const R = (s, f = 'gi') => new RegExp(`(?<![\\w-])(?:${s})(?![\\w])`, f);
const has = (s, t) => R(s, 'i').test(t);
const ORG = Object.entries(L.ORGANISMS).map(([k, s]) => [k, R(s, /[A-Z]/.test(s) && k === 'E. coli' ? 'g' : 'gi')]);
const REAGENT = /^[\s-]*(?:anti|monoclonal|polyclonal|serum|sera|antibod|IgG|albumin|insulin|collagen|secondary|HRP|fibroblast growth|pox|bite|hepatitis|flu\b|meat|milk|diet|chow|husks?\b|straw\b|bran\b|starch|flour|oil\b|stover|fib(?:er|re)s?\b|residues?\b|cobs?\b|juice|extract)/i;
const HUM = R(L.HUMAN), LINES = new RegExp(`(?<![\\w-])(?:${L.CELL_LINES})(?![\\w])`, 'g');
const V = String.raw`(?:were|was)\s+(?:\w+ly\s+)?`;
const STRONG = {
  human: [new RegExp(String.raw`\b(?:patients|participants|subjects|women|men|children|volunteers|respondents|parents|individuals|adults|infants|students|nurses|cases)\b[^.]{0,170}\b${V}(?:enrolled|recruited|included|randomi[sz]ed|asked|selected|contacted|evaluated|eligible|assigned|examined|studied|screened|followed|interviewed|invited|admitted|treated|registered|collected|excluded)`, 'i'), /\binformed consent\b/i, /\b(?:enrolled|recruited|included|interviewed|surveyed)\b[^.]{0,40}\b(?:patients|participants|subjects|women|men|children|volunteers|adults)\b/i, /\b\d[\d ,]* (?:consecutive |healthy |adult |\w+ )?(?:patients|participants|women|men|children|volunteers|respondents|adults) (?:with|who|were|underwent|completed|aged|from)\b/i],
  cell: [new RegExp(String.raw`\bcells?(?: lines?)?\b[^.]{0,90}\b${V}(?:cultured|grown|maintained|purchased|obtained|seeded|plated|transfected|treated|incubated|harvested|propagated|infected|irradiated)`, 'i'), /\b(?:cultured|transfected) (?:in|with|\w+ cells)\b/i],
};
const ANIMAL_CUE = new RegExp(String.raw`\b${V}(?:purchased|obtained|housed|maintained|divided|randomi[sz]ed|injected|fed|sacrificed|killed|euthani[sz]ed|an(?:a)?esthe\w+|treated|exposed|given|administered|bred|kept|genotyped|crossed|inoculated|grown|planted|sown|sampled|sequenced|incubated)|\b(?:male|female|week-old|adult|wild[- ]type|transgenic|knockout|embryos?|seedlings?|cultivars?|homozygous)\b|\(n ?= ?\d`, 'i');

const subjects = t => ORG.flatMap(([k, rx]) => [...t.matchAll(rx)].filter(m => !REAGENT.test(t.slice(m.index + m[0].length)) && !/^\s+(?:[\w-]+\s+){0,2}(?:cells?|fibroblasts?|\w+cytes?|cell lines?)\b/i.test(t.slice(m.index + m[0].length)) && !/(?:anti-|goat anti |rabbit anti |fetal |foetal )$/i.test(t.slice(0, m.index))).map(m => ({ k, at: m.index, word: m[0] })));
const cellTalk = t => /\b(?:cell lines?|in vitro|cultured (?:human |mouse |rat )?\w* ?cells?|cells? cultures?|myoblasts?|fibroblasts?|\w+ cells)\b/i.test(t);

/** "Eating chicken" and "butterfly optimization" do not say which animal was studied. */
const EATEN = /\b(?:eat(?:s|ing|en)?|ate|consum(?:e|es|ed|ing|ption of)|intake of|drink(?:s|ing)?|(?:rich|high|low) in)\s+(?:[\w-]+,? (?:and |or )?){0,3}$/i, NAMESAKE = /^\s+(?:optimi[sz]ation|optimi[sz]er|algorithms?|swarm|colony (?:optimi[sz]ation|algorithm)|effect|valves?|stroke)\b/i;
function claimWho(c) {
  const lines = [...new Set((c.match(LINES) || []))], org = [...new Set(subjects(c).filter(s => !EATEN.test(c.slice(0, s.at)) && !NAMESAKE.test(c.slice(s.at + s.word.length))).map(s => s.k))], inOrg = /\b(?:in|of|from)\s+(?:\w+[\s-]){0,3}$/i;
  const h = [...c.matchAll(HUM)].filter(m => !/^human$/i.test(m[0]) || !/^\s+\w*\s*(?:\w+\s+){0,3}cells?\b/i.test(c.slice(m.index + m[0].length))).map(m => ({ at: m.index, word: m[0] }));
  const human = h.filter(m => !/^humans?$/i.test(m.word) || /^humans$/i.test(m.word) || !/^\s+\w+/.test(c.slice(m.at + m.word.length)));
  const cell = lines.length > 0 || cellTalk(c);
  const living = org.filter(k => R(`(?:living|live|adult|male|female|transgenic|diabetic|fed|pregnant)\\s+(?:${L.ORGANISMS[k]})`).test(c) || inOrg.test(c.slice(0, subjects(c).find(s => s.k === k).at)) && !new RegExp(`(?:${L.ORGANISMS[k]})\\s+(?:\\w+\\s+){0,2}(?:cells?|\\w+blasts?|\\w+cytes?|neurons?)`, 'i').test(c));
  const groups = Object.keys(L.GROUPS).filter(k => has(L.GROUPS[k], c)), sites = Object.keys(L.SITES).filter(k => has(L.SITES[k], c) && (has(L.CANCER, c) || /leuk|lymph|melan|glio|NSCLC|seminom/i.test(c)));
  const data = [...new Set(c.match(R(L.DATASETS, 'g')) || [])], gen = [...c.matchAll(/\b((?:[A-Z][\w-]*[A-Z0-9][\w-]*)|(?:[A-Z][\w-]+(?: [A-Z][\w-]+){0,3})) (?:[Dd]ata(?:set|base)|[Cc]orpus|[Bb]enchmark)/g)].map(m => m[1]);
  const domains = Object.keys(L.DOMAINS).filter(k => has(L.DOMAINS[k], c));
  return { lines, org, living, human, cell, groups, sites, data: [...new Set([...data, ...gen])], domains };
}
function profile(src, S, claim) {
  const p = { org: {}, orgAll: {}, human: [], cell: [], lines: {}, sites: {}, domains: {}, data: {} };
  for (const s of S) {
    const t = s.text;
    if (s.weight > 1) for (const k of ['human', 'cell']) for (const rx of STRONG[k]) { const m = rx.exec(t); if (m) { p[k].push({ s, at: m.index }); break; } }
    for (const m of subjects(t)) { (p.orgAll[m.k] ||= []).push({ s, at: m.at }); if (!s.prior && s.pos > .02 && ANIMAL_CUE.test(t) && (s.own || s.pos > .12)) (p.org[m.k] ||= []).push({ s, at: m.at }); }
    if (!s.prior) for (const m of t.matchAll(LINES)) (p.lines[m[0].replace(/[- ]/g, '').toUpperCase()] ||= []).push({ s, at: m.index, word: m[0] });
    for (const [k, rx] of Object.entries(L.SITES)) if (s.weight >= 1) for (const m of t.matchAll(R(rx))) (p.sites[k] ||= []).push({ s, at: m.index });
    for (const [k, rx] of Object.entries(L.DOMAINS)) for (const m of t.matchAll(R(rx))) (p.domains[k] ||= []).push({ s, at: m.index });
    for (const m of t.matchAll(R(L.DATASETS, 'g'))) (p.data[m[0]] ||= []).push({ s, at: m.index });
    for (const m of t.matchAll(/\b([A-Z][\w-]*(?: [A-Z][\w-]+){0,3}) (?:[Dd]ata(?:set|base)|[Cc]orpus)\b/g)) if (/[A-Z].*[A-Z0-9]/.test(m[1])) (p.data[m[1]] ||= []).push({ s, at: m.index });
  }
  const bin = /\b([A-Z])[a-z]{3,} ([a-z]{4,})\b/g; for (const m of (claim || '').matchAll(bin)) { const k = subjects(m[0])[0]?.k; if (k) for (const s of S) { const at = s.text.indexOf(`${m[1]}. ${m[2]}`); if (at >= 0) { (p.orgAll[k] ||= []).push({ s, at }); if (s.own && !s.prior) (p.org[k] ||= []).push({ s, at }); } } }
  return p;
}
const uniq = a => { const seen = new Set(); return a.filter(x => !seen.has(x.s.i) && seen.add(x.s.i)); };
const best = a => uniq(a).sort((x, y) => y.s.weight - x.s.weight || (y.s.pos > .1) - (x.s.pos > .1) || x.s.i - y.s.i)[0];
const D = (claim, paper, cands, why) => ({ status: 'different', claim, paper, cands: uniq(cands), why }), SAME = (claim, paper, cands, why) => ({ status: 'same', claim, paper, cands: uniq(cands), why });
const NS = (claim, side, why) => ({ status: 'not_stated', claim, side, cands: [], why });
const LEVEL = { human: 'people', cell: 'cells in a dish' };

const GROWN = /\b(?:seeds?|seedlings?|cultivars?|landraces?|varieties|variety|accessions?|genotypes?|sow(?:n|ing)|planted|grown|harvest\w*|inoculated|plants?|spikes?|fields?|plots?|lines|germplasm|breeding|crops?|leaves|roots?|shoots?)\b/i;
function who(c, W, P, S) {
  const orgN = Object.fromEntries(Object.entries(P.org).map(([k, v]) => [k, uniq(v).length])), animals = Object.entries(orgN).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]), hN = uniq(P.human).length, cN = uniq(P.cell).length;
  const main = () => { const a = animals[0]; if (cN >= 5 && cN > hN && (!a || a[1] < .5 * cN)) return { name: LEVEL.cell, c: P.cell }; if (a && a[1] >= 2 && (a[1] >= hN || hN < 2)) return { name: a[0], c: P.org[a[0]] }; if (cN >= 3 && cN > hN) return { name: LEVEL.cell, c: P.cell }; if (hN >= 2) return { name: LEVEL.human, c: P.human }; if (cN >= 3) return { name: LEVEL.cell, c: P.cell }; return null; };
  // 1. named cell line
  if (W.lines.length) {
    const hit = W.lines.map(l => P.lines[l.replace(/[- ]/g, '').toUpperCase()]).filter(Boolean).flat(); if (hit.length) return SAME(W.lines.join(', '), hit[0].word, hit, 'same cell line');
    const other = Object.values(P.lines).sort((a, b) => b.length - a.length)[0]; if (other && uniq(other).length >= 3) return D(W.lines.join(', ') + ' cells', other[0].word + ' cells', other, 'other cell line');
    return NS(W.lines.join(', '), 'paper', 'cell line not found');
  }
  // 2. animals and plants as whole organisms
  const orgs = W.living.length ? W.living : W.cell ? [] : W.org;
  // A crop word in a claim about food is not the thing studied. Crops count only when the study grows plants.
  const crop = L.PLANTS.has(orgs[0]), grown = uniq(Object.entries(P.orgAll).filter(([q]) => L.PLANTS.has(q)).flatMap(([, v]) => v).filter(x => !x.s.prior && GROWN.test(x.s.text))).length >= 3;
  if (orgs.length && !W.human.length && (!crop || grown)) {
    const k = orgs[0], top = animals[0], got = uniq(P.org[k] || []), body = got.filter(x => x.s.own && x.s.pos > .1), own = top && top[0] !== k && got.length < .15 * top[1] || !body.length && got.length < 2 ? [] : got; if (own.length) return SAME(k, k, P.org[k], 'same organism');
    const m = main(), seen = uniq((P.orgAll[k] || []).filter(x => x.s.weight >= 1 && x.s.own)).length, mainN = m ? uniq(m.c).length : 0; if (m && m.name !== k && !crop && (seen <= 1 || seen < .15 * mainN) && !(L.RODENTS.has(k) && /rodent/i.test(c))) return D(k, m.name, m.c, 'other organism');
    const crops = crop ? Object.entries(P.orgAll).filter(([q]) => L.PLANTS.has(q)).map(([q, v]) => [q, uniq(v.filter(x => !x.s.prior && GROWN.test(x.s.text)))]).sort((a, b) => b[1].length - a[1].length) : []; if (crops[0]?.[0] === k && crops[0][1].length >= 3) return SAME(k, k, crops[0][1], 'same crop');
    const pl = L.PLANTS.has(k) && Object.entries(P.orgAll).filter(([q]) => q !== k && L.PLANTS.has(q)).sort((a, b) => b[1].length - a[1].length)[0]; if (pl && seen <= 1 && uniq(pl[1]).length >= 5) return D(k, pl[0], pl[1], 'other plant');
    const topAll = Math.max(...Object.values(P.orgAll).map(v => uniq(v).length), 0); return P.orgAll[k] && uniq(P.orgAll[k].filter(x => x.s.own && x.s.pos > .1)).length >= 3 && uniq(P.orgAll[k]).length >= .4 * topAll ? SAME(k, k, P.orgAll[k], 'organism named often') : NS(k, 'paper', 'organism not clear');
  }
  // 3. people
  if (W.human.length) {
    const label = W.human.map(h => h.word).join(', '), m = main();
    if (hN === 0 && m && m.name !== LEVEL.human) return D(label, m.name, m.c, 'people versus animals or cells');
    if (hN <= 1 && animals[0] && animals[0][1] >= 5 && animals[0][1] >= 5 * hN) return D(label, animals[0][0], P.org[animals[0][0]], 'people versus animals');
    if (hN) {
      const own = S.filter(s => s.own && !s.prior && !/exclu(?:d|sion)|pregnancy test|not eligible/i.test(s.text)), healthy = P.human.concat(own.map(s => ({ s, at: 0 }))).filter(x => /\bhealthy\b[^.]{0,30}\b(?:volunteers?|subjects|adults|men|women|participants)\b/i.test(x.s.text));
      if (/\bpatients?\b/i.test(claim0(c)) && uniq(healthy).length && !P.human.some(x => /\bpatients\b/i.test(x.s.text))) return S.some(s => !s.prior && (s.own || s.pos < .12) && /\bpatients (?:undergoing|with|who|were|from|in)\b/i.test(s.text)) ? NS(label, 'paper', 'patients and healthy people') : D(label, 'healthy volunteers', healthy, 'patients versus healthy people');
      for (const g of W.groups) if (!P.human.some(x => has(L.GROUPS[g], x.s.text)) && own.filter(s => s.pos > .1 && has(L.GROUPS[g], s.text)).length <= 1) { const o = Object.keys(L.GROUPS).filter(k => k !== g).map(k => [k, P.human.filter(x => has(L.GROUPS[k], x.s.text))]).sort((a, b) => b[1].length - a[1].length)[0]; if (o && o[1].length) return D(g, o[0], o[1], 'other group of people'); }
      const site = siteCheck(W, P); if (site) return site;
      const gs = W.groups.length ? P.human.filter(x => W.groups.some(g => has(L.GROUPS[g], x.s.text))) : []; return SAME(label, gs.length ? W.groups.join(', ') : 'people', gs.length ? gs : P.human, 'people studied');
    }
    return NS(label, 'paper', 'subjects not clear');
  }
  // 4. machine-learning data
  if (W.data.length) {
    const norm = x => x.toLowerCase().replace(/[^a-z0-9]/g, ''), keys = Object.keys(P.data), hit = keys.filter(k => W.data.some(d => norm(k) === norm(d) || norm(d).length > 3 && norm(k).startsWith(norm(d)))); if (hit.length) return SAME(W.data.join(', '), hit.join(', '), hit.flatMap(k => P.data[k]), 'same dataset');
    const evalS = S.filter(s => !s.prior && /\b(?:datasets?|benchmarks?|corpora|corpus|databases?)\b/i.test(s.text) && /\b(?:evaluat|train|test|experiment|report)\w*/i.test(s.text) && /\b[A-Z][\w-]*[A-Z][\w-]*\b/.test(s.text)).map(s => ({ s, at: 0 })); const any = S.some(s => W.data.some(d => s.text.includes(d))); const o = keys.map(k => [k, uniq(P.data[k])]).sort((a, b) => b[1].length - a[1].length)[0]; if (!any && o && o[1].length >= 3) return D(W.data.join(', '), o[0], o[1], 'other dataset'); if (!any && evalS.length >= 3) return D(W.data.join(', '), 'other datasets', evalS, 'other dataset');
    return any ? SAME(W.data.join(', '), W.data.join(', '), S.filter(s => W.data.some(d => s.text.includes(d))).map(s => ({ s, at: 0 })), 'dataset named') : NS(W.data.join(', '), 'paper', 'dataset not found');
  }
  if (W.domains.length) { const k = W.domains[0], n = uniq(P.domains[k] || []).length, o = Object.entries(P.domains).map(([q, v]) => [q, uniq(v)]).sort((a, b) => b[1].length - a[1].length)[0]; if (n >= 3) return SAME(k, k, P.domains[k], 'same kind of data'); if (o && o[1].length >= 8 && n * 5 < o[1].length) return D(k, o[0], o[1], 'other kind of data'); }
  const site = siteCheck(W, P); if (site) return site;
  if (W.cell && cN) return SAME('cells', 'cells', P.cell, 'cells studied');
  if (W.sites.length && P.sites[W.sites[0]]) return SAME(W.sites[0] + ' cancer', W.sites[0] + ' cancer', P.sites[W.sites[0]], 'same cancer');
  return null; // caller falls back to topic words
}
const claim0 = c => c;
function siteCheck(W, P) {
  if (!W.sites.length) return null; const n = k => uniq(P.sites[k] || []).length, top = Object.keys(P.sites).sort((a, b) => n(b) - n(a))[0], mine = Math.max(...W.sites.map(n));
  return top && !W.sites.includes(top) && n(top) >= 6 && mine * 4 <= n(top) ? D(W.sites.join(', ') + ' cancer', top + ' cancer', ((h, o) => h.length ? h : o.length ? o : P.sites[top])(P.human.filter(x => has(L.SITES[top], x.s.text)), P.sites[top].filter(x => x.s.own && !x.s.prior)), 'other cancer') : null;
}

// Short names the paper defines, such as "L-carnitine (CAR)", so doses next to the short name count.
function aliases(src, tt) { const out = new Set(); for (const m of src.matchAll(/([A-Za-z][\w-]*(?: [\w-]+){0,4}) ?\(([A-Z][A-Za-z0-9-]{1,9})\)/g)) if (terms(m[1]).some(x => tt.includes(x))) out.add(m[2]); return [...out]; }
const DOSE_DIMS = new Set(['fertiliser rate', 'dose per kg', 'concentration', 'molar concentration', 'concentration in air', 'radiation dose', 'light dose', 'temperature', 'pressure', 'dose']);
const TREAT = /\b(?:treat|administ|inject|expos|given|receiv|fed|feed|incubat|dos(?:e|ing)|suppl|gavage|follow|for\b|after\b|during\b|over\b|period|random)/i;
/** The amounts a paper names most often come first. */
const common = list => { const n = new Map(); for (const p of list) n.set(p.shown, (n.get(p.shown) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0]).join(', '); };
const VENDOR = /\((?:[^()]*\b(?:Inc|Ltd|Co|Corp|GmbH|Sigma|Invitrogen|Laborator\w+|Biotech\w*|CA|MA|MO|NY|USA|UK|Germany|Japan)\b[^()]*)\)/g;
function setting(c, src, S, tt, al) {
  const rows = [], q = quantities(c).filter(x => x.dim !== 'percent' && !isOutcomeTime(c, x)), rel = s => al.some(a => s.text.includes(a)) || terms(s.text).some(x => tt.includes(x)), pq = S.filter(s => s.weight >= .3 && !s.table).flatMap(s => quantities(s.text).map(x => ({ ...x, s, at: x.a, rel: rel(s) })));
  for (const x of q) {
    if (DOSE_DIMS.has(x.dim)) {
      const close = p => near(p.value, x.value, .02) || (x.dim === 'temperature' && Math.abs(p.value - x.value) <= 1), same = pq.filter(p => p.dim === x.dim && close(p) && !p.s.prior), near1 = same.filter(p => p.rel || S[p.s.i - 1] && rel(S[p.s.i - 1]) || S[p.s.i + 1] && rel(S[p.s.i + 1]));
      if (near1.length) rows.push(SAME(x.shown, x.shown, near1.sort((a, b) => b.rel - a.rel), x.dim)); else { const o = pq.filter(p => p.dim === x.dim && !p.s.prior && (x.dim === 'fertiliser rate' || (p.rel && p.s.own))); if (o.length && !same.length) rows.push({ ...D(x.shown, common(o), o, x.dim), kind: x.dim }); else rows.push(NS(x.shown, 'paper', x.dim + ' not found')); }
    } else if (x.dim === 'duration') {
      const same = pq.filter(p => p.dim === 'duration' && near(p.value, x.value, .035) && !p.s.prior && (p.s.own || p.rel && p.s.pos > .1)); if (same.length) { rows.push(SAME(x.shown, same[0].shown, same.sort((a, b) => b.rel - a.rel || TREAT.test(b.s.text) - TREAT.test(a.s.text)), 'duration')); continue; }
      const lo = x.value >= 1 ? .99 : 0, hi = x.value >= 1 ? Infinity : 3, o = pq.filter(p => p.dim === 'duration' && p.value >= lo && p.value <= hi && p.rel && p.s.own && !p.s.prior && TREAT.test(p.s.text)); if (o.length >= 1) rows.push(D(x.shown, [...new Set(o.map(p => p.shown))].slice(0, 4).join(', '), o, 'duration')); else rows.push(NS(x.shown, 'paper', 'duration not found'));
    }
  }
  // number of people, animals or samples
  const NOUN = `(?:${L.HUMAN}|mice|rats|animals|subjects|samples|cases|trials|studies|recordings)`, sm = new RegExp(`(?<![\\w.-])(\\d[\\d, ]*\\d|\\d+)\\s+(?:[\\w-]+\\s+){0,4}?(${NOUN})\\b`, 'i').exec(c);
  if (sm && !/^\s*(?:%|percent)/.test(c.slice(sm.index + sm[1].length)) && !quantities(sm[0]).length) {
    const n = +sm[1].replace(/[, ]/g, ''), hit = S.filter(s => s.weight >= .5).flatMap(s => plainNumbers(s.text).filter(p => p.value === n && s.text[p.a - 1] !== ':' && s.text[p.b] !== ':' && !s.table && new RegExp(`(?:\\bn ?= ?$)|^[^.;]{0,45}\\b${NOUN}\\b`, 'i').test(/n ?= ?$/i.test(s.text.slice(0, p.a)) ? s.text.slice(Math.max(0, p.a - 5), p.a) : s.text.slice(p.b))).map(p => ({ s, at: p.a }))); 
    if (n >= 5) { if (hit.length) rows.push(SAME(`${n} ${sm[2]}`, `${n}`, hit, 'sample size')); else { const o = S.filter(s => s.own && !s.prior && !s.table).flatMap(s => [...s.text.matchAll(new RegExp(`(?<![\\w.-])(\\d[\\d ,]*\\d|\\d+)\\s*(?:\\([\\d.]+ ?%\\)\\s*)?(?:[\\w-]+\\s+){0,3}?(?:could be |were )?(?:${NOUN}|included|enrolled|randomi[sz]ed)\\b`, 'gi'))].filter(m => /\b(?:total|enrolled|included|recruited|randomi[sz]ed|consecutive|registered|underwent|participated|contacted|respond)/i.test(s.text) && +m[1].replace(/[, ]/g, '') >= 5 && !(+m[1] > 1900 && +m[1] < 2030)).map(m => ({ s, at: m.index, shown: m[1].trim() }))); if (o.length) rows.push(D(`${n} ${sm[2]}`, [...new Set(o.map(x => x.shown))].slice(0, 3).join(', '), o, 'sample size')); else rows.push(NS(`${n} ${sm[2]}`, 'paper', 'sample size not found')); } }
  }
  // country
  for (const [k, rx] of Object.entries(L.COUNTRIES)) if (new RegExp(`(?<![\\w-])(?:${rx})(?![\\w])${L.NOT_PLACE}`).test(c)) {
    const find = r => S.filter(s => !s.prior || s.own).flatMap(s => { const t = s.text.replace(VENDOR, m => ' '.repeat(m.length)); const m = new RegExp(`(?<![\\w-])(?:${r})(?![\\w])`).exec(t); return m ? [{ s, at: m.index }] : []; });
    const hit = find(rx).filter(x => !/, [A-Z]{2}, (?:USA|U\.S)|\bversion\b|\bsoftware\b|\bInstitute, /.test(x.s.text)); if (hit.length) { rows.push(SAME(k, k, hit, 'place')); continue; }
    const place = /\b(?:hospitals?|clinics?|schools?|universit\w+|population|region|district|count(?:y|ies)|province|residents|national|recruited|conducted|study|centres?|centers?|patients|women|children|parents)\b/i, all = Object.entries(L.COUNTRIES).filter(([q]) => q !== k).map(([q, r]) => [q, find(r).filter(x => place.test(x.s.text))]).sort((a, b) => b[1].length - a[1].length)[0];
    const said = S.length < 45 ? Object.entries(L.COUNTRIES).filter(([, r]) => find(r).length) : [], once = said.length === 1 ? find(said[0][1]).filter(x => !x.s.prior && (new RegExp(`\\b(?:in|across|throughout|from) (?:the )?(?:${said[0][1]})(?![\\w])`).test(x.s.text) && /\b(?:trial|study|survey|cohort|conducted|recruited|enrol+ed|clinics?|hospitals?|participants?)\b/i.test(x.s.text) || x.s.text.length < 60 && new RegExp(`^(?:${said[0][1]}),`).test(x.s.text))) : [];
    if (once.length) rows.push(D(k, said[0][0], once, 'place')); else if (all && all[1].length >= 2) rows.push(D(k, all[0], all[1], 'place')); else rows.push(NS(k, 'paper', 'place not found')); break;
  }
  if (!rows.some(x => x.why === 'place')) { const pl = /\b(?:in|from|at) (?:the )?([A-Z][a-z]{3,}(?: [A-Z][a-z]+)*)/.exec(c), h = pl && !has(L.DATASETS, pl[1]) && !subjects(pl[1]).length && !/^ [a-z]+(?:um|us|is|ae|a|i|ense|ans)\b/.test(c.slice(pl.index + pl[0].length)) ? S.filter(s => s.text.includes(pl[1])).map(s => ({ s, at: s.text.indexOf(pl[1]) })) : []; if (h.length) rows.push(SAME(pl[1], pl[1], h, 'place')); }
  for (const g of L.EXCLUSIVE) { const mine = Object.entries(g.kinds).filter(([, r]) => has(r, c)); if (mine.length !== 1) continue; const f = r => S.filter(s => s.own && !s.prior).flatMap(s => { const m = R(r, 'i').exec(s.text); return m ? [{ s, at: m.index }] : []; }), hit = S.some(s => s.own && !s.prior && has(mine[0][1], s.text)); if (!hit) { const o = Object.entries(g.kinds).filter(([q]) => q !== mine[0][0]).map(([q, r]) => [q, f(r)]).sort((a, b) => b[1].length - a[1].length)[0]; if (o && o[1].length) rows.push(D(mine[0][0], o[0], o[1], g.name)); } }
  return rows;
}
const isOutcomeTime = (c, x) => x.dim === 'duration' && /\b(?:survival|time to|life ?span|delay|life expectancy)\b[^.]{0,40}\b(?:was|of|is|by|to)\s*$/i.test(c.slice(0, x.a));

const ANYWHO = new RegExp(`\\b(?:in|among|of) (?:\\w+[\\s-]){0,3}?(?:${L.HUMAN}|${Object.values(L.ORGANISMS).join('|')}|${L.CELL_LINES}|cells)\\b.*$`, 'i');
const VERB = /\b(?:lower(?:s|ed)?|reduc(?:e|es|ed)|improv(?:e|es|ed)|increas(?:e|es|ed)|prevent(?:s|ed)?|rais(?:e|es|ed)|protect(?:s|ed)?|slow(?:s|ed)?|caus(?:e|es|ed)|promot(?:e|es|ed)|induc(?:e|es|ed)|inhibit(?:s|ed)?|suppress(?:es|ed)?|predict(?:s|ed)?|affect(?:s|ed)?|chang(?:e|es|ed)|enhanc(?:e|es|ed)|remov(?:e|es|ed)|disrupt(?:s|ed)?|prolong(?:s|ed)?|develop(?:s|ed)?|had more|had fewer|has|have|had|led to|made|makes?|show(?:s|ed)?|found|were|was|are|is)\b/i;
function outcomeTerms(c, W) {
  const m = VERB.exec(c); if (!m) return []; let t = c.slice(m.index + m[0].length); const q = quantities(t).reverse(); for (const x of q) t = t.slice(0, x.a) + ' ' + t.slice(x.b); t = t.replace(ANYWHO, ' ').replace(/\b(?:compared|than|using|with|for|after|on|by|when|who|while)\b.*$/i, ' ');
  for (const r of [HUM, ...ORG.map(o => o[1])]) t = t.replace(r, ' '); return terms(t).slice(0, 5);
}
function measure(c, S, W) {
  const mine = Object.keys(L.MEASURES).filter(k => has(L.MEASURES[k], c)); if (!mine.length) { const ot = outcomeTerms(c, W); if (!ot.length) return { r: null, mine }; const rows = S.filter(s => s.weight >= 1 && !s.table).map(s => { const st = terms(s.text); return { s, at: 0, n: ot.filter(t => st.some(x => x === t || t.length > 5 && x.startsWith(t.slice(0, 6)))).length }; }).filter(x => x.n >= Math.max(1, Math.ceil(ot.length * .6))).sort((a, b) => b.n - a.n || b.s.weight - a.s.weight); return { mine, r: rows.length >= 2 ? { ...SAME(ot.join(' '), ot.join(' '), rows.slice(0, 15), 'outcome words found'), soft: true } : NS(ot.join(' '), 'paper', 'outcome words not found') }; }
  const hits = mine.map(k => [k, S.filter(s => s.weight >= 1).flatMap(s => { const m = R(L.MEASURES[k], 'i').exec(s.text); return m ? [{ s, at: m.index }] : []; })]), ok = hits.filter(([, h]) => h.length >= 2);
  return { mine, r: ok.length ? SAME(mine.join(', '), ok.map(x => x[0]).join(', '), ok[0][1], 'outcome reported') : NS(mine.join(', '), 'paper', 'outcome not reported') };
}
const RATIO = /\b(OR|RR|HR|[Oo]dds ratio|[Rr]elative risk|[Rr]isk ratio|[Hh]azard ratio)\b[^.\d]{0,25}(\d+(?:\.\d+)?)/;
function value(c, S, mine, tt) {
  const x = quantities(c).find(q => q.dim === 'percent' || isOutcomeTime(c, q)), r = RATIO.exec(c); if (!x && !r) return null;
  const want = x ? x.value : +r[2], dec = x ? x.dec : (r[2].split('.')[1] || '').length, shown = x ? x.shown : `${r[1]} ${r[2]}`, dim = x ? x.dim : 'ratio', tol = .5 * 10 ** -dec * (x && x.dim === 'duration' ? x.value / x.raw : 1) + 1e-6, ct = terms(c);
  const metric = mine.filter(k => METRICS.includes(k)); if (metric.length) mine = metric; const mrx = mine.length ? mine.map(k => L.MEASURES[k]).join('|') : null, nums = s => dim === 'ratio' ? [...s.text.matchAll(/\b(?:OR|RR|HR|[Oo]dds ratio|[Rr]elative risk|[Rr]isk ratio|[Hh]azard ratio)\b[^\d]{0,60}(\d+(?:\.\d+)?)/g)].map(m => ({ value: +m[1], a: m.index, shown: m[1] })) : [...quantities(s.text).filter(q => q.dim === dim), ...(dim === 'percent' ? [...s.text.matchAll(/=\s*(\d+(?:\.\d+)?)\s*\\?%/g)].map(m => ({ value: +m[1], a: m.index, shown: m[1] + '%' })) : [])];
  const all = S.filter(s => !s.prior || s.own).flatMap(s => nums(s).map(n => ({ s, at: n.a, v: n.value, shown: n.shown, ov: terms(s.text).filter(t => ct.includes(t)).length, m: mrx ? has(mrx, s.text) : false })));
  if (mrx) for (const n of all) n.gap = Math.min(...[...n.s.text.matchAll(R(mrx))].map(m => Math.abs(m.index - n.at)), 999);
  const hit = all.filter(n => Math.abs(n.v - want) <= tol && (n.ov >= 1 || n.m || String(want).replace('.', '').length >= 3)).sort((a, b) => b.ov + b.m - a.ov - a.m); if (hit.length) return SAME(shown, hit[0].shown, hit, 'same number');
  const o = all.filter(n => n.m && n.ov >= 2 && !n.s.table && n.gap < 120).sort((a, b) => b.ov - a.ov || a.gap - b.gap); return o.length ? { ...D(shown, o[0].shown, o.slice(0, 12), 'other number'), weak: true } : NS(shown, 'paper', 'number not found');
}
// The number is right but the paper attaches it to another metric.
const METRICS = ['accuracy', 'F1', 'precision', 'recall', 'specificity', 'area under the curve', 'BLEU'];
function metricSwap(c, val) {
  const cm = METRICS.filter(k => has(L.MEASURES[k], c)); if (!val || val.status !== 'same' || cm.length !== 1) return null; const s = val.cands[0], pm = METRICS.filter(k => has(L.MEASURES[k], s.s.text));
  return pm.length === 1 && pm[0] !== cm[0] && val.cands.every(x => !has(L.MEASURES[cm[0]], x.s.text)) ? D(cm[0], pm[0], val.cands, 'the number belongs to another metric') : null;
}
const GENERIC = new Set(['human', 'cell', 'cancer', 'tumor', 'tumour', 'disease', 'patient', 'treat', 'treatment', 'dose', 'day', 'week', 'month', 'year', 'hour', 'number', 'gene', 'protein', 'healthy', 'volunte', 'rate', 'risk', 'ratio', 'odd', 'type', 'fold', 'similar', 'accuracy', 'data', 'dataset', 'test', 'set', 'model'].map(stem));
const ACTS = /\b(?:treat|therap|given|giving|supplement|extract|vaccin|drug|dos(?:e|ing)|surg|repair|replac|model|algorithm|network|classifier|classification|cluster|grouping|method|train|inject|inhal|breath|expos|spray|sell|survey|interview|random|combin|block|knock|silenc|mutation|mutant|diet|exercise|training|program|radiother|chemother|screening|sequenc|lower|reduc|improv|increas|prevent|rais|protect|slow|kill|promot|caus|induc|inhibit|suppress|delay|predict|affect|chang|enhanc|cut|keeps?|shrink|clear|reliev|make|made|let|does not work|quit|stop|loss of|use|using|used)\w*/i;
function method(c, W, S, tt, al) {
  if (!tt.length || !ACTS.test(c)) return null; const neg = tt.filter(t => t.length > 6).flatMap(t => S.filter(s => !s.prior && new RegExp(`\\b(?:no|none of the) (?:\\w+ )?(?:patients?|subjects|participants|animals|cases|samples)\\b[^.]{0,60}\\b${t.slice(0, 8).replace(/[^\w]/g, '.')}`, 'i').test(s.text)).map(s => ({ s, at: 0, t }))); const no = neg.find(x => /\b(?:treated|operated|underwent|received|managed|given|undergone|had)\b/i.test(x.s.text) && S.filter(s => s.own && !neg.some(y => y.s === s) && s.text.toLowerCase().includes(x.t.slice(0, 8))).length <= 1); if (no) return D(no.t, 'not used', neg.filter(x => x.t === no.t), 'the paper says it was not used');
  const rows = S.filter(s => s.weight >= 1).map(s => { const st = terms(s.text); return { s, at: 0, n: tt.filter(t => st.some(x => x === t || t.length > 5 && x.startsWith(t))).length + (al.some(a => s.text.includes(a)) ? .5 : 0) }; }).filter(x => x.n >= 1).sort((a, b) => b.n - a.n || b.s.weight - a.s.weight);
  const found = tt.filter(t => rows.some(r => terms(r.s.text).some(x => x === t || t.length > 5 && x.startsWith(t)))), need = Math.max(1, Math.ceil(tt.length * .6)); if (!rows.length || found.length < need) return NS(tt.join(' '), 'paper', 'method words not found');
  return rows[0].n >= Math.min(2, tt.length) ? SAME(tt.join(' '), found.join(' '), rows.slice(0, 20), 'method named') : NS(tt.join(' '), 'paper', 'method words apart');
}
// Method words: what is left of the claim after the subject, outcome, place, numbers and general words are removed.
function methodTerms(c) {
  let t = c; const cut = r => { t = t.replace(r, m => ' '.repeat(m.length)); };
  for (const q of quantities(c).reverse()) t = t.slice(0, q.a) + ' '.repeat(q.b - q.a) + t.slice(q.b);
  for (const m of Object.values(L.MEASURES)) cut(R(m)); for (const m of Object.values(L.ORGANISMS)) cut(R(m)); cut(HUM); cut(new RegExp(`(?:${L.CELL_LINES}) cells?`, 'g')); cut(R(L.DATASETS, 'g')); cut(R(L.CANCER)); for (const m of Object.values(L.SITES)) cut(R(m)); for (const m of Object.values(L.DOMAINS)) cut(R(m)); for (const m of Object.values(L.COUNTRIES)) cut(new RegExp(`\\b(?:${m})\\b`, 'g'));
  return terms(t).filter(x => !GENERIC.has(x));
}

export const CONDITIONS = ['who', 'method', 'setting', 'measure', 'value'];
/** checkConditions({ claim, paper, models?, onProgress? }) -> { rows: [{condition, status, claim, paper, side, kind, quote:{a,b,text}|null, details}], ms } */
export async function checkConditions({ claim, paper, models = null, options = {}, onProgress = () => {} }) {
  const t0 = performance.now(), S = annotate(paper), P = profile(paper, S, claim), W = claimWho(claim), tt = methodTerms(claim), al = aliases(paper, tt), out = {}; onProgress('rules');
  const { r: meas, mine } = measure(claim, S, W), val = value(claim, S, mine, tt);
  out.who = who(claim, W, P, S); out.method = method(claim, W, S, tt, al); out.measure = metricSwap(claim, val) || meas; out.value = val;
  const st = setting(claim, paper, S, tt, al); out.setting = st.length ? { ...(st.find(x => x.status === 'different') || st.find(x => x.status === 'same') || st[0]), details: st } : null;
  if (!out.who) { const ct = terms(claim), rows = S.filter(s => s.weight >= 1).map(s => ({ s, at: 0, n: terms(s.text).filter(t => ct.includes(t)).length })).filter(x => x.n >= Math.max(2, ct.length * .4)).sort((a, b) => b.n - a.n); out.who = options.topicWho === false || !rows.length ? NS('', 'claim', 'the claim does not say who or what was studied') : { ...SAME('topic of the claim', 'same topic', rows.slice(0, 15), 'topic words match'), soft: true }; }
  const tRules = performance.now() - t0;
  if (models) await refine({ claim, out, models, options, onProgress });
  const finish = (k, r) => { if (!r) return { condition: k, status: 'not_stated', side: 'claim', claim: '', paper: '', quote: null, why: 'the claim does not state this' }; const b = r.pick || (r.cands.length ? best(r.cands) : null); return { condition: k, status: r.status, side: r.side || null, claim: r.claim, paper: r.status === 'not_stated' ? '' : r.paper, quote: b ? quoteOf(paper, b.s, b.at) : null, why: r.why, ...(r.soft || r.weak && r.status === 'different' ? { soft: true } : {}), ...(r.details ? { details: r.details.map(d => finish(k, { ...d, details: null })) } : {}) }; };
  return { rows: CONDITIONS.map(k => finish(k, out[k])), ms: { rules: tRules, total: performance.now() - t0 }, sentences: S.length };
}
async function refine({ claim, out, models, options: o, onProgress }) {
  const jobs = []; for (const [k, r] of Object.entries(out)) for (const x of r?.details || (r ? [r] : [])) if (x.cands?.length > 1) { x.cands = x.cands.sort((a, b) => b.s.weight - a.s.weight || (b.ov || b.n || 0) - (a.ov || a.n || 0)).slice(0, o.maxCands || 10); jobs.push([k, x]); }
  if (models.rank && o.rank !== false) { onProgress('rank'); const pairs = jobs.flatMap(([k, x]) => x.cands.map(c => [k === 'who' ? `Who or what was studied: ${x.status === 'different' ? x.paper : x.claim}` : k === 'setting' ? `${x.why} ${x.paper} ${claim}` : claim, c.s.text])); const sc = pairs.length ? await models.rank(pairs) : []; let i = 0; for (const [, x] of jobs) { for (const c of x.cands) c.rank = sc[i++] + 3 * c.s.weight; x.pick = [...x.cands].sort((a, b) => b.rank - a.rank)[0]; } if (out.setting?.details) { const d = out.setting.details.find(x => x.status === out.setting.status); out.setting.pick = d.pick; } }
  const v = out.value; if (v?.weak && v.status === 'different') { const top0 = v.pick || v.cands[0], top = { ...top0 }; v.pick = top; if (o.minValueRank != null && (top.rank ?? 0) < o.minValueRank) { Object.assign(v, NS(v.claim, 'paper', 'no close sentence with a number')); v.pick = null; } else v.paper = top.shown || v.paper;
    if (v.status === 'different' && models.qa && o.qa === true) { onProgress('qa'); const q = await models.qa(`What was the result: ${claim.replace(/\d+(?:\.\d+)?\s*%?/g, 'how much ')}?`, top.s.text); v.qa = q; if (q.noAnswer > (o.qaNo ?? .9)) { Object.assign(v, NS(v.claim, 'paper', 'the model finds no matching number')); v.pick = null; } } }
  const w = out.who; if (w?.status === 'different' && models.nli && o.nli !== false) { onProgress('nli'); const p = w.pick || best(w.cands), [r] = await models.nli([[p.s.text, `The study was done in ${w.claim}.`]]); w.nli = r; if (r.entailment > (o.nliVeto ?? .8)) { Object.assign(w, NS(w.claim, 'paper', 'the language model disagrees with the rule')); w.pick = null; } }
}
