'use client';

import { useEffect, useRef, useState } from 'react';
import { loadPaper } from './load';
import { findId, isPasted } from './pasted';
import { readPdf, samePaper, withFacts, type Opened } from './pdf';
import type { Paper } from './types';
import css from './OpenPdf.module.css';

type Props = {
  /** The paper in view and the text of the Paper box. */
  paper: Paper | null; source: string; busy: boolean;
  /** Gets the text of the PDF, and the DOI for the Paper box when we know it. */
  onOpen: (paper: Paper, source: string) => void;
};
const lookup = (id: string) => loadPaper(id, AbortSignal.timeout(25_000));

/** "Open a PDF": a button, and a drop on the paper pane. The file is read here and never sent. */
export function OpenPdf({ paper, source, busy, onOpen }: Props) {
  const input = useRef<HTMLInputElement>(null), job = useRef<AbortController | null>(null), take = useRef<(file: File) => void>(() => {}), now = useRef(paper);
  const [note, setNote] = useState(''), [failed, setFailed] = useState(false), [reading, setReading] = useState(false), [offer, setOffer] = useState<Opened | null>(null);
  const say = (text: string, wrong = false) => { setNote(text); setFailed(wrong); };

  const open = async (file: File) => {
    job.current?.abort(); const mine = job.current = new AbortController();
    setReading(true); setOffer(null); say('Reading the PDF on this device');
    try {
      const pdf = await readPdf(file, (page, pages) => say(`Reading page ${page} of ${pages} on this device`), mine.signal);
      // The Paper box may already hold this paper. Its facts count only when the PDF is really the same paper.
      const id = isPasted(source) ? null : findId(source), known = !id ? null : paper && paper.source !== 'PDF' && (paper.doi?.toLowerCase() === id.toLowerCase() || paper.id.toLowerCase() === id.toLowerCase()) ? paper : null;
      const same = known !== null && samePaper(pdf, known);
      if (mine.signal.aborted) return;
      const lost = pdf.signs ? ` ${pdf.signs} ${pdf.signs === 1 ? 'sign has' : 'signs have'} no text in this PDF, often a minus. We show \ufffd there, so check those numbers in the PDF.` : '';
      say(`Read ${pdf.name}: ${pdf.pages} ${pdf.pages === 1 ? 'page' : 'pages'}, ${pdf.words.toLocaleString('en')} words. It stays on this device.${lost}`);
      if (!same && pdf.doi) setOffer(pdf);
      onOpen(same ? withFacts(pdf.paper, known) : pdf.paper, same ? id! : '');
    } catch (error) {
      if (!mine.signal.aborted) say((error as Error).message, true);
    } finally { if (job.current === mine) { setReading(false); if (input.current) input.current.value = ''; } }
  };
  now.current = paper;
  take.current = file => { if (!busy && !reading) void open(file); };

  const facts = async (pdf: Opened) => {
    const mine = job.current; setOffer(null); say(`Looking up ${pdf.doi}. Only this DOI is sent.`);
    try {
      const found = await lookup(pdf.doi!);
      if (job.current !== mine || now.current?.source !== 'PDF') return; // another paper is open now
      if (!samePaper({ ...pdf, front: pdf.front.replaceAll(pdf.doi!, '') }, found)) return say(`${pdf.doi} is \u201c${found.title}\u201d. That does not look like this PDF, so we did not use it.`, true);
      say(found.retracted ? 'This paper has been retracted.' : found.retracted === false ? 'Title added. No retraction notice found.' : 'Title added. We could not look up a retraction.');
      onOpen(withFacts(pdf.paper, found), pdf.doi!);
    } catch (error) { say(`The lookup failed: ${(error as Error).message}`, true); }
  };

  useEffect(() => () => job.current?.abort(), []);
  // Another paper in the box: the note about the PDF is out of date.
  const shown = paper?.source === 'PDF'; const was = useRef(shown);
  useEffect(() => { if (was.current && !shown) { setNote(''); setOffer(null); } was.current = shown; }, [shown]);
  // The drop zone is the paper pane. A PDF dropped beside it must not replace the page.
  useEffect(() => {
    const pane = () => document.querySelector<HTMLElement>('.paper'), holds = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files'), inside = (e: DragEvent) => !!pane()?.contains(e.target as Node);
    const over = (e: DragEvent) => { if (!holds(e) || e.defaultPrevented) return; e.preventDefault(); e.dataTransfer!.dropEffect = inside(e) ? 'copy' : 'none'; pane()?.classList.toggle(css.drop, inside(e)); };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) pane()?.classList.remove(css.drop); };
    const drop = (e: DragEvent) => { if (!holds(e) || e.defaultPrevented) return; e.preventDefault(); pane()?.classList.remove(css.drop); const file = e.dataTransfer!.files[0]; if (file && inside(e)) take.current(file); };
    addEventListener('dragover', over); addEventListener('dragleave', leave); addEventListener('drop', drop);
    return () => { removeEventListener('dragover', over); removeEventListener('dragleave', leave); removeEventListener('drop', drop); };
  }, []);

  const only = paper?.coverage === 'abstract' && !note;
  return (
    <div className={css.row}>
      {only && <p>Have the PDF?</p>}
      <button type="button" className={css.open} disabled={busy} aria-disabled={reading} onClick={() => { if (!reading) input.current?.click(); /* it keeps the focus while we read */ }}>{only ? 'Open it here' : 'Open a PDF'}</button>
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden aria-label="PDF of the paper" onChange={e => { const file = e.target.files?.[0]; if (file) void open(file); }} />
      {only && <p>It stays on this device.</p>}
      <p role="status" className={failed ? css.error : undefined}>{note}</p>
      {offer && <button type="button" className={css.open} disabled={busy} onClick={() => void facts(offer)}>Look up {offer.doi} for the title and a retraction</button>}
    </div>
  );
}
