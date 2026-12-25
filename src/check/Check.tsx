'use client';

import Link from 'next/link';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { goTo } from '@/atlas/core';
import { CHECKED, NEXT, READY, hasCard, remember, remembered, where, type Where } from './card';
import { engine } from './engine';
import { example, EXAMPLES, FIRST, type Example, type ExampleLink } from './examples';
import { caveat, signed } from './caveat';
import { report } from './report';
import { loadPaper } from './load';
import { OpenPdf } from './OpenPdf';
import { PaperSheet, Quoted, type Room } from './PaperSheet';
import { findId, isPasted, isTitle } from './pasted';
import { advance, begin, failed, finished, opened, RunList, type Run } from './RunList';
import { checkLink, session, type Open, type Origin } from './session';
import { foreign, nowhere, offTopic, unread } from './unread';
import { headline, opensFirst, unrelated, verify } from './verify';
import { KEYS, LABELS, STATUS, type ConditionKey, type Note, type Paper, type Progress, type Result, type Row } from './types';
import { mayWarm } from './warm';
import './check.css';

type Phase = 'idle' | 'paper' | 'models' | 'check' | 'done' | 'error';
type Shown = ConditionKey | 'notes';
const MB = 110;
const saved = (x: Example): Origin => ({ kind: 'saved', date: x.saved.date });

