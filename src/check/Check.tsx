'use client';

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CHECKED, NEXT, READY, hasCard, remember, remembered, where, type Where } from './card';
import { engine } from './engine';
import { example, EXAMPLES, FIRST, type Example, type ExampleLink } from './examples';
import { caveat, signed } from './caveat';
import { report } from './report';
import { loadPaper } from './load';
import { OpenPdf } from './OpenPdf';
import { PaperSheet, Quoted } from './PaperSheet';
import { findId, isPasted, isTitle } from './pasted';
import { foreign, nowhere, offTopic, unread } from './unread';
import { headline, opensFirst, unrelated, verify } from './verify';
import { KEYS, LABELS, STATUS, type ConditionKey, type Note, type Paper, type Progress, type Result, type Row } from './types';

type Phase = 'idle' | 'paper' | 'models' | 'check' | 'done' | 'error';
type Origin = { kind: 'live'; on: Where } | { kind: 'saved'; date: string };
const MB = 110;
const saved = (x: Example): Origin => ({ kind: 'saved', date: x.saved.date });

export function Check({ onClaim, onPaper }: { onClaim: (claim: string) => void; onPaper: (paper: Paper | null) => void }) {
  const [claim, setClaim] = useState(FIRST.claim);
  const [source, setSource] = useState(FIRST.paperId);
  const [editing, setEditing] = useState(false);
  const [paper, setPaper] = useState<Paper | null>(FIRST.paper);
  const [result, setResult] = useState<Result | null>(FIRST.result);
  const [origin, setOrigin] = useState<Origin>(saved(FIRST));
  const [phase, setPhase] = useState<Phase>('done');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [models, setModels] = useState<'waiting' | 'loading' | 'ready' | 'failed'>('waiting');
  const [message, setMessage] = useState('');
  const [active, setActive] = useState<ConditionKey | null>(() => lead(FIRST.result.rows));
  const [card, setCard] = useState<{ found: boolean; on: boolean; works: boolean }>({ found: false, on: false, works: false });
  const abort = useRef<AbortController | null>(null);
  const run = useRef(0);
  const pdf = useRef<Paper | null>(null); // the text of an open PDF, used until the Paper box changes
  const field = useRef<HTMLTextAreaElement>(null);
  const go = useRef<HTMLButtonElement>(null);
  const band = useRef<HTMLHeadingElement>(null);
  const backwards = result?.notes.find(n => n.kind === 'direction');

  const warm = useCallback(() => {
    setModels('loading');
    engine.warm(p => setProgress(p)).then(() => { setModels('ready'); setCard(c => ({ ...c, works: engine.card })); }, error => { if (error.name !== 'AbortError') setModels('failed'); });
  }, []);
  // Load the models while the visitor reads the first result. Phones and data savers wait for a press.
  useEffect(() => {
    const on = remembered();
    engine.use(on); setCard(c => ({ ...c, on }));
    void hasCard().then(found => setCard(c => ({ ...c, found })));
    if (mayWarm()) warm();
    return () => engine.stop();
  }, [warm]);
  const useCard = (on: boolean) => {
    remember(on); engine.use(on); setCard(c => ({ ...c, on, works: false })); setProgress(null); setMessage('');
    // Turning the card on is a yes to its download. Turning it off follows the rule above.
    if (on || mayWarm()) warm(); else setModels('waiting');
  };
  useEffect(() => onClaim(claim), [claim, onClaim]);
  useEffect(() => onPaper(paper), [paper, onPaper]);

  const busy = phase === 'paper' || phase === 'models' || phase === 'check';
  const show = (x: Example, note = '') => {
    pdf.current = null;
    setClaim(x.claim); setSource(x.paperId); setPaper(x.paper); setResult(x.result); setOrigin(saved(x));
    setPhase('done'); setMessage(note); setEditing(false); setActive(lead(x.result.rows));
  };

  const start = useCallback(async (nextClaim: string, nextSource: string) => {
    const text = nextClaim.trim(), id = nextSource.trim();
    if (text.length < 12) { setMessage('Write one full claim, at least 12 characters.'); setPhase('error'); setEditing(true); return; }
    if (!id && !pdf.current) { setMessage('Add a DOI, a PMC number or the text of the paper.'); setPhase('error'); return; }
    const mine = ++run.current;
    abort.current?.abort(); abort.current = new AbortController();
    const known = pdf.current ? undefined : EXAMPLES.find(x => x.paperId === id);
    setClaim(text); setEditing(false); setMessage(''); setResult(null); setActive(null); setPhase('paper');
    try {
      const found = pdf.current ?? (known ? (await example(known.slug)).paper : await loadPaper(id, AbortSignal.any([abort.current.signal, AbortSignal.timeout(25_000)])));
      if (mine !== run.current) return;
      setPaper(found); setPhase(engine.ready ? 'check' : 'models'); if (!engine.ready) setModels('loading');
      const raw = await engine.check(text, found, p => { if (mine === run.current) { setProgress(p); setPhase(p.step === 'models' ? 'models' : 'check'); } });
      if (mine !== run.current) return;
      const checked = verify(raw, text, found);
      setModels('ready'); setCard(c => ({ ...c, works: engine.card })); setResult(checked); setOrigin({ kind: 'live', on: where(engine.asked, engine.card) }); setPhase('done'); setProgress(null);
      setActive(lead(checked.rows));
      // The box that had the focus was disabled during the run. Put the focus on the result.
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) band.current?.focus({ preventScroll: true });
        if (matchMedia('(max-width: 699px)').matches) band.current?.scrollIntoView({ block: 'center' }); // on a phone the result is below the claim
      });
    } catch (error) {
      if (mine !== run.current || (error as Error).name === 'AbortError') return;
      const reason = (error as Error).name === 'TimeoutError' ? 'The paper service took too long.' : (error as Error).message || 'The check did not finish.';
      if (known?.claim === text) { const x = await example(known.slug).catch(() => null); if (x && mine === run.current) return show(x, `The live run failed: ${reason} This is the saved result.`); }
      setPaper(null); setMessage(reason); setPhase('error');
    }
  }, []);

  // A shared link carries the claim and the paper after '#', which browsers do not send to the server.
  useEffect(() => {
    const read = () => {
      const shared = new URLSearchParams(location.hash.slice(1)), c = shared.get('claim'), p = shared.get('paper');
      if (!c || !p) return;
      pdf.current = null; setSource(p.slice(0, 200)); scrollTo({ top: 0 });
      // A phone waits for a press before it downloads the models.
      if (matchMedia('(pointer: coarse)').matches) { run.current++; abort.current?.abort(); setClaim(c.slice(0, 300)); setPaper(null); setResult(null); setPhase('idle'); } else void start(c.slice(0, 300), p.slice(0, 200));
    };
    read();
    addEventListener('hashchange', read);
    return () => removeEventListener('hashchange', read);
  }, [start]);

  const stop = () => {
    const checking = phase === 'check' || phase === 'models';
    run.current++; abort.current?.abort(); setPhase('idle'); setProgress(null); setMessage('');
    if (checking) { engine.stop(paper?.sections); if (models === 'ready') warm(); else setModels('waiting'); }
    requestAnimationFrame(() => go.current?.focus());
  };
  const open = async (slug: string) => {
    const mine = ++run.current; abort.current?.abort();
    try { const x = await example(slug); if (mine === run.current) show(x); } catch (error) { if (mine === run.current) { setMessage((error as Error).message); setPhase('error'); } }
  };
  const clear = () => { setResult(null); setMessage(''); if (!busy) setPhase('idle'); };
  const edit = () => { setEditing(true); requestAnimationFrame(() => { const f = field.current; f?.focus(); f?.select(); }); }; // typing replaces the old claim, a click keeps it
  // Browsers without field-sizing keep the box at one line, so grow it by hand.
  useLayoutEffect(() => { const f = field.current; if (!f || CSS.supports('field-sizing', 'content')) return; f.style.height = 'auto'; f.style.height = `${f.scrollHeight}px`; }, [claim, editing, result]);

  const rows = result?.rows ?? [], note = result && paper ? caveat(rows, paper) : '', current = rows.find(r => r.key === active) ?? null;
  const link = () => `${location.origin}/#${new URLSearchParams({ claim, paper: findId(source) ?? source })}`;

  return (
    <main className="check" data-phase={phase}>
      <header className="bar">
        <span className="brand">Caveat Atlas</span>
        <nav aria-label="Page"><a href="#compare">Compare papers</a><a href="#draft">Whole draft</a><a href="#figures">Graphs</a><a href="#accuracy">Accuracy</a><a href="#limits">Limits</a><a href="#credits">Credits</a></nav>
      </header>

      <section className="claim" aria-label="Your claim">
        <h1>Does the study match the claim?</h1>
        <p className="lede">A citation checker asks if the paper exists. This asks if it tested what you say.</p>
        {editing || !result ? (
          <textarea ref={field} className="words" aria-label="Claim" value={claim} rows={1} maxLength={300} spellCheck={false} data-size={size(claim)} disabled={busy}
            onChange={e => { setClaim(e.target.value); clear(); }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void start(claim, source); } }} />
        ) : (
          <p className="words" data-size={size(claim)}><Marked claim={claim} rows={rows} active={active} onPick={setActive} /></p>
        )}
        <form className="source" onSubmit={e => { e.preventDefault(); void start(claim, source); }}>
          <label htmlFor="paper">Paper</label>
          <textarea id="paper" rows={1} value={source} disabled={busy} autoComplete="off" spellCheck={false} placeholder={pdf.current ? 'Your PDF is open' : 'DOI, link, title or pasted text'} onFocus={e => { const box = e.target; requestAnimationFrame(() => document.activeElement === box && box.select()); /* select() also takes the focus back */ }}
            onChange={e => { pdf.current = null; setSource(e.target.value); setPaper(null); setActive(null); clear(); }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void start(claim, source); } }} />
          {busy ? <button key="stop" type="button" className="go" onClick={stop}>Stop</button> : <button key="run" ref={go} type="submit" className="go">{result && origin.kind === 'saved' ? 'Run it live' : 'Check conditions'}</button>}
          {!busy && !editing && result && <button type="button" className="quiet" onClick={edit}>Edit claim</button>}
        </form>
        <OpenPdf paper={paper} source={source} busy={busy} onOpen={(text, id) => { pdf.current = text; setSource(id); setPaper(text); void start(claim, id); }} />
        <p className="state" role="status">{status({ phase, progress, models, message, origin, source, result, claim, abstract: paper?.coverage === 'abstract', on: where(card.on, card.works) })}</p>
        {(card.found || card.on) && (
          <label className="card">
            <input type="checkbox" checked={card.on} disabled={busy} onChange={e => useCard(e.target.checked)} />
            <span><b>Use my graphics card</b> Faster checks, after a second download of about 105 MB.</span>
          </label>
        )}
        <div className="examples" role="group" aria-label="Examples">
          <span>Examples</span>
          {EXAMPLES.map(x => <button key={x.slug} type="button" aria-pressed={claim === x.claim && source === x.paperId} disabled={busy} onClick={() => void open(x.slug)}>{x.name}</button>)}
        </div>
      </section>

      <PaperSheet paper={paper} rows={rows} current={current} loading={phase === 'paper'} />

      <section className="ledger" aria-label="Study conditions">
        <div className="verdict">
          <h2 ref={band} tabIndex={-1}>{result && paper?.retracted && <strong>Retracted paper. </strong>}{backwards && !foreign(claim) && <strong>Check the direction. </strong>}{result && paper ? (foreign(claim) ? 'This check reads English claims only' : headline(rows, paper.coverage, unread(claim, rows, result.notes.map(n => n.words)).length)) : phase === 'paper' ? 'Opening the paper' : busy ? 'Reading the paper' : 'Five conditions, each with its proof'}</h2>
          {note && paper && <p className="note">{note}</p>}
          {!note && backwards && <p className="note">Your claim says &ldquo;{backwards.words}&rdquo;. A sentence in the paper may point the other way. Read it below.</p>}
          {!note && !backwards && rows.some(r => r.status === 'same') && <p className="note">No red does not mean no problem. The check misses many real differences, so read the quotes.</p>}
          {note && paper && <Copy label="Copy the caveat" text={() => signed(note, paper)} />}
          {result && paper && <Copy label="Copy full report" text={() => report({ claim, paper, result, link: isPasted(source) || !source ? location.origin : link(), date: new Date().toLocaleDateString('en-US', { dateStyle: 'long' }) })} title="Every condition with its quote, and the reference as BibTeX." />}
          {result && source && !isPasted(source) && <Copy label="Copy link" text={link} title="The link contains your claim." />}
        </div>
        <ol style={{ '--cols': KEYS.map(k => { const r = rows.find(x => x.key === k); return r?.status === 'not-in-claim' ? 'minmax(118px, 0.5fr)' : 'minmax(0, 1.5fr)'; }).join(' ') } as React.CSSProperties}>
          {KEYS.map(key => {
            const row = rows.find(r => r.key === key), text = row?.paper && paper ? paper.sections.flatMap(s => s.sentences).find(s => s.id === row.paper!.sentenceId)?.text : null;
            return (
              <li key={key}>
                <button type="button" className="cond" data-status={row?.status ?? 'waiting'} aria-pressed={active === key} disabled={!row || row.status === 'not-in-claim'} onClick={() => setActive(key)}>
                  <span className="name">{LABELS[key].name}</span>
                  <span className="tag">{row ? STATUS[row.status] : busy ? 'Checking' : LABELS[key].ask}</span>
                  {row?.claim && <span className="pair"><i>Claim</i> {row.claim.text}</span>}
                  {row?.paper && <span className="pair"><i>Paper</i> {row.paper.quote}</span>}
                  {row && row.status !== 'same' && row.why && <span className="why">{row.why}</span>}
                </button>
                {active === key && row?.paper && text && <p className="inline-proof"><Quoted text={text} row={row} /></p>}
              </li>
            );
          })}
        </ol>
        {result && <Notes notes={result.notes} skipped={unread(claim, rows, result.notes.map(n => n.words))} gone={paper && !foreign(claim) ? nowhere(claim, rows, paper) : []} part={paper?.coverage === 'abstract' ? 'the abstract' : 'this paper'} wrong={unrelated(rows) || (!!paper && rows.filter(r => r.status === 'same').length < 2 && offTopic(claim, paper))} peer={EXAMPLES.find(x => x.paperId === source && x.claim === claim)?.peer} />}
      </section>
    </main>
  );
}

