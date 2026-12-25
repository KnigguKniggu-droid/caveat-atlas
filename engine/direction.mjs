// Reads one sentence: did the outcome go up, go down, or not change for the treated group?
// A small linear model over words, word pairs and the order of a few word classes. Trained on labels that medical doctors
// gave to trial reports (Evidence Inference 2.0, DeYoung et al. 2020). It only feeds a note that asks the reader to look.
const CLASS = Object.entries({
  UP: 'increas\\w*|increments?|accelerat\\w*|augment\\w*|rais(?:e|es|ed|ing)|elevat\\w*|high|higher|highest|great|greater|greatest|larger|largest|more|most|grew|grow\\w*|rose|rise[ns]?|rising|longer|longest|gain(?:s|ed)?|exceed\\w*|faster|doubl\\w*|prolong\\w*|up',
  DOWN: 'reduc\\w*|decrements?|alleviat\\w*|reliev\\w*|abolish\\w*|decreas\\w*|low|lower(?:s|ed|ing)?|lowest|less|least|fewer|fewest|declin\\w*|drop(?:s|ped|ping)?|fell|fall(?:s|en|ing)?|short|shorter|shortest|shorten\\w*|smaller|smallest|diminish\\w*|attenuat\\w*|suppress\\w*|inhibit\\w*|prevent\\w*|cut(?:s|ting)?|slower|halved|lost|loss|down',
  GOOD: 'improv\\w*|better|best|enhanc\\w*|superior\\w*|benefi\\w*|effective\\w*|favou?r\\w*|boost\\w*|efficac\\w*',
  BAD: 'worse\\w*|impair\\w*|inferior\\w*|deteriorat\\w*|poor|poorer|weaker',
  SAME: 'similar\\w*|comparabl[ey]|equal\\w*|equivalen\\w*|same|unchanged|unaffected|alike|identical\\w*|stable',
  NOT: "no|not|nor|neither|none|without|cannot|fail(?:s|ed)?|non|nonsignificant\\w*|insignificant\\w*|\\w+n't|lack(?:ed)?",
  DIFF: 'differ\\w*|chang\\w*', SIG: 'significan\\w*|markedly|substantial\\w*', THAN: 'than|versus|vs|compared|comparison|relative|against',
  CONTROL: 'placebo|controls?|sham|usual|standard|conventional|baseline|untreated|routine|traditional|waitlist|waiting', TREATED: 'intervention|treatment|experimental|active|treated|trained',
}).map(([k, s]) => [k, new RegExp(`^(?:${s})$`)]);
const classOf = w => CLASS.find(c => c[1].test(w))?.[0];
const STOP = new Set('the a an of in on at to for and or with by from as is are was were be been that this these those it its their there after before during when who which had has have did does do between into group groups patients participants subjects mean score scores level levels rate rates total number day days week weeks month months year years hour hours min mg ml kg per time using use used vs plus dose'.split(' '));
export const stem = w => w.replace(/['’-]/g, '').replace(/(?:ations?|ing|ies|ied|ers?|ed|es|s|ly|al|ic)$/, m => m === 'ies' || m === 'ied' ? 'y' : '');
const ENTITY = { nbsp: ' ', lt: '<', gt: '>', amp: '&', plusmn: '±' };

/** Words and marks, lower case. P-values, ratios and other numbers become signs, so the model cannot learn single numbers. */
export function tokens(text) {
  const t = text.replace(/&(nbsp|lt|gt|amp|plusmn);/g, (_, e) => ENTITY[e]).replace(/<\/?[a-z][^<>]{0,80}>/gi, ' ').replace(/[\u2009\u200a\u202f\u00a0]/g, ' ').toLowerCase().replace(/(\d)[·](\d)/g, '$1.$2')
    .replace(/\bp(?:[- ]?values?)?\s*(?:for \w+ )?(?:was |were |of )?(<|>|=|≤|≥|⩽|⩾)\s*(0?\.\d+|\d(?:\.\d+)?)/g, (_, sign, n) => sign === '>' || sign === '≥' || sign === '⩾' || +n > 0.05 ? ' _pns ' : ' _psig ').replace(/\bn\.?s\.?(?=[\s,;)])/g, ' _pns ')
    .replace(/\b(?:or|rr|hr|odds ratio|hazard ratio|risk ratio|rate ratio|relative risk)\b(\W{0,4}(?:or|rr|hr|of|was|is|=|:|\W){0,3}\s*)(\d?\.\d+)/g, (_, gap, n) => +n < 1 ? ' _ratiodown ' : ' _ratioup ')
    .replace(/\b(?:group|arm) ?\(?([a-z]{1,2}\d?|\d|i{2,3})\b(?!['’-])/g, (m, n) => /^(?:of|in|is|to|by|at|a[nst]|we|on|or|no|vs|it|d)$/.test(n) ? m : ` _arm${n.replace(/\d/, d => 'abcdefghij'[d])} `).replace(/\b(?!(?:of|in|is|to|by|at|a|an|as|we|on|or|no|vs|it|mg|kg|ml|two)\b)([b-z][a-z]?) group\b/g, ' _arm$1 ')
    .replace(/[↑⇑]/g, ' increased ').replace(/[↓⇓]/g, ' decreased ');
  return (t.match(/_[a-z]+|\d+(?:[.,]\d+)*%?|[a-zα-ω][a-z0-9α-ω]*(?:['’-][a-z0-9α-ω]+)*|[;:,.()]/g) ?? []).flatMap(w => /^(?:non|pre|post|un)-/.test(w) || !/-/.test(w) ? [w] : w.split('-').length === 2 && w.length > 9 ? w.split('-') : [w]);
}
const content = phrase => new Set(tokens(phrase).filter(w => /^(?:[a-zα-ω]|_arm)/.test(w) && w.length > 1 && !STOP.has(w) && !classOf(w)).map(stem).filter(w => w.length > 1));
const PLAIN = /^(?:the|both|two|three|all|each|other|others|either|these|those|same|study|patients?|participants?|subjects?|children|women|men|people|adults|individuals|at|and|or|was|were|is|are|by|from|after|before|between|within|which|who|when|per|age|high|low|group|groups|arm|arms|day|days|week|weeks|month|months|year|years|mean|values?|scores?|levels?|respectively|expected|previous|first|second|third|one|normal|had|did|has|have|this|it|its|their|time|pre-?\\w*|post-?\\w*|matched|respective|any|our|initial)$/, GROUP = ['DID', 'CONTROL', 'TREATED', 'ARM'], BREAK = /^(?:;|:|\.|while|whereas|but|however|although|though)$/;

/** The model's input for one sentence: named features, before hashing. */
export function features(text, outcome, intervention) {
  const w = tokens(text).slice(0, 160), out = content(outcome), did = content(intervention), goal = [...new Set(tokens(outcome).map(classOf).filter(k => ['UP', 'DOWN', 'GOOD', 'BAD'].includes(k)))].join('') || '-';
  for (const x of out) did.delete(x);
  const cls = w.map(x => { const s = stem(x); return out.has(s) ? 'OUT' : did.has(s) ? 'DID' : x === '_psig' || x === '_pns' || x === '_ratiodown' || x === '_ratioup' ? x : x.startsWith('_arm') ? 'ARM' : classOf(x) ?? ''; });
  // A group that is neither the treatment nor a control: "in the resection group", "patients given tea", "than coffee".
  w.forEach((x, i) => {
    const mark = k => { if (cls[k] === '' && /^[a-zα-ω]/.test(w[k]) && !PLAIN.test(w[k])) cls[k] = 'ARM'; }, next = k => { while (k < w.length && /^(?:the|in|with|for|that|those|to|of|a|an|on|either|only)$/.test(w[k])) k++; return k; };
    if (/^(?:groups?|arms?|cohorts?|regimens?)$/.test(x) && i) mark(i - 1);
    if (cls[i] === 'THAN' && i > 1 && /^(?:in|with|for|after|on|among)$/.test(w[i - 2])) mark(i - 1);
    if (/^(?:receiv(?:ed|ing)|given|taking|treated|assigned|allocated|randomi[sz]ed)$/.test(x) || cls[i] === 'THAN') { const k = next(i + 1); if (k < w.length && k - i < 5) mark(k); }
  });
  // The place where most of the outcome's words stand together.
  let at = -1, best = 0; cls.forEach((c, i) => { if (c !== 'OUT') return; const n = new Set(w.slice(Math.max(0, i - 5), i + 6).map(stem).filter(x => out.has(x))).size; if (n > best) { best = n; at = i; } });
  let a = 0, b = w.length; if (at >= 0) { for (let i = at; i >= 0; i--) if (BREAK.test(w[i])) { a = i + 1; break; } for (let i = at; i < w.length; i++) if (BREAK.test(w[i])) { b = i; break; } }
  const f = new Set(['bias']), show = w.map((x, i) => cls[i] === 'OUT' ? '#o' : cls[i] === 'DID' ? '#i' : cls[i] === 'ARM' && x.startsWith('_') ? '#g' : /^\d/.test(x) ? '#n' : x);
  const grams = (tag, i, j) => { let last = ''; for (let k = i; k < j; k++) { const x = show[k]; if (x === '(' || x === ')' || x === '#n' && last === '#n') continue; f.add(`${tag}1 ${x}`); if (last) f.add(`${tag}2 ${last} ${x}`); last = x; } };
  grams('s', 0, w.length); if (at >= 0) { grams('c', a, b); grams('n', Math.max(a, at - 7), Math.min(b, at + 8)); }
  // Which group is on which side of "than" or "compared with".
  const side = (i, j) => { let than = -1; for (let k = i; k < j; k++) if (cls[k] === 'THAN' && (than < 0 || Math.abs(k - at) < Math.abs(than - at))) than = k; const has = c => cls.slice(i, j).includes(c); if (than < 0) return (has('DID') ? 'i' : has('TREATED') ? 't' : '') + (has('CONTROL') ? 'c' : '') + (has('ARM') ? 'a' : '') || '-'; const ref = cls.slice(than + 1, Math.min(j, than + 12)).find(c => GROUP.includes(c)); const first = cls.slice(i, than).filter(c => GROUP.includes(c)).pop(); return `${first?.[0] ?? '?'}>${ref?.[0] ?? '?'}`; };
  // The two numbers around "than" or "versus": is the first one larger?
  const gap = (i, j) => { const than = cls.findIndex((c, k) => k >= i && k < j && c === 'THAN'); if (than < 0) return ''; const num = k => parseFloat(w[k].replace(/,/g, '')), l = w.slice(i, than).map((x, k) => /^\d/.test(x) ? num(i + k) : NaN).filter(x => x === x), r = w.slice(than + 1, j).map((x, k) => /^\d/.test(x) ? num(than + 1 + k) : NaN).filter(x => x === x); return l.length && r.length ? l[0] > r[0] ? 'more' : 'less' : ''; };
  for (const [tag, i, j] of at >= 0 ? [['c', a, b], ['s', 0, w.length]] : [['s', 0, w.length]]) {
    const s = side(i, j), g = gap(i, j), way = []; if (g) { f.add(`${tag}gap ${g} ${s}`); f.add(`${tag}gap ${g} ${s} ${goal}`); }
    for (let k = i; k < j; k++) if (['UP', 'DOWN', 'GOOD', 'BAD', 'SAME', 'NOT'].includes(cls[k])) way.push([Math.abs(k - (at < 0 ? i : at)), cls[k], k]);
    way.sort((x, y) => x[0] - y[0]); const no = way.some(x => x[1] === 'NOT' || x[1] === 'SAME') ? 'not' : '', near = way.filter(x => x[1] !== 'NOT' && x[1] !== 'SAME');
    const p = cls.slice(i, j).find(c => c === '_psig' || c === '_pns') ?? '', ratio = cls.slice(i, j).find(c => c.startsWith('_ratio')) ?? '';
    if (near[0]) { const d = near[0][1], far = near[0][0] < 3 ? 0 : near[0][0] < 7 ? 1 : 2; for (const x of [`${d}`, `${d} ${s}`, `${d} ${s} ${goal}`, `${d} ${goal}`, `${d} ${far}`, `${d} ${no} ${p}`, `${d} ${s} ${goal} ${no} ${p}`, `${d} ${near[0][2] < at ? 'before' : 'after'} ${s}`]) f.add(`${tag}way ${x}`); if (d === 'GOOD' || d === 'BAD') for (const o of out) f.add(`${tag}val ${d} ${o}`); if (near[1]) f.add(`${tag}way2 ${d} ${near[1][1]} ${s}`); }
    if (way[0]) f.add(`${tag}first ${way[0][1]} ${way[0][0] < 4 ? 0 : 1}`); f.add(`${tag}sum ${near.length ? 'way' : ''} ${no} ${p} ${ratio}`); if (ratio) f.add(`${tag}ratio ${ratio} ${goal} ${s}`);
    const seq = cls.slice(i, j).filter((c, k, l) => c && c !== l[k - 1]); for (let n = 2; n < 5; n++) for (let k = 0; k + n <= seq.length; k++) f.add(`${tag}q ${seq.slice(k, k + n).join(' ')}`);
  }
  // The word that governs the outcome: "a reduction in pain", "pain was lower". Then the groups named inside that part only.
  if (at >= 0) {
    const W = ['UP', 'DOWN', 'GOOD', 'BAD', 'SAME'], bare = c => W.includes(c) && c, before = (() => { for (let k = at - 1; k >= a; k--) if (bare(cls[k])) return k; return -1; })(), after = (() => { for (let k = at + 1; k < b; k++) if (bare(cls[k])) return k; return -1; })();
    const comma = (i, j) => w.slice(i, j).filter(x => x === ',' || x === 'and').length, verb = after >= 0 && /^(?:was|were|is|are|had|has|showed|did|remained|became)$/.test(w.slice(at + 1, after).find(x => /^(?:was|were|is|are|had|has|showed|did|remained|became)$/.test(x)) ?? ''), link = before >= 0 && w.slice(before + 1, at).some(x => x === 'in' || x === 'of' || x === 'on');
    const pick = verb && after - at < 9 && !(link && before >= at - 3) ? after : link || before >= 0 && at - before < 4 ? before : after >= 0 ? after : before;
    if (pick >= 0) {
      const d = cls[pick], lo = Math.min(pick, at), hi = Math.max(pick, at); let l = a, r = b; for (let k = lo - 1; k >= a; k--) if (bare(cls[k])) { l = k + 1; break; } for (let k = hi + 1; k < b; k++) if (bare(cls[k])) { r = k; break; }
      const s = side(l, r), neg = cls.slice(Math.max(a, lo - 4), hi + 1).includes('NOT') ? 'not' : '', sure = `${verb && pick === after ? 'verb' : link && pick === before ? 'link' : 'near'}${comma(lo, hi) > 1 ? ' list' : ''}`, p = cls.slice(l, r).find(c => c === '_psig' || c === '_pns') ?? '', arm = cls.slice(pick, r).find(c => GROUP.includes(c))?.[0] ?? '-';
      for (const x of [d, `${d} ${sure}`, `${d} ${s}`, `${d} ${goal}`, `${d} ${s} ${goal}`, `${d} ${neg}`, `${d} ${neg} ${p}`, `${d} ${s} ${goal} ${neg} ${p}`, `${d} ${sure} ${s} ${goal} ${neg}`, `${d} arm ${arm} ${goal}`, `${d} arm ${arm} ${s} ${neg}`]) f.add(`gov ${x}`);
      if (d === 'GOOD' || d === 'BAD') for (const o of out) f.add(`gov ${d} ${o} ${neg}`);
      if (before >= 0 && after >= 0) f.add(`both ${cls[before]} ${cls[after]} ${pick === before ? 'b' : 'a'}`);
    }
  }
  if (at < 0) f.add('no outcome'); if (!cls.includes('DID')) f.add('no treatment'); f.add(`goal ${goal}`);
  return [...f];
}
/** 32-bit number for a feature name. */
export function hash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h ^ h >>> 15) >>> 0; }

const LABELS = ['down', 'none', 'up', 'other'], ready = new WeakMap();
function open(model) {
  let m = ready.get(model); if (m) return m; const bytes = Uint8Array.from(atob(model.weights), c => c.charCodeAt(0)), view = new DataView(bytes.buffer); m = new Map();
  for (let i = 0; i < bytes.length; i += 7) m.set(view.getUint32(i, true), [view.getInt8(i + 4), view.getInt8(i + 5), view.getInt8(i + 6)]); ready.set(model, m); return m;
}
/** Chances for each label. "other" means that the sentence reports no result for this outcome. */
export function chances(text, outcome, intervention, model) {
  const known = open(model), ids = new Set(features(text, outcome, intervention).map(hash)), z = [...model.bias], step = model.scale / Math.sqrt(ids.size);
  for (const id of ids) { const w = known.get(id); if (w) for (let c = 0; c < 3; c++) z[c] += w[c] * step; }
  const top = Math.max(...z), e = z.map(x => Math.exp(x - top)), sum = e.reduce((x, y) => x + y, 0); return Object.fromEntries(LABELS.map((l, i) => [l, e[i] / sum]));
}
/** up, down, none or unsure, with a confidence from 0 to 1. */
export function readDirection(text, outcome, intervention, model) {
  if (!/[a-z]/i.test(text)) return { direction: 'unsure', confidence: 0, chances: { down: 0, none: 0, up: 0, other: 1 } };
  const p = chances(text, outcome, intervention, model), [label, confidence] = Object.entries(p).sort((a, b) => b[1] - a[1])[0];
  const cut = label === 'none' ? model.cut.none : model.cut.way; return { direction: label === 'other' || confidence < cut ? 'unsure' : label, confidence, chances: p };
}
