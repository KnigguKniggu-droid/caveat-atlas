'use client';
import './reading.css';
import { useEffect, useRef, useState } from 'react';
import { STATUS } from '@/check/types';
import { clamp, onFrame, onMotion, step, still, through, useScene } from './core';
import { SAVED, trace, type Trace } from './data';
import { COLUMNS, STEPS, TIMES, TRAP, kept, layout, place, untitled } from './reading-plan';

const saved = SAVED[0], people = saved.rows[0];
const QUESTION = 'Who or what took part in the study?';
const FOUND = 'Forty university students in their early twenties took part in the study at the Developmental Neuroscience Laboratory, Norwegian University of Science and Technology (NTNU).';

/** Marks the names of the other studies that follow the words about memory. */
const cited = (t: string) => { const a = t.indexOf('(Longcamp'), b = t.indexOf('2014)') + 5; return a < 0 || b < 5 ? t : <>{t.slice(0, a)}<mark>{t.slice(a, b)}</mark>{t.slice(b)}</>; };

export function Reading() {
  const root = useRef<HTMLElement>(null);
  const [run, setRun] = useState<Trace | null>(null);
  const [at, setAt] = useState(32);
  useScene(root, () => import('./reading-scene'));

  useEffect(() => {
    let gone = false;
    trace('handwriting').then(t => { if (!gone) setRun(t); }).catch(() => {});
    return () => { gone = true; };
  }, []);

  // The words follow the scroll here, so they work before the scene has loaded.
  useEffect(() => {
    const el = root.current!, parts = [...el.querySelectorAll<HTMLElement>('[data-from]')], bars = [...el.querySelectorAll<HTMLElement>('.reading-scale i')];
    let last = -1;
    const off = onMotion(() => { last = -1; });
    const stop = onFrame(f => {
      if (still()) return;
      const p = through(el, f);
      if (p === last) return;
      last = p;
      bars.forEach((bar, i) => bar.style.setProperty('--k', clamp((p - STEPS[i][0]) / (Math.min(STEPS[i][1], 0.96) - STEPS[i][0])).toFixed(3)));
      for (const part of parts) {
        const a = +part.dataset.from!, b = +part.dataset.to!;
        const come = a <= 0 ? 1 : step(a, a + 0.022, p), go = b >= 1 ? 0 : step(b - 0.022, b, p);
        part.style.setProperty('--o', (come * (1 - go)).toFixed(3));
        part.style.setProperty('--y', `${((1 - come) * 26 - go * 26).toFixed(1)}px`);
        part.dataset.on = come * (1 - go) > 0.02 ? 'yes' : 'no';
      }
    }, el);
    return () => { off(); stop(); };
  }, []);

  useEffect(() => {
    const el = root.current!;
    const pick = (e: Event) => setAt((e as CustomEvent<number>).detail);
    el.addEventListener('sentence', pick);
    return () => el.removeEventListener('sentence', pick);
  }, []);
  useEffect(() => { if (root.current) root.current.dataset.line = String(at); }, [at]);

  const line = run?.sentences[at];
  const trap = run ? [...run.sentences].sort((a, b) => b.score - a.score)[0] : null;
  const spots = run ? layout(run.sentences) : [];
  return (
    <section className="reading" id="how" data-ground="ink" aria-labelledby="how-title" ref={root}>
      <div className="reading-stage">
        <div className="reading-canvas" aria-hidden="true" />
        <h2 id="how-title" data-from="0" data-to={TIMES.title}>What the AI does, and what it may not do</h2>
        <ol className="reading-steps">
          <li data-from={STEPS[0][0]} data-to={STEPS[0][1]}>
            <div className="reading-say">
              <b>AI ranks the sentences.</b> <span>A small language model on your device finds the lines of the paper that deal with your claim.</span>
            </div>
            <div className="reading-fig reading-fig-lines">
              <svg className="reading-lines" viewBox={`0 0 ${COLUMNS * 100} 122`} aria-hidden="true">
                {run?.sentences.map((s, i) => <rect key={s.id} x={spots[i].col * 100} y={spots[i].row * 2 + 1} width={spots[i].len * 92} height="1.1" className={s === trap ? 'top' : kept(s) ? 'kept' : 'left'} />)}
              </svg>
              <div className="reading-swap">
                <div className="reading-trap" data-from={TRAP.say} data-to={TRAP.done}>
                  <blockquote>{cited(trap ? untitled(trap) : 'Be that as it may, handwriting training has not only been found to improve spelling accuracy (Cunningham and Stanovich, 1990) and better memory and recall (Longcamp et al., 2006; Smoker et al., 2009; Mueller and Oppenheimer, 2014), but also to facilitate letter recognition and understanding (Longcamp et al., 2005, 2008; Li and James, 2016).')}</blockquote>
                  <p>The closest sentence to the claim is from the introduction. It cites other studies.</p>
                  <p className="reading-so" data-from={TRAP.so} data-to="1">So it is not used as proof.</p>
                </div>
                <div className="reading-pick" data-from={TRAP.done} data-to="1">
                  <label htmlFor="reading-range">Sentence {at + 1} of {run?.sentences.length ?? 175}{line ? `, ${place(line)}` : ''}</label>
                  <input id="reading-range" type="range" min={0} max={(run?.sentences.length ?? 175) - 1} value={at} onChange={e => setAt(+e.target.value)}
                    onFocus={e => { const el = root.current; if (still() || !el || !e.currentTarget.matches(':focus-visible')) return; const r = el.getBoundingClientRect(); if (r.height > innerHeight * 2) scrollTo({ top: r.top + scrollY + 0.49 * (r.height - innerHeight), behavior: 'instant' }); }} aria-valuetext={line?.text} />
                  <p>{line ? untitled(line) : FOUND}</p>
                </div>
              </div>
            </div>
          </li>
          <li data-from={STEPS[1][0]} data-to={STEPS[1][1]}>
            <div className="reading-say"><b>AI picks the words.</b> <span>A second model marks the exact words to show, such as who took part.</span></div>
            <div className="reading-fig reading-sheet reading-asked">
              <p>{QUESTION}</p>
              <p className="reading-big"><mark>Forty university students</mark> <small>10.72 above no answer</small></p>
              <p className="reading-second">36 university students <small>3.00 above no answer</small></p>
            </div>
          </li>
          <li data-from={STEPS[2][0]} data-to={STEPS[2][1]}>
            <div className="reading-say"><b>Rules decide.</b> <span>Written rules, not the AI, say Same or Different. Unclear cases become Not confirmed.</span></div>
            <div className="reading-fig reading-sheet">
              <p className="reading-big">{people.claim}</p>
              <p className="reading-big">university students</p>
              <p className="reading-different">{STATUS[people.status]}</p>
              <p>{people.why}</p>
            </div>
          </li>
          <li data-from={STEPS[3][0]} data-to={STEPS[3][1]}>
            <div className="reading-say"><b>Code checks the quote.</b></div>
            <div className="reading-fig reading-sheet reading-proof">
              <p><mark>{people.quote}</mark>{FOUND.slice(people.quote!.length)}</p>
            </div>
          </li>
        </ol>
        <div className="reading-scale" aria-hidden="true" data-from={STEPS[0][0]} data-to="1">{STEPS.map(([from, to]) => <i key={from} style={{ flexGrow: to - from }} />)}</div>
        <details className="more reading-credit" data-from={STEPS[0][0]} data-to="1">
          <summary className="quiet">Source</summary>
          <p>
          <span>175 sentences with figure captions, 95 compared, 3 model calls. We ranked all 175 for this picture only.</span>{' '}
          <span>Paper: <a href={saved.paper.url}>{saved.paper.title}</a>, {saved.paper.authors}, {saved.paper.journal}, {saved.paper.year}, {saved.paper.licence}</span>
          </p>
        </details>
      </div>
    </section>
  );
}
