'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Engine } from './engine';
import { EXAMPLES, type Example } from './examples';
import { caveat } from './caveat';
import { loadPaper } from './load';
import { isPasted } from './pasted';
import { headline, verify } from './verify';
import { LABELS, STATUS, type ConditionKey, type Paper, type Progress, type Result, type Row } from './types';

type Phase = 'idle' | 'paper' | 'models' | 'check' | 'done' | 'error';
type Origin = 'saved' | 'live';

const first = EXAMPLES[0];

export function Check() {
  const [claim, setClaim] = useState(first.claim);
  const [source, setSource] = useState(first.paperId);
  const [editing, setEditing] = useState(false);
  const [paper, setPaper] = useState<Paper | null>(first.paper);
  const [result, setResult] = useState<Result | null>(first.result);
  const [origin, setOrigin] = useState<Origin>('saved');
  const [phase, setPhase] = useState<Phase>('done');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('');
  const [active, setActive] = useState<ConditionKey | null>(() => lead(first.result.rows));
  const [took, setTook] = useState<{ paper: number; total: number } | null>(null);
  const engine = useRef<Engine | null>(null);
  const run = useRef(0);
  const field = useRef<HTMLTextAreaElement>(null);

  // Load the models while the visitor reads the first result, so the first live run starts warm.
  useEffect(() => {
    const e = (engine.current = new Engine());
    let on = true;
    e.warm(p => on && setProgress(p)).then(() => on && setReady(true), () => on && setProgress(null));
    return () => { on = false; e.stop(); };
  }, []);

  const busy = phase === 'paper' || phase === 'models' || phase === 'check';

  const start = useCallback(async (nextClaim = claim, nextSource = source) => {
    const text = nextClaim.trim(), id = nextSource.trim();
    if (text.length < 12) { setMessage('Write one full claim, at least 12 characters.'); setPhase('error'); setEditing(true); return; }
    if (!id) { setMessage('Add a DOI, a PMC number or the text of the paper.'); setPhase('error'); return; }
    const mine = ++run.current, t0 = performance.now();
    setEditing(false); setMessage(''); setResult(null); setActive(null); setTook(null); setPhase('paper');
    try {
      const found = await loadPaper(id);
      if (mine !== run.current) return;
      const paperMs = performance.now() - t0;
      setPaper(found); setPhase(ready ? 'check' : 'models');
      const raw = await engine.current!.check(text, found, p => {
        if (mine !== run.current) return;
        setProgress(p); if (p.step !== 'models') { setReady(true); setPhase('check'); }
      });
      if (mine !== run.current) return;
      const checked = verify(raw, text, found);
      setResult(checked); setOrigin('live'); setReady(true); setPhase('done'); setProgress(null);
      setActive(lead(checked.rows)); setTook({ paper: paperMs, total: performance.now() - t0 });
    } catch (error) {
      if (mine !== run.current || (error as Error).name === 'AbortError') return;
      setMessage((error as Error).message || 'The check did not finish. Try again.'); setPhase('error');
    }
  }, [claim, source, ready]);

  // A shared link carries the claim and the paper after '#', which browsers do not send to the server.
  useEffect(() => {
    const shared = new URLSearchParams(location.hash.slice(1)), c = shared.get('claim'), p = shared.get('paper');
    if (!c || !p) return;
    setClaim(c.slice(0, 300)); setSource(p.slice(0, 200));
    void start(c.slice(0, 300), p.slice(0, 200));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stop = () => { run.current++; engine.current?.stop(); setReady(false); setPhase('idle'); setProgress(null); };

  const open = (example: Example) => {
    run.current++;
    setClaim(example.claim); setSource(example.paperId); setPaper(example.paper); setResult(example.result);
    setOrigin('saved'); setPhase('done'); setMessage(''); setEditing(false); setTook(null); setActive(lead(example.result.rows));
  };

  const edit = () => { setEditing(true); requestAnimationFrame(() => { const f = field.current; f?.focus(); f?.setSelectionRange(f.value.length, f.value.length); }); };
  const rows = result?.rows ?? [];
  const note = result && paper ? caveat(rows, paper) : '';
  const current = rows.find(r => r.key === active) ?? null;

  return (
    <main className="check" data-phase={phase}>
      <header className="bar">
        <span className="brand">Caveat Atlas</span>
        <nav aria-label="Page">
          <a href="#accuracy">Accuracy</a>
          <a href="#limits">Limits</a>
          <a href="#credits">What is new</a>
        </nav>
      </header>

      <section className="claim" aria-label="Your claim">
        <h1>Does the study match the claim?</h1>
        {editing || !result ? (
          <textarea ref={field} className="words" aria-label="Claim" value={claim} rows={1} maxLength={300} spellCheck={false}
            data-size={size(claim)} disabled={busy}
            onChange={e => { setClaim(e.target.value); setResult(null); if (phase === 'done') setPhase('idle'); }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void start(); } }} />
        ) : (
          <p className="words" data-size={size(claim)}><Marked claim={claim} rows={rows} active={active} onPick={setActive} /></p>
        )}
        <form className="source" onSubmit={e => { e.preventDefault(); void start(); }}>
          <label htmlFor="paper">Paper</label>
          <input id="paper" value={source} onChange={e => setSource(e.target.value)} disabled={busy} autoComplete="off" spellCheck={false}
            placeholder="DOI, PMC number or pasted text" />
          {busy ? <button type="button" className="go" onClick={stop}>Stop</button> : <button className="go">{origin === 'saved' && result ? 'Run it live' : 'Check conditions'}</button>}
          {!busy && !editing && result && <button type="button" className="quiet" onClick={edit}>Edit claim</button>}
        </form>
        <p className="state" role="status">{status({ phase, progress, ready, message, origin, took, sentences: result?.sentences })}</p>
        <div className="examples" role="group" aria-label="Examples">
          {EXAMPLES.map(x => <button key={x.name} type="button" aria-pressed={claim === x.claim} disabled={busy} onClick={() => open(x)}>{x.name}</button>)}
        </div>
      </section>

      <PaperSheet paper={paper} rows={rows} current={current} loading={phase === 'paper'} />

      <section className="ledger" aria-label="Study conditions">
        <div className="verdict">
          <h2>{result && paper ? headline(rows, paper.coverage) : busy ? 'Reading the paper' : 'Five conditions, one sentence of proof each'}</h2>
          {note && <Copy label="Copy the caveat" text={note} />}
          {result && !isPasted(source) && <Copy label="Copy link" text={() => `${location.origin}/#${new URLSearchParams({ claim, paper: source })}`} />}
        </div>
        <ol>
          {(Object.keys(LABELS) as ConditionKey[]).map(key => {
            const row = rows.find(r => r.key === key);
            return (
              <li key={key}>
                <button type="button" className="cond" data-status={row?.status ?? 'waiting'} aria-pressed={active === key} disabled={!row} onClick={() => setActive(key)}>
                  <span className="name">{LABELS[key].name}</span>
                  <span className="tag">{row ? STATUS[row.status] : busy ? 'Checking' : LABELS[key].ask}</span>
                  {row?.claim && <span className="pair"><i>Claim</i> {row.claim.text}</span>}
                  {row?.paper && <span className="pair"><i>Paper</i> {row.paper.quote}</span>}
                  {row && row.status !== 'same' && <span className="why">{row.why}</span>}
                </button>
              </li>
            );
          })}
        </ol>
      </section>
    </main>
  );
}

