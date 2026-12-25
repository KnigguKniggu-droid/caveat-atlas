'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { goTo, smooth, still } from '@/atlas/core';
import { comparePapers, type Line } from './papers';
import { copyTable, evidence } from './evidence';
import first from './first-comparison.json';
import { checkLink, session } from './session';
import { KEYS, LABELS, STATUS, type ConditionKey, type Row, type Status } from './types';
import { foreign } from './unread';
import { useWarm } from './warm';
import './compare.css';

const SAVED = first as unknown as { claim: string; saved: { date: string }; lines: Line[] };

/** `said`: how the run ended, kept with its table while the visitor moves between the pages. */
type Table = { claim: string; lines: Line[]; saved?: string; said?: string };

export function Compare() {
  // It opens with the claim from the checker, and with the last table of this visit.
  const [claim, setClaim] = useState(session.open?.claim ?? SAVED.claim);
  const [table, setTable] = useState<Table>((session.table as Table | undefined) ?? { claim: SAVED.claim, lines: SAVED.lines, saved: SAVED.saved.date });
  useEffect(() => { session.table = table; }, [table]);
  useWarm();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState('');
  const [open, setOpen] = useState<string | null>(null); // the paper whose quotes are shown
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const field = useRef<HTMLTextAreaElement | null>(null), result = useRef<HTMLDivElement | null>(null);
  // Browsers without field-sizing keep the box at one line, so grow it by hand.
  useLayoutEffect(() => { const f = field.current; if (!f || CSS.supports('field-sizing', 'content')) return; f.style.height = 'auto'; f.style.height = `${f.scrollHeight + 3}px`; }, [claim]);
  const sheet = useRef<HTMLTableElement | null>(null), shown = table.lines.length > 0;
  useLayoutEffect(() => (shown && sheet.current ? arrive(sheet.current) : undefined), [shown]);

  const short = claim.trim().length < 12;
  const run = async () => {
    const mine = (abort.current = new AbortController()), text = claim.trim(), from = scrollY;
    if (foreign(text)) { setMessage('This check reads English claims only.'); return; }
    setBusy(true); setCopied(''); setOpen(null); setMessage('Searching Europe PMC, OpenAlex, arXiv, DOAJ and ERIC'); setTable({ claim: text, lines: [] });
    try {
      const t0 = performance.now();
      const lines = await comparePapers(text, lines => { setTable({ claim: text, lines }); setMessage(`Read ${lines.filter(l => l.state === 'done' || l.state === 'failed').length} of ${lines.length} papers`); }, mine.signal);
      const said = `Checked ${lines.filter(l => l.state === 'done').length} papers on this device in ${((performance.now() - t0) / 1000).toFixed(1)} s.`;
      setTable({ claim: text, lines, said });
      // The page goes to the answer, but never away from a place the visitor went to. The run ends when the answer is there.
      if (result.current && Math.abs(scrollY - from) < 40) { goTo(result.current); if (smooth()) await new Promise(there => setTimeout(there, 1300)); }
      setMessage(said);
    } catch (error) {
      setMessage(mine.signal.aborted ? 'Stopped.' : (error as Error).message);
    } finally { setBusy(false); }
  };

  const named = KEYS.filter(k => table.lines.some(l => l.rows?.some(r => r.key === k && r.claim)));
  const words = (k: ConditionKey) => table.lines.flatMap(l => l.rows ?? []).find(r => r.key === k && r.claim)?.claim?.text;
  const read = table.lines.filter(l => l.rows), same = (l: Line, k: ConditionKey) => l.rows?.find(r => r.key === k)?.status === 'same';
  const full = read.filter(l => named.length && named.every(k => same(l, k)));
  // No answer and no counts until every paper is read or has failed.
  const done = read.length > 0 && table.lines.every(l => l.state === 'done' || l.state === 'failed');
  const answer = !done || named.length < 2 ? '' : full.length ? `${full.length} of ${read.length} papers ${full.length === 1 ? 'matches' : 'match'} all ${named.length} conditions we read in the claim.`
    : read.length === 1 ? 'The one paper we could read does not match every condition.' : read.length < table.lines.length ? `None of the ${read.length} papers we could read matches every condition.` : `None of these ${read.length} papers matches every condition.`;
  // Without an answer, the second screen says how far the run came.
  const headline = answer || message || table.said || (done ? '' : 'Stopped.');
  const part = table.lines.filter(l => l.state === 'done' || l.state === 'failed').length / (table.lines.length || 1);
  const copy = async () => {
    const date = table.saved ?? new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    try { await copyTable(evidence(table.claim, table.lines, named, date)); setCopied('Copied. Paste it into a spreadsheet or a document.'); } catch { setCopied('Your browser did not allow the copy.'); }
  };
  const turn = (id: string) => setOpen(open === id ? null : id);
  return (
    <section className="compare" id="compare" data-ground="white" aria-labelledby="compare-title">
      <div className="question">
        <h1 id="compare-title">Did anyone test the whole claim?</h1>
        <label className="compare-claim" data-run={!busy ? undefined : table.lines.length ? 'read' : 'search'} style={{ '--part': part } as CSSProperties}><span>Claim</span><textarea ref={field} value={claim} rows={1} maxLength={300} spellCheck={false} disabled={busy} onChange={e => { setClaim(e.target.value); setMessage(''); }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!short) void run(); } }} /></label>
        <div className="run">
          {/* One button for both jobs, so it keeps the keyboard focus. */}
          <button type="button" className="go" data-kind={busy ? 'stop' : undefined} onClick={() => (busy ? abort.current?.abort() : void run())} disabled={!busy && short}>{busy ? 'Stop' : short ? 'Write a claim first' : 'Find papers for this claim'}</button>
          <p role="status">{message && <b>{message}</b>} {!busy && 'The search sends your claim to Europe PMC, OpenAlex, arXiv, DOAJ and ERIC. The papers are read on your device.'}</p>
        </div>
        <details className="more"><summary className="quiet">How to read this</summary><p className="lead">One claim against five open papers. A row with no red and no gaps is a study worth reading first.</p></details>
      </div>
      {shown && (
        <div className="result" ref={result}>
          <p className="about" id="compare-about">&ldquo;{table.claim}&rdquo;</p>
          <h2 className="answer"><span aria-live="polite">{answer}</span>{!answer && headline}</h2>
          <table ref={sheet} aria-labelledby="compare-about" data-counted={done && named.length ? '' : undefined} data-conditions={named.length}>
            <thead><tr><th scope="col">Paper</th>{named.map(k => <th key={k} scope="col" abbr={`${LABELS[k].name}: ${words(k)}`}><b className="part">{LABELS[k].name} </b><span data-long={(words(k)?.length ?? 0) > 22 || undefined}>{words(k)}</span>{done && <small className="count"> {read.filter(l => same(l, k)).length} of {read.length} {STATUS.same}</small>}</th>)}{named.length ? <th scope="col" className="opener"><span className="visually-hidden">Quotes</span></th> : <td className="rest" />}</tr></thead>
            <tbody>
              {table.lines.map(line => (
                <tr key={line.id} data-open={open === line.id || undefined}>
                  <th scope="row">
                    {line.state === 'done' ? <Link href={checkLink(table.claim, line.id)}>{line.title}</Link> : line.title}
                    <small>{[line.journal, line.year, line.coverage === 'abstract' && 'abstract only'].filter(Boolean).join(', ')}</small>
                    {line.retracted && <strong>Retracted</strong>}
                  </th>
                  {line.state !== 'done' ? <td colSpan={named.length + 1} data-status="waiting" data-state={busy ? line.state : undefined}>{line.state === 'failed' ? line.error : !busy ? 'Not checked' : line.state === 'reading' ? 'Reading' : 'Opening'}</td>
                    : !named.length ? <td data-status="not-in-claim">{STATUS['not-in-claim']}</td>
                    : named.map(k => <Cell key={k} name={LABELS[k].name} row={line.rows?.find(r => r.key === k)} />)}
                  {line.state === 'done' && named.length > 0 && <td className="opener"><button type="button" className="quotes quiet" aria-expanded={open === line.id} onClick={() => turn(line.id)}>{open === line.id ? 'Hide quotes' : 'Show quotes'}<span className="visually-hidden">: {line.title}</span></button></td>}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="after">
            {done && <button type="button" className="copy" onClick={() => void copy()}>Copy as a table</button>}
            <p>{table.saved ? `Saved output from our engine, run on ${table.saved}.` : answer && table.said}{(table.saved || answer) && ' This is a quick search, not a systematic review.'}</p>
            <p role="status">{copied}</p>
          </div>
        </div>
      )}
    </section>
  );
}

function Cell({ row, name }: { row?: Row; name: string }) {
  const status = row?.status ?? 'not-stated';
  return <td data-status={status} data-name={name}><b><Sign status={status} />{STATUS[status]}</b>{row?.paper && <q>{row.paper.quote}</q>}</td>;
}

/** The result as bars: two level, two level and crossed, or two broken. */
const BARS: Partial<Record<Status, string>> = { same: 'M0 5h16M0 11h16', different: 'M0 5h16M0 11h16M12 0L4 16', 'not-stated': 'M0 5h6.5M9.5 5h6.5M0 11h6.5M9.5 11h6.5' };
function Sign({ status }: { status: Status }) {
  return BARS[status] ? <svg className="sign" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d={BARS[status]} fill="none" stroke="currentColor" strokeWidth="2.4" /></svg> : null;
}

/** The rows arrive from the top, once, when the table is on the screen. */
function arrive(table: HTMLTableElement) {
  if (still()) return;
  table.dataset.wait = '';
  const near = new IntersectionObserver(([e]) => {
    const above = e.boundingClientRect.top < 0;
    if (!e.isIntersecting && !above) return;
    near.disconnect(); delete table.dataset.wait;
    if (above || still()) return;
    [...table.tBodies[0].rows].forEach((row, i) => { for (const cell of row.cells) {
      const from = cell.tagName === 'TD' ? { clipPath: 'inset(0 0 100% 0)' } : { opacity: 0 }, to = cell.tagName === 'TD' ? { clipPath: 'inset(0)' } : { opacity: 1 };
      cell.animate([from, to], { duration: 400, delay: Math.min(i, 4) * 60, easing: 'cubic-bezier(.2, .7, .2, 1)', fill: 'backwards' });
    } });
  }, { rootMargin: '0px 0px -8% 0px' });
  near.observe(table.tBodies[0]);
  return () => { near.disconnect(); delete table.dataset.wait; };
}
