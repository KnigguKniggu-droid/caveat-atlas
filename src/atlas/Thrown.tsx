'use client';
import './thrown.css';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { onFrame, onMotion, still } from './core';
import { SAVED, trace } from './data';
import { letters } from './thrown-engine';

const EXACT = 'Forty university students in their early twenties took part in the study';
/** The paper's whole sentence, s33 in public/examples/trace/handwriting.json. The check itself reads the full text. */
const SENTENCE = `${EXACT} at the Developmental Neuroscience Laboratory, Norwegian University of Science and Technology (NTNU).`;
const SWAPS = [['university', 'school'], ['Forty', 'Fifty'], ['twenties', 'thirties']] as const;
const KEPT = 'In the paper, word for word.', GONE = 'Not in the paper word for word. Thrown away.';
const PAPER = SAVED.find(s => s.slug === 'handwriting')?.paper;
type Char = { id: number; ch: string };
const START: Char[] = [...EXACT].map((ch, id) => ({ id, ch }));
const useLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Keeps every letter that did not change, so a struck letter stays the same letter. */
function change(old: Char[], text: string, next: { current: number }): Char[] {
  const now = [...text];
  let a = 0, z = 0;
  while (a < old.length && a < now.length && old[a].ch === now[a]) a++;
  while (z < old.length - a && z < now.length - a && old[old.length - 1 - z].ch === now[now.length - 1 - z]) z++;
  return [...old.slice(0, a), ...now.slice(a, now.length - z).map(ch => ({ id: next.current++, ch })), ...old.slice(old.length - z)];
}
function words(chars: Char[]) {
  const out: Char[][] = [[]];
  for (const c of chars) if (/\s/.test(c.ch)) out.push([]); else out[out.length - 1].push(c);
  return out.filter(w => w.length);
}

/** The letters of every word that does not stand in the paper's quote at that place. */
function wrong(chars: Char[]) {
  const a = EXACT.split(' '), list = words(chars), b = list.map(w => w.map(c => c.ch).join(''));
  const best = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i][j] = a[i] === b[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  const ids = new Set<number>();
  for (let i = 0, j = 0; j < b.length;) {
    if (i < a.length && a[i] === b[j]) { i++; j++; } else if (i < a.length && best[i + 1][j] >= best[i][j + 1]) i++; else { list[j].forEach(c => ids.add(c.id)); j++; }
  }
  return ids;
}

export function Thrown() {
  const stage = useRef<HTMLDivElement>(null), quote = useRef<HTMLParagraphElement>(null);
  const engine = useRef<ReturnType<typeof letters> | null>(null);
  const next = useRef(1000), touched = useRef(false), first = useRef(true);
  const [chars, setChars] = useState(START);
  const [kept, setKept] = useState(true), [say, setSay] = useState(KEPT);
  const text = chars.map(c => c.ch).join('');

  const write = useCallback((value: string) => setChars(old => change(old, value.replace(/\s*\n\s*/g, ' '), next)), []);
  const swap = useCallback((from: string, to: string) => setChars(old => change(old, old.map(c => c.ch).join('').replace(from, to), next)), []);

  useEffect(() => {
    const root = stage.current!, e = engine.current = letters(root, quote.current!);
    let gone = false, seen = 0, played = false;
    root.dataset.scene = 'live';
    e.measure();
    document.fonts.ready.then(() => { if (!gone) e.measure(); });
    const size = new ResizeObserver(() => e.measure());
    size.observe(root); size.observe(quote.current!);
    const stop = onFrame(f => {
      e.frame(f.dt);
      if (played || touched.current || still()) return;
      const r = root.getBoundingClientRect();
      seen = r.top < f.vh * 0.3 && r.bottom > f.vh * 0.7 ? seen + f.dt : 0;
      if (seen > 1.1) { played = true; swap('university', 'school'); }
    }, root);
    const off = onMotion(() => { if (still()) e.settle(); });
    return () => { gone = true; stop(); off(); size.disconnect(); e.clear(); engine.current = null; };
  }, [swap]);

  useLayout(() => { engine.current?.measure(); }, [chars]);

  useEffect(() => {
    if (first.current && text === EXACT) return;
    first.current = false;
    let gone = false;
    const timer = setTimeout(async () => {
      try {
        const paper = await trace('handwriting');
        if (gone) return;
        const asked = text.trim(), found = !!asked && paper.sentences.some(s => s.text.includes(asked));
        setKept(found); setSay(!asked ? 'Nothing to check.' : found ? KEPT : GONE);
        const e = engine.current;
        if (!e) return;
        if (found) e.restore(still()); else { e.release(wrong(chars)); if (still()) e.settle(); }
      } catch (error) { if (!gone) setSay((error as Error).message); }
    }, 420);
    return () => { gone = true; clearTimeout(timer); };
  }, [chars, text]);

  return (
    <section className="thrown" data-ground="ink" aria-labelledby="thrown-title">
      <h2 id="thrown-title">A quote that is not in the paper word for word is thrown away.</h2>
      <div className="thrown-stage" ref={stage} data-kept={kept} onFocus={() => { touched.current = true; }} onPointerDown={() => { touched.current = true; }}>
        <div className="thrown-desk">
          <div className="thrown-edit">
            <label htmlFor="thrown-quote">Edit the quote</label>
            <textarea id="thrown-quote" rows={1} maxLength={110} spellCheck={false} autoComplete="off" value={text} aria-describedby="thrown-say"
              onChange={e => write(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} />
          </div>
          <div className="thrown-swaps" role="group" aria-label="Change one word">
            {SWAPS.map(([a, b]) => { const is = text.includes(b), from = is ? b : a, to = is ? a : b; return (
              <button key={a} type="button" aria-disabled={!text.includes(from)} data-on={is} onClick={() => { if (text.includes(from)) swap(from, to); }}><Word is={from} own={!is} /> <span className="visually-hidden">to</span><i className="thrown-arrow" aria-hidden="true" /> <Word is={to} own={is} /></button>
            ); })}
            <button type="button" className="quiet thrown-back" aria-disabled={text === EXACT} onClick={() => write(EXACT)}>Put it back</button>
          </div>
        </div>
        <div className="thrown-sheet">
          <div className="thrown-print" aria-hidden="true">
            <p className="thrown-quote" ref={quote}>
              {words(chars).map(w => <span key={w[0].id} className="thrown-word">{w.map(c => <span key={c.id} data-id={c.id}>{c.ch}</span>)}</span>).flatMap((w, i) => (i ? [' ', w] : [w]))}
            </p>
            <div className="thrown-strips" />
          </div>
          <details className="more">
            <summary className="quiet">Source</summary>
            <div className="thrown-source">
              <p className="thrown-sentence">{SENTENCE}</p>
              {PAPER && <p><b>{PAPER.title}</b><br />{PAPER.journal}, {PAPER.year}</p>}
            </div>
          </details>
        </div>
        <p className="thrown-say" id="thrown-say" role="status" aria-live="polite">{say}</p>
      </div>
    </section>
  );
}

/** A word of the paper is set in the face of the paper, a word of ours in the face of the page. */
function Word({ is, own }: { is: string; own: boolean }) { return <span className={own ? 'thrown-theirs' : 'thrown-ours'}>{is}</span>; }