export function Check() {
  // Opens with what the visitor had here before, or with the first example.
  const [before] = useState<Open>(() => session.open ?? { claim: FIRST.claim, source: FIRST.paperId, paper: FIRST.paper, result: FIRST.result, origin: saved(FIRST) });
  const [claim, setClaim] = useState(before.claim);
  const [source, setSource] = useState(before.source);
  const [editing, setEditing] = useState(false);
  const [paper, setPaper] = useState<Paper | null>(before.paper);
  const [result, setResult] = useState<Result | null>(before.result);
  const [origin, setOrigin] = useState<Origin>(before.origin);
  const [phase, setPhase] = useState<Phase>(before.result ? 'done' : 'idle');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [models, setModels] = useState<'waiting' | 'loading' | 'ready' | 'failed'>('waiting');
  const [message, setMessage] = useState('');
  const [active, setActive] = useState<Shown | null>(() => lead(before.result?.rows ?? []));
  // Marks draw themselves only after the visitor asked for a result, never on the first paint.
  const [fresh, setFresh] = useState(0);
  const [card, setCard] = useState<{ found: boolean; on: boolean; works: boolean }>({ found: false, on: false, works: false });
  const [log, setLog] = useState<Run | null>(null);
  // The visitor's own claim, paper and result, kept when an example replaces them.
  const [kept, setKept] = useState<Open | null>(session.kept);
  const loaded = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const run = useRef(0);
  const pdf = useRef<Paper | null>(before.paper?.source === 'PDF' ? before.paper : null); // the text of an open PDF, used until the Paper box changes
  const field = useRef<HTMLTextAreaElement>(null);
  const go = useRef<HTMLButtonElement>(null);
  const flag = useRef<HTMLAnchorElement>(null), landed = useRef(false), working = useRef<Paper | null>(null), here = useRef(true), room = useRef<Room>(null);
  const backwards = result?.notes.find(n => n.kind === 'direction');

  const warm = useCallback(() => {
    setModels('loading'); loaded.current = 0;
    engine.warm(p => { loaded.current = p.done; setProgress(p); setLog(l => advance(l, p)); }).then(() => { loaded.current = 0; setModels('ready'); setCard(c => ({ ...c, works: engine.card })); }, error => { loaded.current = 0; if (error.name !== 'AbortError') setModels('failed'); });
  }, []);
  // Load the models while the visitor reads the first result. Phones and data savers wait for a press.
  useEffect(() => {
    const on = remembered();
    engine.use(on); setCard(c => ({ ...c, on }));
    void hasCard().then(found => setCard(c => ({ ...c, found })));
    if (engine.ready) { setModels('ready'); setCard(c => ({ ...c, works: engine.card })); } else if (mayWarm()) warm();
    // The models stay loaded for the other pages. Only a check that still runs ends with this page.
    here.current = true;
    return () => { here.current = false; setTimeout(() => { if (here.current) return; run.current++; abort.current?.abort(); if (working.current) { engine.stop(working.current.sections); session.ran = ''; } working.current = null; }); };
  }, [warm]);
  const useCard = (on: boolean) => {
    remember(on); engine.use(on); setCard(c => ({ ...c, on, works: false })); setProgress(null); setMessage('');
    // Turning the card on is a yes to its download. Turning it off follows the rule above.
    if (on || mayWarm()) warm(); else setModels('waiting');
  };
  useEffect(() => { session.open = { claim, source, paper, result, origin }; session.kept = kept; }, [claim, source, paper, result, origin, kept]);
  // The box that had the focus was disabled during the run. Put the focus on the finding.
  useEffect(() => { if (landed.current && document.activeElement === document.body) flag.current?.focus({ preventScroll: true }); landed.current = false; }, [fresh]);

  const busy = phase === 'paper' || phase === 'models' || phase === 'check';
  const show = (x: Example, note = '') => {
    pdf.current = null;
    setFresh(n => n + 1); setClaim(x.claim); setSource(x.paperId); setPaper(x.paper); setResult(x.result); setOrigin(saved(x));
    setPhase('done'); setMessage(note); setEditing(false); setActive(lead(x.result.rows));
  };

  const start = useCallback(async (nextClaim: string, nextSource: string) => {
    const text = nextClaim.trim(), id = nextSource.trim();
    if (text.length < 12) { setMessage('Write one full claim, at least 12 characters.'); setPhase('error'); setEditing(true); return; }
    if (!id && !pdf.current) { setMessage('Add a DOI, a PMC number or the text of the paper.'); setPhase('error'); return; }
    const mine = ++run.current;
    abort.current?.abort(); abort.current = new AbortController();
    const known = pdf.current ? undefined : EXAMPLES.find(x => x.paperId === id);
    setClaim(text); setEditing(false); setMessage(''); setResult(null); setActive(null); setPhase('paper'); setKept(null);
    setLog(begin(engine.ready, loaded.current));
    try {
      const found = pdf.current ?? (known ? (await example(known.slug)).paper : await loadPaper(id, AbortSignal.any([abort.current.signal, AbortSignal.timeout(25_000)])));
      if (mine !== run.current) return;
      setPaper(found); setLog(l => opened(l, found)); setPhase(engine.ready ? 'check' : 'models'); if (!engine.ready) setModels('loading');
      working.current = found;
      const raw = await engine.check(text, found, p => { if (mine === run.current) { setProgress(p); setLog(l => advance(l, p)); setPhase(p.step === 'models' ? 'models' : 'check'); } });
      if (mine !== run.current) return;
      working.current = null; setModels('ready'); setCard(c => ({ ...c, works: engine.card }));
      const checked = verify(raw, text, found);
      setFresh(n => n + 1); setResult(checked); setOrigin({ kind: 'live', on: where(engine.asked, engine.card) }); setPhase('done'); setProgress(null); setLog(finished);
      setActive(lead(checked.rows)); landed.current = true;
    } catch (error) {
      if (mine !== run.current || (error as Error).name === 'AbortError') return;
      working.current = null; setLog(failed); setProgress(null);
      const reason = (error as Error).name === 'TimeoutError' ? 'The paper service took too long.' : (error as Error).message || 'The check did not finish.';
      if (known?.claim === text) { const x = await example(known.slug).catch(() => null); if (x && mine === run.current) return show(x, `The live run failed: ${reason} This is the saved result.`); }
      setPaper(null); setMessage(reason); setPhase('error');
    }
  }, []);

  const opener = useRef<(slug: string) => Promise<void> | void>(() => {});
  useEffect(() => { opener.current = open; });
  // A shared link carries the claim and the paper after '#', which browsers do not send to the server.
  // A press on such a link always opens it. Back and Forward do not run the same check again over a newer claim.
  useEffect(() => {
    const read = () => {
      const shared = new URLSearchParams(location.hash.slice(1)), c = shared.get('claim'), p = shared.get('paper'), saved = EXAMPLES.find(x => x.slug === shared.get('example') || (x.claim === c && x.paperId === p));
      // One of the saved examples: show its saved result. The address is cleaned, so the same link works twice.
      if (saved) { session.pressed = false; history.replaceState(null, '', '/check'); goTo('#check', true); void opener.current(saved.slug); return; }
      if (!c || !p) return;
      if (!session.pressed && session.ran === location.hash) return;
      session.pressed = false; session.ran = location.hash;
      pdf.current = null; setSource(p.slice(0, 200)); goTo('#check', true);
      // A phone waits for a press before it downloads the models.
      if (matchMedia('(pointer: coarse)').matches) { run.current++; abort.current?.abort(); setProgress(null); setLog(null); setMessage(''); setEditing(false); setKept(null); setActive(null); setClaim(c.slice(0, 300)); setPaper(null); setResult(null); setPhase('idle'); } else void start(c.slice(0, 300), p.slice(0, 200));
    };
    read();
    addEventListener('hashchange', read);
    return () => removeEventListener('hashchange', read);
  }, [start]);

  const stop = () => {
    const checking = phase === 'check' || phase === 'models';
    run.current++; abort.current?.abort(); setPhase('idle'); setProgress(null); setMessage(''); setLog(null);
    working.current = null;
    if (checking) { loaded.current = 0; engine.stop(paper?.sections); if (models === 'ready') warm(); else setModels('waiting'); }
    requestAnimationFrame(() => go.current?.focus());
  };
  const typed = !!(claim.trim() || source.trim()) && !EXAMPLES.some(x => x.claim === claim.trim() && x.paperId === source.trim()), live = !!result && origin.kind === 'live';
  const keep = useRef(() => {});
  useEffect(() => { keep.current = () => { if (typed || live) setKept({ claim, source, paper, result, origin }); }; });
  const putBack = () => {
    if (!kept) return;
    run.current++; setClaim(kept.claim); setSource(kept.source); setPaper(kept.paper); setResult(kept.result); setOrigin(kept.origin);
    setPhase(kept.result ? 'done' : 'idle'); setMessage(''); setEditing(false); setActive(lead(kept.result?.rows ?? [])); setKept(null);
    requestAnimationFrame(() => go.current?.focus());
  };
  const open = async (slug: string) => {
    const mine = ++run.current; abort.current?.abort();
    try { const x = await example(slug); if (mine === run.current) { keep.current(); setLog(l => (l?.broke ? null : l)); show(x); } } catch (error) { if (mine === run.current) { setMessage((error as Error).message); setPhase('error'); } }
  };
  const clear = () => { setResult(null); setMessage(''); if (!busy) setPhase('idle'); };
  const edit = () => { setEditing(true); requestAnimationFrame(() => { const f = field.current; f?.focus(); f?.select(); }); }; // typing replaces the old claim, a click keeps it
  // Browsers without field-sizing keep the box at one line, so grow it by hand.
  useLayoutEffect(() => { const f = field.current; if (!f || CSS.supports('field-sizing', 'content')) return; f.style.height = 'auto'; f.style.height = `${f.scrollHeight}px`; }, [claim, editing, result]);

  const rows = result?.rows ?? [], note = result && paper ? caveat(rows, paper) : '', current = rows.find(r => r.key === active) ?? null, skipped = result ? unread(claim, rows, result.notes.map(n => n.words)) : [];
  const stages = log && (busy || live || (log.broke && (phase === 'error' || result))) ? <RunList key={log.from} run={log} /> : null;
  const link = () => location.origin + checkLink(claim, findId(source) ?? source);
  const finding = result && paper ? <>{paper.retracted && <strong>Retracted paper. </strong>}{backwards && !foreign(claim) && <strong>Check the direction. </strong>}{foreign(claim) ? 'This check reads English claims only' : headline(rows, paper.coverage, skipped.length)}</> : null;
  const wrong = !!result && (unrelated(rows) || (!!paper && rows.filter(r => r.status === 'same').length < 2 && offTopic(claim, paper)));
  const notes = result ? listNotes({ notes: result.notes, skipped, gone: paper && !foreign(claim) ? nowhere(claim, rows, paper) : [], part: paper?.coverage === 'abstract' ? 'the abstract' : 'this paper', peer: EXAMPLES.find(x => x.paperId === source && x.claim === claim)?.peer }) : [];
  const shown = active === 'notes' && !notes.length ? null : active;

  return (
    <main id="content" className="check" data-phase={phase} data-fresh={fresh || undefined}>
      <section id="check" className="claim" data-ground="field" aria-label="Your claim">
        <h1 className="ask">Does the study match the claim?</h1>
        <div className="said">
          {editing || !result ? (
            <textarea ref={field} className="words" aria-label="Claim" value={claim} rows={1} maxLength={300} spellCheck={false} data-size={size(claim)} disabled={busy}
              onChange={e => { setClaim(e.target.value); clear(); }}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void start(claim, source); } }} />
          ) : (
            <p key={fresh} className="words" data-size={size(claim)}><Marked claim={claim} rows={rows} active={shown} onPick={k => { setActive(k); goTo('#conditions'); }} /></p>
          )}
          {finding && !editing && <a ref={flag} className="found" href="#conditions" data-differs={rows.some(r => r.status === 'different') || undefined}>{finding}</a>}
          {result && paper?.retracted && <p className="retracted" role="alert">This paper has been retracted. Do not rely on it.</p>}
        </div>
        <div className="ask-paper">
          <form className="source" onSubmit={e => { e.preventDefault(); void start(claim, source); }}>
            <label htmlFor="paper">Paper</label>
            <textarea id="paper" rows={1} value={source} disabled={busy} autoComplete="off" spellCheck={false} placeholder={pdf.current ? 'Your PDF is open' : 'DOI, link, title or pasted text'} onFocus={e => { const box = e.target; requestAnimationFrame(() => document.activeElement === box && box.select()); /* select() also takes the focus back */ }}
              onChange={e => { pdf.current = null; setSource(e.target.value); setPaper(null); setActive(null); clear(); }}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void start(claim, source); } }} />
            {busy ? <button key="stop" type="button" className="go" data-kind="stop" onClick={stop}>Stop</button> : <button key="run" ref={go} type="submit" className="go">{result && origin.kind === 'saved' ? 'Run it live' : 'Check conditions'}</button>}
          </form>
          <p className="state" role="status">{status({ phase, progress, models, message, origin, source, result, claim, abstract: paper?.coverage === 'abstract', on: where(card.on, card.works) })}</p>
        </div>
        <div className="below">
          {(busy || log?.broke) && stages}
          <div className="tools" hidden={busy}>
            {!editing && result && <button type="button" className="quiet" onClick={edit}>Edit claim</button>}
            {(editing || !result) && <Link className="quiet" href="/compare">No paper? Find some</Link>}
            <OpenPdf paper={paper} source={source} busy={busy} onOpen={(text, id) => { pdf.current = text; setSource(id); setPaper(text); void start(claim, id); }} />
          </div>
          <div className="undone" aria-live="polite">{kept && !busy && !typed && !live && <p>Replaced by the example. <button type="button" className="quiet putback" onClick={putBack}>Put my claim back</button></p>}</div>
          <div className="examples scale" role="group" aria-label="Examples" hidden={busy}>
            <span>Examples</span>
            {EXAMPLES.map(x => <button key={x.slug} type="button" aria-pressed={claim === x.claim && source === x.paperId} onClick={() => { void open(x.slug); if (matchMedia('(max-width: 699px)').matches) goTo('#check', true); }}>{x.name}</button>)}
          </div>
        </div>
      </section>

      {result && paper && (
        <section id="conditions" className="ledger" data-ground="ink" aria-label="Study conditions">
          <div className="verdict">
            <h2>{finding}</h2>
            {note && <p className="note">{note}</p>}
            {!note && backwards && <p className="note">Your claim says &ldquo;{backwards.words}&rdquo;. A sentence in the paper may point the other way. Read it below.</p>}
            {!note && !backwards && rows.some(r => r.status === 'same') && <p className="note">No red does not mean no problem. The check misses many real differences, so read the quotes.</p>}
            {wrong && <p className="note"><b>Check the paper.</b> Few of the claim&rsquo;s words fit it, so this may not be the paper the claim cites.</p>}
          </div>
          <Conditions>
            {KEYS.map(key => {
              const row = rows.find(r => r.key === key), text = row?.paper ? paper.sections.flatMap(s => s.sentences).find(s => s.id === row.paper!.sentenceId)?.text : null;
              return (
                <li key={key} className="cond" data-status={row?.status ?? 'waiting'}>
                  <button type="button" aria-pressed={shown === key} disabled={!row || row.status === 'not-in-claim'} onClick={() => setActive(key)}>
                    <span className="name">{LABELS[key].name}</span>
                    <span className="tag">{row ? STATUS[row.status] : LABELS[key].ask}</span>
                  </button>
                  {row && <div className="proof-sheet" hidden={shown !== key}>
                    {row.claim && <p className="pair"><i>Claim</i> <span>{row.claim.text}</span></p>}
                    {row.paper && <p className="pair" data-from="paper"><i>Paper</i> <span>{row.paper.quote}</span></p>}
                    {row.status !== 'same' && row.why && <p className="why">{row.why}</p>}
                    {row.paper && text && text !== row.paper.quote && <p className="inline-proof"><Quoted text={text} row={row} /></p>}
                    {row.paper && <button type="button" className="quiet" onClick={() => room.current?.open()}>Open the paper text</button>}
                  </div>}
                </li>
              );
            })}
            {notes.length > 0 && (
              <li className="also">
                <button type="button" aria-pressed={shown === 'notes'} onClick={() => setActive('notes')}><span className="name">Read this too</span><span className="tag">{notes.length} {notes.length === 1 ? 'note' : 'notes'}</span></button>
                <div className="proof-sheet" hidden={shown !== 'notes'}><ul className="notes">{notes}</ul></div>
              </li>
            )}
          </Conditions>
          <div className="foot">
            {note && <Copy main label="Copy the caveat" text={() => signed(note, paper)} />}
            <Copy label="Copy full report" text={() => report({ claim, paper, result, link: isPasted(source) || !source ? location.origin : link(), date: new Date().toLocaleDateString('en-US', { dateStyle: 'long' }) })} title="Every condition with its quote, and the reference as BibTeX." />
            {source && !isPasted(source) && <Copy label="Copy link" text={link} title="The link contains your claim." />}
            {(live || card.found || card.on) && (
              <details className="more">
                <summary className="quiet">Speed</summary>
                <div>
                  {live && stages}
                  {(card.found || card.on) && (
                    <label className="card">
                      <input type="checkbox" checked={card.on} disabled={busy} onChange={e => useCard(e.target.checked)} />
                      <span><b>Use my graphics card</b> Faster checks, after a second download of about 105 MB.</span>
                    </label>
                  )}
                </div>
              </details>
            )}
          </div>
        </section>
      )}

      <PaperSheet ref={room} paper={paper} rows={rows} current={current} />
    </main>
  );
}

