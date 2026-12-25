import { pastedPaper } from './pasted';
import type { Section } from './types';

/** One piece of text as pdf.js reports it. `box` is the visible part of the page: left, bottom, right, top. */
export type Item = { str: string; transform: number[]; width: number; fontName: string };
export type Page = { box: number[]; items: Item[] };
type Kind = NonNullable<Section['type']>;
type Bit = { text: string; x: number; y: number; end: number; size: number; font: string };
type Line = { page: number; column: string; left: number; right: number; x: number; end: number; y: number; size: number; font: string; own: number; cells: number; text: string; high: number; label: string };

const LIGATURES: Record<string, string> = { '\ufb00': 'ff', '\ufb01': 'fi', '\ufb02': 'fl', '\ufb03': 'ffi', '\ufb04': 'ffl', '\ufb05': 'st', '\ufb06': 'st' };
const HIGH: Record<string, string> = { '\u00fe': '\u207a', '0': '\u2070', '1': '\u00b9', '2': '\u00b2', '3': '\u00b3', '4': '\u2074', '5': '\u2075', '6': '\u2076', '7': '\u2077', '8': '\u2078', '9': '\u2079', '+': '\u207a', '-': '\u207b', '\u2212': '\u207b', '\u2013': '\u207b', '.': '\u00b7' };
/** The text before ends in a raised sign or a raised number with a point: "10\u207b" waits for its "12", and "D\u2070" for its ".5". */
const RAISED = /[\u207a\u207b][\u2070\u00b9\u00b2\u00b3\u2074-\u2079]?$|[\u2070\u00b9\u00b2\u00b3\u2074-\u2079]\u00b7$/u;
const UNIT = /(?:10|[\s(/\u00b7\u22c5*\d](?:[kcdm\u03bc\u00b5n]?[mgLlsMh]|kg|min|day|year|week)|(?<!\p{L})(?:[^\P{L}aAI]|[\u03b7\u03c9\u03b5\u0190]\s?\p{L})|\p{Script=Greek}|\b(?:BF|CI))$/u;
/** Some PDFs draw a sign, often a minus, without saying which one. We show this mark and never guess. */
export const NO_TEXT = '\ufffd';
const clean = (text: string) => text.replace(/[\ufb00-\ufb06]/g, c => LIGATURES[c]).replace(/\u00ad(?=.)/g, '').replace(/[\t\n\r]/g, ' ').replace(/[\u200b\ufeff]/g, '').replace(/[\u0000-\u001f\u007f-\u009f\ue000-\uf8ff]/g, NO_TEXT);
const most = <T,>(map: Map<T, number>) => [...map].sort((a, b) => b[1] - a[1])[0]?.[0];
const add = <T,>(map: Map<T, number>, key: T, n: number) => map.set(key, (map.get(key) ?? 0) + n);
const middle = (all: number[]) => [...all].sort((a, b) => a - b)[all.length >> 1] ?? 0;
const ended = (text: string) => /[.!?:;][\s"'\u201d\u2019)\]]*(?:[\d,\u2013\s-]{0,14})$/.test(text);

/** Fonts that draw signs under the code of a digit: the page shows "22.3 \u00b1 3.4" and the text says "22.3 6 3.4". All their pieces are single characters between other words. */
function signFonts(pages: Page[]): Set<string> {
  const seen = new Map<string, { all: number; between: number }>(), bad = new Set<string>();
  for (const { items } of pages) {
    const words = items.filter(i => i.str.trim());
    words.forEach((item, n) => {
      const text = item.str.trim(), f = item.fontName; if (bad.has(f)) return;
      if (!/^[1-6.,#$O]$/.test(text)) { bad.add(f); return; }
      const level = (o?: Item) => !!o && o.fontName !== f && Math.abs(o.transform[5] - item.transform[5]) < 0.6 && Math.abs(Math.hypot(o.transform[2], o.transform[3]) - Math.hypot(item.transform[2], item.transform[3])) < 0.6, count = seen.get(f) ?? { all: 0, between: 0 };
      count.all++; if (level(words[n - 1]) && level(words[n + 1])) count.between++; seen.set(f, count);
    });
  }
  return new Set([...seen].filter(([f, n]) => !bad.has(f) && n.between >= 3 && n.between > n.all * 0.6).map(([f]) => f));
}

/** Pieces that follow each other on one baseline. A raised citation number is left out, as in the full text from our service; an exponent stays, as 10⁻³. */
function rows(page: Page, at: number, signs: Set<string>): Line[] {
  const out: Bit[][] = [];
  let cur: Bit[] = [], space = false, base = 0, tall = 0, cap: Bit | null = null;
  const flush = () => { if (cur.length) out.push(cur); cur = []; space = false; };
  for (const item of page.items) {
    const [a, b, c, d, x, y] = item.transform, size = Math.hypot(c, d);
    if (Math.abs(b) > Math.abs(a) * 0.1 || a <= 0 || size < 2) continue; // turned text, such as "Downloaded from" on the side
    if (!item.str.trim()) { if (item.str && cur.length) space = true; continue; }
    let bit: Bit = { text: signs.has(item.fontName) ? NO_TEXT : clean(item.str), x, y, end: x + item.width, size, font: item.fontName };
    if (cap) { if (x >= cap.end - 3 && x < cap.end + cap.size && y > cap.y - 1 && y < cap.y + cap.size) { bit = { ...bit, text: cap.text + bit.text }; } else out.push([cap]); cap = null; }
    if (/^\p{Lu}$/u.test(item.str.trim()) && size > 19) { flush(); cap = bit; continue; } // a large first letter
    const last = cur.at(-1);
    if (last) {
      const small = size < tall * 0.86, gap = x - last.end, most = Math.max(size, tall), dy = y - base;
      const near = small ? dy > -0.5 * tall && dy < 0.75 * tall : Math.abs(dy) < 0.25 * most || (tall < size * 0.86 && dy > -0.75 * size && dy < 0.5 * size);
      // Errors printed one above the other, 36 +5 -4: the lower number starts again where the upper one started.
      let first = cur.length; while (first && cur[first - 1].size < tall * 0.86) first--;
      const stacked = small && dy < 0 && gap < -0.4 * size && first < cur.length && x >= cur[first].x - 2;
      if (!near || gap > 1.6 * most || (gap < -0.6 * most && !stacked)) flush();
      else {
        const prior = cur.map(z => z.text).join(''), raised = small && dy > 0.18 * tall && /^[\s\d,;.\u2013\u2212+\u00fe-]+$/.test(bit.text); // some journal fonts store a plus sign as \u00fe
        if (raised) {
          const text = bit.text.trim(), power = UNIT.test(prior.trimEnd()) && /^[-+\u2212\u2013]?\d{1,2}(?:\.\d{1,2})?$/.test(text) || /^[-+\u2212\u2013\u00fe]$/.test(text) || (/^(?:\d{1,3}(?:\.\d{1,2})?|\d{0,2}\.\d{0,2})$/.test(text) && RAISED.test(prior)) || (/^\.\d{0,2}$/.test(text) && gap < 0.1 * tall && /[\u2070\u00b9\u00b2\u00b3\u2074-\u2079]$/.test(prior)) || (/^[23]$/.test(text) && /(?<!\p{L})(?:I|ft|yd|mi)$/u.test(prior.trimEnd())); // I\u00b2 of a meta-analysis
          if (!power) { last.end = Math.max(last.end, bit.end); space = space || /\s$/.test(bit.text); continue; }
          bit.text = [...text].map(z => HIGH[z] ?? z).join('');
        }
        if ((space || stacked || gap > 0.17 * Math.min(size, tall || size)) && !/\s$/.test(prior) && !/^\s/.test(bit.text) && !raised) bit.text = ` ${bit.text}`;
        cur.push(bit); if (!small) { base = y; tall = Math.max(tall, size); } space = false; continue;
      }
    }
    cur = [bit]; base = y; tall = size; space = false;
  }
  if (cap) out.push([cap]); flush();
  return out.map(bits => {
    const sizes = new Map<number, number>(), fonts = new Map<string, number>(), n = bits.reduce((s, z) => s + z.text.trim().length, 0);
    for (const z of bits) { add(sizes, Math.round(z.size * 5) / 5, z.text.trim().length); add(fonts, z.font, z.text.trim().length); }
    const size = most(sizes)!, font = most(fonts)!, main = bits.find(z => Math.abs(z.size - size) < 0.2) ?? bits[0];
    let label = ''; for (const z of bits) { if (z.font !== bits[0].font) break; label += z.text; }
    return { label: label.trim(), page: at, column: '', left: 0, right: 0, x: bits[0].x, end: Math.max(...bits.map(z => z.end)), y: main.y, size, font, own: fonts.get(font)! / Math.max(1, n), cells: 0, high: (main.y - page.box[1]) / (page.box[3] - page.box[1]), text: bits.map(z => z.text).join('').replace(/\s+/g, ' ').trim() };
  }).filter(l => l.text);
}

const weight = (lines: Line[]) => lines.reduce((n, l) => n + l.text.length, 0);
/** The empty strip between two columns: many letters on both sides and few lines across it. */
function gutter(lines: Line[], lone = false): number | null {
  if (lines.length < 6) return null;
  const from = Math.min(...lines.map(l => l.x)), to = Math.max(...lines.map(l => l.end)), all = weight(lines); let best: { g: number; cost: number } | null = null, run: number[] = [];
  for (let g = from + (to - from) * 0.18; g < from + (to - from) * 0.82; g += 2) {
    let left = 0, right = 0, over = 0;
    for (const l of lines) { const n = l.text.length; if (l.end <= g + 1) left += n; else if (l.x >= g - 1) right += n; else over += n; }
    if (Math.min(left, right) < all * (lone ? 0.06 : 0.12)) continue;
    const cost = over / all; if (!best || cost < best.cost - 1e-6) { best = { g, cost }; run = [g]; } else if (Math.abs(cost - best.cost) < 1e-6 && g - run.at(-1)! < 3) run.push(g);
  }
  return best && best.cost < (lone ? 0.12 : 0.5) ? middle(run) : null;
}

/** Lines in reading order. Full-width lines cut the page in bands; inside a band the left column comes before the right one. */
function order(lines: Line[], shared: number | null, name = '0'): Line[] {
  const sorted = [...lines].sort((a, b) => b.y - a.y || a.x - b.x), wide = lines.length ? Math.max(...lines.map(l => l.end)) - Math.min(...lines.map(l => l.x)) : 0;
  const across0 = (at: number) => lines.reduce((n, l) => n + (l.x < at - 2 && l.end > at + 2 ? l.text.length : 0), 0) / Math.max(1, weight(lines));
  const own = wide > 300 ? gutter(lines, true) : null, g = name === '0' && shared !== null && (own === null || across0(shared) < across0(own) + 0.12) ? shared : own;
  const settle = (list: Line[], column: string) => {
    if (!list.length) return list;
    const left = Math.min(...list.map(l => l.x)), right = Math.max(...list.map(l => l.end)), out: Line[] = [];
    for (const l of list.sort((a, b) => (Math.abs(a.y - b.y) < 0.3 * Math.min(a.size, b.size) ? a.x - b.x : b.y - a.y))) {
      const last = out.at(-1);
      if (last && Math.abs(last.y - l.y) < 0.3 * Math.min(last.size, l.size) && l.x >= last.end - 2) { last.cells += l.x - last.end > 1.6 * l.size ? 1 : 0; last.text += ` ${l.text}`; last.end = l.end; } else out.push(Object.assign(l, { column, left, right }));
    }
    return out;
  };
  if (g === null) return settle(sorted, name);
  const out: Line[] = []; let left: Line[] = [], right: Line[] = [], over: Line[] = [];
  const part = (list: Line[], id: string) => (list.length && Math.max(...list.map(l => l.end)) - Math.min(...list.map(l => l.x)) > 300 ? order(list, null, name + id) : settle(list, name + id));
  const sides = () => { out.push(...part(left, 'a'), ...part(right, 'b')); left = []; right = []; }, across = () => { out.push(...settle(over, `${name}x`)); over = []; };
  for (const l of sorted) if (l.end <= g + 2) { across(); left.push(l); } else if (l.x >= g - 2) { across(); right.push(l); } else { sides(); over.push(l); }
  sides(); across();
  return out;
}

const bare = (text: string) => { const t = text.replace(/^[^\p{L}\d]+/u, '').trim(), open = /^(?:\p{L} ){3,}\p{L}\b/u.test(t) ? t.replace(/(?<=\b\p{L}) (?=\p{L}\b)/gu, '') : t; return open.replace(/^(?:\d{1,2}(?:\s?\.\s?\d{1,2})*\s?[.)|]?|[IVX]{1,4}\.)\s*(?=\p{L})/u, '').replace(/[\s:.|]+$/, '').trim(); };
const MAIN: [Kind, RegExp][] = [
  ['abstract', /^(?:abstract|summary|synopsis|structured abstract|article abstract)$/i],
  ['intro', /^(?:introduction|background|introduction and background|background and (?:objectives?|aims?)|literature review|related works?|theoretical (?:background|framework))$/i],
  ['methods', /^(?:(?:(?:materials?|patients?|subjects?|participants?|animals|design|study design|research design|data|experimental) ?,? ?(?:and|&) )?(?:materials?|methods?|methodology)(?: (?:and|&) (?:materials?|methods?|procedures?|analysis|data))?|(?:the )?(?:present )?(?:method|methodology)|(?:online|star|detailed|research|study) methods?|experimental(?: (?:section|procedures?|methods?|design|part))?|experimental model and subject details)$/i],
  ['results', /^(?:results?|findings|results? (?:and|&) (?:discussions?|analysis))$/i],
  ['discussion', /^(?:(?:general )?discussions?|discussions? (?:and|&) (?:conclusions?|limitations?|implications)|comments?)$/i],
  ['conclusion', /^(?:conclusions?|concluding remarks|(?:summary|conclusions?) (?:and|&) .{4,40})$/i],
];
const LABEL = /^(?:background|introduction|purpose|objectives?|aims?|importance|context|rationale|question|design|setting|methods?|participants?|patients?|interventions?|exposures?|main outcomes?|measure|results?|findings|conclusions?|interpretation|significance|discussion|materials?|study design|trial registration|registration|funding|limitations?|relevance|data)\b[^.]{0,30}[:.\s]*$/i;
const LIST = /^(?:references?|bibliography|literature cited|works cited|references? (?:and|&) notes|references? cited)$/i;
const BACK = /^(?:acknowledg|funding\b|financial (?:support|disclosure)|author(?:s['\u2019]?|['\u2019]s)? (?:contribution|information|note|statement|affiliation|detail)|contributors?$|credit author|data (?:availability|sharing|access|and code|archiving|, )|(?:code|resource|materials?) availability|availability (?:of|statement)|(?:declarations?|disclosures?)(?: statements?)?$|(?:declarations? of |disclosures? of |potential )?(?:conflicts?|competing|conflicting|financial|declaration) (?:of )?(?:competing |financial )?(?:interests?|disclosures?)\b|supplement(?:ary|al)|supporting information|abbreviations|nonstandard abb|appendi|additional (?:information|files?|resources)|publisher['\u2019]?s note|orcid|how to cite|article (?:information|history|and author)|sources? of (?:funding|support)|associated content|peer review|footnotes|open access|open research|consent for publ|affiliations?$|novelty and|clinical perspective|provenance|patient consent|electronic supplement|author contributions)/i;
const ETHICS = /^(?:ethic|institutional review|informed consent|consent to)/i;
const ASIDE = /^(?:key ?words?\b|citation:|to cite this|cite this|received\b|accepted\b|published\b|\u00a9|\(c\) |copyright\b|correspond(?:ence|ing author)|\*? ?e-?mail\b|https?:\/\/|doi\b|academic editor|edited by|reviewed by|handling editor|open access|this is an open.access|issn\b|trial registration number\s*$|contents lists|journal homepage|article (?:history|info)|index terms|classification|subject(?:s| areas?| categor)|author for corr|electronic supplementary|supplementary data|abbreviations?\s*:|check for updates|for numbered affil|permission|downloaded from)/i;
const CAPTION = /^(?:(?:supplementary|supplemental|extended data|online) )?(?:fig(?:ure|\.)?s?|tables?|scheme|chart|box|algorithm|panel)\s*\.?\s*(?:[SA]?\d+[a-z]?|[IVX]+)\b\s*(.{0,40})/i;
const known = (text: string): Kind | null => { const t = bare(text); return t.length > 60 ? null : MAIN.find(([, rx]) => rx.test(t))?.[0] ?? null; };

/** The same rules as /api/paper uses for a heading. */
export function sectionType(heading: string): Kind {
  const text = heading.toLowerCase();
  if (/supplement(?:ary|al)|supporting information/.test(text)) return 'other';
  if (/evidence before this|^[\s\d.]*(?:literature review|(?:related|previous|prior) (?:works?|research|studies)|theoretical (?:background|framework))\b/.test(text)) return 'intro';
  if (/abstract|summary/.test(text)) return 'abstract';
  if (/method|material|procedure|experimental|participants|patients|subjects|protocol|data collection|study design|statistical/.test(text)) return 'methods';
  if (/result|finding/.test(text)) return 'results';
  if (/discuss|limitation/.test(text)) return 'discussion';
  if (/conclu/.test(text)) return 'conclusion';
  return /intro|background/.test(text) ? 'intro' : 'other';
}

// Words that keep their hyphen when a line ends after them and the paper does not show the word elsewhere.
const PREFIX = /^(?:self|non|well|low|high|long|short|cross|double|meta|follow|evidence|age|dose|time|risk|health|blood|open|large|small|quasi|semi|placebo|computer|community|population|school|home|web|decision|problem|goal|task|event|gender|patient|two|three|four|five|six|one|(?:twen|thir|for|fif|six|seven|eigh|nine)ty)$/i, JOINS = /^(?:some|any|every|how|there|where|here|with|through|up|out|over|under|in|on|no|pre|post|sub|re|co|inter|intra)$/i;
const SUFFIX = /^(?:based|related|specific|scale|point|level|written|reported|controlled|blind|blinded|year|old|term|dependent|free|like|sectional|wide|rich|induced|associated|matched|adjusted|making|sex|day|up|to|effects?|generation|analys[ei]s|threatening|efficacy|esteem|regulated?|regulation)$/i;
/** Joins two lines. A hyphen at the line end goes away when the paper has the joined word, or when nothing speaks for the hyphen. */
export function joinLines(before: string, after: string, words: Set<string>): string {
  const cut = /([\p{L}\d]+)[-\u00ad\u2010]$/u.exec(before), next = /^\p{L}+/u.exec(after)?.[0];
  if (!cut) { // some PDFs leave out the hyphen of a cut word
    const a = /(?:^|\s)(\p{Ll}{2,})$/u.exec(before)?.[1], b = /^\p{Ll}{2,}/u.exec(after)?.[0];
    if (a && b && words.has(a + b) && !words.has(a) && !words.has(b)) return before + after;
  }
  if (!cut) return /[\u2013\u2014/\u2011]$/.test(before) && !/\s[\u2013\u2014]$/.test(before) ? before + after : `${before} ${after}`;
  if (/\u00ad$/.test(before)) return before.slice(0, -1) + after;
  if (!next || !/^\p{Ll}/u.test(next)) return next || /^\d/.test(after) ? before + after : `${before} ${after}`;
  if (/^(?:and|or|to)$/.test(next)) return `${before} ${after}`; // "pre- and post-test"
  const whole = (cut[1] + next).toLowerCase(), split = `${cut[1]}-${next}`.toLowerCase();
  const keep = words.has(split) ? !words.has(whole) : words.has(whole) ? false : /\d$/.test(cut[1]) || PREFIX.test(cut[1]) || SUFFIX.test(next) || (!JOINS.test(cut[1]) && cut[1].length > 3 && next.length > 3 && words.has(cut[1].toLowerCase()) && words.has(next.toLowerCase()));
  return (keep ? before : before.slice(0, -1)) + after;
}

/** Sections of a paper from the text pieces of its pages. Running heads, page numbers, notes, figures, tables and the reference list are left out. */
export function layout(pages: Page[]): { sections: Section[]; front: string; words: number; signs: number } {
  const signs = signFonts(pages), raw = pages.map((p, i) => rows(p, i, signs)), sizes = new Map<number, number>();
  for (const l of raw.flat()) if (l.end - l.x > 90) add(sizes, l.size, l.text.length);
  const body = most(sizes) ?? 10, seen = new Map<string, Set<number>>(), key = (l: Line) => `${l.text.replace(/\d+/g, '#').toLowerCase()}`;
  for (const l of raw.flat()) seen.set(key(l), (seen.get(key(l)) ?? new Set()).add(l.page));
  const edge = (l: Line) => l.high > 0.9 || l.high < 0.09, repeats = (l: Line) => { const n = seen.get(key(l))!.size; return l.text.length > 3 && !(known(l.text) && l.size > body - 0.3) && ((edge(l) && n >= 2) || (n >= 3 && n >= pages.length * 0.4)); };
  const kept = raw.map(lines => lines.filter(l => !repeats(l) && !(edge(l) && /^\W*(?:page |p\. ?)?[a-z]?\d{1,7}(?:\s*(?:of|\/|\|)?\s*\d+)?\W*$/i.test(l.text))));
  // A leftover of an older version can lie under the visible text. Where two lines cover each other, the one in the body size counts.
  const usual = new Map<string, number>(); for (const l of raw.flat()) if (Math.abs(l.size - body) < 0.2) add(usual, l.font, l.text.length); const face = most(usual);
  const covered = (l: Line, all: Line[]) => (Math.abs(l.size - body) > 0.4 || l.font !== face) && l.size < body * 1.6 && all.some(m => m !== l && Math.abs(m.size - body) < 0.2 && m.font === face && Math.abs(m.y - l.y) < body * 0.7 && m.end - m.x > 100 && Math.min(m.end, l.end) - Math.max(m.x, l.x) > (l.end - l.x) * 0.5 && l.end - l.x > 60);
  kept.forEach((list, i) => { kept[i] = list.filter(l => !covered(l, list)); });
  // Most pages share one gutter. A page with its own clear strip, such as a first page with a side column, uses that.
  const shared = middle(kept.map(lines => gutter(lines.filter(l => Math.abs(l.size - body) < 0.5))).filter(g => g !== null)) || null;
  const lines = kept.flatMap((list, p) => { const all = order(list, shared), width = pages[p].box[2] - pages[p].box[0]; return p ? all : all.filter(l => !(l.column.length > 1 && !l.column.endsWith('x') && l.right - l.left < width * 0.3 && l.size < body - 0.3)); });
  const front = raw.slice(0, 2).map(list => list.map(l => l.text).join('\n')).join('\f');

  const fonts = new Map<string, number>(), full = lines.filter(l => !l.cells && l.end - l.x > (l.right - l.left) * 0.75);
  for (const l of full) if (Math.abs(l.size - body) < 0.5) add(fonts, l.font, l.text.length);
  const total = [...fonts.values()].reduce((a, b) => a + b, 0), plain = new Set([...fonts].filter(([, n]) => n > total * 0.2).map(([f]) => f));
  // Whole words only: the first and the last word of a line can be halves.
  const words = new Set(lines.flatMap(l => l.text.toLowerCase().split(' ').slice(1, -1).flatMap(t => t.match(/[\p{L}\d]+(?:-[\p{L}\d]+)*/gu) ?? [])));

  // Smaller type is a caption, a table or a note, unless a real part of the paper is set in it (the methods of some journals).
  const heads = lines.map(l => (!l.cells && l.text.length < 70 && (LIST.test(bare(l.text)) ? 'list' : known(l.text))) || null);
  const small = new Map<number, number>(); { let on = false, cap = 0; lines.forEach((l, i) => { if (heads[i]) on = heads[i] !== 'list'; if (CAPTION.test(l.text) && l.size < body - 0.3) cap = l.size; else if (l.size >= body - 0.3 || heads[i]) cap = 0; if (on && !cap && l.page && !l.cells && l.size < body - 0.3 && l.end - l.x > (l.right - l.left) * 0.8) add(small, l.size, l.text.length); }); }
  const prose = new Set([...small].filter(([s, n]) => s > body * 0.75 && n > 0.12 * total).map(([s]) => s));
  for (const size of prose) { const by = new Map<string, number>(); for (const l of full) if (l.size === size) add(by, l.font, l.text.length); const font = most(by); if (font) plain.add(font); }

  type Part = { title: string; type: Kind; paragraphs: string[]; looks: string };
  const parts: Part[] = []; let part: Part = { title: '', type: 'other', paragraphs: [], looks: '' }, closed = true, last: Line | null = null, skip: 'front' | 'back' | '' = 'front', caption: Line | null = null, title: Line | null = null, inner = 0, notes = '', rank = 0, lost: Line | null = null; // the size of the main headings
  let base: Kind = 'other', abstract: { page: number; size: number; font: string; column: string } | null = null, afterAbstract = false; const looks = new Set<string>();
  const look = (l: Line) => `${l.font}|${l.size}|${l.text === l.text.toUpperCase()}`;
  const begin = (heading: string, type: Kind, l: Line) => { part = { title: heading, type, paragraphs: [], looks: look(l) }; parts.push(part); closed = true; last = null; caption = null; };
  const lead: Line[] = [];

  lines.forEach((l, i) => {
    const head = heads[i], strong = !plain.has(l.font) || Math.abs(l.size - body) > 0.4 || (l.text === l.text.toUpperCase() && /\p{L}{4}/u.test(l.text)) || /^\d{1,2}\s?[.|]?\s?\p{Lu}/u.test(l.text), alone = l.end - l.x < (l.right - l.left) * 0.75;
    if (title && /^\p{Ll}/u.test(l.text) && title.page === l.page && title.y - l.y < l.size * 2 && Math.abs(title.size - l.size) < 0.2 && title.font === l.font) { part.title = joinLines(part.title, l.text, words); title = l; return; }
    const deep = /^\d{1,2}\s?\.\s?\d/.test(l.text); // "2.1 Methods" is a part of a section
    const lower = !deep && rank > 0 && l.size < rank - 0.4 && base !== 'abstract' && head !== 'list' && !(base !== 'discussion' && /^(?:(?:materials? and )?methods?|results?|discussion)$/i.test(bare(l.text))); // "Background" under "Introduction", but not "Methods" under "Experiment 2"
    if (head && !lower && !(deep && (base === 'discussion' || base === head)) && (strong || (alone && closed)) && l.size > body * 0.85) {
      if (head === 'list') { skip = 'back'; notes = ''; part = { title: '', type: 'other', paragraphs: [], looks: '' }; title = null; return; }
      if (head === 'abstract' && !parts.some(p => p.type !== 'abstract' && weightOf(p) > 600)) { skip = ''; abstract = { page: l.page, size: 0, font: '', column: '' }; base = 'abstract'; begin(bare(l.text), 'abstract', l); title = null; inner = 0; return; }
      if (head === 'abstract') { if (skip) return; }
      else {
        const inside: boolean = part.type === 'abstract' && !!abstract && !afterAbstract && l.page <= abstract.page + 1 && (weightOf(part) === 0 || inner > 0) && !(head === 'intro' && /intro/i.test(l.text)) && !parts.some(p => p.type === 'abstract' && p.title.toLowerCase() === bare(l.text).toLowerCase());
        if (inside) { inner++; begin(bare(l.text), 'abstract', l); }
        else { skip = ''; if (!deep && l.size > rank - 0.4) { looks.add(look(l)); rank = Math.max(rank, l.size); } base = head; begin(bare(l.text), head, l); afterAbstract = true; inner = 0; }
        title = null; return;
      }
    }
    const label = bare(l.text), under = part.type === 'discussion' || part.type === 'conclusion' || skip === 'back';
    if (!l.cells && label.length < 90 && (strong || alone) && closed && !/^[^(]*\)/.test(l.text) && skip !== 'front' && base !== 'intro' && base !== 'abstract' && l.size > body * 0.75 && ((BACK.test(label) && (strong || /[:.]$/.test(l.text))) || (ETHICS.test(label) && under && strong))) { skip = 'back'; notes = base === 'methods' ? look(l) : ''; title = null; return; }
    if (ASIDE.test(l.text) && (!l.page || edge(l))) { if (part.type === 'abstract') { afterAbstract = true; base = 'intro'; part = { title: '', type: 'intro', paragraphs: [], looks: '' }; closed = true; skip = 'front'; abstract = { page: l.page, size: l.size, font: l.font, column: 'aside' }; } last = null; return; }
    if (skip === 'front') {
      if (abstract?.column === 'aside' && l.size >= body - 0.3 && plain.has(l.font) && !l.cells && l.end - l.x > (l.right - l.left) * 0.85 && !edge(l)) { skip = ''; begin('', 'intro', l); }
      else { if (!abstract) lead.push(l); return; }
    }
    if (skip === 'back') { // a note between two parts of the methods, such as "Data availability", ends at the next heading of that kind
      if (!notes || look(l) !== notes || plain.has(l.font) || l.cells || label.length > 90 || !/^[\p{Lu}\d]/u.test(l.text)) return;
      skip = ''; begin(label || l.text, base, l); title = l; return;
    }
    if (/^key resources table/i.test(l.text)) { caption = l; return; }
    const cap = CAPTION.exec(l.text);
    if (cap && (Math.abs(l.size - body) > 0.3 || !plain.has(l.font) || l.own < 0.9 && closed || (closed && /^[.:|]|^$/.test(cap[1])))) { caption = l; return; }
    const main = part.type === 'abstract' ? abstract : null;
    if (main && !main.size && l.text.length > 25) { main.size = l.size; main.font = l.font; main.column = l.column; }
    const fits = Math.abs(l.size - body) < 0.5 || (main && Math.abs(l.size - main.size) < 0.4) || (prose.has(l.size) && !caption) || (l.size > body && l.size < body * 1.6);
    if (caption) {
      const same = caption.page === l.page && caption.column === l.column;
      if (same && (l.cells || Math.abs(l.size - caption.size) < 0.3 && (Math.abs(caption.size - body) > 0.3 || !plain.has(l.font)) || (l.size < body - 0.3 && !(prose.has(l.size) && plain.has(l.font) && Math.abs(l.size - caption.size) > 0.3)) || (Math.abs(caption.size - body) <= 0.3 && caption.y - l.y < body * 1.5))) { if (Math.abs(caption.size - l.size) < 0.3) caption = { ...caption, y: l.y }; return; }
      caption = null;
    }
    if (!fits || l.cells > 1 || (l.cells && !plain.has(l.font))) { lost = l; return; }
    if (main && weightOf(part) + parts.filter(p => p.type === 'abstract' && p !== part).reduce((n, p) => n + weightOf(p), 0) > 450 && closed && (Math.abs(l.size - main.size) > 0.35 || (l.font !== main.font && plain.has(l.font) && !plain.has(main.font)) || (l.column !== main.column && main.column.endsWith('x') && !l.column.endsWith('x')))) { base = 'intro'; begin('', 'intro', l); afterAbstract = true; }

    // A short line in another typeface, after a finished sentence, is a heading inside the section.
    const other = !plain.has(l.font) && l.own > 0.85 && !(main && l.font === main.font);
    if (other && (closed || title) && l.text.length < 130 && /^[\p{Lu}\d(\u2018"\u201c]/u.test(title ? 'A' : l.text) && /\p{L}{3}/u.test(l.text) && (l.end - l.x < (l.right - l.left) * 0.95 || title || deep) && !(alone && /[.;,]$/.test(l.text) && l.text.length > 60)) {
      if (title && look(title) === look(l) && title.page === l.page && title.y - l.y < l.size * 2) { part.title = joinLines(part.title, l.text, words); title = l; return; }
      const type = part.type === 'abstract' ? 'abstract' : base, top = !deep && l.size > rank - 0.4 && looks.has(look(l)), own = sectionType(l.text);
      if (type === 'abstract') { if (l.text.length < 40) { inner++; begin(l.text, 'abstract', l); title = l; } return; }
      const stays = !top && (type === 'intro' || (type === 'discussion' && own !== 'conclusion') || (type === 'methods' && !/^[\d.\s]*(?:results?|discussion)\b/i.test(l.text)) || (type === 'results' && own !== 'discussion' && own !== 'conclusion'));
      if (top && own !== 'other') base = own;
      begin(label || l.text, top && own !== 'other' ? own : own === 'other' || stays ? type : own, l); title = l; return;
    }
    if ((other && !closed && l.end - l.x < (l.right - l.left) * 0.5 && l.size < body) || /(?:\b\p{Lu} ){4}/u.test(l.text) || /^(?:\p{Lu} ?){1,5}$/u.test(l.text)) return; // a word inside a figure
    if (part.type === 'abstract' && l.label !== l.text && l.label.length < 42 && LABEL.test(l.label)) { begin(l.label.replace(/[\s:.]+$/, ''), 'abstract', l); l = { ...l, text: l.text.slice(l.label.length).replace(/^[\s:.\u2014-]+/, '') }; if (!l.text) return; }
    title = null;
    const gap = last && last.page === l.page && last.column === l.column ? last.y - l.y : 0, fresh = closed && (!last || l.x > l.left + l.size * 0.6 || gap > l.size * 1.75 || last.end < last.right - last.size * 3);
    // A line of the text itself that we could not read, such as stacked errors in a formula: the sentence goes on after a visible mark.
    const hole = !closed && lost && last && lost.page === l.page && lost.column === l.column && lost.y < last.y + l.size * 0.7 && lost.y > l.y - l.size * 0.7 && gap < l.size * 4.5;
    if (fresh || !part.paragraphs.length) part.paragraphs.push(l.text); else part.paragraphs.push(hole ? `${part.paragraphs.pop()!} […] ${l.text}` : joinLines(part.paragraphs.pop()!, l.text, words));
    closed = ended(l.text); last = l; lost = null;
  });

  // Some journals print the abstract without a heading: it is the first long paragraph before the first section.
  if (!parts.some(p => p.type === 'abstract' && weightOf(p) > 200)) {
    const blocks: Line[][] = []; for (const l of lead) { const b = blocks.at(-1), z = b?.at(-1); if (z && z.page === l.page && z.column === l.column && Math.abs(z.size - l.size) < 0.3 && z.y - l.y < l.size * 1.9 && z.y >= l.y) b!.push(l); else blocks.push([l]); }
    const texts = blocks.filter(b => weight(b) > 350 && !ASIDE.test(b[0].text) && !b.some(l => /@|\buniversity\b.*\buniversity\b/i.test(l.text))).map(b => b.map(l => l.text).reduce((a, t) => joinLines(a, t, words))).filter(t => (t.match(/\b(?:the|of|and|in|to|we|was|were|is|are|that|with)\b/g)?.length ?? 0) > t.length / 55);
    parts.unshift(...texts.slice(0, 6).map((t, i): Part => ({ title: i ? '' : 'Abstract', type: i ? 'intro' : 'abstract', paragraphs: [t], looks: '' })));
  }
  let n = 0; const sections: Section[] = [];
  for (const p of parts) {
    const sentences = p.paragraphs.map(text => text.replace(/(\p{L}+)- (\p{Ll}+)/gu, (all, a: string, b: string) => (words.has(`${a}-${b}`.toLowerCase()) ? `${a}-${b}` : all))).flatMap(text => pastedPaper(text).sections.flatMap(s => s.sentences)).filter(s => /\p{L}{2}/u.test(s.text)).map(s => ({ id: `p${n++}`, text: s.text }));
    if (sentences.length) sections.push({ title: p.title, type: p.type, kind: 'prose', sentences });
  }
  const signsLost = sections.flatMap(x => x.sentences).reduce((n, x) => n + x.text.split(NO_TEXT).length - 1, 0);
  return { sections, front, signs: signsLost, words: sections.reduce((s, x) => s + x.sentences.reduce((a, b) => a + b.text.split(/\s+/).length, 0), 0) };
}
const weightOf = (p: { paragraphs: string[] }) => p.paragraphs.reduce((n, t) => n + t.length, 0);
