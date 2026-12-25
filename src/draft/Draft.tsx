'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { goTo } from '@/atlas/core';
import { checkLink, session } from '@/check/session';
import { headline } from '@/check/verify';
import { useWarm } from '@/check/warm';
import { Bookmark } from './Bookmark';
import first from './first-draft.json';
import { parseDraft, type Sentence } from './parse';
import { marksIn, MOST, runDraft, withNotes, type Pair } from './run';
import css from './Draft.module.css';

const SAVED = first as unknown as { text: string; saved: { date: string }; pairs: Pair[] };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const keyOf = (p: Pair) => `${p.sentence}-${p.id}`;
const needsLook = (p: Pair) => !!(p.none || p.against || p.retracted || p.rows?.some(r => r.status === 'different'));
/** A short draft is set large. A long one steps down, so that it stays one thing to look at. */
const size = (length: number) => (length > 900 ? 's' : length > 420 ? 'm' : 'l');

type Checked = { text: string; pairs: Pair[]; saved?: string };
/** Checks every cited sentence of a paragraph against the paper it cites. The first screen holds the draft, the second the route through its citations. */
export function Draft() {
  // It opens with the draft of this visit, or with our example.
  const last = session.draft as { text: string; result: Checked | null } | undefined;
  const [text, setText] = useState(last?.text ?? SAVED.text), [result, setResult] = useState<Checked | null>(last ? last.result : { text: SAVED.text, pairs: SAVED.pairs, saved: SAVED.saved.date });
  useEffect(() => { session.draft = { text, result }; }, [text, result]);
  useWarm();
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [copied, setCopied] = useState<'' | 'yes' | 'blocked'>(''), [picked, setPicked] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null), main = useRef<HTMLButtonElement>(null), area = useRef<HTMLTextAreaElement>(null), list = useRef<HTMLOListElement>(null), moved = useRef(false);
  useEffect(() => () => abort.current?.abort(), []);
  const shown = result?.text, sentences = useMemo(() => (shown === undefined ? [] : parseDraft(shown)), [shown]);
  // The button that was pressed is gone, so the keyboard goes on from what replaced it.
  useEffect(() => { if (moved.current) (busy || result ? main.current : area.current)?.focus({ preventScroll: true }); moved.current = false; }, [busy, !result]);

  const run = async () => {
    const list = parseDraft(text), cited = list.reduce((n, s) => n + s.ids.length, 0), mine = (abort.current = new AbortController());
    if (!cited && list.some(s => s.mixed)) return setMessage('Each sentence cites several papers, and we could not tell which words belong to which paper. Write one sentence for each paper.');
    if (!cited) return setMessage('We found no cited paper. Put a DOI after each claim, or paste your reference list or BibTeX under the paragraph.');
    moved.current = true; setBusy(true); setCopied(''); setPicked(null); setMessage('Opening the papers');
    try {
      const t0 = performance.now(), pairs = await runDraft(list, pairs => { setResult({ text, pairs }); setMessage(`Checked ${pairs.filter(p => p.state === 'done' || p.state === 'failed').length} of ${pairs.length}`); }, mine.signal);
      const read = pairs.filter(p => p.state === 'done').length;
      setMessage(`Checked ${read < pairs.length ? `${read} of ` : ''}${plural(pairs.length, 'citation')} on this device in ${((performance.now() - t0) / 1000).toFixed(1)} s.${cited > MOST ? ` We stopped after the first ${MOST}.` : ''}`);
    } catch (error) { setMessage(mine.signal.aborted ? 'Stopped.' : (error as Error).message); }
    finally { moved.current = document.activeElement === main.current; setBusy(false); }
  };
  const pairs = result?.pairs ?? [], flagged = pairs.filter(needsLook), finished = pairs.length > 0 && pairs.every(p => p.state === 'done' || p.state === 'failed');
  const lost = sentences.filter(s => s.cites && !s.ids.length && !s.mixed), unlinked = lost.length, mixed = sentences.filter(s => s.mixed).length, read = pairs.filter(p => p.state === 'done').length;
  // One entry is open at a time. The first one to read opens by itself, but not while results still come in.
  const open = pairs.find(p => keyOf(p) === picked) ?? (busy ? undefined : flagged[0]) ?? pairs[0];
  const length = result ? sentences.at(-1)?.end ?? result.text.length : text.length;

  /** Opens an entry of the list. On a narrow screen the entry above it closes, so the pressed name is held in its place. */
  const pick = (pair: Pair, from: HTMLElement) => {
    const top = from.getBoundingClientRect().top;
    flushSync(() => setPicked(keyOf(pair)));
    const shift = from.getBoundingClientRect().top - top;
    if (Math.abs(shift) > 1) window.scrollBy({ top: shift, behavior: 'instant' });
  };
  /** A cited sentence in the draft leads to its entry. */
  const follow = (sentence: number) => {
    const mine = pairs.filter(p => p.sentence === sentence), pair = mine.find(needsLook) ?? mine[0];
    flushSync(() => setPicked(keyOf(pair)));
    const name = list.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    name?.focus({ preventScroll: true });
    goTo(name && matchMedia('(max-width: 899px)').matches ? name : '#citations');
  };

  return (
    <section className={css.section} data-ground="ink" data-results={pairs.length > 0 || undefined} id="draft" aria-labelledby="draft-title">
      <div className={css.page}>
        <div className={css.head}>
          <h1 id="draft-title">Check a whole draft</h1>
          <p className={css.lead}>Paste a paragraph with its DOIs, or with its reference list or BibTeX underneath. We check each cited sentence against its own paper.</p>
        </div>
        {result ? <p className={css.text} data-size={size(length)}>{sentences.map((s, i) => { const mine = pairs.filter(p => p.sentence === i); return <span key={s.start}>{(result.text.slice(i ? sentences[i - 1].end : 0, s.start))}<Marked text={result.text} sentence={s} pairs={mine} onFollow={mine.length ? () => follow(i) : undefined} /></span>; })}</p>
          : <label className={css.edit}><span>Your draft</span><textarea ref={area} className={css.text} data-size={size(length)} value={text} onChange={e => setText(e.target.value)} rows={4} spellCheck={false} /></label>}
        <div className={css.run} data-stay={(result && size(length) === 's') || undefined}>
          {busy ? <button key="stop" ref={main} type="button" className="go" data-kind="stop" onClick={() => abort.current?.abort()}>Stop</button>
            : result ? <button key="new" ref={main} type="button" className="go" onClick={() => { moved.current = true; setText(result.saved ? '' : result.text); setResult(null); setPicked(null); setMessage(''); }}>{result.saved ? 'Check my own draft' : 'Edit the draft'}</button>
            : <button key="run" ref={main} type="button" className="go" onClick={() => void run()} disabled={text.trim().length < 20}>Check every citation</button>}
          {finished && !busy && <a className={css.down} href="#citations">See the findings</a>}
          {!result && <button type="button" className="quiet" onClick={() => { setText(SAVED.text); setMessage(''); }}>Use our example</button>}
          <p role="status">{message || (result?.saved ? `Saved output from our engine, run on ${result.saved}.` : 'Your draft stays on this device. Our server gets only the DOIs, or a title when a BibTeX entry has no DOI.')}</p>
        </div>
      </div>
      {pairs.length > 0 && <section className={css.results} id="citations" aria-label="Cited sentences">
        {finished && <h2 className={css.sum} data-long={!flagged.length || undefined}>{flagged.length ? `${plural(flagged.length, 'citation')} of ${pairs.length} ${flagged.length === 1 ? 'needs' : 'need'} a second look.` : read ? 'No difference found. That does not mean every claim is right.' : 'We could not open these papers, so nothing was checked.'}</h2>}
        {unlinked > 0 && <p className={css.missed}>{plural(unlinked, 'cited sentence')} {unlinked === 1 ? 'has' : 'have'} no DOI that we could match to one paper, so we did not check {unlinked === 1 ? 'it' : 'them'}: {lost.slice(0, 3).map(s => `\u201c${s.claim.length > 110 ? `${s.claim.slice(0, 110).replace(/\s+\S*$/, '')}\u2026` : s.claim}\u201d`).join(', ')}{unlinked > 3 && ` and ${unlinked - 3} more`}.</p>}
        {mixed > 0 && <p className={css.missed}>{plural(mixed, 'sentence')} {mixed === 1 ? 'cites' : 'cite'} several papers, and we could not tell which words belong to which paper, so we did not check {mixed === 1 ? 'it' : 'them'}.</p>}
        <ol ref={list} className={css.list} data-many={pairs.length > 4 || undefined} style={{ '--entries': pairs.length } as React.CSSProperties}>{pairs.map(p => <Item key={keyOf(p)} pair={p} stopped={!busy} open={p === open} onOpen={from => pick(p, from)} />)}</ol>
        {finished && flagged.length > 0 && !busy && <div className={css.foot}>
          <button type="button" className="go" onClick={() => void navigator.clipboard.writeText(withNotes(result!.text, sentences, pairs)).then(() => setCopied('yes'), () => setCopied('blocked'))}><span aria-live="polite">{copied === 'yes' ? 'Copied' : 'Copy the draft with notes'}</span></button>
          <p role="status">{copied === 'blocked' && 'Your browser blocked copying.'}</p>
        </div>}
      </section>}
      <Bookmark />
    </section>
  );
}

