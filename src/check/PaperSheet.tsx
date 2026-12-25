'use client';

import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { hold } from '@/atlas/core';
import { mayShow } from './load';
import type { Paper, Row, Section } from './types';

const COVERAGE = { 'full-text': 'Full text', abstract: 'Abstract only', pasted: 'Pasted text' };
const LICENCES: Record<string, string> = { 'CC BY': 'by/4.0', 'CC BY-SA': 'by-sa/4.0', 'CC BY-NC': 'by-nc/4.0', 'CC BY-NC-SA': 'by-nc-sa/4.0', 'CC BY-NC-ND': 'by-nc-nd/4.0', 'CC BY-ND': 'by-nd/4.0' };
const licenceUrl = (name: string) => /^CC0/i.test(name) ? 'https://creativecommons.org/publicdomain/zero/1.0/' : LICENCES[name.toUpperCase().replace(/ \d.*$/, '')] ? `https://creativecommons.org/licenses/${LICENCES[name.toUpperCase().replace(/ \d.*$/, '')]}/` : '';

export type Room = { open(): void };

/** The text of the paper with the proof marked in place. It lies beside the page until the reader asks for it. */
export function PaperSheet({ paper, rows, current, ref }: { paper: Paper | null; rows: Row[]; current: Row | null; ref: Ref<Room> }) {
  const room = useRef<HTMLDialogElement>(null), sheet = useRef<HTMLElement>(null), [open, setOpen] = useState(false);
  const bySentence = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const row of rows) if (row.paper) map.set(row.paper.sentenceId, [...(map.get(row.paper.sentenceId) ?? []), row]);
    return map;
  }, [rows]);
  const target = current?.paper?.sentenceId;
  useImperativeHandle(ref, () => ({ open: () => { if (!room.current || room.current.open) return; hold(true); room.current.showModal(); setOpen(true); } }), []);
  useEffect(() => () => hold(false), []);

  // It opens at the sentence, a third of the way down.
  useEffect(() => {
    const box = sheet.current, line = target ? box?.querySelector<HTMLElement>(`[data-id="${CSS.escape(target)}"]`) : null;
    if (open && box && line) box.scrollTo({ top: line.offsetTop - box.clientHeight * 0.34, behavior: 'instant' });
  }, [open, target, paper]);

  if (!paper) return null;
  const whole = mayShow(paper), used = (s: Section) => ({ ...s, sentences: s.sentences.filter(x => bySentence.has(x.id)) });
  const sections = (whole ? paper.sections : paper.sections.map(used)).filter(s => s.sentences.length);
  return (
    <dialog ref={room} className="paper-room" aria-label="Paper text" onClose={() => { hold(false); setOpen(false); }} onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
    <button type="button" className="quiet" onClick={() => room.current?.close()}>Close the paper text</button>
    <article className="paper" ref={sheet} tabIndex={0} aria-label={`Paper text: ${paper.title}`}>
      <p className="meta">
        <b>{paper.source === 'PDF' ? 'Text of your PDF' : COVERAGE[paper.coverage]}</b>
        {[paper.journal, paper.year].filter(Boolean).map(x => <span key={x}>{x}</span>)}
        {paper.licence && (licenceUrl(paper.licence) ? <a href={licenceUrl(paper.licence)} target="_blank" rel="noreferrer">{paper.licence}</a> : <span>{paper.licence}</span>)}
        {(paper.coverage !== 'pasted' || paper.retracted !== undefined) && !paper.retracted && <span>{paper.retracted === false ? 'No retraction notice found' : 'Retraction status unknown'}</span>}
      </p>
      {paper.retracted && <p className="retracted">This paper has been retracted. Do not rely on it.</p>}
      <h2>{paper.url ? <a href={paper.url} target="_blank" rel="noreferrer">{paper.title}</a> : paper.title}</h2>
      {paper.authors && <p className="authors">{paper.authors.length > 130 ? paper.authors.split(', ').slice(0, 4).join(', ') + ' and others' : paper.authors}. Highlights added by us.</p>}
      {paper.note && <p className="partial">{paper.note.text} <a href={paper.note.url} target="_blank" rel="noreferrer">Open it on arXiv</a>.</p>}
      {!whole && <p className="partial">This paper&rsquo;s licence does not clearly let us show the full text. These are the sentences we used. <a href={paper.url} target="_blank" rel="noreferrer">Read the rest at the source</a>.</p>}
      {sections.map((section, i) => (
        <section key={i} data-kind={section.kind}>
          {section.title && <h3>{section.title.replace(/ > /g, ', ')}</h3>}
          <p>{section.sentences.map(s => {
            const hits = bySentence.get(s.id);
            return <span key={s.id} data-id={s.id} className={s.id === target ? 'proof' : hits ? 'cited' : undefined}>{hits ? <Quoted text={s.text} row={hits.find(h => h === current) ?? hits[0]} /> : s.text} </span>;
          })}</p>
        </section>
      ))}
    </article>
    </dialog>
  );
}

export function Quoted({ text, row }: { text: string; row: Row }) {
  const at = text.indexOf(row.paper!.quote);
  if (at < 0) return text;
  return <>{text.slice(0, at)}<mark data-status={row.status}>{row.paper!.quote}</mark>{text.slice(at + row.paper!.quote.length)}</>;
}
