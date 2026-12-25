/** One claim of a draft: a sentence, or one part of a sentence that cites several papers in different places.
 *  `ids` are the DOIs or PMC numbers it cites; `cites` is true when it has any citation at all.
 *  A citation that could mean two papers gets no ID: a missing check is better than a check against the wrong paper. */
export type Sentence = { start: number; end: number; claim: string; ids: string[]; cites: boolean; /** Where the citations stand in the draft. */ refs: [number, number][]; /** It cites several papers and does not show which words belong to which. */ mixed?: true };
type Span = { start: number; end: number };

// ---------- DOIs and PMC numbers ----------

const ID = /(?:https?:\/\/[^\s"<>()[\]“”]*?\/|(?:dx\.)?doi\.org\/|doi:\s*)?10\.\d{4,9}(?:\/|%2F)(?:\(SICI\)[^\s"“”]+|[^\s"<>“”[\]{};,]+)|(?:https?:\/\/[^\s"<>()[\]“”]*?)?\bPMC\d{4,9}\b(?:[/?#][^\s"<>()[\]“”]*)?|https?:\/\/(?:www\.)?nature\.com\/articles\/[a-z]*\d[\w-]*(?:[./?#][^\s"<>()[\]“”]*)?/gi;
/** Cuts a full stop, a quote mark or a bracket that belongs to the sentence, not to the ID. */
function trimEnd(raw: string) {
  for (;;) {
    const next = raw.replace(/[.,;:'’*]+$/, '').replace(/[)\]>]$/, m => { const open = '([<'[')]>'.indexOf(m)]; return raw.split(open).length < raw.split(m).length ? '' : m; });
    if (next === raw) return raw; raw = next;
  }
}
/** The bare ID in a link: no tracking parameters, no "/full", no "%2F". */
function bare(raw: string): string {
  const url = /^https?:/i.test(raw), at = raw.search(/10\.\d{4,9}(?:\/|%2F)/i);
  if (at < 0) return /PMC\d+/i.exec(raw)?.[0].toUpperCase() ?? `10.1038/${/articles\/([\w-]+)/i.exec(raw)?.[1]}`;
  let id = raw.slice(at);
  if (/%[0-9a-f]{2}/i.test(id)) try { id = decodeURIComponent(id); } catch { /* not encoded after all */ }
  if (url) id = id.replace(/[?#].*$/, '');
  else id = id.replace(/[?#&](?:utm_|via=|ref=|source=).*$/i, '');
  if (url && !/^https?:\/\/(?:dx\.)?doi\.org\//i.test(raw)) id = id.replace(/\/(?:full|e?pdf|pdfdirect|abstract|summary|meta|html|fulltext|full-text|figures|references)(?:\/.*)?$|\.(?:full|pdf|abstract|html?)(?:\..*)?$/i, '');
  return trimEnd(/^10\.1101\//.test(id) ? id.replace(/v\d+(?:\..*)?$/, '') : id);
}
/** Every ID with the exact place it takes in the text. */
const idsIn = (text: string) => [...text.matchAll(ID)].map(m => { const raw = trimEnd(m[0]); return { id: bare(raw), start: m.index, end: m.index + raw.length }; });
/** DOIs do not care about upper and lower case, so one paper stays one paper. */
const unique = (ids: string[]) => ids.filter((id, i) => ids.findIndex(x => x.toLowerCase() === id.toLowerCase()) === i);

// ---------- names ----------

const PARTICLE = "(?:van|von|der|den|de|la|le|du|da|di|dos|del|ter|ten|el|al|bin|ibn)", WORD = "[\\p{Lu}\\p{Lo}][\\p{L}\\p{M}'’‐-]*";
const NAME = `(?:${PARTICLE}\\s+)*${WORD}(?:\\s+(?:${PARTICLE}\\s+)*${WORD}){0,4}`.replace('(?:van', '(?:[Vv]an').replace(/\|(\w)/g, (_, c: string) => `|[${c.toUpperCase()}${c}]`);
const NAMES = `${NAME}(?:,\\s+${NAME})*(?:,?\\s+(?:and|&|y|und|et)\\s+(?:colleagues|others|co-?workers|${NAME})|,?\\s+et\\s+al\\.?)?`;
const YEARS = '(?:19|20)\\d\\d[a-z]?(?:\\s*,\\s*(?:(?:19|20)\\d\\d)?[a-z]?\\b)*', PAGE = '(?:\\s*[,:]\\s*(?:pp?\\.|para\\.|ch\\.|chap\\.|Table|Fig\\.|§|\\d)[^()]*)?';
const SPOKEN = new RegExp(`(?<![\\p{L}\\d])(${NAMES})(?:['’]s?)?\\s*[([](${YEARS})${PAGE}[)\\]]`, 'gu');
const BRACKET = /[([]([^()[\]]*\b(?:19|20)\d\d[a-z]?\b[^()[\]]*)[)\]]/g;
const PART = new RegExp(`^(?:(?:see|also|e\\.g\\.|i\\.e\\.|cf\\.?|but|for|example|instance|a|reviews?|reviewed|in|as|by|from|and)[\\s,:]+)*(${NAMES})?(?:['’]s)?,?\\s*(?:\\(?n\\.d\\.\\)?|(${YEARS}))${PAGE}\\s*$`, 'u');
const MONTH = /^(?:January|February|March|April|May|June|July|August|September|October|November|December|Spring|Summer|Autumn|Fall|Winter|Table|Figure|Fig|Section|Since|In|From|Between|Until|By|During|After|Before)$/;
const fold = (name: string) => name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/æ/g, 'ae').replace(/ß/g, 'ss').replace(/['’]/g, '').replace(/[\s‐-]+/g, ' ').replace(new RegExp(`^(?:${PARTICLE}\\s+)+`), '').trim();

// ---------- the reference list ----------

type Entry = { id: string | null; number: string; surname: string; authors: string; year: string; letter: string; key?: string };
const MARK = /^\s*(?:\[\^?(\d{1,3})\]:?|(\d{1,3})[.)](?!\d)|\((\d{1,3})\)|\^(\d{1,3})\^?|(\d{1,3})\t)\s*/, AUTHOR = new RegExp(`^\\s*["“'*_]*(?:${NAME},\\s*\\p{Lu}|${NAME}\\s+\\p{Lu}{1,3}[,.]|[^.()]{2,160}\\.?,?\\s*\\((?:19|20)\\d\\d)`, 'u');
const YEAR = /\b(?:19|20)\d\d[a-z]?\b/;
const markOf = (line: string) => { const m = MARK.exec(line); return m ? Number(m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5]) : 0; };

function entry(text: string, number: string): Entry {
  const found = idsIn(text), papers = unique(found.map(x => x.id).filter(id => !/^PMC/.test(id))), rest = text.slice(0, found[0]?.start).replace(MARK, '').replace(/^[\s"“*_]+/, '');
  const dated = [...rest.matchAll(/\(((?:19|20)\d\d)([a-z]?)\b[^()]*\)/g)], all = [...rest.matchAll(/\b((?:19|20)\d\d)([a-z]?)\b/g)];
  const year = dated[0] ?? /\b((?:19|20)\d\d)([a-z]?)(?=\s*;|\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec))/.exec(rest) ?? all[all.length - 1];
  const authors = dated[0] ? rest.slice(0, dated[0].index) : rest.split(/["“]|(?<=\p{L}{3}|\b\p{Lu}{1,3})\.\s/u)[0], first = authors.replace(/^(?:\p{Lu}\.[\s-]*)+/u, '').split(/,|\.|\(|&|\sand\s|\set al/)[0].trim();
  // Two years in brackets or two DOIs mean that two entries ran together. Then nothing says which paper is which.
  const joined = papers.length > 1 || new Set(dated.map(d => d[1] + d[2])).size > 1;
  return { id: joined ? null : papers[0] ?? found[0]?.id ?? null, number, surname: fold(first.replace(/(?<=\p{L}{2})\s+\p{Lu}{1,3}$/u, '')), authors: ` ${fold(authors.replace(/[^\p{L}\p{M}'’‐\s-]/gu, ' '))} `, year: year?.[1] ?? '', letter: year?.[2] ?? '' };
}

/** A reference list gives each number or author and year its DOI. An entry may run over several lines. */
function references(list: string): Entry[] {
  const lines = list.replace(/(10\.\d{4,9}\/(?:[^\s"<>]*[-/_])?)\r?\n[ \t]*(?=[\w(])/g, '$1').split(/\r?\n/), full = lines.filter(l => l.trim());
  const marks = lines.map(markOf), numbered = full.length > 0 && markOf(full[0]) > 0;
  const groups: { lines: string[]; number: string }[] = []; let gap = true, last = 0;
  // Unwrapped lists hold one whole entry on each line.
  const whole = full.every(l => YEAR.test(l.replace(ID, '')) && AUTHOR.test(l));
  lines.forEach((line, i) => {
    if (!line.trim()) { gap = true; return; }
    const n = marks[i], open = groups[groups.length - 1], before = open?.lines.join(' ') ?? '';
    const starts = numbered ? n === last + 1 || (n > last && !marks.slice(i + 1).includes(last + 1))
      : !open || whole || ((gap || AUTHOR.test(line)) && (YEAR.test(before.replace(ID, '')) || idsIn(before).length > 0)) || idsIn(before).some(x => trimEnd(before).length === x.end);
    if (starts) { groups.push({ lines: [line], number: numbered ? String(n) : whole ? String(groups.length + 1) : '' }); if (numbered) last = n; }
    else open?.lines.push(line);
    gap = false;
  });
  return groups.map(g => entry(g.lines.join(' '), g.number));
}

// ---------- citations in the text ----------

const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹', DIGITS = '\\d{1,3}(?:\\s*[-–—,;]\\s*\\d{1,3})*';
const NUMBERS = new RegExp(`\\[\\^?(\\d{1,3}(?:\\s*[-–—,;]\\s*\\^?\\d{1,3})*)\\]`, 'g'), SUPER = /(?<=\p{L}{3}|[.,;:!?)\]”"’%])[⁰¹²³⁴-⁹]+(?:\s?[,;⁻⁃˒–-]\s?[⁰¹²³⁴-⁹]+)*/gu;
const ROUND = new RegExp(`(?<=[\\p{L}%)”"’] ?)\\((${DIGITS})\\)(?=\\s*(?:[.,;:!?]|$))`, 'gu'), GLUED = new RegExp(`(?<=\\p{Ll}{4}[.,;:!?)”"’]?|\\p{Ll}{4}[)”"’][.,;])(\\d{1,3}(?:[-–,]\\d{1,3})*)(?=[.,;:!?)]?(?:\\s|$))`, 'gu');
/** "95% CI [1, 3]" and "2.1 [1, 3]" are results, not citations. */
const RESULT = /(?:\b(?:CIs?|Cr?I|HDI|IQR|SD|SE|intervals?|ranges?|ranging|between|within|scores?|scale|bounds?|limits|values?|set)|[=<>±≈:~])[\s,:(of]*$|(?<![\d.])(?!(?:19|20)\d\d\s*,?\s*$)[-−–]?\d+(?:[.,]\d+)?\s*%?[\s,;(]*$/i;
const span = (a: number, b: number) => (b > a && b - a < 40 ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a, b]);
const listOf = (text: string) => text.replace(/[⁰¹²³⁴-⁹]/g, c => String(RAISED.indexOf(c))).replace(/\^/g, '').split(/[,;]/).flatMap(part => { const [a, b] = part.split(/[-–—⁻⁃˒]/).map(Number); return b ? span(a, b) : [a]; });

/** `from` is where the names start: "Moro et al. (2016) found" speaks about the words that follow. */
// ---------- LaTeX and BibTeX ----------

/** \cite{a,b}, \citep[see][]{a}, \parencite{a} and the Pandoc form [@a; @b]. */
const KEYS = /\\[a-z]*cite[a-z]*\*?(?:\[[^\]]*\]){0,2}\{([^}]+)\}|\[(@[^\]]+)\]/gi;
const BIB = /@(?:article|inproceedings|conference|misc|book|incollection|techreport|phdthesis|mastersthesis|unpublished|online|report|proceedings|inbook)\s*\{\s*([^,\s]+)\s*,/i;
/** BibTeX entries by key. One without a DOI is looked up by its title. */
function bibtex(list: string): Entry[] {
  const heads = [...list.matchAll(new RegExp(BIB, 'gi'))];
  return heads.map((head, i) => {
    const text = list.slice(head.index, heads[i + 1]?.index), field = (name: string) => new RegExp(`\\b${name}\\s*=\\s*(?:\\{((?:[^{}]|\\{[^{}]*\\})*)\\}|"([^"]*)"|(\\d+))`, 'i').exec(text)?.slice(1).find(x => x !== undefined)?.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim() ?? '';
    return { id: idsIn(`${field('doi')} ${field('url')} ${field('pmcid')}`)[0]?.id ?? (field('title') || null), number: '', key: head[1], surname: '', authors: '', year: field('year') || field('date').slice(0, 4), letter: '' };
  });
}
/** LaTeX marks that would hide a word or a number from the check. */
const plain = (text: string) => text.replace(/\\(?:emph|textit|textbf|text|mathrm)\{([^{}]*)\}/g, '$1').replace(/\\([%&#_$])/g, '$1').replace(/~/g, ' ');

type Cite = Span & { ids: string[]; kind: 'after' | 'before'; from: number };

function citations(body: string, entries: Entry[]): Cite[] {
  const out: Cite[] = idsIn(body).map(x => ({ start: x.start, end: x.end, ids: [x.id], kind: 'after', from: x.start })), free = (s: Span) => !out.some(o => s.start < o.end && o.start < s.end);
  const add = (start: number, end: number, ids: string[], kind: Cite['kind'] = 'after', from = start) => { if (free({ start, end })) out.push({ start, end, ids: unique(ids), kind, from }); };
  for (const m of body.matchAll(KEYS)) add(m.index, m.index + m[0].length, (m[1] ?? m[2]).split(/[,;]/).flatMap(k => entries.find(e => e.key && e.key === k.trim().replace(/^@/, '').split(/\s/)[0])?.id ?? []));
  const byNumber = (n: number) => { const hit = entries.filter(e => e.number === String(n)); return hit.length === 1 && hit[0].id ? [hit[0].id] : []; };
  const known = new Set(entries.map(e => e.number).filter(Boolean)), listed = (all: number[]) => known.size > 0 && all.every(n => known.has(String(n)));
  const byName = (names: string, years: string) => {
    const people = names.replace(/['’]s?$/, '').replace(/,?\s+et\s+al\.?.*$/, '').split(/,?\s+(?:and|&|y|und|et)\s+|,\s+/).filter(n => n && !/^(?:colleagues|others|co-?workers)$/.test(n));
    let year = '';
    return years.split(',').flatMap(part => {
      const [, y, letter] = /^\s*((?:19|20)\d\d)?([a-z]?)\s*$/.exec(part) ?? []; if (y) year = y; if (!year) return [];
      const words = people[0].split(/\s+/); // "As Mangen": try the whole name first, then without its first word
      for (let i = 0; i < words.length; i++) {
        const name = fold(words.slice(i).join(' ')), hit = entries.filter(e => e.surname && e.surname === name && e.year === year && (letter ? e.letter === letter : true) && people.slice(1).every(p => e.authors.includes(` ${fold(p)} `)));
        if (hit.length) return hit.length === 1 && hit[0].id ? [hit[0].id] : [];
      }
      return [];
    });
  };
  for (const m of body.matchAll(/\[(\d{1,3})\]\s*[-–—]\s*\[(\d{1,3})\]/g)) { const all = span(Number(m[1]), Number(m[2])); add(m.index, m.index + m[0].length, listed(all) ? all.flatMap(byNumber) : []); }
  for (const m of body.matchAll(NUMBERS)) {
    const all = listOf(m[1]); if (all.includes(0) || (all.length > 1 && RESULT.test(body.slice(Math.max(0, m.index - 30), m.index)))) continue;
    add(m.index, m.index + m[0].length, listed(all) ? all.flatMap(byNumber) : []);
  }
  for (const m of body.matchAll(SUPER)) { const all = listOf(m[0]); if (listed(all)) add(m.index, m.index + m[0].length, all.flatMap(byNumber)); }
  for (const m of body.matchAll(SPOKEN)) {
    if (MONTH.test(m[1])) continue;
    add(m.index + m[0].search(/[([](?:19|20)\d\d/), m.index + m[0].length, byName(m[1], m[2]), 'before', m.index);
  }
  for (const m of body.matchAll(BRACKET)) {
    let names = ''; const ids: string[] = []; let good = true;
    for (const part of m[1].split(';')) { const c = PART.exec(part.trim()); if (c?.[1]) names = c[1]; if (!c || !names || MONTH.test(names)) { good &&= !part.trim() || idsIn(part).length > 0; continue; } if (c[2]) ids.push(...byName(names, c[2])); }
    if (names && good && !MONTH.test(names)) add(m.index, m.index + m[0].length, ids);
  }
  // Plain "(1)" and "typing.1" count only when the draft has no clearer style and the list is numbered.
  if (known.size && !out.some(o => o.ids.length)) for (const style of [ROUND, GLUED]) {
    const hits = [...body.matchAll(style)].filter(m => !RESULT.test(body.slice(Math.max(0, m.index - 30), m.index))).map(m => ({ m, all: listOf(m[1]) })).filter(h => listed(h.all));
    // Such styles count up from 1. "omega3" alone does not.
    const order = [...new Set(hits.flatMap(h => h.all))]; if (!hits.length || !order.every((n, i) => n === i + 1)) continue;
    for (const { m, all } of hits) add(m.index, m.index + m[0].length, all.flatMap(byNumber)); break;
  }
  return out.sort((a, b) => a.start - b.start);
}

// ---------- sentences and clauses ----------

const letters = (text: string) => text.match(/\p{L}{2,}/gu)?.length ?? 0;
const SAYS = new RegExp(`^(?:As\\s+)?(?:(?:${NAMES})|(?:one|a|an|this|the)\\s+(?:[\\w-]+\\s+)?(?:study|paper|trial|review|meta-analysis))\\s+(?:have\\s+|has\\s+|also\\s+)?(?:found|shown|showed|shows|show|reported|reports|report|concluded|concludes|conclude|suggests|suggested|suggest|demonstrated|demonstrates|demonstrate|observed|argued?)(?:,\\s*|\\s+that\\s+|\\s+)`, 'u');
const JOIN = /^\s*[,;:–—-]?\s*(?:(?:and|but|while|whereas|although|though|yet|or)\s+)?/i, LINK = /(?:[\s,;:–—-]+(?:and|but|while|whereas|although|though|yet|or))?[\s,;:–—-]*$/i;

/** "in older adults" and "not in mice" are no claims of their own. */
const FRAGMENT = /^(?:not|no|nor|in|on|at|for|with|without|to|by|from|than|of|as|especially|particularly|including|such|both|either)\b/i;

/** Splits a draft into claims and gives each one the papers it cites. Everything happens on this device. */
export function parseDraft(draft: string): Sentence[] {
  const bib = BIB.exec(draft);
  return bib ? split(draft.slice(0, bib.index), bibtex(draft.slice(bib.index))) : split(draft, []);
}
function split(draft: string, extra: Entry[]): Sentence[] {
  // Word and Google Docs add hard spaces and their own line ends. Every replacement keeps its length.
  const text = draft.replace(/[\r\u00a0\u2007\u2009\u200a\u200b\u202f\u2060\ufeff]/g, ' ').replace(/[\v\f\u0085\u2028\u2029]/g, '\n');
  const heads = [...text.matchAll(/^[ \t#*_>]*(?:\d{1,2}\.?[ \t]+)?(references?(?: list| cited)?|list of references|works cited|literature(?: cited)?|bibliography|références|bibliographie|referencias|bibliografía|referências|bibliografia|literatur(?:verzeichnis)?|sources|citations|(?:foot|end)?notes)[ \t:*_]*$/gim)];
  const head = heads.find(m => !/^(?:sources|citations|(?:foot|end)?notes)$/i.test(m[1]) || idsIn(text.slice(m.index)).length > 0);
  if (head) return read(text, head.index, [...references(text.slice(head.index + head[0].length)), ...extra]);
  // Without a heading, a list at the end counts only when the text above it cites from it.
  for (const m of text.matchAll(/\n[ \t]*(?=\S)/g)) {
    const at = m.index, tail = text.slice(at), blank = /\n[ \t\r]*$/.test(text.slice(0, at)), n = markOf(tail.trimStart());
    if (!(n === 1 || (blank && (n || AUTHOR.test(tail.trimStart()))))) continue;
    const entries = references(tail), own = entries.filter(e => e.id && e.year).length; if (!own || (!n && own < entries.length / 2)) continue;
    const found = citations(text.slice(0, at), entries), direct = new Set(idsIn(text.slice(0, at)).map(x => x.id));
    if (found.some(c => c.ids.some(id => !direct.has(id)))) return read(text, at, [...entries, ...extra]);
  }
  return read(text, text.length, extra);
}

function read(text: string, cut: number, entries: Entry[]): Sentence[] {
  const body = text.slice(0, cut), cites = citations(body, entries);
  // Full stops inside a citation or an abbreviation do not end a sentence. Every replacement keeps its length.
  let mask = body; for (const { start, end } of [...cites, ...idsIn(body)]) mask = mask.slice(0, start) + mask.slice(start, end).replace(/[^\s()[\]]/g, 'x') + mask.slice(end);
  mask = mask.replace(/\b(?:et al|e\.g|i\.e|vs|cf|approx|Fig|Dr|p\.m|a\.m|No|St|spp|ca)\./gi, m => m.replace(/\./g, 'x'));
  // "typing.[1] Phones" and "typing.¹ Phones": the citation belongs to the first sentence.
  for (const { start, end, kind } of cites) {
    const stop = kind === 'after' ? /[.!?](?=["”’')]?\s*[([]?$)/.exec(mask.slice(Math.max(0, start - 5), start)) : null; if (!stop || !/^[)\].,;]*(?:\s+["“‘']?[\p{Lu}\d]|\s*$)/u.test(body.slice(end))) continue;
    const at = Math.max(0, start - 5) + stop.index; mask = mask.slice(0, at) + 'x'.repeat(end - at - 1) + '.' + mask.slice(end);
  }
  // A line that ends in the middle of a sentence was wrapped by a PDF or an e-mail.
  mask = mask.replace(/([^\s.!?:])([ \t]*\r?\n[ \t]*)(?!\d{1,3}[.)]\s)(?=[\p{Ll}\d([])/gu, (_, a: string, gap: string) => a + ' '.repeat(gap.length));
  mask = mask.split('\n').map((line, i, all) => (i < all.length - 1 && line.trim().length >= 50 && !/[.!?:]["”’)\]]*\s*$/.test(line) && /^\s*[\p{L}\d([]/u.test(all[i + 1]) && !markOf(all[i + 1]) ? `${line} ` : i < all.length - 1 ? `${line}\n` : line)).join('');
  mask = mask.replace(/^([ \t]*)(\d{1,3}[.)]|[-*•‣▪])(?=\s)/gm, (_, a: string, mark: string) => a + 'x'.repeat(mark.length)); // "1. Phones hurt memory" in a list of claims
  const parts: Span[] = [];
  for (const { index, segment } of new Intl.Segmenter('en', { granularity: 'sentence' }).segment(mask)) {
    const start = index + (segment.length - segment.trimStart().length), end = index + segment.trimEnd().length; if (end <= start) continue;
    if (parts.length && !letters(without(body, { start, end }, cites).replace(/doi/gi, ''))) parts[parts.length - 1].end = end; // a citation that stands after the full stop
    else parts.push({ start, end });
  }
  return parts.flatMap(p => clauses(body, p, cites)).map(({ start, end, ids, cites: any, drop, mixed }) => {
    let claim = plain(without(body, { start, end }, cites)).replace(/\[([^\][]*)\]\(\s*\)/g, '$1').replace(/\(\s*(?:(?:see|also|doi:?|https?:\/\/|e\.g\.)?[\s;,&]*)*\)|\[[\s;,]*\]|<\s*>/gi, '').replace(/\bdoi:?\s*$/i, '');
    if (drop) claim = claim.replace(JOIN, '').replace(LINK, '');
    claim = claim.replace(/^\s*(?:\d{1,3}[.)]|[-*•‣▪])\s+/, '').replace(/\s+/g, ' ').replace(/\s+([.,;:)])/g, '$1').replace(/[\s.,;:]+$/, '').trim();
    if (any) claim = claim.replace(new RegExp(`,?\\s+(?:as\\s+)?(?:shown|reported|found|demonstrated|described|suggested)\\s+(?:by|in)\\s+${NAMES}$`, 'u'), '').replace(new RegExp(`^(?:According to|As (?:shown|reported|found) (?:by|in))\\s+${NAMES},\\s*`, 'u'), '');
    claim = claim.replace(SAYS, '');
    return { start, end, claim: claim.charAt(0).toUpperCase() + claim.slice(1), ids, cites: any, refs: cites.filter(c => c.end > start && c.start < end).map(c => [c.from, c.end] as [number, number]), ...(mixed && { mixed }) };
  }).filter(s => /\p{L}{2}/u.test(s.claim));
}

/** The text of a part without its citations. */
function without(body: string, part: Span, cites: Cite[]) {
  let out = '', from = part.start;
  for (const c of cites) if (c.end > part.start && c.start < part.end) { out += body.slice(from, Math.max(from, c.start)); from = Math.max(from, c.end); }
  return out + body.slice(Math.min(from, part.end), part.end);
}

/** "Phones hurt memory (A), and writing helps recall (B)" holds two claims. Each paper must be checked against its own. */
function clauses(body: string, part: Span, all: Cite[]): (Span & { ids: string[]; cites: boolean; drop?: boolean; mixed?: true })[] {
  const own: Cite[] = [];
  for (const found of all) if (found.start >= part.start && found.end <= part.end) {
    const c = { ...found, end: found.end + /^[)\]>]*/.exec(body.slice(found.end, part.end))![0].length }; // the bracket around a DOI belongs to it
    const last = own[own.length - 1], between = last ? body.slice(last.end, Math.max(last.end, c.from)) : '';
    if (last && !/\p{L}{2}|\d/u.test(between.replace(/\b(?:and|see|also|doi|https?)\b/gi, ''))) { // [1], [2] and "Moro (2016) [3]" stand together
      own[own.length - 1] = { start: last.start, end: c.end, ids: unique([...last.ids, ...c.ids]), kind: last.kind, from: last.from };
    } else own.push(c);
  }
  const ids = unique(own.flatMap(c => c.ids)), one = [{ ...part, ids, cites: own.length > 0 }];
  const papers = new Set(own.map(c => c.ids.map(id => id.toLowerCase()).sort().join()));
  if (own.length < 2 || papers.size < 2) return one;
  const linked = own.filter(c => c.ids.length);
  // "Smith (2020) found that ... (10.1/x)": the name has no DOI of its own, so the sentence has one paper.
  if (own.length === 2 && own[0].kind === 'before' && linked[0] === own[1] && own[1].kind === 'after' && !/[,;]\s*(?:and|but)\b|\b(?:while|whereas|although)\b/i.test(body.slice(own[0].end, own[1].start))) return one;
  const words = (a: number, b: number) => letters(without(body, { start: a, end: b }, all));
  if (own.every(c => c.kind === 'after')) {
    const cutAt = [part.start]; own.slice(0, -1).forEach(c => cutAt.push(c.end));
    const pieces = own.map((c, i) => ({ start: cutAt[i], end: c.end, ids: c.ids, cites: true, drop: true }));
    const tail = body.slice(own[own.length - 1].end, part.end), loose = letters(tail);
    const joined = pieces.every((p, i) => words(p.start, p.end) >= 3 && (!i || /^\s*(?:[,;:–—]|(?:and|but|while|whereas|although|though|yet)\b)/i.test(body.slice(p.start, p.end)) && !FRAGMENT.test(body.slice(p.start, p.end).replace(JOIN, ''))));
    if (joined && (loose < 2 || /^\s*[,;]/.test(tail))) {
      const lead = (p: typeof pieces[number], i: number) => { if (!i) return p; const skip = /^[\s,;:–—]*/.exec(body.slice(p.start, p.end))![0].length; return { ...p, start: p.start + skip }; };
      const out = pieces.map(lead); if (loose < 2) out[out.length - 1].end = part.end; else { const skip = /^[\s,;]*/.exec(tail)![0].length; return [...out, { start: own[own.length - 1].end + skip, end: part.end, ids: [], cites: false, drop: true }]; }
      return out;
    }
  }
  if (own.every(c => c.kind === 'before') && letters(body.slice(part.start, own[0].from)) < 3) { // "Moro (2016) found A, whereas Lee (2019) found B"
    const pieces = own.map((c, i) => ({ start: i ? c.from : part.start, end: own[i + 1] ? c.end + body.slice(c.end, own[i + 1].from).replace(LINK, '').length : part.end, ids: c.ids, cites: true, drop: true }));
    if (pieces.every((p, i) => words(own[i].end, p.end) >= 3 && (!i || p.start > pieces[i - 1].end + 1))) return pieces;
  }
  // The sentence does not show which words belong to which paper, so no paper is checked against words that are not its own.
  return [{ ...part, ids: [], cites: true, ...(linked.length && { mixed: true as const }) }];
}