function Notes({ notes, skipped, gone, part, wrong, peer }: { notes: Note[]; skipped: string[]; gone: string[]; part: string; wrong: boolean; peer?: ExampleLink['peer'] }) {
  if (!notes.length && !skipped.length && !gone.length && !wrong && !peer) return null;
  const rest = skipped.filter(w => !gone.includes(w));
  return (
    <ul className="notes">
      {wrong && <li><b>Check the paper.</b> Few of the claim&rsquo;s words fit it, so this may not be the paper the claim cites.</li>}
      {peer && <li><b>Other researchers:</b> {peer.text} <a href={`https://doi.org/${peer.doi}`} target="_blank" rel="noreferrer">{peer.by}</a></li>}
      {notes.map(n => (
        <li key={n.kind}>
          {n.kind === 'none' && <><b>Also read this sentence.</b> The paper also reports finding no difference or no link: &ldquo;{n.quote}&rdquo;</>}
          {n.kind === 'direction' && <><b>Check the direction.</b> Your claim says &ldquo;{n.words}&rdquo;. Compare it with this sentence: &ldquo;{n.quote}&rdquo;</>}
          {n.kind === 'unsure' && <><b>Not checked:</b> whether the effect goes the way &ldquo;{n.words}&rdquo; says.</>}
          {n.kind === 'cause' && <><b>Cause.</b> The claim says &ldquo;{n.words}&rdquo;. The paper describes itself as &ldquo;{n.quote}&rdquo;, which cannot show cause on its own.</>}
          {n.kind === 'comparison' && (n.quote ? <><b>Compared with:</b> the claim says &ldquo;{n.words}&rdquo;. The paper says &ldquo;{n.quote}&rdquo;.</> : <><b>Not checked:</b> the comparison &ldquo;{n.words}&rdquo;.</>)}
          {n.kind === 'review' && <><b>Review.</b> The paper says &ldquo;{n.quote}&rdquo;. It pools other studies, so conditions can vary between them.</>}
        </li>
      ))}
      {gone.length > 0 && <li><b>Not found in {part}:</b> {gone.map((w, i) => <Fragment key={w}>{i > 0 && ', '}&ldquo;{w}&rdquo;</Fragment>)}. The text never uses {gone.length === 1 ? 'this word' : 'these words'}. It may say it in another way, so look before you cite.</li>}
      {rest.length > 0 && <li><b>Words we did not check:</b> {rest.join(', ')}.</li>}
    </ul>
  );
}

