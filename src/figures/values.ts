import type { Table } from './types';

export type Cell = {
  table: string; tableId: string; row: number; column: number; // indexes into table.rows
  text: string; number: string; rowHeading: string; columnHeading: string;
  match: 'exact' | 'rounded';
  unit: 'same' | 'not shown' | 'none in claim';
  part: string; // for "12.3 (4.5)" under "Mean (SD)", the second number is "SD"
};
/** in-table: number, unit and headings fit. possible: the number is there, but nothing ties the cell to the claim.
 *  not-found says only that this text does not show the number. It never means that the claim is wrong. */
export type ValueCheck = {
  text: string; start: number; end: number; unit: string | null;
  status: 'in-table' | 'in-text' | 'possible' | 'not-found';
  cells: Cell[]; total: number;
  sentence: { id: string; text: string; quote: string } | null;
  note: string;
};

// ---------- units ----------

const names: Record<string, string> = {
  '%': '% percent percentage pct pp', year: 'year years yr yrs y', month: 'month months mo mos', week: 'week weeks wk wks', day: 'day days d',
  h: 'hour hours hr hrs h', min: 'minute minutes min mins', s: 'second seconds sec secs s', ms: 'millisecond milliseconds ms msec',
  kg: 'kg kilogram kilograms', g: 'g gram grams', mg: 'mg milligram milligrams', µg: 'µg μg ug mcg microgram micrograms', ng: 'ng', pg: 'pg',
  km: 'km kilometre kilometres kilometer kilometers', m: 'm metre metres meter meters', cm: 'cm centimetre centimetres centimeter centimeters', mm: 'mm millimetre millimetres millimeter millimeters', µm: 'µm μm um', nm: 'nm', ha: 'ha hectare hectares',
  L: 'L l litre litres liter liters', mL: 'mL ml millilitre millilitres milliliter milliliters', µL: 'µL μL', dL: 'dL dl',
  M: 'M', mM: 'mM', µM: 'µM μM uM', mmol: 'mmol', µmol: 'µmol μmol', mol: 'mol', '°C': '°C', '°F': '°F', K: 'K',
  mmHg: 'mmHg', kcal: 'kcal', kJ: 'kJ', J: 'J', Hz: 'Hz', kHz: 'kHz', MHz: 'MHz', GHz: 'GHz', eV: 'eV', V: 'V volt volts', mV: 'mV', A: 'A', mA: 'mA', W: 'W watt watts', kW: 'kW', MW: 'MW',
  Pa: 'Pa', kPa: 'kPa', MPa: 'MPa', GPa: 'GPa', N: 'N', kN: 'kN', dB: 'dB', ppm: 'ppm', bpm: 'bpm', 'm/s': 'mps', IU: 'IU', lux: 'lux lx',
  '$': '$ usd dollar dollars', '£': '£ gbp', '€': '€ eur euro euros', fold: 'fold times', points: 'point points',
};
const UNIT = new Map(Object.entries(names).flatMap(([unit, words]) => words.split(' ').map(w => [w, unit] as const)));
const PEOPLE = /^[\s-]{0,2}(?:[\p{L}-]+\s){0,3}?(?:participants?|patients?|people|persons?|adults?|children|students?|women|men|subjects?|individuals?|volunteers?|infants?|respondents?|users?|teachers?|cases|mice|rats|samples?|studies|trials|papers|articles)\b/iu;
const RATIOS: [string, RegExp][] = [['OR', /\bOR\b|[Oo]dds ratio/], ['HR', /\bHR\b|[Hh]azard ratio/], ['RR', /\bRR\b|[Rr]elative risk|[Rr]isk ratio/], ['p', /(?:^|[\s(,])[pP](?:[- ]?values?)?(?=$|[\s),=<>])/]];

/** "mg/kg", "mg per day" and "kg/m²" become one name; an unknown word gives null. */
function unitName(text: string): string | null {
  const parts = text.replace(/percentage points?|per ?cent/gi, '%').replace(/\s(\p{L}+)⁻([¹²³])/gu, (_, unit: string, power: string) => `/${unit}${power === '¹' ? '' : power}`).trim().split(/\s*\/\s*|\s+per\s+|\s+a\s+/);
  const known = parts.map(p => {
    const power = /[²³]$/.exec(p)?.[0] ?? '', word = power ? p.slice(0, -1) : p;
    const unit = UNIT.get(word) ?? (word.length > 3 ? UNIT.get(word.toLowerCase()) : undefined);
    return unit ? unit + power : null;
  });
  return known.length && known.every(Boolean) ? known.join('/') : null;
}
const AFTER = /^[\s\u00a0-]{0,2}(percentage points?|per ?cent|%|°\s?[CF]|[$£€]|[µμ]?\p{L}+[²³]?)((?:\s?\/\s?|\s+per\s+|\s+a\s+)[µμ]?\p{L}+[²³]?|\s\p{L}+⁻[¹²³])*/iu;
function unitAfter(rest: string): string | null {
  const m = AFTER.exec(rest);
  if (!m) return null;
  const whole = m[0].replace(/^[\s\u00a0-]+/, '').replace(/°\s/, '°');
  return unitName(whole) ?? unitName(m[1].replace(/°\s/, '°'));
}

