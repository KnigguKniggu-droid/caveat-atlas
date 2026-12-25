// GET /api/paper?id=<DOI | doi.org link | PMCID | PMC link>
//
// Returns the readable sentences of one paper, or says exactly how much of it could be read.
// Order: PubMed Central open data on AWS -> NCBI BioC -> Copernicus XML -> arXiv HTML, if its licence is open -> Europe PMC abstract -> OpenAlex abstract.
// No key, no package, no storage. Every outbound request goes to a host in HOSTS.

import { arxivId, formula, readArxiv } from './arxiv';

export const runtime = 'nodejs';
export const maxDuration = 30;

// Open-access journals of Copernicus (earth, climate, wind energy, sensors). Each has its own fixed host.
const COPERNICUS = new Set(('acp adgeo amt angeo ap ars ascmo asr bg cp dwes egqsj ejm esd essd esurf fr gc gchron gh gi gmd hess hgss jbji jsss mr ms nhess npg os '
  + 'piahs sd se soil tc wcd we wes').split(' '));
const HOSTS = new Set([
  ...[...COPERNICUS].map((journal) => journal + '.copernicus.org'),
  'pmc-oa-opendata.s3.amazonaws.com',
  'www.ncbi.nlm.nih.gov',
  'pmc.ncbi.nlm.nih.gov',
  'www.ebi.ac.uk',
  'api.openalex.org',
  'arxiv.org',
]);
const TOTAL_MS = 20_000;
const MAX_BYTES = 12_000_000;
const MAX_CHARS = 1_200_000;
const MAX_ID = 300;

type Coverage = 'full_text' | 'abstract_only' | 'metadata_only';
type Sentence = { id: string; text: string };
type Section = {
  id: string;
  type: 'abstract' | 'intro' | 'methods' | 'results' | 'discussion' | 'conclusion' | 'other';
  kind: 'prose' | 'table' | 'figure';
  heading: string;
  sentences: Sentence[];
  rows?: string[][];
};
type Block = { heading: string; type: Section['type']; kind: Section['kind']; paragraphs: string[]; rows?: string[][] };
type Attempt = { step: string; outcome: string; ms: number };
type Meta = {
  doi: string | null; pmcid: string | null; pmid: string | null; title: string | null;
  year: number | null; journal: string | null; license: string | null; authors: string | null;
  isManuscript: boolean | null; isRetracted: boolean | null; openAccessUrl: string | null;
};
type Arxiv = { id: string; url: string; licence: string | null; read: boolean; note: string };
type Fetched = { status: number; type: string; text: string };

// ---------- input ----------

function readId(raw: string): { doi: string } | { pmcid: string } | null {
  let id = raw.trim();
  if (!id || id.length > MAX_ID) return null;
  if (/%[0-9a-f]{2}/i.test(id)) {
    try { id = decodeURIComponent(id); } catch { return null; }
  }
  id = id.replace(/^doi:\s*/i, '').replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  const pmc = /^(?:https?:\/\/(?:www\.ncbi\.nlm\.nih\.gov\/pmc|pmc\.ncbi\.nlm\.nih\.gov)\/articles\/)?(PMC[1-9]\d{0,9})(?:\.\d+)?\/?$/i.exec(id);
  if (pmc) return { pmcid: pmc[1].toUpperCase() };
  id = id.replace(/[.,;]+$/, '').toLowerCase();
  if (/^10\.\d{4,9}\/[^\s"\\\u0000-\u001f\u007f]{1,250}$/.test(id)) return { doi: id };
  return null;
}

// ---------- network ----------

class Upstream extends Error {}

async function get(url: string, ms: number, overall: AbortSignal): Promise<Fetched> {
  const target = new URL(url);
  if (target.protocol !== 'https:' || !HOSTS.has(target.hostname)) throw new Upstream('host_not_allowed');
  const response = await fetch(target, {
    redirect: 'manual', // a redirect could leave the allowlist
    cache: 'no-store',
    headers: { 'User-Agent': 'caveat-atlas/1.0', Accept: 'application/json, application/xml;q=0.9, */*;q=0.5' },
    signal: AbortSignal.any([overall, AbortSignal.timeout(ms)]),
  });
  if (response.status >= 300 && response.status < 400) throw new Upstream('unexpected_redirect');
  if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) throw new Upstream('too_large');
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (response.body) {
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw new Upstream('too_large'); }
      chunks.push(value);
    }
  }
  return {
    status: response.status,
    type: response.headers.get('content-type') ?? '',
    text: new TextDecoder('utf-8').decode(Buffer.concat(chunks)),
  };
}

function json(result: Fetched): any {
  if (result.status === 429) throw new Upstream('rate_limited');
  if (result.status >= 500) throw new Upstream('http_' + result.status);
  // NCBI answers a miss with HTTP 200 and an HTML error page, so status alone proves nothing.
  try { return JSON.parse(result.text); } catch { throw new Upstream('not_json'); }
}

function reason(error: unknown): string {
  if (error instanceof Upstream) return error.message;
  const name = (error as { name?: string } | null)?.name;
  return name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'network_error';
}

// ---------- text ----------