/** One sentence: the words that differ are red, and its citations are small, like the coordinates of a place. */
function Marked({ text, sentence, pairs, onFollow }: { text: string; sentence: Sentence; pairs: Pair[]; onFollow?: () => void }) {
  const out = []; let from = sentence.start;
  const parts = [...marksIn(text, sentence, pairs).map(([a, b]) => ({ a, b, red: true })), ...sentence.refs.map(([a, b]) => ({ a: Math.max(a, sentence.start), b: Math.min(b, sentence.end), red: false }))].sort((x, y) => x.a - y.a);
  for (const { a, b, red } of parts) {
    if (a < from || b <= a) continue;
    out.push(text.slice(from, a), red ? <mark key={a}>{text.slice(a, b)}</mark> : <span key={a} className={css.ref} data-short={b - a < 34 || undefined}>{text.slice(a, b)}</span>); from = b;
  }
  const words = <>{out}{text.slice(from, sentence.end)}</>;
  if (!onFollow) return <span data-cited={sentence.ids.length > 0}>{words}</span>;
  // A span, because a real button cannot wrap across lines with the text. Selecting words to copy them does not press it.
  return <span role="button" tabIndex={0} className={css.cited} data-cited="true" onClick={() => { if (getSelection()?.isCollapsed !== false) onFollow(); }} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onFollow(); } }}>{words}</span>;
}