/** Five conditions and the notes, one open at a time. On a wide screen the open one stands beside the list, so the list takes its height. */
function Conditions({ children }: { children: React.ReactNode }) {
  const list = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    const el = list.current!, fit = () => { const sheet = el.querySelector<HTMLElement>('.proof-sheet:not([hidden])'); el.style.setProperty('--sheet-height', `${sheet?.offsetHeight ?? 0}px`); };
    fit();
    const watch = new ResizeObserver(fit); el.querySelectorAll('.proof-sheet').forEach(x => watch.observe(x));
    return () => watch.disconnect();
  });
  return <ol ref={list} className="conds">{children}</ol>;
}

/** Everything else to know before citing, one entry each. */
function listNotes({ notes, skipped, gone, part, peer }: { notes: Note[]; skipped: string[]; gone: string[]; part: string; peer?: ExampleLink['peer'] }) {
  const rest = skipped.filter(w => !gone.includes(w));
  return [
    ...notes.map(n => (
      <li key={n.kind}>
        {n.kind === 'none' && <><b>Also read this sentence.</b> The paper also reports finding no difference or no link: &ldquo;{n.quote}&rdquo;</>}
        {n.kind === 'direction' && <><b>Check the direction.</b> Your claim says &ldquo;{n.words}&rdquo;. Compare it with this sentence: &ldquo;{n.quote}&rdquo;</>}
        {n.kind === 'unsure' && <><b>Not checked:</b> whether the effect goes the way &ldquo;{n.words}&rdquo; says.</>}
        {n.kind === 'cause' && <><b>Cause.</b> The claim says &ldquo;{n.words}&rdquo;. The paper describes itself as &ldquo;{n.quote}&rdquo;, which cannot show cause on its own.</>}
        {n.kind === 'comparison' && (n.quote ? <><b>Compared with:</b> the claim says &ldquo;{n.words}&rdquo;. The paper says &ldquo;{n.quote}&rdquo;.</> : <><b>Not checked:</b> the comparison &ldquo;{n.words}&rdquo;.</>)}
        {n.kind === 'review' && <><b>Review.</b> The paper says &ldquo;{n.quote}&rdquo;. It pools other studies, so conditions can vary between them.</>}
      </li>
    )),
    gone.length > 0 && <li key="gone"><b>Not found in {part}:</b> {gone.map((w, i) => <Fragment key={w}>{i > 0 && ', '}&ldquo;{w}&rdquo;</Fragment>)}. The text never uses {gone.length === 1 ? 'this word' : 'these words'}. It may say it in another way, so look before you cite.</li>,
    rest.length > 0 && <li key="rest"><b>Words we did not check:</b> {rest.join(', ')}.</li>,
    peer && <li key="peer"><b>Other researchers:</b> {peer.text} <a href={`https://doi.org/${peer.doi}`} target="_blank" rel="noreferrer">{peer.by}</a></li>,
  ].filter(Boolean);
}