/** \uE000 stands where a raised citation number was, so the commas between two of them go too. */
const squash = (text: string) => text.replace(/\uE000(?:[\s,;\u2010\u2013-]*\uE000)*/g, '').replace(/\s+/g, ' ').trim();
/** 10<sup>5</sup> becomes 10\u2075, never 105. A power without raised signs, such as 5.5, gets a ^. */
const raise = (text: string) => { const t = text.trim(); return t && [...t].every((char) => SUPERSCRIPT[char]) ? [...t].map((char) => SUPERSCRIPT[char]).join('') : /^[+\u2212\u2013-]?\d+\.\d+$/.test(t) ? '^' + t : text; };
/** Removes tags such as <i> and <h4>. In "those sleeping < 5 h (OR = 4.50) or > 7 h" the signs belong to the sentence. */
const untag = (html: string) => html.replace(/<sup>([^<]*)<\/sup>/gi, (_, text: string) => raise(text)).replace(/<\/?[a-z][\w:-]*(?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*\s*\/?>/gi, '');

const ABBREVIATION = new RegExp('(?:^|[\\s(\\[])(?:' + [
  'e\\.g', 'i\\.e', 'vs', 'v', 'cf', 'ca', 'approx', 'al', 'etc', 'resp', 'viz', 'figs?', 'eqs?', 'eqn', 'refs?', 'secs?',
  'tabs?', 'suppl', 'supp', 'nos?', 'vols?', 'pp?', 'ed', 'eds', 'dr', 'prof', 'mr', 'mrs', 'ms', 'st', 'sp', 'spp', 'subsp',
  'var', 'inc', 'ltd', 'co', 'corp', 'dept', 'univ', 'u\\.s', 'u\\.k', 'a\\.m', 'p\\.m', 'i\\.v', 'i\\.p', 's\\.c', 'i\\.m',
  'min', 'max', 'avg', 'temp', 'wt', '[a-z]',
].join('|') + ')$', 'i');

/** Splits only where a new sentence clearly starts. A missed split keeps context; a wrong split loses it. */
function sentences(paragraph: string): string[] {
  const out: string[] = [];
  let start = 0;
  const boundary = /([.!?])(["'\u201d\u2019)\]]*)((?:\d{1,3}(?:[,\u2013-]\d{1,3})*)?)(\s+)(?=["'\u201c\u2018(\[]*[\p{Lu}\d])/gu;
  for (let match = boundary.exec(paragraph); match; match = boundary.exec(paragraph)) {
    const before = paragraph.slice(start, match.index);
    const unit = /\d\s?[a-z]$/.test(before); // "for 2 h. Rate was" ends a sentence
    if (match[1] === '.' && !match[2] && !unit && ABBREVIATION.test(before)) continue;
    if (match[3] && /\d$/.test(before)) continue; // decimal such as "3.5 A"
    if (/^\W*\d{1,2}$/.test(before)) continue; // list number such as "2. Turn off the light"
    const next = paragraph.slice(boundary.lastIndex, boundary.lastIndex + 1);
    if (/\d/.test(next) && !/[\p{L})\]%]$/u.test(before + match[2])) continue;
    const end = match.index + match[1].length + match[2].length + match[3].length;
    out.push(paragraph.slice(start, end));
    start = boundary.lastIndex;
  }
  if (start < paragraph.length) out.push(paragraph.slice(start));
  return out.map((text) => text.trim()).filter((text) => /[\p{L}\d]/u.test(text));
}

function sectionType(heading: string, hint = ''): Section['type'] {
  const text = (hint + ' ' + heading).toLowerCase();
  // Notes at the end such as "Supplementary material" are not the methods. "Evidence before this study" and "Related work" are about other studies.
  if (/supplement(?:ary|al)|supporting information/.test(text)) return 'other';
  if (/evidence before this|^[\s\d.]*(?:literature review|(?:related|previous|prior) (?:works?|research|studies)|theoretical (?:background|framework))\b/.test(text)) return 'intro';
  if (/abstract|summary/.test(text)) return 'abstract';
  if (/method|material|procedure|experimental|participants|patients|subjects|protocol|data collection|study design|statistical/.test(text)) return 'methods';
  if (/result|finding/.test(text)) return 'results';
  if (/discuss|limitation/.test(text)) return 'discussion';
  if (/conclu/.test(text)) return 'conclusion';
  if (/intro|background/.test(text)) return 'intro';
  return 'other';
}

function build(blocks: Block[]): { sections: Section[]; sentenceCount: number; characters: number; truncated: boolean } {
  const sections: Section[] = [];
  let sentenceCount = 0;
  let characters = 0;
  let truncated = false;
  for (const block of blocks) {
    if (characters >= MAX_CHARS) { truncated = true; break; }
    const list: Sentence[] = [];
    for (const paragraph of block.paragraphs) {
      for (const text of sentences(squash(paragraph))) {
        sentenceCount += 1;
        characters += text.length;
        list.push({ id: 's' + sentenceCount, text });
      }
    }
    const rows = block.rows?.slice(0, 80).map((row) => row.slice(0, 24).map((cell) => cell.slice(0, 300)));
    if (rows) characters += rows.reduce((sum, row) => sum + row.join('').length, 0);
    if (!list.length && !rows?.length) continue;
    sections.push({
      id: 'sec' + (sections.length + 1), type: block.type, kind: block.kind, heading: block.heading,
      sentences: list, ...(rows?.length ? { rows } : {}),
    });
  }
  return { sections, sentenceCount, characters, truncated };
}

// ---------- XML (small reader for well-formed JATS) ----------

type Node = { name: string; attrs: Record<string, string>; children: (Node | string)[] };

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const entities = (text: string) => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
  if (code[0] !== '#') return Object.hasOwn(NAMED, code) ? NAMED[code] : whole;
  const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
  return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
});

