'use client';

import { useEffect, useRef, useState } from 'react';
import { comparePapers, type Line } from './papers';
import { copyTable, evidence } from './evidence';
import first from './first-comparison.json';
import { KEYS, LABELS, STATUS, type ConditionKey, type Row } from './types';
import { foreign } from './unread';

const SAVED = first as unknown as { claim: string; saved: { date: string }; lines: Line[] };

export function Compare({ claim }: { claim: string }) {
  const [table, setTable] = useState<{ claim: string; lines: Line[]; saved?: string }>({ claim: SAVED.claim, lines: SAVED.lines, saved: SAVED.saved.date });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const run = async () => {
    const mine = (abort.current = new AbortController()), text = claim.trim();
    if (foreign(text)) { setMessage('This check reads English claims only.'); return; }
    setBusy(true); setMessage('Searching Europe PMC, OpenAlex, arXiv, DOAJ and ERIC'); setTable({ claim: text, lines: [] });
    try {
      const t0 = performance.now();
      const lines = await comparePapers(text, lines => { setTable({ claim: text, lines }); setMessage(`Read ${lines.filter(l => l.state === 'done' || l.state === 'failed').length} of ${lines.length} papers`); }, mine.signal);
      const read = lines.filter(l => l.state === 'done');
      setMessage(`Checked ${read.length} papers on this device in ${((performance.now() - t0) / 1000).toFixed(1)} s.`);
    } catch (error) {
      setMessage(mine.signal.aborted ? 'Stopped.' : (error as Error).message);
    } finally { setBusy(false); }
  };

  const named = KEYS.filter(k => table.lines.some(l => l.rows?.some(r => r.key === k && r.claim)));
  const words = (k: ConditionKey) => table.lines.flatMap(l => l.rows ?? []).find(r => r.key === k && r.claim)?.claim?.text;
  const full = table.lines.filter(l => l.rows && named.length && named.every(k => l.rows!.find(r => r.key === k)?.status === 'same'));
  const done = table.lines.length > 0 && table.lines.every(l => l.state === 'done' || l.state === 'failed');
  const copy = async () => {
    const date = table.saved ?? new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    try { await copyTable(evidence(table.claim, table.lines, named, date)); setMessage('Copied. Paste it into a spreadsheet or a document.'); } catch { setMessage('Your browser did not allow the copy.'); }
  };
  return (
    <section className="compare" id="compare" aria-labelledby="compare-title">
      <h2 id="compare-title">Did anyone test the whole claim?</h2>
      <p className="lead">One claim against five open papers. A row with no red and no gaps is a study worth reading first. This is a quick search, not a systematic review.</p>
      <div className="run">
        {busy ? <button key="stop" type="button" className="go" onClick={() => abort.current?.abort()}>Stop</button> : <button key="run" type="button" className="go" onClick={() => void run()} disabled={claim.trim().length < 12}>Find papers for this claim</button>}
        {!busy && done && table.lines.some(l => l.rows) && <button type="button" className="quiet" onClick={() => void copy()}>Copy as a table</button>}
        <p role="status">{message || (table.saved && `Saved output from our engine, run on ${table.saved}.`)} {!busy && 'The search sends your claim to Europe PMC, OpenAlex, arXiv, DOAJ and ERIC. The papers are read on your device.'}</p>
      </div>
      {table.lines.length > 0 && (
        <table>
          <caption>&ldquo;{table.claim}&rdquo;{done && named.length > 1 && <b> {full.length ? `${full.length} of ${table.lines.filter(l => l.rows).length} papers ${full.length === 1 ? 'matches' : 'match'} all ${named.length} conditions we read in the claim.` : `None of these ${table.lines.filter(l => l.rows).length} papers matches every condition.`}</b>}</caption>
          <thead><tr><th scope="col">Paper</th>{named.map(k => <th key={k} scope="col">{LABELS[k].name}<span>{words(k)}</span></th>)}</tr></thead>
          <tbody>
            {table.lines.map(line => (
              <tr key={line.id}>
                <th scope="row">
                  {line.state === 'done' ? <a href={`#${new URLSearchParams({ claim: table.claim, paper: line.id })}`}>{line.title}</a> : line.title}
                  <small>{[line.journal, line.year, line.coverage === 'abstract' && 'abstract only'].filter(Boolean).join(', ')}</small>
                  {line.retracted && <strong>Retracted</strong>}
                </th>
                {line.state === 'done' ? named.map(k => <Cell key={k} name={LABELS[k].name} row={line.rows?.find(r => r.key === k)} />)
                  : <td colSpan={Math.max(1, named.length)} data-status="waiting">{line.state === 'failed' ? line.error : !busy ? 'Not checked' : line.state === 'reading' ? 'Reading' : 'Opening'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Cell({ row, name }: { row?: Row; name: string }) {
  const status = row?.status ?? 'not-stated';
  return <td data-status={status} data-name={name}><b>{STATUS[status]}</b>{row?.paper && <q>{row.paper.quote}</q>}</td>;
}