function Copy({ label, text }: { label: string; text: string | (() => string) }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => { if (state === 'idle') return; const t = setTimeout(() => setState('idle'), 2200); return () => clearTimeout(t); }, [state]);
  const copy = () => navigator.clipboard.writeText(typeof text === 'string' ? text : text()).then(() => setState('copied'), () => setState('failed'));
  return <button type="button" className="copy" title={typeof text === 'string' ? text : undefined} onClick={copy}><span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy was blocked' : label}</span></button>;
}

function lead(rows: Row[]): ConditionKey | null {
  return (rows.find(r => r.status === 'different') ?? rows.find(r => r.status === 'same') ?? rows[0])?.key ?? null;
}

const size = (claim: string) => (claim.length > 190 ? 's' : claim.length > 110 ? 'm' : 'l');

function status(s: { phase: Phase; progress: Progress | null; ready: boolean; message: string; origin: Origin; took: { paper: number; total: number } | null; sentences?: number }) {
  const sec = (ms: number) => (ms / 1000).toFixed(1) + ' s';
  if (s.phase === 'error') return s.message;
  if (s.phase === 'paper') return 'Fetching the open-access text';
  if (s.phase === 'models') return s.progress ? `Loading the AI models, ${Math.round((100 * s.progress.done) / Math.max(1, s.progress.total))}%` : 'Loading the AI models';
  if (s.phase === 'check') return s.progress?.step === 'compare' ? `Comparing conditions, ${s.progress.done} of ${s.progress.total}` : `Reading ${s.progress?.total ?? ''} sentences`;
  if (s.phase === 'done' && s.origin === 'live' && s.took) return `Checked live on this device: ${s.sentences} sentences in ${sec(s.took.total)}. The claim never left your browser.`;
  if (s.origin === 'saved' && s.phase === 'done') return s.ready ? 'Saved result. The AI models are ready, so you can run it live.' : 'Saved result. The AI models are loading in the background.';
  return 'Press Enter to check. The claim stays in your browser.';
}

