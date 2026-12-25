import { layout, type Item, type Page } from './pdf-layout';
import { findId } from './pasted';
import type { Paper } from './types';

/** Our own copy of pdf.js. The file name has the version, because /vendor is cached for a year. */
export const PDFJS = '6.5.438';
const BASE = `/vendor/pdfjs-${PDFJS}`;
export const MAX_BYTES = 40_000_000, MAX_PAGES = 80;

type Doc = { numPages: number; getPage(n: number): Promise<{ view: number[]; getTextContent(): Promise<{ items: (Item | { type: string })[] }>; cleanup(): void }> };
type Task = { promise: Promise<Doc>; onPassword: ((again: () => void, reason: number) => void) | null; destroy(): Promise<void> };
type Pdfjs = { getDocument(options: object): Task; GlobalWorkerOptions: { workerSrc: string } };

export type Opened = { paper: Paper; name: string; pages: number; words: number; /** Signs that the PDF draws without saying which. */ signs: number; doi: string | null; front: string; ms: number };

const DAMAGED = 'This PDF is damaged, so we could not read it. Download it again, or paste the text of the paper.';
/** What the person reads when pdf.js gives up. */
export function pdfError(error: unknown): string {
  const name = (error as Error)?.name;
  if (name === 'PasswordException') return 'This PDF has a password. Save a copy without the password, then open that copy.';
  if (name === 'InvalidPDFException' || name === 'FormatError' || name === 'UnknownErrorException' || name === 'MissingPDFException') return DAMAGED;
  return name === 'PdfProblem' ? (error as Error).message : 'This device could not read the PDF. Paste the text of the paper instead.';
}
class PdfProblem extends Error { name = 'PdfProblem'; }

/** The one DOI on the first page. Null when there is none, or more than one. */
export function firstDoi(text: string): string | null {
  // "10.1371/journal. pone.0000001": a DOI cut by the layout goes on until its first digit.
  for (let i = 0; i < 5; i++) text = text.replace(/(\b10\.\d{4,9}\/[^\s\d]*)\s+(?=[a-z\d.])/g, '$1');
  const found = [...text.matchAll(/\b10\.\d{4,9}\/[^\s"<>{}|]+/g)].map(m => m[0].replace(/[.,;:)\]]+$/, '')).filter(d => /\/.*\d/.test(d)), all = [...new Set(found.map(d => d.toLowerCase()))];
  // A supplement or a part of the paper, such as 10.1371/journal.pone.0000001.g001, starts with the DOI of the paper.
  const short = all.filter(d => !all.some(o => o !== d && d.startsWith(o)));
  return short.length === 1 ? findId(found.find(d => d.toLowerCase() === short[0])!) : null;
}

const letters = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** True when the PDF is the paper that the lookup found: its title or DOI is on the first pages, or most of its abstract is in the text. */
export function samePaper(pdf: Pick<Opened, 'paper' | 'front'>, found: Paper): boolean {
  const front = letters(pdf.front), title = letters(found.title);
  if (title.length > 20 && front.includes(title)) return true;
  if (found.doi && firstDoi(pdf.front)?.toLowerCase() === found.doi.toLowerCase()) return true;
  const text = letters(pdf.paper.sections.flatMap(s => s.sentences.map(x => x.text)).join(' ')), abstract = found.sections.filter(s => s.type === 'abstract' || found.coverage === 'abstract').flatMap(s => s.sentences).filter(s => s.text.length > 40);
  return abstract.length > 1 && abstract.filter(s => text.includes(letters(s.text))).length >= abstract.length / 2;
}
/** The text of the PDF with the facts about the paper from the lookup. */
export const withFacts = (pdf: Paper, { title, authors, journal, year, doi, pmcid, licence, url, retracted, id }: Paper): Paper => ({
  ...pdf, id, title, url, retracted, ...(authors && { authors }), ...(journal && { journal }), ...(year && { year }), ...(doi && { doi }), ...(pmcid && { pmcid }), ...(licence && { licence }),
});

let library: Promise<Pdfjs> | null = null;
/** Loads pdf.js from our own site, and only when a person opens a PDF. */
function pdfjs(): Promise<Pdfjs> {
  library ??= (import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${BASE}/pdf.min.mjs`) as Promise<Pdfjs>).then(lib => { lib.GlobalWorkerOptions.workerSrc = `${BASE}/pdf.worker.min.mjs`; return lib; });
  library.catch(() => { library = null; });
  return library;
}

/** Reads a PDF on this device. The file and its text are never sent. */
export async function readPdf(file: File, onPage: (page: number, pages: number) => void = () => {}, signal?: AbortSignal): Promise<Opened> {
  const t0 = performance.now();
  if (file.size > MAX_BYTES) throw new PdfProblem(`This PDF has ${Math.ceil(file.size / 1e6)} MB. We read files up to ${MAX_BYTES / 1e6} MB. Paste the methods and results instead.`);
  const data = new Uint8Array(await file.arrayBuffer());
  if (!new TextDecoder('latin1').decode(data.subarray(0, 1024)).includes('%PDF-')) throw new PdfProblem('This file is not a PDF. Choose the PDF of the paper.');
  const lib = await pdfjs().catch(() => { throw new PdfProblem('The PDF reader did not load. Check your connection and try again.'); });
  signal?.throwIfAborted();
  // Text only: no forms, no fonts in the page, no WebAssembly, and no address from which pdf.js could load more files. Scripts in a PDF need the pdf.js sandbox, which we do not ship.
  const task = lib.getDocument({ data, enableXfa: false, useWasm: false, useWorkerFetch: false, useSystemFonts: false, disableFontFace: true, isOffscreenCanvasSupported: false, isImageDecoderSupported: false, maxImageSize: 1, verbosity: 0 });
  const stop = () => void task.destroy(); signal?.addEventListener('abort', stop, { once: true });
  try {
    const doc = await task.promise, pages: Page[] = [];
    if (doc.numPages > MAX_PAGES) throw new PdfProblem(`This PDF has ${doc.numPages} pages. We read up to ${MAX_PAGES}. Save only the pages of the paper, or paste its methods and results.`);
    for (let i = 1; i <= doc.numPages; i++) {
      signal?.throwIfAborted(); onPage(i, doc.numPages);
      const page = await doc.getPage(i), { items } = await page.getTextContent();
      pages.push({ box: page.view, items: items.filter((x): x is Item => 'str' in x) }); page.cleanup();
    }
    const letterCount = pages.reduce((n, p) => n + p.items.reduce((a, x) => a + x.str.trim().length, 0), 0);
    if (letterCount < 200 || letterCount < doc.numPages * 40) throw new PdfProblem('This PDF is a scan: it holds pictures of the pages and no text. Paste the text of the paper instead.');
    const { sections, front, words, signs } = layout(pages);
    if (words < 60) throw new PdfProblem('We found too little running text in this PDF. Paste the methods and results of the paper instead.');
    const name = file.name.replace(/\.pdf$/i, '');
    return { paper: { id: 'pdf', title: name, url: '', source: 'PDF', coverage: 'pasted', sections }, name: file.name, pages: doc.numPages, words, signs, doi: firstDoi(front.split('\f')[0]) ?? firstDoi(pages[0].items.map(x => x.str).join(' ')), front, ms: performance.now() - t0 };
  } catch (error) {
    signal?.throwIfAborted();
    throw new PdfProblem(pdfError(error));
  } finally { signal?.removeEventListener('abort', stop); void task.destroy(); }
}
