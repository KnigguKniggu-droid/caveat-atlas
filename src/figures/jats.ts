import type { Figure, Table } from './types';

// A small reader for well-formed JATS, the XML that PubMed Central publishes.
type Node = { name: string; attrs: Record<string, string>; children: (Node | string)[] };

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const entities = (text: string) => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
  if (code[0] !== '#') return Object.hasOwn(NAMED, code) ? NAMED[code] : whole;
  const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
  return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
});

export function parse(xml: string): Node {
  const root: Node = { name: '#root', attrs: {}, children: [] }, stack = [root];
  const token = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>\[]*(?:\[[\s\S]*?\])?\s*>|<\/([^\s>]+)\s*>|<([^\s\/>!?]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/y;
  for (let at = 0, stray = 0; at < xml.length;) {
    token.lastIndex = at;
    const m = token.exec(xml);
    // A sign that starts no tag is skipped, but only a few times: each one costs a search to the end of the file.
    if (!m) { if (++stray > 20) throw new Error('bad_xml'); at += 1; continue; }
    at = token.lastIndex;
    const top = stack[stack.length - 1];
    if (m[6] !== undefined) top.children.push(entities(m[6]));
    else if (m[1] !== undefined) top.children.push(m[1]);
    else if (m[2]) { if (top.name !== m[2]) throw new Error('bad_xml'); stack.pop(); }
    else if (m[3]) {
      const attrs: Record<string, string> = {};
      for (const pair of m[4].matchAll(/([^\s=]{1,100})\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[pair[1]] = entities(pair[2] ?? pair[3]);
      const node: Node = { name: m[3], attrs, children: [] };
      top.children.push(node);
      if (!m[5]) stack.push(node);
      if (stack.length > 200) throw new Error('bad_xml');
    }
  }
  if (stack.length !== 1) throw new Error('bad_xml');
  return root;
}

const kids = (node: Node | undefined, name?: string) => (node?.children ?? []).filter((c): c is Node => typeof c !== 'string' && (!name || c.name === name));
/** Every descendant with this name, outermost first, without looking inside a match. */
function all(node: Node | undefined, names: string[], out: Node[] = []): Node[] {
  for (const child of kids(node)) names.includes(child.name) ? out.push(child) : all(child, names, out);
  return out;
}

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const SUPER = Object.fromEntries([...'0123456789+-\u2212\u2013n'].map((c, i) => [c, '\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079\u207a\u207b\u207b\u207b\u207f'[i]]));
const SKIP = new Set(['tex-math', 'object-id', 'graphic', 'inline-graphic', 'media', 'supplementary-material', 'fn', 'alt-text', 'long-desc', 'permissions', 'attrib']);
const SPACED = new Set(['p', 'title', 'label', 'list', 'list-item', 'break', 'disp-formula', 'td', 'th', 'tr']);

/** Keeps exponents readable (10⁻³, not 10-3) and drops raised citation numbers, which look like values. */
function plain(node: Node | string | undefined): string {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (SKIP.has(node.name)) return '';
  const cites = (n: Node): boolean => n.attrs['ref-type'] === 'bibr' || kids(n).some(cites);
  const text = node.children.map(plain).join('');
  if (node.name === 'sup') {
    if (cites(node)) return '';
    const raised = [...text.trim()];
    return raised.length && raised.every(c => SUPER[c]) ? raised.map(c => SUPER[c]).join('') : /^[+−–-]?\d+\.\d+$/.test(text.trim()) ? `^${text.trim()}` : text;
  }
  if (node.name === 'xref' && cites(node) && kids(node, 'sup').length) return '';
  return SPACED.has(node.name) ? ` ${text} ` : text;
}
const read = (node: Node | undefined) => squash(plain(node));

const SHORT = /(?:^|[\s(\[])(?:e\.g|i\.e|vs|cf|ca|approx|al|etc|resp|figs?|eqs?|refs?|tabs?|suppl?|nos?|vols?|pp?|dr|st|spp?|var|min|max|avg|[a-z])$/i;
export function sentences(paragraph: string): string[] {
  const out: string[] = [], edge = /[.!?]["'\u201d\u2019)\]]*\s+(?=["'\u201c\u2018(\[]*[\p{Lu}\d])/gu;
  let start = 0;
  for (let m = edge.exec(paragraph); m; m = edge.exec(paragraph)) {
    const before = paragraph.slice(start, m.index);
    if (m[0][0] === '.' && !/\d\s?[a-z]$/.test(before) && SHORT.test(before)) continue;
    if (/^\W*\d{1,2}$/.test(before)) continue; // a list number
    out.push(paragraph.slice(start, edge.lastIndex).trim());
    start = edge.lastIndex;
  }
  out.push(paragraph.slice(start).trim());
  return out.filter(text => /[\p{L}\d]/u.test(text));
}

const MAX_ROWS = 300, MAX_COLUMNS = 60;

function grid(tables: Node[]) {
  const lines: { cells: string[]; head: boolean }[] = [], merged: Table['merged'] = [];
  for (const table of tables) {
    const held: { text: string; left: number }[] = []; // cells that reach down from an earlier row
    for (const part of kids(table).flatMap(n => (['thead', 'tbody', 'tfoot'].includes(n.name) ? [n] : n.name === 'tr' ? [{ ...n, name: 'row', children: [n] }] : []))) {
      for (const row of kids(part, 'tr')) {
        if (lines.length >= MAX_ROWS) break;
        const cells: string[] = [];
        let column = 0;
        const fill = () => { while (held[column]?.left > 0) { held[column].left--; cells[column] = held[column++].text; } };
        for (const cell of kids(row).filter(n => n.name === 'td' || n.name === 'th')) {
          fill();
          const text = read(cell).slice(0, 400);
          const wide = Math.min(Number(cell.attrs.colspan) || 1, MAX_COLUMNS - column), high = Math.min(Number(cell.attrs.rowspan) || 1, MAX_ROWS);
          if (wide < 1) break;
          if (wide > 1 || high > 1) merged.push([lines.length, column, high, wide]);
          for (let i = 0; i < wide; i++) { cells[column] = text; held[column++] = { text, left: high - 1 }; }
        }
        fill();
        lines.push({ cells: Array.from(cells, c => c ?? ''), head: part.name === 'thead' });
      }
    }
  }
  const width = Math.max(0, ...lines.map(l => l.cells.length));
  const full = lines.map(l => ({ ...l, cells: [...l.cells, ...Array(width - l.cells.length).fill('')] as string[] }));
  const heads = full.findIndex(l => !l.head), count = heads < 0 ? full.length : heads;
  return { head: full.slice(0, count).map(l => l.cells), rows: full.slice(count).map(l => l.cells), merged };
}

const BORROWED = /\b(?:re-?printed|reproduced|re-?used|adapted|modified|redrawn)\s+(?:\w+\s+){0,3}?(?:from|with permission|by permission)\b|\b(?:with|by)\s+(?:\w+\s+){0,2}permission\b|\bpermission\s+(?:of|from)\b|\bcourtesy\s+of\b/i;

/** `address` turns the file name written in the article into an address, or null when the file is missing. */
export function floats(xml: string, address: (file: string) => string | null): { title: string; doi: string | null; figures: Figure[]; tables: Table[] } {
  const article = all(parse(xml), ['article'])[0], meta = all(article, ['article-meta'])[0];
  const doi = kids(meta, 'article-id').find(n => n.attrs['pub-id-type'] === 'doi');
  const figures: Figure[] = [], tables: Table[] = [];
  // A figure can hold further figures (eLife supplements), which are listed on their own.
  const images = (node: Node) => [...new Set(all(node, ['graphic', 'fig']).filter(g => g.name === 'graphic').map(g => address(g.attrs['xlink:href'] ?? '')).filter(a => a !== null))];
  const caption = (node: Node) => {
    const box = kids(node, 'caption')[0], parts = kids(box).map(read).filter(Boolean);
    return (parts.length ? parts : [read(box)]).flatMap(sentences);
  };
  const rights = (node: Node, words: string[]) => {
    const own = kids(node).filter(n => n.name === 'permissions' || n.name === 'attrib').map(n => squash(plain({ ...n, name: 'p' })));
    return [...words, ...own.flatMap(sentences)].find(text => BORROWED.test(text)) ?? null;
  };
  const visit = (node: Node, outer = '') => {
    for (const child of kids(node)) {
      const label = read(kids(child, 'label')[0]).replace(/[.:]$/, ''), id = child.attrs.id ?? `${child.name}${figures.length + tables.length + 1}`;
      if (child.name === 'fig') {
        const found = images(child), words = caption(child);
        if (found.length || words.length) figures.push({ id, label: label || outer || `Figure ${figures.length + 1}`, caption: words, images: found, rights: rights(child, words) });
        visit(child, label);
      } else if (child.name === 'table-wrap') {
        const cells = grid(all(child, ['table'])), notes = all(child, ['table-wrap-foot']).flatMap(f => all({ ...f, children: all(f, ['p']).length ? all(f, ['fn', 'p']).flatMap(n => (n.name === 'fn' ? all(n, ['p']) : [n])) : [f] }, ['p', 'table-wrap-foot'])).map(read).filter(Boolean);
        const found = images({ ...child, children: kids(child).filter(n => n.name !== 'table') });
        if (cells.rows.length || cells.head.length || found.length) tables.push({ id, label: label || outer || `Table ${tables.length + 1}`, caption: caption(child), notes, ...cells, images: found });
      } else if (child.name !== 'supplementary-material' && child.name !== 'ref-list') visit(child, /-group$/.test(child.name) ? label : outer);
    }
  };
  visit(article);
  return { title: read(all(meta, ['article-title'])[0]), doi: doi ? read(doi).toLowerCase() : null, figures, tables };
}
