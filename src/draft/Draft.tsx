'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { headline } from '@/check/verify';
import { Bookmark } from './Bookmark';
import first from './first-draft.json';
import { parseDraft, type Sentence } from './parse';
import { MOST, runDraft, withNotes, type Pair } from './run';
import css from './Draft.module.css';

const SAVED = first as unknown as { text: string; saved: { date: string }; pairs: Pair[] };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Checks every cited sentence of a paragraph against the paper it cites. */
export function Draft() {
  const [text, setText] = useState(SAVED.text), [result, setResult] = useState<{ text: string; pairs: Pair[]; saved?: string } | null>({ text: SAVED.text, pairs: SAVED.pairs, saved: SAVED.saved.date });
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [copied, setCopied] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const sentences = useMemo(() => parseDraft(result?.text ?? text), [result, text]);

  const run = async () => {
    const list = parseDraft(text), cited = list.reduce((n, s) => n + s.ids.length, 0), mine = (abort.current = new AbortController());
    if (!cited) return setMessage('We found no cited paper. Put a DOI after each claim, or paste your reference list or BibTeX under the paragraph.');
    setBusy(true); setCopied(false); setMessage('Opening the papers');
    try {
      const t0 = performance.now(), pairs = await runDraft(list, pairs => { setResult({ text, pairs }); setMessage(`Checked ${pairs.filter(p => p.state === 'done' || p.state === 'failed').length} of ${pairs.length}`); }, mine.signal);
      setMessage(`Checked ${plural(pairs.length, 'citation')} on this device in ${((performance.now() - t0) / 1000).toFixed(1)} s.${cited > MOST ? ` We stopped after the first ${MOST}.` : ''}`);
    } catch (error) { setMessage(mine.signal.aborted ? 'Stopped.' : (error as Error).message); }
    finally { setBusy(false); }
  };
  const pairs = result?.pairs ?? [], flagged = pairs.filter(p => p.none || p.against || p.retracted || p.rows?.some(r => r.status === 'different')), finished = pairs.length > 0 && pairs.every(p => p.state === 'done' || p.state === 'failed');
  const unlinked = sentences.filter(s => s.cites && !s.ids.length).length;

  return (
    <section className={css.section} id="draft" aria-labelledby="draft-title">
      <h2 id="draft-title">Check a whole draft</h2>
      <p className={css.lead}>Paste a paragraph with its DOIs, or with its reference list or BibTeX underneath. We check each cited sentence against its own paper.</p>
      {result ? <p className={css.text}>{sentences.map((s, i) => <span key={s.start}>{(result.text.slice(i ? sentences[i - 1].end : 0, s.start))}<Marked text={result.text} sentence={s} pairs={pairs.filter(p => p.sentence === i)} /></span>)}</p>
        : <label className={css.edit}><span>Your draft</span><textarea value={text} onChange={e => setText(e.target.value)} rows={8} spellCheck={false} /></label>}
      <div className={css.run}>
        {busy ? <button key="stop" type="button" className="go" onClick={() => abort.current?.abort()}>Stop</button>
          : result ? <button key="new" type="button" className="go" onClick={() => { setText(result.saved ? '' : result.text); setResult(null); setMessage(''); }}>{result.saved ? 'Check my own draft' : 'Edit the draft'}</button>
          : <button key="run" type="button" className="go" onClick={() => void run()} disabled={text.trim().length < 20}>Check every citation</button>}
        {finished && flagged.length > 0 && !busy && <button type="button" className={css.plain} onClick={() => void navigator.clipboard.writeText(withNotes(result!.text, sentences, pairs)).then(() => setCopied(true), () => setMessage('Your browser blocked copying.'))}>{copied ? 'Copied' : 'Copy the draft with notes'}</button>}
        {!result && <button type="button" className={css.plain} onClick={() => { setText(SAVED.text); setMessage(''); }}>Use our example</button>}
        <p role="status">{message || (result?.saved ? `Saved output from our engine, run on ${result.saved}.` : 'Your draft stays on this device. Our server gets only the DOIs, or a title when a reference has no DOI.')}</p>
      </div>
      {pairs.length > 0 && <>
        {finished && <h3 className={css.sum}>{flagged.length ? `${plural(flagged.length, 'citation')} of ${pairs.length} ${flagged.length === 1 ? 'needs' : 'need'} a second look.` : 'No difference found. That does not mean every claim is right.'}</h3>}
        {unlinked > 0 && <p>{plural(unlinked, 'cited sentence')} {unlinked === 1 ? 'has' : 'have'} no DOI that we could match, so we did not check {unlinked === 1 ? 'it' : 'them'}.</p>}
        <ol className={css.list}>{pairs.map(p => <Item key={`${p.sentence}-${p.id}`} pair={p} />)}</ol>
      </>}
      <Bookmark />
    </section>
  );
}

/** One sentence with the words that differ set in red. */
function Marked({ text, sentence, pairs }: { text: string; sentence: Sentence; pairs: Pair[] }) {
  const own = text.slice(sentence.start, sentence.end);
  const spots = pairs.flatMap(p => p.rows ?? []).filter(r => r.status === 'different' && r.claim).map(r => ({ at: own.toLowerCase().indexOf(r.claim!.text.toLowerCase()), length: r.claim!.text.length })).filter(x => x.at >= 0).sort((a, b) => a.at - b.at);
  const out = []; let from = 0;
  for (const { at, length } of spots) { if (at < from) continue; out.push(own.slice(from, at), <mark key={at}>{own.slice(at, at + length)}</mark>); from = at + length; }
  return <span data-cited={sentence.ids.length > 0}>{out}{own.slice(from)}</span>;
}

function Item({ pair }: { pair: Pair }) {
  const differs = pair.rows?.filter(r => r.status === 'different' && r.claim && r.paper) ?? [];
  return (
    <li data-state={pair.state} data-flag={differs.length > 0 || pair.retracted ? 'red' : pair.none || pair.against ? 'read' : undefined}>
      <b>{pair.state === 'done' ? (pair.retracted ? 'Retracted paper' : pair.against && !differs.length ? 'Check the direction' : pair.none && !differs.length ? 'Read this quote' : headline(pair.rows!, pair.coverage!)) : pair.state === 'failed' ? pair.error : pair.state === 'reading' ? 'Reading' : 'Opening'}</b>
      <div>
        <p>{pair.claim}</p>
        {differs.map(r => <p key={r.key} className={css.proof}><em>{r.claim!.text}</em> The paper says: <q>{r.paper!.quote}</q></p>)}
        {pair.against && <p className={css.proof}>The paper seems to say the opposite direction: <q>{pair.against}</q></p>}
        {pair.none && <p className={css.proof}>The paper also reports finding no difference or no link: <q>{pair.none}</q></p>}
        <p className={css.meta}>{pair.retracted && <strong>Retracted. </strong>}{pair.title ?? pair.id}{pair.source && `, ${pair.source}`}. {pair.state === 'done' && <a href={`#${new URLSearchParams({ claim: pair.claim, paper: pair.id })}`}>See all five conditions</a>}</p>
      </div>
    </li>
  );
}