/** Units that a heading or caption names. A single letter counts only in brackets, after a comma or as the whole text. */
function unitsIn(heading: string): Set<string> {
  const text = heading.replace(/[(\[]?\bn\s*=\s*[\d,]+\s*%?[)\]]?/gi, ' '), found = new Set<string>();
  if (/%|per ?cent/i.test(text)) found.add('%');
  if (/\b(?:n|no\.?|number|count|frequency)(?=$|[\s,(])/i.test(text)) found.add('n');
  for (const [name, test] of RATIOS) if (test.test(text)) found.add(name);
  for (const piece of text.split(/[()\[\],;:]|\bin\b/)) { const unit = unitName(piece.trim()); if (unit) found.add(unit); }
  for (const word of text.split(/[^\p{L}µμ²³°/%]+/u)) if (word.length > 1) { const unit = unitName(word); if (unit) found.add(unit); }
  return found;
}
const fits = (a: string, b: string) => a === b || a.startsWith(b + '/') || b.startsWith(a + '/');

// ---------- numbers ----------

type Found = { value: number; decimals: number; digits: number; raw: string; start: number; end: number; unit: string | null; bracket: boolean; after: string };

const NUMBER = /(\d{1,3}(?:[,\u2009\u202f\u00a0]\d{3})+(?!\d)|\d+)(?:([.·]|,(?=\d{1,2}(?![\d,])))(\d+))?|[.·]\d+/gu;
const POWER = /^\s?[×x*]\s?10(?:\^?([-−–]?\d+)|([⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+))/;
const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹';

export function numbers(text: string): Found[] {
  const out: Found[] = [];
  for (const m of text.matchAll(NUMBER)) {
    let start = m.index, end = start + m[0].length;
    if (out.length && start < out[out.length - 1].end) continue;
    const before = text.slice(0, start);
    if (/\p{L}$|\p{L}[-‐–]$|[\d][.]$/u.test(before)) continue; // H2O, COVID-19, version 1.2.3
    const whole = m[1]?.replace(/\D/g, '') ?? '0', part = m[1] ? m[3] ?? '' : m[0].slice(1);
    let value = Number(`${whole}.${part || 0}`);
    if (/[-−–+]$/.test(before) && !/[\d\p{L})%]\s?[-−–+]$/u.test(before)) { start--; if (!before.endsWith('+')) value = -value; }
    const power = POWER.exec(text.slice(end));
    if (power) {
      const e = power[1] ? Number(power[1].replace(/[−–]/, '-')) : Number([...power[2]].map(c => (c === '⁻' ? '-' : c === '⁺' ? '' : RAISED.indexOf(c))).join(''));
      value *= 10 ** e; end += power[0].length;
    }
    const lead = /([$£€])\s?$/.exec(text.slice(0, start))?.[1] ?? null, rest = text.slice(end);
    const near = text.slice(Math.max(0, start - 24), start);
    const ratio = RATIOS.find(([, test]) => new RegExp(`(?:${test.source.replace(/\(\?=.*$/, '')})\\s*(?:of|was|is|=|<|>|≤|≥|:|,|\\s)*$`).test(near))?.[0] ?? null;
    const unit = lead ?? ratio ?? unitAfter(rest) ?? (/\bn\s*=\s*$/i.test(near) || PEOPLE.test(rest) ? 'n' : null);
    const open = Math.max(before.lastIndexOf('('), before.lastIndexOf('[')), close = Math.max(before.lastIndexOf(')'), before.lastIndexOf(']'));
    out.push({ value, decimals: part.length, digits: (whole + part).replace(/^0+/, '').length || 1, raw: text.slice(start, end), start, end, unit, bracket: open > close, after: /±\s?$/.test(before) ? '±' : '' });
  }
  // "12 to 15%", "3–5 hours" and "3 ± 1 kg": the first number shares the unit of the second.
  for (let i = out.length - 2; i >= 0; i--) if (!out[i].unit && /^\s?(?:[-−–±]|to|and|or)\s?$/.test(text.slice(out[i].end, out[i + 1].start))) out[i].unit = out[i + 1].unit;
  return out;
}

const LABEL = /\b(?:type|phase|stage|grade|level|table|tables|fig(?:ure)?s?\.?|step|version|chapter|study|experiment|omega)[\s-]$/i;
/** Numbers in the claim that state a value. Names (type 2), years and the 95 of "95% CI" do not. */
function stated(claim: string): Found[] {
  return numbers(claim).filter(n => !LABEL.test(claim.slice(0, n.start))
    && !(n.unit === '%' && /^\s?%\s?(?:CI|confidence|credible)/i.test(claim.slice(n.end)))
    && !(!n.unit && /^(?:1[89]|20)\d\d$/.test(n.raw) && /\b(?:in|since|from|during|by|until|before|after|between|and|to|of)\s$|[(]$/i.test(claim.slice(0, n.start))));
}

function compare(claim: Found, cell: Found): 'exact' | 'rounded' | null {
  const a = Math.abs(claim.value), b = Math.abs(cell.value); // "fell by 30%" fits a cell with −30
  if (Math.abs(a - b) <= 1e-9 * Math.max(a, b)) return 'exact';
  if (claim.digits < 2 || cell.decimals <= claim.decimals || /[×x]/.test(claim.raw + cell.raw)) return null;
  return Math.abs(a - b) <= 0.5 * 10 ** -claim.decimals + 1e-9 ? 'rounded' : null;
}

// ---------- words ----------

const STOP = new Set('the and for with than that this from were was are has have had not but its their more less after before between among over under into per who which when during each both all any can may our out how group value total mean number'.split(' '));
const words = (text: string) => new Set((text.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter(w => !STOP.has(w)).map(w => w.replace(/(?:ies|y)$/, 'i').replace(/(?:ing|ed|es|s|e)$/, '').slice(0, 9)));
const shared = (a: Set<string>, b: Set<string>) => [...a].filter(w => b.has(w)).length;

// ---------- tables ----------

const join = (parts: string[]) => parts.filter((p, i) => p && parts.indexOf(p) === i).join(' > ');

/** Row and column headings for every cell, including titles and heading rows in the middle of a table. */
function headings(table: Table) {
  let section = '', block: string[][] = [], open = !table.head.length, last: string[] = [];
  const width = table.rows[0]?.length ?? 0;
  // The first column names the rows. So do the columns after it while most of their cells hold words.
  let names = 1;
  for (const wordy = (c: string) => c && !/^[<>≤≥~±+\-−–(]?\s*[.\d]/.test(c); names < width; names++) {
    const cells = table.rows.map(r => r[names]).filter(Boolean);
    if (cells.filter(wordy).length <= cells.length / 2) break;
  }
  return table.rows.map(row => {
    const filled = row.filter(Boolean), numeric = row.some((c, i) => i > 0 && /^[<>≤≥~±+\-−–(]?\s*[.\d]/.test(c));
    if (filled.length && (new Set(filled).size === 1 && (row[0] || filled.length > 1)) && width > 1) { section = filled[0]; block = []; open = true; last = []; return null; }
    if (open && !numeric && filled.length > 1) { block.push(row); return null; }
    open = false;
    const top = block.length ? block : table.head, title = section, name = row.slice(0, names);
    // A blank first cell repeats the label above it.
    for (let i = 0; filled.length && i < name.length && !name[i]; i++) name[i] = last[i] ?? '';
    if (filled.length) last = name;
    return { row: (column: number) => join([title, ...name.slice(0, column)]), column: (column: number) => join(top.map(r => r[column] ?? '')) };
  });
}

const SPREAD = /\b(?:SDs?|SEM?|IQR|CI|range|min|max|confidence interval)\b|s\.d\.|±/i;

/** The unit that the headings give to one number of a cell, such as the 23 of "45 (23)" under "n (%)". */
function headingUnits(heading: string, many: boolean, n: Found): Set<string> {
  const inside = /[(\[]([^)\]]*)[)\]]/.exec(heading.replace(/[(\[]\s*n\s*=[^)\]]*[)\]]/gi, ''));
  if (!many || !inside) return unitsIn(heading);
  const outer = unitsIn(heading.replace(inside[0], ' ')), inner = unitsIn(inside[1]);
  return n.bracket ? (inner.size ? inner : outer) : outer.size ? outer : inner.has('%') ? new Set(['n']) : inner; // "62 (23)" under "(%)": 62 is a count
}

export function checkValues(claim: string, tables: Table[], sentences: { id: string; text: string }[]): ValueCheck[] {
  const about = words(claim), wanted = stated(claim);
  const hits = wanted.map(() => [] as { cell: Cell; score: number; spread: boolean; tied: boolean }[]);
  for (const table of wanted.length ? tables : []) {
    const heads = headings(table), caption = table.caption.join(' '), captionWords = words(caption);
    table.rows.forEach((row, r) => row.forEach((text, c) => {
      const head = heads[r];
      if (!head || !/\d/.test(text) || (c > 0 && row[c - 1] === text && table.merged.some(([y, x, h, w]) => { const at = r + table.head.length; return at >= y && at < y + h && c > x && c < x + w; }))) return;
      const all = numbers(text), rowHeading = head.row(c), columnHeading = head.column(c);
      // In "47 (35.3%)" the 47 is a count.
      if (all.some(n => n.bracket && n.unit === '%')) for (const n of all) if (!n.bracket) n.unit ??= 'n';
      for (const n of all) wanted.forEach((want, i) => {
        const match = compare(want, n);
        if (!match) return;
        const many = all.length > 1, column = headingUnits(columnHeading, many, n), side = headingUnits(rowHeading, many, n);
        let unit: Cell['unit'] = 'none in claim';
        if (want.unit) {
          const u = want.unit, has = (set: Set<string>) => [...set].some(x => fits(u, x));
          if (n.unit ? fits(u, n.unit) : has(column) || has(side)) unit = 'same';
          else if (n.unit || column.size || side.size) return; // the table gives this number another unit
          else unit = has(unitsIn(caption)) ? 'same' : 'not shown';
        }
        const inner = /[(\[]([^)\]]*)[)\]]/g, label = [columnHeading, rowHeading].flatMap(h => [...h.matchAll(inner)].map(m => m[1])).find(t => SPREAD.test(t) || t.includes('%'));
        const part = n.after || (n.bracket && many ? label ?? 'in brackets' : '');
        const near = shared(about, words(`${rowHeading} ${columnHeading}`)), wide = shared(about, captionWords);
        // An interval limit or a spread is not the result itself, so it can never confirm a claim that does not ask for it.
        const spread = SPREAD.test(part) || SPREAD.test(columnHeading.replace(/[(\[][^)\]]*[)\]]/g, '').trim().split(' > ').pop()!);
        if (spread && match === 'rounded') return;
        hits[i].push({
          cell: { table: table.label, tableId: table.id, row: r, column: c, text, number: n.raw, rowHeading, columnHeading, match, unit, part },
          score: (unit === 'same' ? 3 : 0) + (match === 'exact' ? 1 : 0) + 2 * near + 0.5 * wide - (spread ? 2 : 0),
          spread, tied: (!spread || SPREAD.test(claim)) && (near > 0 || (unit === 'same' && wide > 0) || (unit === 'same' && want.digits > 2)),
        });
      });
    }));
  }
  return wanted.map((want, i): ValueCheck => {
    const base = { text: claim.slice(want.start, want.end), start: want.start, end: want.end, unit: want.unit };
    const sorted = hits[i].sort((a, b) => b.score - a.score), tied = sorted.filter(h => h.tied);
    if (tied.length) {
      const equal = tied.filter(h => h.score === tied[0].score).length;
      return { ...base, status: 'in-table', cells: tied.slice(0, 5).map(h => h.cell), total: sorted.length, sentence: null,
        note: equal > 1 ? `${equal} cells fit equally well. Compare their headings with your claim.` : 'Compare the headings with your claim.' };
    }
    const text = sentences.flatMap(s => numbers(s.text).filter(n => compare(want, n) && (want.unit ? n.unit !== null && fits(want.unit, n.unit) : true))
      .map(n => ({ s, n, score: shared(about, words(s.text)) + (compare(want, n) === 'exact' ? 0.5 : 0) }))).filter(h => h.score >= 1).sort((a, b) => b.score - a.score)[0];
    if (text) return { ...base, status: 'in-text', cells: sorted.slice(0, 5).map(h => h.cell), total: sorted.length, sentence: { ...text.s, quote: text.n.raw }, note: 'A sentence states this number.' };
    if (sorted.length) return { ...base, status: 'possible', cells: sorted.slice(0, 5).map(h => h.cell), total: sorted.length, sentence: null, note: sorted[0].spread ? 'A table shows this number only as an interval limit or a spread, not as a result.' : 'The number is in a table, but the headings share no word with your claim.' };
    return { ...base, status: 'not-found', cells: [], total: 0, sentence: null, note: 'Not found in the tables or text we read. This does not show that the number is wrong.' };
  });
}
