// Finds numbers with units and turns them into comparable quantities.
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 };
const TENS = 'twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety', ONES = 'one|two|three|four|five|six|seven|eight|nine';
const NUM = String.raw`(?:\d{1,3}(?:[,\u2009\u00a0 ]\d{3})+(?!\d)|\d+(?:[.·]\d+)?|(?:${TENS})[- ](?:${ONES})|\b(?:${Object.keys(WORDS).join('|')})\b)`;
const S = String.raw`[\s\u2009\u00a0\u200a\-–]*`;
const UNITS = [
  ['fertiliser rate', String.raw`(kg|g)${S}(?:N|P|K|P2O5|P₂O₅|K2O|K₂O|S|Zn|nitrogen|urea)${S}(?:\/|per|·|⋅|\s)?${S}(?:ha|hectare)(?:${S}(?:-1|−1|⁻¹|\^-1))?`, { kg: 1, g: .001 }],
  ['dose per kg', String.raw`(mg|g|µg|μg|ug|mcg|ng|IU|U)${S}(?:\/|per|·|\s)?${S}[kK]g(?:${S}(?:-1|−1|\^-1))?`, { mg: 1, g: 1000, 'µg': .001, 'μg': .001, ug: .001, mcg: .001, ng: 1e-6, IU: 1, U: 1 }],
  ['concentration', String.raw`(mg|g|µg|μg|ug|mcg|ng|pg)${S}(?:\/|per)${S}(ml|mL|l|L|dl|dL|liter|litre)\b`, null],
  ['molar concentration', String.raw`(nM|µM|μM|uM|mM|pM|M|nmol\/l|µmol\/l|μmol\/l|mmol\/l)\b`, { M: 1e6, mM: 1e3, 'µM': 1, 'μM': 1, uM: 1, nM: 1e-3, pM: 1e-6, 'mmol/l': 1e3, 'µmol/l': 1, 'μmol/l': 1, 'nmol/l': 1e-3 }],
  ['concentration in air', '(ppm|ppb)\\b', { ppm: 1, ppb: .001 }], ['radiation dose', '(Gy|cGy|mGy)\\b', { Gy: 1, cGy: .01, mGy: .001 }], ['light dose', String.raw`(mJ|J|kJ)${S}(?:\/|per)${S}cm`, { mJ: .001, J: 1, kJ: 1000 }],
  ['temperature', String.raw`(°${S}C|°${S}F|degrees C\w*|degrees F\w*|℃|K\b(?!${S}[a-z]))`, { C: 1 }], ['pressure', '(mmHg|kPa|MPa|GPa|bar)\\b', { mmHg: .133, kPa: 1, MPa: 1e3, GPa: 1e6, bar: 100 }],
  ['dose', String.raw`(mg|µg|μg|ug|mcg|g|IU)\b(?!${S}(?:\/|per\b)${S}(?=[^\sd]))`, { mg: 1, g: 1000, 'µg': .001, 'μg': .001, ug: .001, mcg: .001, IU: 1 }],
  ['duration', String.raw`(seconds?|secs?|min(?:utes?)?|hours?|hrs?|h|days?|weeks?|wks?|months?|years?|yrs?)\b`, null],
  ['percent', '(%|per ?cent\\b|percent\\b)', { '%': 1 }],
];
const VOL = { ml: 1, l: 1000, dl: 100, liter: 1000, litre: 1000 }, MASS = { mg: 1, g: 1000, 'µg': .001, 'μg': .001, ug: .001, mcg: .001, ng: 1e-6, pg: 1e-9 };
const DAY = u => /^s/.test(u) ? 1 / 86400 : /^min/.test(u) ? 1 / 1440 : /^h/.test(u) ? 1 / 24 : /^d/.test(u) ? 1 : /^w/.test(u) ? 7 : /^mo/.test(u) ? 30.4 : 365;
export const parseNum = s => { const t = s.toLowerCase().trim(); if (/^\d/.test(t)) return +t.replace(/[,\u2009\u00a0 ]/g, '').replace('·', '.'); return t.split(/[- ]/).reduce((x, w) => x + (WORDS[w] || 0), 0); };
const RXS = UNITS.map(([dim, u, f]) => [dim, new RegExp(`(${NUM})((?:${S}(?:,|and|or|to|-|–|,? and)${S}${NUM}){0,5})${S}(?:\\((?:n|N) ?= ?\\d+\\)${S})?${u}`, dim === 'duration' || dim === 'percent' ? 'gi' : 'g'), f]);
// Length of the unit part of a match, so "300 mg/kg" is shown in full.
const unitLen = m => m[0].length - (m[1].length + m[2].length) - (m[0].slice(m[1].length + m[2].length).match(/^(?:[\s\u2009\u00a0\u200a\-–]|\((?:n|N) ?= ?\d+\))*/)[0].length);
export function quantities(text) {
  const out = [], taken = [];
  for (const [dim, rx, f] of RXS) for (const m of text.matchAll(rx)) {
    const a = m.index, b = a + m[0].length; if (taken.some(([x, y]) => a < y && b > x)) continue; if (/[\w.]/.test(text[a - 1] || '') && /^\d/.test(m[0])) continue;
    const u = m[3]; let k = 1; if (dim === 'duration') k = DAY(u.toLowerCase()); else if (dim === 'concentration') k = MASS[u] / VOL[m[4].toLowerCase()]; else if (dim === 'temperature') k = 1; else if (dim !== 'percent') k = f[u] ?? 1;
    if (dim === "duration" && text[a - 1] === "/") continue;
    // ages are a description of the subjects, not a study duration
    if (dim === 'duration' && (/^[\s-]*(?:old|of age)\b/i.test(text.slice(b)) || /\b(?:aged?|ages|age of|older than|younger than)\s*(?:between |from |of |was |were )?$/i.test(text.slice(Math.max(0, a - 28), a)))) continue;
    taken.push([a, b]); const nums = [m[1], ...(m[2].match(new RegExp(NUM, 'gi')) || [])];
    for (const n of nums) { const v = parseNum(n), hot = dim === 'temperature'; if (hot && u === 'K' && (v < 200 || v > 2500)) continue; if (Number.isFinite(v)) out.push({ dim, value: !hot ? v * k : u === 'K' ? v - 273.15 : /F/.test(u) ? (v - 32) / 1.8 : v, raw: v, unit: u, shown: `${n.trim()} ${text.slice(b - unitLen(m), b).trim()}`.replace(/ %/, '%'), dec: (n.split('.')[1] || '').length, a, b, text: m[0] }); }
  }
  return out;
}
export const near = (x, y, tol = .03) => Math.abs(x - y) <= tol * Math.max(Math.abs(x), Math.abs(y)) + 1e-12;
export const plainNumbers = text => [...text.matchAll(new RegExp(`(?<![\\w.])${NUM}(?![\\w])`, 'gi'))].map(m => ({ a: m.index, b: m.index + m[0].length, value: parseNum(m[0]), dec: (m[0].split('.')[1] || '').length, shown: m[0] }));
