// Reads one HTML page from arxiv.org/html (made by LaTeXML). No network here, and nothing in the page is run.
// The page is untrusted: it is cut into a tree of plain strings, and only known parts of the paper are read.

export type ArxivType = 'abstract' | 'intro' | 'methods' | 'results' | 'discussion' | 'conclusion' | 'other';
export type ArxivBlock = { heading: string; type: ArxivType; kind: 'prose'; paragraphs: string[] };
export type ArxivPage = { id: string; version: string; licence: string | null; open: boolean; title: string | null; year: number | null; abstract: ArxivBlock[]; body: ArxivBlock[] };

const ID = String.raw`(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})`;
/** The arXiv number in an arXiv DOI or an arXiv link. Null for anything else. */
export function arxivId(value: unknown): string | null {
  const found = new RegExp(`^(?:(?:https?://(?:dx\\.)?doi\\.org/)?10\\.48550/arxiv\\.|https?://(?:www\\.)?arxiv\\.org/abs/)${ID}(?:v\\d+)?$`, 'i').exec(typeof value === 'string' ? value.trim() : '');
  return found ? found[1].toLowerCase().replace(/\.[a-z]{2}\//, '/') : null; // math.AG/0601001 is kept as math/0601001
}

// ---------- HTML ----------

type Node = { name: string; is: Set<string>; attrs: string; children: (Node | string)[] };
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style', 'svg', 'template', 'noscript', 'iframe', 'object', 'textarea', 'select', 'button', 'title']);
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (text: string) => text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,6});/gi, (whole, code: string) => {
  if (code[0] !== '#') return NAMED[code] ?? whole;
  const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
  return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
});
const attr = (node: Node, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(node.attrs)?.[1] ?? '';

/** One pass, forward only. A close tag without its open tag is ignored, as browsers do. */
function readHtml(html: string): Node {
  const root: Node = { name: '#root', is: new Set(), attrs: '', children: [] }, stack = [root];
  for (let at = 0; at < html.length;) {
    const open = html.indexOf('<', at), top = stack[stack.length - 1];
    if (open !== at) top.children.push(decode(html.slice(at, open < 0 ? html.length : open)));
    if (open < 0) break;
    if (html.startsWith('<!--', open)) { const end = html.indexOf('-->', open + 4); at = end < 0 ? html.length : end + 3; continue; }
    if (!/[a-z/!?]/i.test(html[open + 1] ?? '')) { top.children.push('<'); at = open + 1; continue; }
    let end = open + 1;
    for (let quote = ''; end < html.length; end += 1) {
      const c = html[end];
      if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'") quote = c; else if (c === '>') break;
    }
    const tag = html.slice(open + 1, end);
    at = end + 1;
    const name = /^\/?([a-z][a-z0-9-]*)/i.exec(tag)?.[1].toLowerCase();
    if (!name) continue;
    if (tag[0] === '/') {
      for (let i = stack.length - 1; i > 0; i -= 1) if (stack[i].name === name) { stack.length = i; break; }
      continue;
    }
    if (RAW.has(name)) {
      if (tag.endsWith('/')) continue;
      const close = new RegExp(`</${name}[\\s>]`, 'gi'); close.lastIndex = at;
      const found = close.exec(html), after = found ? html.indexOf('>', found.index) : -1;
      at = after < 0 ? html.length : after + 1; continue;
    }
    const attrs = tag.slice(name.length), node: Node = { name, is: new Set((/\sclass="([^"]*)"/.exec(attrs)?.[1] ?? '').split(/\s+/)), attrs, children: [] };
    top.children.push(node);
    if (VOID.has(name) || tag.endsWith('/')) continue;
    stack.push(node);
    if (stack.length > 400) throw new Error('too_deep');
  }
  return root;
}

const kids = (node: Node) => node.children.filter((child): child is Node => typeof child !== 'string');
function first(node: Node, test: (node: Node) => boolean): Node | undefined {
  for (const child of kids(node)) { if (test(child)) return child; const inner = first(child, test); if (inner) return inner; }
  return undefined;
}
const squash = (text: string) => text.replace(/[\u200b\u200c\u200d\u2060\u2062-\u2064\ufeff\u00ad]/g, '').replace(/\s+/g, ' ').trim();

// ---------- mathematics: MathML to one readable line ----------

const RAISED: Record<string, string> = {
  '0': '\u2070', '1': '\u00b9', '2': '\u00b2', '3': '\u00b3', '4': '\u2074', '5': '\u2075', '6': '\u2076', '7': '\u2077', '8': '\u2078', '9': '\u2079',
  '+': '\u207a', '-': '\u207b', '\u2212': '\u207b', n: '\u207f', '\u2218': '\u00b0', '\u2032': '\u2032', '\u2217': '*', '*': '*', '\u2020': '\u2020',
};
const raise = (text: string) => /^(?:st|nd|rd|th)$/.test(text) ? text : [...text].every(c => RAISED[c]) ? [...text].map(c => RAISED[c]).join('') : null;
const wrap = (text: string) => /^(?:[\p{L}\p{N}.\p{M}]*|.)$/u.test(text) || /^\([^()]*\)$/.test(text) ? text : `(${text})`;
const ACCENT: Record<string, string> = { '\u00af': '\u0304', '\u203e': '\u0304', '^': '\u0302', '~': '\u0303', '\u02dc': '\u0303', '\u2192': '\u20d7', '\u02d9': '\u0307', '\u00a8': '\u0308', '\u02c7': '\u030c', '\u02d8': '\u0306', '\u00b4': '\u0301', '`': '\u0300', '\u02da': '\u030a', '\u2218': '\u030a' };
const BRACE = /^[\u23de\u23df\u23b4\u23b5\u23dc\u23dd]$/;
const RELATION = /^[=<>\u2264\u2265\u2248\u2243\u2245\u2260\u226a\u226b\u223c\u221d\u2261\u2208\u2209\u2282\u2286\u2192\u21d2\u2190\u2194\u21a6\u2a7d\u2a7e\u2272\u2273:]$|^:=$/;
const BINARY = /^[+\-\u2212\u00b1\u2213\u00d7\u00b7\u22c5\u2217\u2297\u2295\u222a\u2229]$/;

function row(nodes: Node[]): string {
  let out = '', operator = true; // an operator at the start, or after another one, is a sign and takes no space
  const texts = nodes.map(maths); // each part is read once: a second reading at every level would double the work with the depth
  nodes.forEach((node, i) => {
    const text = texts[i], next = texts[i + 1];
    if (!text) return;
    if (node.name !== 'mo') {
      // An invisible product between a number and a unit is a space: 5 ms.
      // So is one between two numbers: 3 1/2 is not 31/2, and 2 10\u2075 is not 210\u2075. The digits of one number stay together.
      const unit = (node.name === 'mi' || node.name === 'mtext') && /^[a-z\u00b5\u03bc]{2,}$/i.test(text), number = /^\d/.test(text) && !(node.name === 'mn' && nodes[i - 1]?.name === 'mn');
      out += /\d$/.test(out) && (unit || number) ? ' ' + text : text; operator = false; return;
    }
    if (text === '\u2061') { out += /^\s*[([{|]/.test(next ?? '(') ? '' : ' '; operator = false; return; }
    if (/^[\u200b\u2062-\u2064]+$/.test(text)) return;
    if (RELATION.test(text) || (BINARY.test(text) && !operator)) { out += ` ${text} `; operator = true; return; }
    out += /^[,;]$/.test(text) && !/^\d/.test(next ?? '') ? text + ' ' : text;
    operator = /^[([{,;|/]$/.test(text);
  });
  return out;
}
function maths(node: Node): string {
  const parts = kids(node), made: string[] = [], at = (i: number) => (made[i] ??= parts[i] ? maths(parts[i]).trim() : '');
  switch (node.name) {
    case 'annotation': case 'annotation-xml': case 'mphantom': case 'merror': return '';
    case 'semantics': return at(0);
    case 'mi': case 'mn': case 'mtext': case 'ms': case 'mo': {
      const text = plain(node).replace(/[\u{1d400}-\u{1d7ff}]/gu, c => c.normalize('NFKC')).replace(/\s+/g, ' ');
      return node.name === 'mtext' ? text : text.trim();
    }
    case 'mspace': return /^(?:-|0(?:\.0+)?[a-z]*$)/.test(attr(node, 'width')) ? '' : ' ';
    case 'mfrac': return `${wrap(at(0))}/${wrap(at(1))}`;
    case 'msqrt': return `\u221a${wrap(row(parts).trim())}`;
    case 'mroot': return `${raise(at(1)) ?? `${at(1)} `}\u221a${wrap(at(0))}`;
    case 'msup': return at(0) + (raise(at(1)) ?? `^${wrap(at(1))}`);
    case 'msub': case 'munder': return at(0) + low(at(0), at(1));
    case 'msubsup': case 'munderover': return at(0) + low(at(0), at(1)) + (at(2) ? raise(at(2)) ?? `^${wrap(at(2))}` : '');
    case 'mover': return at(0) + (!at(1) || BRACE.test(at(1)) ? '' : ACCENT[at(1)] ? ([...at(0)].length === 1 ? ACCENT[at(1)] : at(1)) : `^${wrap(at(1))}`); // f with and without a mark are two functions
    case 'mtr': case 'mlabeledtr': return parts.map(maths).filter(Boolean).join(' ');
    case 'mtable': return parts.map(maths).filter(Boolean).join('; ');
    default: return row(parts);
  }
}
/** H2O and x1 stay as in the text of a journal; other small letters get an underscore. */
const low = (base: string, text: string) => !text || text === '\u200b' || BRACE.test(text) ? '' : /^\d+$/.test(text) && /\p{L}$/u.test(base) ? text : `_${wrap(text)}`;
/** One formula of a journal's XML as a readable line: 10\u2075, not 105. Empty when there is no MathML in it. */
export const formula = (xml: string) => squash(maths(readHtml(xml.replace(/(<\/?)mml:/g, '$1'))));

// ---------- text ----------

const SKIP = ['ltx_note', 'ltx_ERROR', 'ltx_tag', 'ltx_equation', 'ltx_equationgroup', 'ltx_eqn_table', 'ltx_figure', 'ltx_table', 'ltx_float', 'ltx_tabular', 'ltx_listing', 'ltx_bibliography',
  'ltx_authors', 'ltx_dates', 'ltx_keywords', 'ltx_classification', 'ltx_acknowledgements', 'ltx_pubnotes', 'ltx_TOC', 'ltx_index', 'ltx_glossary', 'ltx_pagination', 'ltx_caption', 'ltx_rule', 'ltx_picture', 'ltx_missing_image', 'ltx_missing_citation'];
const skipped = (node: Node) => SKIP.some(name => node.is.has(name)) || ['nav', 'figure', 'figcaption', 'table', 'footer', 'header', 'form'].includes(node.name);
const BREAK = '\u0000'; // a display formula stood here: the text before and after it is not one sentence

/** Keeps exponents readable and drops raised citation numbers, which look like values. */
function plain(node: Node | string): string {
  if (typeof node === 'string') return node.replaceAll(BREAK, '');
  if (node.name === 'math') return attr(node, 'display') === 'block' ? BREAK : maths(node).replace(/\s+/g, ' ').trim();
  if (node.is.has('ltx_equation') || node.is.has('ltx_equationgroup') || node.is.has('ltx_eqn_table')) return BREAK;
  if (skipped(node)) return '';
  if (node.name === 'br') return ' ';
  const text = node.children.map(plain).join('');
  if (node.name === 'cite' && first(node, child => child.name === 'sup')) return '';
  if (node.name === 'sup') return first(node, child => child.name === 'cite' || /href="#bib/.test(child.attrs)) ? '' : raise(text.trim()) ?? text;
  return ['p', 'div', 'li', 'dd', 'dt'].includes(node.name) ? ` ${text} ` : text;
}

const strip = (title: string) => title.replace(/^(?:(?:appendix\s+)?[A-Z]?[\d.]+[.:)]?\s+|[IVX]+\.\s+)/, '').replace(/[.:]$/, '').trim();
const NOT_PAPER = /^(?:acknowledge?ments?|funding|author contributions?|(?:data|code)(?: and code| and data)? availability(?: statements?)?|(?:competing|conflicts? of) interests?.*|declarations?|.*\bchecklist|references|contents|key ?words.*|.*subject classification.*)$/i;
const OTHERS = /\b(?:related|previous|prior|existing|earlier) (?:works?|research|studies|literature|approaches|methods)\b|\bliterature\b|\bbackground\b|\bstate of the art\b/i;
const RESULTS = /\bresults?\b|\bfindings\b/i;
const SETUP = /\bset-?ups?\b|\bimplementation|\bdata ?sets?\b|\bmethod|\bprotocol|\bprocedure|\bparticipants?\b|\btraining\b|\bhyper-?parameters?\b|\bbaselines?\b|\bmetrics?\b|\bmaterials?\b/i;
const METHODS = /\bdata\b|\bapproach|\balgorithm|\barchitecture|\bframework|\bformulation|\bformalism|\bmodel(?:s|ing|ling)?\b|\bdesign\b|\bproposed\b|\bobservations?\b|\bsamples?\b|\bsimulations?\b(?! stud| exp)|\bpipeline|\bstudy area\b|\bidentification strategy\b/i;
const TRIED = /\bexperiment|\bevaluation|\bablation|\bbenchmark|\bperformance\b|\bcomparisons?\b|\bcase stud|\banalysis\b|\bapplications?\b|\bsimulation|\bnumerical\b|\bempirical\b/i;

/** The kind of a chapter by its heading. Papers in physics or AI seldom use the words "Methods" and "Results". */
function typeOf(title: string, parent: ArxivType): ArxivType {
  if (parent === 'intro' || parent === 'conclusion') return parent;
  const own: ArxivType = /\bsupplement|\bsupporting information/i.test(title) ? 'other'
    : OTHERS.test(title) || /^(?:intro|motivation)/i.test(title) ? 'intro'
    : RESULTS.test(title) ? 'results' : SETUP.test(title) ? 'methods'
    : /\bdiscuss|\blimitations?\b|\bthreats to validity\b/i.test(title) ? 'discussion'
    : /\bconclu|\bsummary\b|\boutlook\b|\bfuture (?:work|directions)\b|\bfinal remarks\b/i.test(title) ? 'conclusion'
    : METHODS.test(title) ? 'methods' : TRIED.test(title) ? 'results' : 'other';
  if (parent === 'other') return own;
  if (parent === 'discussion') return own === 'conclusion' ? own : parent;
  if (parent === 'methods') return /^results?\b/i.test(title) ? 'results' : parent;
  return SETUP.test(title) && !RESULTS.test(title) ? 'methods' : own === 'discussion' || own === 'conclusion' ? own : parent; // inside the results
}

const PARTS = ['ltx_part', 'ltx_chapter', 'ltx_section', 'ltx_subsection', 'ltx_subsubsection', 'ltx_paragraph', 'ltx_subparagraph', 'ltx_appendix'];
const isPart = (node: Node) => PARTS.some(name => node.is.has(name));

function gather(node: Node, block: ArxivBlock, path: string[], blocks: ArxivBlock[]): void {
  for (const child of kids(node)) {
    if (skipped(child) || child.is.has('ltx_title') || child.is.has('ltx_abstract')) continue;
    if (isPart(child)) { part(child, path, block.type, blocks); continue; }
    if (child.name === 'p' || child.is.has('ltx_p')) {
      for (const piece of plain(child).split(BREAK)) { const text = squash(piece).replace(/^[.,;:)\s]+/, ''); if (/\p{L}/u.test(text)) block.paragraphs.push(text); }
      for (const inner of kids(child)) if (isPart(inner)) part(inner, path, block.type, blocks);
      continue;
    }
    gather(child, block, path, blocks);
  }
}
function part(node: Node, path: string[], parent: ArxivType, blocks: ArxivBlock[]): void {
  const head = kids(node).find(child => child.is.has('ltx_title')), title = head ? strip(squash(plain(head).replaceAll(BREAK, ' '))) : '';
  if (NOT_PAPER.test(title)) return;
  const here = [...path, ...(node.is.has('ltx_appendix') ? ['Appendix'] : []), ...(title ? [title] : [])];
  const block: ArxivBlock = { heading: here.join(' > '), type: title ? typeOf(title, parent) : parent, kind: 'prose', paragraphs: [] };
  blocks.push(block);
  gather(node, block, here, blocks);
}

/** Only a Creative Commons licence that the page itself names lets us show the text. Anything else is closed. */
function licenceOf(label: string): { licence: string | null; open: boolean } {
  const cc = /^CC BY((?:-(?:NC|SA|ND)){0,2})(?: (\d\.\d))?$/i.exec(label);
  if (cc) return { licence: `CC BY${cc[1].toUpperCase()}${cc[2] ? ` ${cc[2]}` : ''}`, open: true };
  if (/^CC ?(?:0|Zero)(?: 1\.0)?$/i.test(label)) return { licence: 'CC0', open: true };
  return { licence: label || null, open: false };
}

/** Null when the page is not the paper that was asked for. */
export function readArxiv(html: string, wanted: string): ArxivPage | null {
  const root = readHtml(html), article = first(root, node => node.name === 'article' && node.is.has('ltx_document'));
  const box = first(root, node => attr(node, 'id') === 'infobox');
  if (!article || !box) return null;
  const said = (id: string) => { const node = first(box, child => attr(child, 'id') === id); return node ? squash(node.children.map(plain).join('')) : ''; };
  const mark = new RegExp(`^arXiv:${ID}(v\\d+)\\b.*?(\\d{4})?$`, 'i').exec(said('watermark-tr'));
  if (!mark || mark[1].toLowerCase() !== wanted) return null;
  const nodes = kids(article), top = nodes.findIndex(node => node.is.has('ltx_title_document'));
  const abstract: ArxivBlock[] = [], body: ArxivBlock[] = [], loose: ArxivBlock = { heading: '', type: 'other', kind: 'prose', paragraphs: [] };
  const summary = first(article, node => node.is.has('ltx_abstract'));
  if (summary) { const block: ArxivBlock = { heading: 'Abstract', type: 'abstract', kind: 'prose', paragraphs: [] }; gather(summary, block, ['Abstract'], abstract); if (block.paragraphs.length) abstract.unshift(block); }
  body.push(loose);
  // Loose text above the title is left over from the source file. Loose text above the abstract is names and addresses.
  const start = Math.max(top, summary ? nodes.indexOf(summary) : -1);
  gather({ ...article, children: nodes.filter((node, i) => i > start || isPart(node)) }, loose, [], body);
  // Some papers type their authors and addresses as plain text. Those lines are no sentences.
  loose.paragraphs = loose.paragraphs.filter(text => !/^(?:index terms|key ?words)\b/i.test(text) && (body.length === 1 || (!/\S@\S/.test(text) && (/[.:?!][\u201d")]?$/.test(text) || text.length > 300))));
  const title = top < 0 ? '' : squash(plain(nodes[top]).replaceAll(BREAK, ' '));
  return { id: mark[1].toLowerCase(), version: `arXiv:${mark[1]}${mark[2]}`, ...licenceOf(said('license-tr').replace(/^License:\s*/i, '')), title: title || null, year: Number(mark[3]) || null, abstract, body: body.filter(block => block.paragraphs.length) };
}