function Item({ pair, stopped, open, onOpen }: { pair: Pair; stopped: boolean; open: boolean; onOpen: (from: HTMLElement) => void }) {
  const differs = pair.rows?.filter(r => r.status === 'different' && r.claim && r.paper) ?? [];
  const says = pair.state === 'done' ? (pair.retracted ? 'Retracted paper' : pair.against && !differs.length ? 'Check the direction' : pair.none && !differs.length ? 'Read this quote' : headline(pair.rows!, pair.coverage!)) : pair.state === 'failed' ? pair.error : stopped ? 'Not checked' : pair.state === 'reading' ? 'Reading' : 'Opening';
  return (
    <li data-state={pair.state} data-says={pair.retracted ? 'retracted' : differs.length ? 'differ' : undefined} data-long={(says?.length ?? 0) > 30 || undefined} data-flag={differs.length > 0 || pair.retracted ? 'red' : pair.none || pair.against ? 'read' : undefined}>
      <button type="button" aria-pressed={open} onClick={e => onOpen(e.currentTarget)}>
        <span className={css.name}>
          <b>{/^\d/.test(says ?? '') ? says!.split(/(?<=, )/).map(part => <span key={part}>{part}</span>) : says}</b> <span className={css.of}>{pair.claim}</span>
        </span>
      </button>
      <div className={css.sheet} hidden={!open}>
        <p className={css.claim}>{pair.claim}</p>
        {differs.map(r => <p key={r.key} className={css.proof}><em>{r.claim!.text}</em> The paper says: <Quote>{r.paper!.quote}</Quote></p>)}
        {pair.against && <p className={css.proof}>This sentence may point the other way: <Quote>{pair.against}</Quote></p>}
        {pair.none && <p className={css.proof}>The paper also reports finding no difference or no link: <Quote>{pair.none}</Quote></p>}
        <p className={css.meta}>{pair.retracted && <strong>Retracted. </strong>}{pair.title ?? pair.id}{pair.source && `, ${pair.source}`}.</p>
        {pair.state === 'done' && <Link className="quiet" href={checkLink(pair.claim, pair.id)} aria-label={`See all five conditions: ${pair.claim}`}>See all five conditions</Link>}
      </div>
    </li>
  );
}
const Quote = ({ children }: { children: string }) => <q data-size={children.length > 200 ? 's' : children.length > 70 ? 'm' : 'l'}>{children}</q>;