export function Copy({ label, text, title, main }: { label: string; text: () => string; title?: string; main?: boolean }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => { if (state === 'idle') return; const t = setTimeout(() => setState('idle'), 2200); return () => clearTimeout(t); }, [state]);
  return <button type="button" className={main ? 'go' : 'copy'} title={title} onClick={() => navigator.clipboard.writeText(text()).then(() => setState('copied'), () => setState('failed'))}><span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy was blocked' : label}</span></button>;
}

const lead = (rows: Row[]) => opensFirst(rows)?.key ?? null;
const size = (claim: string) => (claim.length > 180 ? 'xs' : claim.length > 105 ? 's' : claim.length > 54 ? 'm' : 'l');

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
  if (s.claim.length >= 300) return 'Only the first 300 characters fit here. For more, use Check a whole draft.';
  if (isPasted(s.source)) return `Pasted text, ${s.source.trim().split(/\s+/).length.toLocaleString('en')} words. It stays in this browser.`;
  return 'Press Check conditions. The claim stays in this browser.';
}

function Marked({ claim, rows, active, onPick }: { claim: string; rows: Row[]; active: Shown | null; onPick: (k: ConditionKey) => void }) {
  const spans = useMemo(() => rows.filter(r => r.claim).sort((a, b) => a.claim!.start - b.claim!.start), [rows]);
  const parts = useMemo(() => {
    const out: (string | Row)[] = [];
    let at = 0;
    for (const row of spans) {
      if (row.claim!.start < at) continue;
      out.push(claim.slice(at, row.claim!.start), row);
      at = row.claim!.end;
    }
    return [...out, claim.slice(at)];
  }, [claim, spans]);
  return parts.map((part, i) => typeof part === 'string' ? <span key={i}>{part}</span> : (
    // A span, because a real button cannot wrap across lines with the sentence.
    <span key={i} role="button" tabIndex={0} className="mark" style={{ '--n': spans.indexOf(part) } as React.CSSProperties} data-status={part.status} aria-pressed={active === part.key}
      aria-label={`${part.claim!.text}: ${STATUS[part.status]}`} onClick={() => onPick(part.key)}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(part.key); } }}>{part.claim!.text}</span>
  ));
}