export function Copy({ label, text, title }: { label: string; text: () => string; title?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => { if (state === 'idle') return; const t = setTimeout(() => setState('idle'), 2200); return () => clearTimeout(t); }, [state]);
  return <button type="button" className="copy" title={title} onClick={() => navigator.clipboard.writeText(text()).then(() => setState('copied'), () => setState('failed'))}><span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy was blocked' : label}</span></button>;
}

const lead = (rows: Row[]) => opensFirst(rows)?.key ?? null;
/** Phones, data savers and small machines wait for a press. */
const mayWarm = () => {
  const net = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  return !matchMedia('(pointer: coarse)').matches && !net.connection?.saveData && (net.deviceMemory ?? 8) >= 4;
};
const size = (claim: string) => (claim.length > 170 ? 's' : claim.length > 90 ? 'm' : 'l');

function status(s: { phase: Phase; progress: Progress | null; models: string; message: string; origin: Origin; source: string; result: Result | null; claim: string; abstract: boolean; on: Where }) {
  const loading = s.progress?.step === 'models' ? `, ${Math.round((100 * s.progress.done) / Math.max(1, s.progress.total))}%` : '';
  if (s.phase === 'error') return s.message;
  if (s.phase === 'paper') return findId(s.source) || !isTitle(s.source) ? 'Fetching the open-access text' : 'Looking for a paper with this title';
  if (s.phase === 'models') return `Loading the AI models${loading}`;
  if (s.phase === 'check') return s.progress?.step === 'compare' ? `Comparing conditions, ${s.progress.done} of ${s.progress.total}` : 'Reading the paper on this device';
  if (s.result && s.message) return s.message;
  // Only after the switch moved: a live result is on the page and the models load again.
  if (s.result && s.origin.kind === 'live' && s.models === 'loading') return `Loading the AI models${loading}.`;
  if (s.result && s.origin.kind === 'live') return `${CHECKED[s.origin.on]}: ${s.result.sentences} ${s.result.sentences === 1 ? 'sentence' : 'sentences'} in ${(s.result.ms.total / 1000).toFixed(1)} s. ${s.abstract ? 'Only the abstract is open to this app. Paste the methods and results for a full check.' : 'This check did not send your claim.'}${s.models === 'ready' && s.origin.on !== s.on ? NEXT[s.on] : ''}`;
  if (s.result && s.origin.kind === 'saved') {
    const base = `Saved output from our engine, run on ${s.origin.date}. `;
    return base + (s.models === 'ready' ? READY[s.on] : s.models === 'failed' ? 'The AI models did not load here. Press Run it live to try again.' : s.models === 'loading' ? `Loading the AI models${loading}.` : `Running it live downloads ${MB} MB of AI models once.`);
  }
  if (s.claim.length >= 300) return 'Only the first 300 characters fit here. For more, use Check a whole draft below.';
  if (isPasted(s.source)) return `Pasted text, ${s.source.trim().split(/\s+/).length.toLocaleString('en')} words. It stays in this browser.`;
  return 'Press Check conditions. The claim stays in this browser.';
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
