/** One sentence of a draft. `ids` are the DOIs or PMC numbers it cites; `cites` is true when it has any citation at all. */
export type Sentence = { start: number; end: number; claim: string; ids: string[]; cites: boolean };

const ID = /(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?10\.\d{4,9}\/[^\s"<>\]};,]+|\b(?:https?:\/\/\S*?)?PMC\d{4,9}\b/gi;
const clean = (raw: string) => {
  let id = raw.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').replace(/^https?:\/\/\S*?(PMC\d+)$/i, '$1');
  for (;;) { // a full stop or a bracket that belongs to the sentence, not to the DOI
    const next = id.replace(/[.,;:]+$/, '').replace(/\)$/, m => (id.split('(').length < id.split(')').length ? '' : m));
    if (next === id) return id; id = next;
  }
};
/** Every ID with the exact place it takes in the text. */
const idsIn = (text: string) => [...text.matchAll(ID)].map(m => { const id = clean(m[0]), at = m[0].lastIndexOf(id); return { id, start: m.index, end: m.index + at + id.length }; });

type Entry = { id: string; number: string; surname: string; year: string };
/** A reference list gives each number or author and year its DOI. */
function references(text: string): Entry[] {
  return text.split(/\n+/).flatMap((line, i) => {
    const [found] = idsIn(line); if (!found) return [];
    const mark = /^\s*(?:\[(\d{1,3})\]|(\d{1,3})[.)])\s*/.exec(line), rest = line.slice(mark?.[0].length ?? 0, found.start - (mark?.[0].length ?? 0) > 0 ? found.start : undefined);
    return [{ id: found.id, number: mark?.[1] ?? mark?.[2] ?? String(i + 1), surname: (/^[\s"“]*((?:(?:van|von|der|den|de|la|le|du|da|di)\s+)*[\p{L}'’-]+)/iu.exec(rest)?.[1] ?? '').toLowerCase(), year: /\b((?:19|20)\d\d)\b/.exec(rest)?.[1] ?? '' }];
  });
}
const span = (a: number, b: number) => (b > a && b - a < 12 ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a, b]);
const NUMBERS = /\[(\d{1,3}(?:\s*[-–,]\s*\d{1,3})*)\]/g, BRACKET = /\(([^()]*\b(?:19|20)\d\d[a-z]?\b[^()]*)\)/g;
const SPOKEN = /\b(\p{Lu}[\p{L}'’-]+)(?:\s+et al\.?|\s+(?:and|&)\s+(?:colleagues|\p{Lu}[\p{L}'’-]+))?\s*\((?:19|20)(\d\d)[a-z]?\)/gu;
const SAYS = /^(?:\p{Lu}[\p{L}'’-]+(?:\s+et al\.?|\s+(?:and|&)\s+(?:colleagues|\p{Lu}[\p{L}'’-]+))?|(?:one|a|this|the)\s+(?:\w+\s+)?(?:study|paper|trial))\s+(?:found|showed?|shows|reported?|reports|concluded?|suggest(?:s|ed)?|demonstrated?)\s+(?:that\s+)?/u;

/** Splits a draft into sentences and gives each one the papers it cites. Everything happens on this device. */
export function parseDraft(text: string): Sentence[] {
  const list = /^[ \t#*]*(?:references|works cited|bibliography|sources|literature)[ \t:*]*$/im.exec(text), tail = /(?:\n[ \t]*(?:\[\d{1,3}\]|\d{1,3}[.)])[^\n]*){1,}\s*$/.exec(text);
  const cut = list?.index ?? (tail && idsIn(tail[0]).length ? tail.index : text.length), body = text.slice(0, cut), entries = references(text.slice(cut));
  // Full stops inside an ID or an abbreviation do not end a sentence. Every replacement keeps its length.
  let mask = body; for (const { start, end } of idsIn(body)) mask = mask.slice(0, start) + 'x'.repeat(end - start) + mask.slice(end);
  mask = mask.replace(/\b(?:et al|e\.g|i\.e|vs|cf|approx|Fig|Dr|p\.m|a\.m|No)\./gi, m => m.replace(/\./g, 'x'));
  mask = mask.replace(/([.!?])(\[\d[\d\s,–-]*\])/g, (m, stop: string) => 'x'.repeat(m.length - 1) + stop); // "typing.[1] Phones": the citation belongs to the first sentence
  const parts: { start: number; end: number }[] = [];
  for (const { index, segment } of new Intl.Segmenter('en', { granularity: 'sentence' }).segment(mask)) {
    const start = index + (segment.length - segment.trimStart().length), end = index + segment.trimEnd().length; if (end <= start) continue;
    const words = body.slice(start, end).replace(ID, '').replace(NUMBERS, '').replace(BRACKET, '').replace(/doi/gi, '');
    if (parts.length && !/\p{L}{2}/u.test(words)) parts[parts.length - 1].end = end; // a citation that stands after the full stop
    else parts.push({ start, end });
  }
  return parts.map(({ start, end }) => {
    const own = body.slice(start, end), ids = new Set(idsIn(own).map(x => x.id)); let cites = ids.size > 0;
    for (const m of own.matchAll(NUMBERS)) { cites = true; for (const part of m[1].split(',')) { const [a, b] = part.split(/[-–]/).map(Number); for (const n of b ? span(a, b) : [a]) entries.filter(e => e.number === String(n)).forEach(e => ids.add(e.id)); } }
    const named = (name: string, year: string) => { cites = true; entries.filter(e => e.year === year && e.surname && e.surname.split(' ').pop() === name.toLowerCase().split(' ').pop()).forEach(e => ids.add(e.id)); };
    for (const m of own.matchAll(BRACKET)) for (const part of m[1].split(';')) { const c = /((?:(?:van|von|der|den|de|la|le|du|da|di)\s+)*\p{Lu}[\p{L}'’-]+).*?\b((?:19|20)\d\d)/iu.exec(part); if (c) named(c[1].replace(/^(?:see|cf\.?|e\.g\.,?)\s+/i, ''), c[2]); }
    for (const m of own.matchAll(SPOKEN)) named(m[1], /(?:19|20)\d\d/.exec(m[0])![0]);
    let claim = own; for (const { start: a, end: b } of idsIn(own).reverse()) claim = claim.slice(0, a) + claim.slice(b);
    claim = claim.replace(NUMBERS, '').replace(SPOKEN, m => m.replace(/\s*\([^()]*\)$/, '')).replace(BRACKET, (m, inside) => (/\p{Lu}[\p{L}'’-]+/u.test(inside) ? '' : m)).replace(/\(\s*(?:doi:?|https?:\/\/)?[\s;,]*\)/gi, '').replace(/\bdoi:?\s*$/i, '');
    claim = claim.replace(/\s+/g, ' ').replace(/\s+([.,;:])/g, '$1').replace(/[\s.,;:]+$/, '').trim().replace(SAYS, '');
    return { start, end, claim: claim.charAt(0).toUpperCase() + claim.slice(1), ids: [...ids], cites };
  }).filter(s => /\p{L}{2}/u.test(s.claim));
}
