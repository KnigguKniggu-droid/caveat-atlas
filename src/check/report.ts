import { signed, caveat } from './caveat';
import { LABELS, STATUS, type Note, type Paper, type Result } from './types';

const line = (text: string) => text.replace(/\s+/g, ' ').trim();
/** One line that every Markdown reader shows word for word. A sign that would start bold, code, maths, a tag or a link gets a backslash. */
const cell = (text: string) => line(text).replace(/https?:\/\/[^\s|<>”]+|[\\`*|~$]|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])|\](?=[(\[])|<(?=[a-z/!?])|&(?=#?\w+;)/giu, x => (x.length > 1 ? x : `\\${x}`));
const NOTE: Record<Note['kind'], (n: Note) => string> = {
  none: n => `The paper also reports finding no difference or no link: “${n.quote}”`,
  direction: n => `Check the direction. The claim says “${n.words}”. Compare it with: “${n.quote}”`,
  unsure: n => `Not checked: whether the effect goes the way “${n.words}” says.`,
  cause: n => `The claim says “${n.words}”. The paper describes itself as “${n.quote}”, which cannot show cause on its own.`,
  comparison: n => (n.quote ? `The claim says “${n.words}”. The paper says “${n.quote}”.` : `Not checked: the comparison “${n.words}”.`),
  review: n => `The paper says “${n.quote}”. It pools other studies, so conditions can vary between them.`,
};

// ---------- BibTeX ----------
const LOW = 'alpha beta gamma delta varepsilon zeta eta theta iota kappa lambda mu nu xi o pi rho varsigma sigma tau upsilon varphi chi psi omega'.split(' ');
const HIGH: Record<string, string> = { Γ: 'Gamma', Δ: 'Delta', Θ: 'Theta', Λ: 'Lambda', Ξ: 'Xi', Π: 'Pi', Σ: 'Sigma', Υ: 'Upsilon', Φ: 'Phi', Ψ: 'Psi', Ω: 'Omega' };
/** Greek letters as maths, because plain LaTeX stops on them. A whole Greek word stays as it is. */
const greek = (run: string) => { const names = [...run].map(x => HIGH[x] ?? LOW[x.charCodeAt(0) - 0x3b1]); return run.length > 3 || names.some(n => !n) ? run : `{$${names.map(n => (n === 'o' ? n : `\\${n}`)).join('')}$}`; };
const SIGN: Record<string, string> = { '{': '\\textbraceleft{}', '}': '\\textbraceright{}', '\\': '\\textbackslash{}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}' };
const even = (text: string) => { let n = 0; for (const x of text) if (x === '{') n++; else if (x === '}' && --n < 0) return false; return !n; };
const MATHS = /(\${1,2}(?=[^\s$])[^$]*[\\^_][^$]*(?<=[^\s$])\${1,2}(?!\d))/;
/** Text that LaTeX prints as it is written here. `title` also keeps GABA from becoming gaba in styles that lower the case. Maths stays maths. */
function tex(text: string, title = false): string {
  const clean = line(text).replace(/<\/?(?:i|b|em|strong|su[bp]|scp?|span)\b[^<>]*>/gi, '').replace(/&amp;/g, '&').replace(/[\u2010\u2011]/g, '-'), caps = title && /\p{Ll}/u.test(clean);
  return clean.split(MATHS).map((part, i) => {
    if (i % 2 && even(part)) return `{${part.replace(/^\$+|\$+$/g, '$$')}}`;
    const safe = part.replace(/[\\{}&%#_$~^]/g, x => SIGN[x] ?? `\\${x}`);
    return (caps ? safe.replace(/[\p{L}\p{N}]+/gu, w => (w !== 'A' && /.\p{Lu}|\p{Lu}.*[\d\p{Script=Greek}]|^\p{Lu}$/u.test(w) ? `{${w}}` : w)) : safe).replace(/\p{Script=Greek}+/gu, greek);
  }).join('');
}
/** Databases end many titles with a full stop. A style adds its own. "U.S." keeps its stop. */
const unstop = (text: string) => line(text).replace(/(?<!\.|\.\p{Lu})\.$/u, '');

const SHORT = /^(.*\p{Ll}.*?|\p{Lu}{2,}(?= \p{Lu}{1,2}$)) (\p{Lu}{1,4})$/u; // "Van der Weel FRR"
const GROUP = /\b(?:groups?|consorti(?:um|a)|collaborat(?:ion|ors?|ive)|network|investigators|committee|societ(?:y|ies)|association|initiative|institutes?|university|cent(?:er|re)|council|organi[sz]ation|project|program(?:me)?|team|registry|federation|foundation|alliance|agency|ministry|department|administration|hospital|college|laboratory|office|staff|trialists)\b|\d/i, LINKED = /\s(?:of|for|the)\s/;
const LATER = /[ ,]+(Jr\.?|Sr\.?|III|2nd|3rd|4th)$|(?<= \p{Lu}{1,3}) (II|IV)$/u;
const VIET = /(?:^|\s)(?:Nguy[eễ]n|Tr[aầ]n|Th[iị]|Ph[aạ]m|Ho[aà]ng|Hu[yỳ]nh|Phan|V[uũoõ]|[DĐ][aặ]ng|B[uù]i|Ng[oô]|D[uư][oơ]ng|[DĐ]inh|Tr[uư][oơ]ng|L[eê])(?=\s|$)/iu;
/** The form BibTeX sorts by. A group stays whole in braces. "F. R. Van der Weel" gets a comma, or BibTeX would call him Weel. */
function person(name: string, short: boolean): string {
  if (GROUP.test(name.replace(LATER, '')) || LINKED.test(name)) return `{${tex(name.replace(/^(?:and|for|on behalf of) (?:the )?/i, ''))}}`;
  const later = LATER.exec(name), base = later ? name.slice(0, later.index) : name, jr = later ? `, ${later[1] ?? later[2]}` : '', m = SHORT.exec(base);
  if (m && (short || (m[2].length < 2 && !/\s/.test(m[1])))) // else "Pascal PIGNY" is a full name
    return `${tex(m[1])}${jr}, ${[...m[2]].map(x => `${x}.`).join(' ')}`;
  if (short && !later) return `{${tex(base)}}`;
  const split = VIET.test(base) ? null : /^(.+?) ((?:(?:van|von|de|del|della|den|der|di|dos|das|la|ter|ten) )+\S+)$/iu.exec(base), at = base.lastIndexOf(' ');
  if (split && /\p{Lu}/u.test(split[2][0])) return `${tex(split[2])}${jr}, ${tex(split[1])}`;
  return jr && at > 0 ? `${tex(base.slice(at + 1))}${jr}, ${tex(base.slice(0, at))}` : tex(base);
}
function people(authors = '') {
  const names = line(authors).replace(/,(?= (?:Jr|Sr|II|III|IV)\b\.?(?:[,;]|$))/g, '').split(/\s*[,;] /).flatMap(x => (GROUP.test(x) ? x : x.split(/ (?:and|&) /))).map(x => x.trim()).filter(Boolean), single = names.filter(n => !GROUP.test(n) && !LINKED.test(n));
  // "Wei ZHU, Yulian YIN" is a list of full names: long runs, each with a vowel. No list of initials did that in 165 from Europe PMC.
  const runs = single.flatMap(x => SHORT.exec(x.replace(LATER, ''))?.[2] ?? []), full = runs.length > 1 && runs.join('').length >= 3 * runs.length && runs.every(r => /[AEIOUY]/.test(r.normalize('NFD')));
  const short = !full && runs.length * 2 > single.length;
  return names.map(n => person(n, short));
}
const plain = (text: string) => text.replace(/[łŁ]/g, 'l').replace(/[øØ]/g, 'o').replace(/[đĐ]/g, 'd').replace(/ß/g, 'ss').replace(/[æÆ]/g, 'ae').replace(/ı/g, 'i').normalize('NFD').replace(/[^A-Za-z0-9 -]/g, '').toLowerCase();
const SMALL = /^(?:an?|the|on|in|of|for|and|to|is|are|do|does|how|what|why|from|with)$/;

/** A BibTeX entry from the facts we have. Nothing is guessed: a missing field is left out. */
export function bibtex(paper: Paper) {
  const all = people(paper.authors), first = plain((all[0] ?? '').replace(/^([^{,]*),.*/, '$1')).trim().split(/\s+/);
  // The first title word keeps two papers by "Li, 2024" apart in one file.
  const key = `${(all[0]?.startsWith('{') ? first[0] : first.at(-1)) || 'paper'}${paper.year ?? ''}${plain(paper.title.replace(/<[^<>]*>/g, '')).split(/[\s-]+/).find(w => /^[a-z]{2,}/.test(w) && !SMALL.test(w)) ?? ''}`;
  const link = paper.doi ? `https://doi.org/${paper.doi}` : paper.url;
  const fields = { title: tex(unstop(paper.title), true), author: all.join(' and '), journal: tex(unstop(paper.journal ?? '')), year: paper.year, doi: paper.doi, url: link.replace(/[<>"{}|\\^`\s]/g, encodeURIComponent) };
  return `@${paper.journal ? 'article' : 'misc'}{${key},\n${Object.entries(fields).filter(([, v]) => v).map(([k, v]) => `  ${k} = {${v}}`).join(',\n')}\n}`;
}

/** The whole check as Markdown: for a review, a grade note or a lab book. */
export function report({ claim, paper, result, link, date }: { claim: string; paper: Paper; result: Result; link: string; date: string }) {
  const rows = result.rows.filter(r => r.claim), text = caveat(result.rows, paper), own = paper.source === 'PDF', pasted = paper.coverage === 'pasted' && !paper.doi;
  const where = [paper.authors, paper.journal, paper.year].filter(Boolean).join(', '), url = (paper.doi ? `https://doi.org/${paper.doi}` : paper.url).replace(/[<>|\s]/g, encodeURIComponent);
  const read = own ? 'a PDF that the reader opened' : pasted ? 'pasted text' : paper.coverage === 'abstract' ? 'abstract only' : 'open full text', more = paper.truncated ? ' The text was cut because it is very long.' : paper.coverage === 'abstract' ? ' The full paper may say more.' : '';
  return [
    '# Citation check', '',
    `**Claim:** ${cell(claim)}`, '',
    `**Paper:** ${pasted ? `${own ? `the PDF “${cell(paper.title)}”` : 'pasted text'}, so this report has no reference.` : `${cell(unstop(paper.title))}${where ? ` (${cell(where)})` : ''}. ${url}`}`, '',
    `**Text read:** ${read}, ${result.sentences} sentence${result.sentences === 1 ? '' : 's'}${paper.coverage === 'full-text' && /^arXiv /.test(paper.source) ? ` from the ${paper.source}` : ''}.${more}${paper.retracted ? ' **This paper has been retracted.**' : paper.retracted === false ? ' No retraction notice found.' : ' We could not look up a retraction.'}`, '',
    '| Condition | The claim says | The paper says | Mark |', '| --- | --- | --- | --- |',
    ...rows.map(r => `| ${LABELS[r.key].name} | ${cell(r.claim!.text)} | ${r.paper ? `“${cell(r.paper.quote)}”${r.paper.section ? ` (${cell(r.paper.section)})` : ''}` : 'No clear sentence found'} | **${STATUS[r.status]}** |`), '',
    ...(text ? [`> ${cell(signed(text, paper))}`, ''] : []),
    ...(result.notes.length ? ['**Also read**', '', ...result.notes.map(n => `- ${cell(NOTE[n.kind](n))}`), ''] : []),
    ...(pasted ? [] : ['**Reference**', '', '```bibtex', bibtex(paper), '```', '']),
    `Checked on ${date} with Caveat Atlas: ${link}`, '',
    'The quotes are word for word. The marks come from written rules and can be wrong. The app misses many real differences, so no “Different” does not mean no problem. Read the paper before you rely on this.',
  ].join('\n');
}