function Marked({ claim, rows, active, onPick }: { claim: string; rows: Row[]; active: ConditionKey | null; onPick: (k: ConditionKey) => void }) {
  const parts = useMemo(() => {
    const spans = rows.filter(r => r.claim).sort((a, b) => a.claim!.start - b.claim!.start);
    const out: (string | Row)[] = [];
    let at = 0;
    for (const row of spans) {
      if (row.claim!.start < at) continue;
      out.push(claim.slice(at, row.claim!.start), row);
      at = row.claim!.end;
    }
    return [...out, claim.slice(at)];
  }, [claim, rows]);
  return parts.map((part, i) => typeof part === 'string' ? <span key={i}>{part}</span> : (
    // A span, because a real button cannot wrap across lines with the sentence.
    <span key={i} role="button" tabIndex={0} className="mark" data-status={part.status} aria-pressed={active === part.key}
      aria-label={`${part.claim!.text}: ${STATUS[part.status]}`} onClick={() => onPick(part.key)}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(part.key); } }}>{part.claim!.text}</span>
  ));
}

function PaperSheet({ paper, rows, current, loading }: { paper: Paper | null; rows: Row[]; current: Row | null; loading: boolean }) {
  const sheet = useRef<HTMLElement>(null);
  const bySentence = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const row of rows) if (row.paper) map.set(row.paper.sentenceId, [...(map.get(row.paper.sentenceId) ?? []), row]);
    return map;
  }, [rows]);
  const target = current?.paper?.sentenceId;

  useEffect(() => {
    const box = sheet.current, line = target ? box?.querySelector<HTMLElement>(`[data-id="${CSS.escape(target)}"]`) : null;
    if (!box) return;
    const top = line ? line.offsetTop - box.clientHeight * 0.36 : 0;
    box.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [target, paper]);

  if (loading || !paper) return <article className="paper" aria-busy={loading}><p className="blank">{loading ? 'Opening the paper' : 'The paper text appears here.'}</p></article>;
  return (
    <article className="paper" ref={sheet} tabIndex={0} aria-label={`Paper text: ${paper.title}`}>
      <p className="meta">{[paper.journal, paper.year, paper.coverage === 'full-text' ? 'Full text' : paper.coverage === 'abstract' ? 'Abstract only' : 'Pasted text', paper.licence].filter(Boolean).join(' · ')}</p>
      <h2>{paper.url ? <a href={paper.url} target="_blank" rel="noreferrer">{paper.title}</a> : paper.title}</h2>
      {paper.sections.map((section, i) => (
        <section key={i}>
          {section.title && <h3>{section.title}</h3>}
          <p>{section.sentences.map(s => {
            const hits = bySentence.get(s.id);
            return <span key={s.id} data-id={s.id} className={s.id === target ? 'proof' : hits ? 'cited' : undefined}>{hits ? <Quoted text={s.text} row={hits.find(h => h === current) ?? hits[0]} /> : s.text} </span>;
          })}</p>
        </section>
      ))}
    </article>
  );
}

function Quoted({ text, row }: { text: string; row: Row }) {
  const at = text.indexOf(row.paper!.quote);
  if (at < 0) return text;
  return <>{text.slice(0, at)}<mark data-status={row.status}>{row.paper!.quote}</mark>{text.slice(at + row.paper!.quote.length)}</>;
}