function parseXml(xml: string): Node {
  const root: Node = { name: '#root', attrs: {}, children: [] };
  const stack = [root];
  const token = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>\[]*(?:\[[\s\S]*?\])?\s*>|<\/([^\s>]+)\s*>|<([^\s\/>!?]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/y;
  for (let at = 0, stray = 0; at < xml.length;) {
    token.lastIndex = at;
    const match = token.exec(xml);
    // A sign that starts no tag is skipped, but only a few times: each one costs a search to the end of the file.
    if (!match) { if (++stray > 20) throw new Upstream('bad_xml'); at += 1; continue; }
    at = token.lastIndex;
    const top = stack[stack.length - 1];
    if (match[6] !== undefined) top.children.push(entities(match[6]));
    else if (match[1] !== undefined) top.children.push(match[1]);
    else if (match[2]) {
      if (top.name !== match[2]) throw new Upstream('bad_xml');
      stack.pop();
    } else if (match[3]) {
      const attrs: Record<string, string> = {};
      for (const pair of match[4].matchAll(/([^\s=]{1,100})\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[pair[1]] = entities(pair[2] ?? pair[3]);
      const node: Node = { name: match[3], attrs, children: [] };
      top.children.push(node);
      if (!match[5]) stack.push(node);
      if (stack.length > 200) throw new Upstream('bad_xml');
    }
  }
  if (stack.length !== 1) throw new Upstream('bad_xml');
  return root;
}

const kids = (node: Node | undefined, name?: string) =>
  (node?.children.filter((child): child is Node => typeof child !== 'string' && (!name || child.name === name)) ?? []);
const kid = (node: Node | undefined, name: string) => kids(node, name)[0];
function find(node: Node | undefined, name: string): Node | undefined {
  for (const child of kids(node)) {
    if (child.name === name) return child;
    const inner = find(child, name);
    if (inner) return inner;
  }
  return undefined;
}
function all(node: Node | undefined, name: string, out: Node[] = []): Node[] {
  for (const child of kids(node)) { if (child.name === name) out.push(child); else all(child, name, out); }
  return out;
}

const SUPERSCRIPT: Record<string, string> = {
  '0': '\u2070', '1': '\u00b9', '2': '\u00b2', '3': '\u00b3', '4': '\u2074', '5': '\u2075', '6': '\u2076', '7': '\u2077',
  '8': '\u2078', '9': '\u2079', '+': '\u207a', '-': '\u207b', '\u2212': '\u207b', '\u2013': '\u207b', 'n': '\u207f',
};
const BLOCKS = new Set(['p', 'title', 'list', 'list-item', 'break', 'disp-formula', 'td', 'th', 'tr', 'def-item', 'label']);
const SKIP = new Set(['tex-math', 'object-id', 'graphic', 'media', 'supplementary-material', 'fn', 'table-wrap', 'fig', 'fig-group', 'table-wrap-group', 'ref-list', 'alt-text', 'permissions', 'attrib', 'boxed-text']);

/** Keeps exponents readable (10⁻³, not 10-3) and drops superscript citation numbers, which look like values. */
function plain(node: Node | string, keepSkipped = false): string {
  if (typeof node === 'string') return node;
  if (SKIP.has(node.name) && !keepSkipped) return '';
  if (node.name === 'sup') {
    if (find(node, 'xref')?.attrs['ref-type'] === 'bibr') return '\uE000';
    return raise(node.children.map((child) => plain(child)).join(''));
  }
  if (node.name === 'xref' && node.attrs['ref-type'] === 'bibr' && kids(node).some((child) => child.name === 'sup')) return '\uE000';
  if (/^(?:mml:)?(?:msup|mfrac)$/.test(node.name)) { // 10\u2075 and 1/2, not 105 and 12
    const [a = '', b = ''] = kids(node).map((child) => plain(child).trim()), wrap = (x: string) => (/^[\p{L}\d.]*$/u.test(x) ? x : '(' + x + ')');
    return node.name.endsWith('msup') ? a + raise(b) : wrap(a) + '/' + wrap(b);
  }
  const text = node.children.map((child) => plain(child)).join('');
  if (node.name === 'inline-formula' && !text.trim()) return ' [formula] '; // only a picture or TeX: say that something stood here
  return BLOCKS.has(node.name) ? ' ' + text + ' ' : text;
}

function tableRows(wrap: Node): string[][] {
  return all(wrap, 'tr').map((row) => kids(row).filter((cell) => cell.name === 'td' || cell.name === 'th').map((cell) => squash(plain(cell))))
    .filter((row) => row.some(Boolean));
}

function floatBlock(node: Node, heading: string, type: Section['type']): Block | null {
  const label = squash(plain(kid(node, 'label') ?? ''));
  const caption = kid(node, 'caption');
  const paragraphs = kids(caption).map((child) => squash(plain(child))).filter(Boolean);
  const name = [heading, label].filter(Boolean).join(' > ');
  if (node.name === 'fig') return paragraphs.length ? { heading: name, type, kind: 'figure', paragraphs } : null;
  const foot = kid(node, 'table-wrap-foot');
  if (foot) paragraphs.push(...all(foot, 'p').map((child) => squash(plain(child))).filter(Boolean));
  const rows = tableRows(node);
  return rows.length || paragraphs.length ? { heading: name, type, kind: 'table', paragraphs, rows } : null;
}

function walk(node: Node, path: string[], type: Section['type'], blocks: Block[]): void {
  const title = squash(plain(kid(node, 'title') ?? ''));
  const here = title ? [...path, title] : path;
  const heading = here.join(' > ');
  const own = title || node.attrs['sec-type'] ? sectionType(title, node.attrs['sec-type']) : type;
  // A part of the introduction, methods or discussion stays there: "Comparison of methods" in a discussion is about other studies.
  const stays = type === 'abstract' || type === 'intro' || (type === 'discussion' && own !== 'conclusion') || (type === 'methods' && !/^[\d.\s]*(?:results?|discussion)\b/i.test(title)) || (type === 'results' && (own === 'abstract' || own === 'intro'));
  const kindOf = own === 'other' || stays ? type : own;
  const prose: Block = { heading, type: kindOf, kind: 'prose', paragraphs: [] };
  blocks.push(prose);
  const floats: Block[] = [];
  for (const child of kids(node)) {
    if (child.name === 'title' || child.name === 'label' || child.name === 'ref-list') continue;
    if (child.name === 'sec' || child.name === 'boxed-text') { walk(child, here, kindOf, blocks); continue; }
    const boxes = all(child, 'boxed-text'), inBox = boxes.flatMap((box) => [...all(box, 'table-wrap'), ...all(box, 'fig')]);
    for (const box of boxes) walk(box, here, kindOf, blocks); // a box inside a paragraph keeps its own headings
    const wraps = child.name === 'fig' || child.name === 'table-wrap' ? [child] : [...all(child, 'table-wrap'), ...all(child, 'fig')].filter((wrap) => !inBox.includes(wrap));
    for (const wrap of wraps) { const block = floatBlock(wrap, heading, kindOf); if (block) floats.push(block); }
    if (child.name === 'fig' || child.name === 'table-wrap' || child.name === 'fig-group' || child.name === 'table-wrap-group') continue;
    const text = squash(plain(child));
    if (text) prose.paragraphs.push(text);
  }
  blocks.push(...floats);
}

function fromJats(xml: string): { blocks: Block[]; doi: string | null; title: string | null; hasBody: boolean } {
  const article = find(parseXml(xml), 'article');
  const meta = find(article, 'article-meta');
  const blocks: Block[] = [];
  for (const abstract of kids(meta, 'abstract')) {
    if (abstract.attrs['abstract-type'] === 'graphical') continue;
    walk(abstract, kid(abstract, 'title') ? [] : ['Abstract'], 'abstract', blocks);
  }
  const body = kid(article, 'body');
  const before = blocks.length;
  if (body) walk(body, [], 'other', blocks);
  const hasBody = blocks.slice(before).some((block) => block.kind === 'prose' && block.paragraphs.length > 0);
  for (const node of kids(kid(article, 'floats-group'))) {
    if (node.name !== 'fig' && node.name !== 'table-wrap') continue;
    const block = floatBlock(node, '', 'other');
    if (block) blocks.push(block);
  }
  const doi = kids(meta, 'article-id').find((id) => id.attrs['pub-id-type'] === 'doi');
  return {
    blocks, hasBody,
    doi: doi ? squash(plain(doi)).toLowerCase() : null,
    title: squash(plain(find(kid(meta, 'title-group'), 'article-title') ?? '')) || null,
  };
}

// ---------- sources ----------

const BUCKET = 'https://pmc-oa-opendata.s3.amazonaws.com/';

async function fromOpenData(pmcid: string, doi: string | null, meta: Meta, signal: AbortSignal) {
  const listing = await get(BUCKET + '?list-type=2&delimiter=/&prefix=' + pmcid + '.', 5_000, signal);
  if (listing.status !== 200) throw new Upstream('http_' + listing.status);
  const versions = [...listing.text.matchAll(/<Prefix>(PMC\d+)\.(\d{1,3})\/<\/Prefix>/g)]
    .filter((match) => match[1] === pmcid).map((match) => Number(match[2])).sort((a, b) => b - a).slice(0, 4);
  if (!versions.length) throw new Upstream('not_in_open_data');
  const records = await Promise.all(versions.map(async (version) => {
    const key = pmcid + '.' + version;
    return { key, info: json(await get(BUCKET + key + '/' + key + '.json', 5_000, signal)) };
  }));
  // Prefer the published version over an author manuscript, then the newest.
  const chosen = records.find((record) => record.info.is_manuscript !== true) ?? records[0];
  const file = await get(BUCKET + chosen.key + '/' + chosen.key + '.xml', 10_000, signal);
  if (file.status !== 200) throw new Upstream('http_' + file.status);
  const paper = fromJats(file.text);
  const found = paper.doi ?? (typeof chosen.info.doi === 'string' ? chosen.info.doi.toLowerCase() : null);
  if (doi && found && found !== doi) throw new Upstream('different_paper');
  if (!paper.blocks.length) throw new Upstream('no_body_text');
  meta.doi ??= found;
  meta.title = paper.title ?? meta.title;
  meta.license = typeof chosen.info.license_code === 'string' ? chosen.info.license_code : meta.license;
  meta.isManuscript = chosen.info.is_manuscript === true;
  meta.isRetracted = meta.isRetracted === true || chosen.info.is_retracted === true; // Europe PMC often knows it first
  if (chosen.info.pmid) meta.pmid ??= String(chosen.info.pmid);
  return { blocks: paper.blocks, full: paper.hasBody, name: 'PubMed Central open data', url: BUCKET + chosen.key + '/' + chosen.key + '.xml' };
}

const BIOC_TYPES: Record<string, Section['type']> = {
  ABSTRACT: 'abstract', INTRO: 'intro', METHODS: 'methods', RESULTS: 'results', DISCUSS: 'discussion', CONCL: 'conclusion',
  CASE: 'results', TABLE: 'other', FIG: 'other',
};

async function fromBioC(pmcid: string, doi: string | null, meta: Meta, signal: AbortSignal) {
  const url = 'https://www.ncbi.nlm.nih.gov/research/bionlp/RESTful/pmcoa.cgi/BioC_json/' + pmcid + '/unicode';
  const parsed = json(await get(url, 8_000, signal));
  const passages = (Array.isArray(parsed) ? parsed[0] : parsed)?.documents?.[0]?.passages;
  if (!Array.isArray(passages) || !passages.length) throw new Upstream('no_body_text');
  const front = passages[0].infons ?? {};
  const found = typeof front['article-id_doi'] === 'string' ? front['article-id_doi'].toLowerCase() : null;
  if (doi && found && found !== doi) throw new Upstream('different_paper');
  const blocks: Block[] = [];
  let heading = '';
  let body = false;
  for (const passage of passages) {
    const infons = passage.infons ?? {};
    const group = String(infons.section_type ?? '');
    const kind = String(infons.type ?? '');
    const text = typeof passage.text === 'string' ? passage.text : '';
    if (group === 'TITLE') { meta.title ??= squash(text); continue; }
    if (!Object.hasOwn(BIOC_TYPES, group)) continue;
    if (kind.includes('title') && !kind.includes('caption')) { heading = squash(text); continue; }
    if (kind === 'table') {
      let rows: string[][] = [];
      try { rows = tableRows(parseXml(String(infons.xml ?? ''))); } catch { /* the caption still helps */ }
      if (rows.length) blocks.push({ heading: String(infons.id ?? 'Table'), type: 'other', kind: 'table', paragraphs: [], rows });
      continue;
    }
    if (group !== 'ABSTRACT' && group !== 'FIG' && group !== 'TABLE') body = true;
    const last = blocks[blocks.length - 1];
    const type = BIOC_TYPES[group];
    const shown = group === 'FIG' || group === 'TABLE' ? String(infons.id ?? group) : heading || group;
    if (last && last.heading === shown && last.type === type && last.kind !== 'table') last.paragraphs.push(text);
    else blocks.push({ heading: shown, type, kind: group === 'FIG' ? 'figure' : group === 'TABLE' ? 'table' : 'prose', paragraphs: [text] });
  }
  if (!body) throw new Upstream('no_body_text');
  meta.doi ??= found;
  const license = (Array.isArray(parsed) ? parsed[0] : parsed).documents[0].infons?.license;
  if (typeof license === 'string') meta.license ??= license;
  return { blocks, full: true, name: 'NCBI BioC', url };
}

async function lookUp(id: { doi: string } | { pmcid: string }, meta: Meta, signal: AbortSignal): Promise<Block[] | null> {
  const query = 'doi' in id ? 'DOI:"' + id.doi + '"' : 'PMCID:' + id.pmcid;
  const url = 'https://www.ebi.ac.uk/europepmc/webservices/rest/search?' + new URLSearchParams({ query, format: 'json', resultType: 'core', pageSize: '5' });
  const results = json(await get(url, 6_000, signal))?.resultList?.result;
  if (!Array.isArray(results)) throw new Upstream('unexpected_shape');
  const match = results.find((item: any) => 'doi' in id ? String(item?.doi ?? '').toLowerCase() === id.doi : item?.pmcid === id.pmcid);
  if (!match) throw new Upstream('not_found');
  meta.doi ??= match.doi ? String(match.doi).toLowerCase() : null;
  meta.pmcid ??= /^PMC\d+$/.test(match.pmcid ?? '') ? match.pmcid : null;
  meta.pmid ??= match.pmid ? String(match.pmid) : null;
  meta.title ??= match.title ? squash(entities(untag(String(match.title)))) : null;
  meta.year ??= Number(match.pubYear) || null;
  meta.authors ??= match.authorString?.replace(/\.$/, '') ?? null;
  meta.journal ??= match.journalInfo?.journal?.title ?? match.bookOrReportDetails?.publisher ?? null;
  meta.license ??= match.license ?? null;
  if (/"retracted publication"/i.test(JSON.stringify(match.pubTypeList ?? ''))) meta.isRetracted = true;
  if (typeof match.abstractText !== 'string') return null;
  const blocks: Block[] = [];
  for (const part of match.abstractText.split(/(?=<h4>)/)) {
    const head = /^<h4>(.*?)<\/h4>/.exec(part)?.[1];
    const text = squash(entities(untag(part.replace(/^<h4>.*?<\/h4>/, ''))));
    if (text) blocks.push({ heading: head ? 'Abstract > ' + squash(head) : 'Abstract', type: 'abstract', kind: 'prose', paragraphs: [text] });
  }
  return blocks.length ? blocks : null;
}

async function convertId(doi: string, meta: Meta, signal: AbortSignal): Promise<void> {
  const url = 'https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/?' + new URLSearchParams({ ids: doi, format: 'json', tool: 'caveat-atlas' });
  const record = json(await get(url, 4_000, signal))?.records?.[0];
  if (!/^PMC\d+$/.test(record?.pmcid ?? '')) throw new Upstream('not_found');
  meta.pmcid = record.pmcid;
}

async function fromOpenAlex(doi: string, meta: Meta, signal: AbortSignal, also: { arxiv: string | null; journal: boolean }): Promise<Block[] | null> {
  const preprint = arxivId(doi), wanted = preprint ? '10.48550/arxiv.' + preprint : doi; // without a version such as v2
  const url = 'https://api.openalex.org/works/doi:' + encodeURIComponent(wanted)
    + '?select=doi,title,publication_year,is_retracted,abstract_inverted_index,open_access,primary_location,locations,authorships';
  const result = await get(url, 5_000, signal);
  if (result.status === 404) throw new Upstream('not_found');
  const work = json(result);
  if (String(work?.doi ?? '').toLowerCase() !== 'https://doi.org/' + wanted) {
    // OpenAlex keeps one record for a preprint and its journal version. The record must list this same arXiv number.
    if (!preprint || !Array.isArray(work?.locations) || !work.locations.some((place: any) => arxivId(place?.landing_page_url) === preprint)) throw new Upstream('different_paper');
    also.journal = true;
  }
  meta.title ??= work.title ? squash(entities(untag(String(work.title)))) : null;
  meta.year ??= Number(work.publication_year) || null;
  meta.journal ??= work.primary_location?.source?.display_name ?? null;
  meta.authors ??= work.authorships?.map((a: any) => a.author?.display_name).filter(Boolean).slice(0, 12).join(', ') || null;
  meta.isRetracted ??= typeof work.is_retracted === 'boolean' ? work.is_retracted : null;
  const link = work.open_access?.oa_url;
  if (typeof link === 'string' && /^https?:\/\//.test(link)) meta.openAccessUrl = link;
  // Only a copy that OpenAlex lists under this same work counts. A similar title is not enough.
  if (Array.isArray(work.locations)) for (const place of work.locations) also.arxiv ??= arxivId(place?.landing_page_url);
  const index = work.abstract_inverted_index;
  if (!index || typeof index !== 'object') return null;
  const words: string[] = [];
  for (const [word, places] of Object.entries(index)) {
    if (Array.isArray(places)) for (const place of places) if (Number.isInteger(place) && place >= 0 && place < 20_000) words[place] = word;
  }
  const text = squash(words.filter(Boolean).join(' '));
  return text ? [{ heading: 'Abstract', type: 'abstract', kind: 'prose', paragraphs: [text] }] : null;
}

/** The DOI alone gives the address of the XML: 10.5194/gmd-10-4477-2017. */
async function fromCopernicus(doi: string, meta: Meta, signal: AbortSignal) {
  const [, journal, volume, page, year] = /^10\.5194\/([a-z]+)-(\d{1,4})-(\d{1,6})-(\d{4})$/.exec(doi) ?? [];
  if (!COPERNICUS.has(journal)) throw new Upstream('not_found');
  const url = 'https://' + journal + '.copernicus.org/articles/' + volume + '/' + page + '/' + year + '/' + [journal, volume, page, year].join('-') + '.xml';
  const file = await get(url, 11_000, signal);
  if (file.status === 404) throw new Upstream('not_found');
  if (file.status !== 200) throw new Upstream('http_' + file.status);
  const licence = /<license\b[\s\S]{0,2000}?creativecommons\.org\/licenses\/(by(?:-(?:nc|sa|nd)){0,2})\/(\d\.\d)/i.exec(file.text.slice(0, 200_000));
  if (!licence || !/<article[\s>]/.test(file.text)) throw new Upstream('no_body_text');
  // A short formula becomes readable text (10\u2075, not 105). A formula on its own line ends the paragraph, so no sentence runs across it.
  const text = file.text.replace(/<inline-formula\b[^>]*>[\s\S]*?<\/inline-formula>/g, (whole) => formula(whole).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') || whole);
  let paper;
  try { paper = fromJats(text.replace(/<disp-formula\b[^>]*>[\s\S]*?<\/disp-formula>/g, '</p><p>')); } catch { paper = fromJats(text); }
  if (paper.doi !== doi) throw new Upstream('different_paper');
  if (!paper.hasBody) throw new Upstream('no_body_text');
  const start = paper.blocks.findIndex((block) => block.type !== 'abstract');
  // "Summary and conclusions" at the end is not the abstract.
  paper.blocks.forEach((block, i) => { if (i > start && block.type === 'abstract') block.type = 'conclusion'; });
  meta.title ??= paper.title;
  meta.license = 'CC ' + licence[1].toUpperCase() + ' ' + licence[2];
  return { blocks: paper.blocks, full: true, name: 'Copernicus Publications', url };
}

// arxiv.org/robots.txt allows /html and asks for 15 seconds between requests. One paper is one request.
const ARXIV_GAP_MS = 15_000;
const ARXIV_WAIT_MS = 8_000;
const ARXIV_REST_MS = 600_000;
const arxivGate = { next: 0 };

async function fromArxiv(id: string, meta: Meta, own: boolean, signal: AbortSignal) {
  const now = Date.now(), turn = Math.max(now, arxivGate.next);
  if (turn - now > ARXIV_WAIT_MS) throw new Upstream('arxiv_busy');
  arxivGate.next = turn + ARXIV_GAP_MS;
  if (turn > now) await new Promise((done) => setTimeout(done, turn - now));
  const url = 'https://arxiv.org/html/' + id;
  const result = await get(url, 11_000, signal);
  // arXiv says which it is: withdrawn by its authors, no such paper, or a paper without an HTML version.
  if (result.status === 404) throw new Upstream(/\bhas been withdrawn\b/.test(result.text) ? 'withdrawn' : /\bNo (?:document|article) for\b/.test(result.text) ? 'not_found' : 'no_body_text');
  if (result.status !== 200) { // refused or overloaded: leave arXiv alone for ten minutes
    arxivGate.next = Date.now() + ARXIV_REST_MS;
    throw new Upstream('http_' + result.status);
  }
  let page;
  try { page = /^text\/html\b/i.test(result.type) ? readArxiv(result.text, id) : null; } catch { throw new Upstream('no_body_text'); }
  if (!page) throw new Upstream('different_paper');
  if (!own && page.title && meta.title && !alike(page.title, meta.title)) throw new Upstream('different_paper');
  meta.title ??= page.title;
  meta.year ??= page.year;
  const long = page.body.reduce((sum, block) => sum + block.paragraphs.join(' ').length, 0) > 1_500;
  if (page.open && long) meta.license = page.licence; // the licence of the text that is shown
  return { url, version: page.version, licence: page.licence, open: page.open, abstract: page.abstract, blocks: page.open && long ? [...page.abstract, ...page.body] : null };
}

/** Titles change a little between arXiv and a journal. Two papers that share few words are not the same paper. */
function alike(a: string, b: string): boolean {
  const words = (text: string) => new Set(text.toLowerCase().normalize('NFKD').match(/\p{L}{3,}/gu) ?? []);
  const [small, large] = [words(a), words(b)].sort((x, y) => x.size - y.size);
  return !small.size || [...small].filter((word) => large.has(word)).length / small.size >= 0.6;
}

// ---------- handler ----------

const MISSES = new Set(['not_found', 'not_in_open_data', 'no_body_text', 'different_paper', 'too_large', 'withdrawn']);

function fail(status: number, code: string, message: string, retryable: boolean, attempts: Attempt[] = []) {
  return Response.json({ ok: false, code, message, retryable, attempts }, {
    status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(retryable ? { 'Retry-After': '5' } : {}) },
  });
}

export async function GET(request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  // One allowed parameter: an extra one would bypass the CDN cache and spend the free allowance.
  if ([...query.keys()].join() !== 'id') return fail(400, 'bad_input', 'Send exactly one parameter named id.', false);
  const id = readId(query.get('id') ?? '');
  if (!id) return fail(400, 'bad_input', 'Enter a DOI such as 10.1371/journal.pone.0115069 or a PMC number such as PMC4272305.', false);

  const overall = AbortSignal.timeout(TOTAL_MS);
  const attempts: Attempt[] = [];
  const doi = 'doi' in id ? id.doi : null;
  const meta: Meta = {
    doi, pmcid: 'pmcid' in id ? id.pmcid : null, pmid: null, title: null, year: null, journal: null, authors: null,
    license: null, isManuscript: null, isRetracted: null, openAccessUrl: null,
  };
  let later = false; // only a source that may lead to full text failed, so the answer is kept for ten minutes
  let broken = false; // a source failed for a reason that may pass, so the answer must not be cached
  async function step<T>(name: string, work: () => Promise<T>): Promise<T | undefined> {
    const began = Date.now();
    try {
      const value = await work();
      attempts.push({ step: name, outcome: 'ok', ms: Date.now() - began });
      return value;
    } catch (error) {
      const outcome = reason(error);
      if (!MISSES.has(outcome)) broken = true;
      attempts.push({ step: name, outcome, ms: Date.now() - began });
      return undefined;
    }
  }

  const also: { arxiv: string | null; journal: boolean } = { arxiv: arxivId(doi), journal: false };
  const europe = step('europe_pmc_record', () => lookUp(id, meta, overall));
  let abstract: Block[] | null | undefined;
  let abstractSource = { name: 'Europe PMC abstract', url: 'https://europepmc.org/' };
  if (doi) {
    abstract = await europe;
    // Europe PMC lists every PMC paper, so NCBI (which rate-limits shared addresses) is asked only if Europe PMC failed.
    if (broken) await step('ncbi_id_converter', () => convertId(doi, meta, overall));
  }

  let text: { blocks: Block[]; full: boolean; name: string; url: string } | undefined;
  const pmcid = meta.pmcid;
  if (pmcid) {
    text = await step('pmc_open_data', () => fromOpenData(pmcid, doi, meta, overall));
    // BioC serves the same collection, so a clear "not there" is final. Ask it only when the first source failed.
    const outcome = attempts.find((attempt) => attempt.step === 'pmc_open_data')?.outcome ?? '';
    if (!text && !MISSES.has(outcome)) text = await step('ncbi_bioc', () => fromBioC(pmcid, doi, meta, overall));
  }
  if (!doi) abstract = await europe;
  if (text && !text.full) { // for example a conference abstract
    if (!abstract) { abstract = text.blocks; abstractSource = { name: text.name, url: text.url }; }
    text = undefined;
  }
  if (text) broken = false; // the best source answered, whatever failed on the way

  if (!text && !abstract && meta.doi) {
    const wanted = meta.doi;
    abstract = await step('openalex', () => fromOpenAlex(wanted, meta, overall, also));
    if (abstract) abstractSource = { name: 'OpenAlex abstract', url: 'https://openalex.org/' };
  } else if (!text && meta.doi) {
    const wanted = meta.doi; // still useful for an open-access link and the retraction flag
    const wasBroken = broken;
    await step('openalex', () => fromOpenAlex(wanted, meta, overall, also));
    later = !MISSES.has(attempts[attempts.length - 1].outcome) && attempts[attempts.length - 1].outcome !== 'ok';
    broken = wasBroken;
  }

  let arxiv: Arxiv | undefined;
  const printed = meta.doi;
  if (!text && printed?.startsWith('10.5194/')) {
    const wasBroken = broken;
    text = await step('copernicus_xml', () => fromCopernicus(printed, meta, overall));
    broken = wasBroken && !text;
    later ||= !text && !MISSES.has(attempts[attempts.length - 1].outcome);
  }
  const preprint = also.arxiv;
  if (!text && preprint) {
    const wasBroken = broken, own = arxivId(meta.doi) === preprint;
    const page = await step('arxiv_html', () => fromArxiv(preprint, meta, own, overall));
    const outcome = attempts[attempts.length - 1].outcome;
    broken = wasBroken;
    later ||= !page && !MISSES.has(outcome);
    if (page?.blocks) {
      text = { blocks: page.blocks, full: true, name: 'arXiv version (' + page.version + ')', url: page.url };
      broken = false;
    } else if (page?.abstract.length && !abstract) { // arXiv gives away titles and abstracts under CC0
      abstract = page.abstract;
      abstractSource = { name: 'arXiv abstract', url: 'https://arxiv.org/abs/' + preprint };
    }
    if (outcome === 'withdrawn' && own) meta.isRetracted ||= null; // "no retraction notice" would be wrong here
    if (outcome !== 'different_paper' && outcome !== 'not_found') arxiv = {
      id: preprint, url: 'https://arxiv.org/abs/' + preprint, licence: page?.licence ?? null, read: Boolean(page?.blocks),
      note: page?.blocks ? 'We read the arXiv version of this paper (' + page.version + ').' + (own && !also.journal ? '' : ' The journal version may differ.')
        : outcome === 'withdrawn' ? 'The authors withdrew this paper from arXiv. Read the reason there before you rely on it.'
        : page && !page.open ? 'The full paper is open on arXiv, but its licence does not let us copy the text here. Paste its text for a full check.'
        : later ? 'The full paper is open on arXiv, but we could not read it just now. Try again in a few minutes, or paste its text.'
        : 'The full paper is open on arXiv, but we cannot read its text from here. Paste its text for a full check.',
    };
  }

  const known = Boolean(text || abstract || meta.title);
  if (!known) {
    return broken || later // arXiv or OpenAlex did not answer, so "no such paper" is not known
      ? fail(503, 'sources_unavailable', 'The paper databases did not answer. Try again, or paste the text.', true, attempts)
      : fail(404, 'not_found', arxiv ? arxiv.note : 'No paper with this ID was found in PubMed Central, Europe PMC, OpenAlex or arXiv. Check the ID, or paste the text.', false, attempts);
  }

  const coverage: Coverage = text ? 'full_text' : abstract ? 'abstract_only' : 'metadata_only';
  const built = build(text?.blocks ?? abstract ?? []);
  const message = coverage === 'full_text'
    ? (built.truncated ? 'Full text, cut at the size limit.' : 'Full text.')
    : (coverage === 'abstract_only' ? 'Only the abstract could be read. ' : 'Only the title could be read. ')
      + (broken || (later && !arxiv) ? 'A source did not answer, so full text may still exist. Try again, or paste the text.'
        : arxiv ? arxiv.note : 'No open full text is available to this tool. Paste the methods and results for a full check.');
  return Response.json({
    ok: true, coverage, message, retryable: (broken || later) && !text,
    paper: { ...meta, doiUrl: meta.doi ? 'https://doi.org/' + encodeURI(meta.doi) : null, pmcUrl: meta.pmcid ? 'https://pmc.ncbi.nlm.nih.gov/articles/' + meta.pmcid + '/' : null, ...(arxiv ? { arxiv } : {}) },
    source: text ? { name: text.name, url: text.url } : abstract ? abstractSource : null,
    counts: { sections: built.sections.length, sentences: built.sentenceCount, characters: built.characters },
    truncated: built.truncated, sections: built.sections, attempts,
  }, {
    headers: {
      'Cache-Control': broken && !text ? 'no-store' : later && !text ? 'public, max-age=60, s-maxage=600' : 'public, max-age=300, s-maxage=86400, stale-while-revalidate=604800, stale-if-error=604800',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
