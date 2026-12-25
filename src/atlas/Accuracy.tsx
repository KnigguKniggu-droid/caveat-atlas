'use client';
import './accuracy.css';
import Link from 'next/link';
import { useEffect, useRef, type CSSProperties } from 'react';
import { clamp, entering, goTo, onFrame, smooth, still, useScene } from './core';
import { SEALED, STRICTER, WIKIPEDIA } from '@/app/numbers';
import { COUNTS, WHO } from './accuracy-data';

const SAID = [
  <>times it said Different, it was right.</>,
  <>real differences were found. It misses most of them, so no red does not mean no problem.</>,
  <>times it said Same, it was right.</>,
];
/** Each claim, what the app says about it, and what the paper says. */
const MISTAKES = [
  [<>Claim: leafy parts of Paris were cooler &ldquo;during the 2022 heatwaves&rdquo;.</>, 'It says Same for the setting, because the year fits.', 'The study was in London.'],
  [<>Claim: &ldquo;an experiment that cut screen time&rdquo; made young children happier.</>, 'It says Same, because the paper is about screen time.', 'It was one survey, not an experiment.'],
];

export function Accuracy() {
  const root = useRef<HTMLElement>(null);
  useScene(root, () => import('./accuracy-scene'));
  // The paper is laid against the claim by the scroll, and drawn back when the scroll goes back. After a press the papers slide by themselves.
  useEffect(() => {
    const cases = root.current!.querySelector<HTMLElement>('.acc-cases')!, first = cases.querySelector<HTMLElement>('.acc-case')!, paper = first.querySelector<HTMLElement>('.acc-paper')!;
    const stop = onFrame(f => { const left = still() ? 0 : (1 - clamp((entering(first, f) - 0.05) / 0.5)) ** 2; paper.style.transform = left ? `translate3d(${(left * 80).toFixed(2)}%, 0, 0)` : ''; }, first);
    const press = (e: MouseEvent) => {
      const claim = (e.target as Element).closest('summary');
      if (!claim) return;
      stop(); paper.style.transform = ''; cases.dataset.pressed = '';
      // The other claim has closed, so the open one may stand partly outside the screen now.
      requestAnimationFrame(() => { const it = claim.closest('details')!, box = it.getBoundingClientRect(); if (it.open && (box.top < 64 || box.bottom > window.innerHeight)) { smooth()?.resize(); goTo(it); } });
    };
    cases.addEventListener('click', press);
    return () => { stop(); cases.removeEventListener('click', press); };
  }, []);
  return (
    <section id="accuracy" aria-labelledby="accuracy-title" className="acc" data-ground="yellow" data-scene="none" ref={root}>
      <div className="acc-pin">
        <div className="acc-stage">
          <canvas className="acc-canvas" aria-hidden="true" />
          <div className="acc-field" aria-hidden="true" />
          <h1 id="accuracy-title">How often is it right?</h1>
          <div className="acc-states counts">
            {COUNTS.map((c, i) => (
              <div className="acc-state" key={i} style={{ '--cols': c.cols, '--rows': Math.ceil(c.all / c.cols) } as CSSProperties}>
                <div className="acc-words">
                  <p><b>{c.right} <span>of {c.all}</span></b> <span className="acc-say">{SAID[i]}</span></p>
                  <p className="acc-key"><span><i data-on aria-hidden="true" />{c.yes} {c.right}</span> <span><i aria-hidden="true" />{c.no} {c.all - c.right}</span></p>
                </div>
                {/* One small square per judgement: filled first, then hollow. The words beside it carry the same count. */}
                <span className="acc-tiles" aria-hidden="true">{Array.from({ length: c.all }, (_, k) => <i key={k} data-on={k < c.right || undefined} />)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="acc-wrong" data-ground="ink">
        <h2>Two mistakes it still makes</h2>
        <div className="acc-cases">
          {MISTAKES.map(([claim, why, truth], i) => (
            <details className="acc-case" name="mistakes" open={i === 0} key={i}>
              <summary><h3>{claim}</h3></summary>
              <p className="acc-paper"><span className="acc-why">{why}</span>{' '}<span className="acc-truth">{truth}</span></p>
            </details>
          ))}
        </div>
      </div>

      <div className="acc-real" data-ground="ink">
        <h2>Real sentences are harder.</h2>
        <div className="acc-read">
          <p>We checked {WIKIPEDIA.sentences} sentences from {WIKIPEDIA.articles} Wikipedia articles against the paper each one cites. The app said Different {WIKIPEDIA.different} times, and two AI readers judged all {WIKIPEDIA.different} wrong.</p>
          <details className="more">
            <summary className="quiet">What we changed</summary>
            <p>For example, it read &ldquo;ill informed&rdquo; as an illness. One reader also judged {WIKIPEDIA.sameRead} of its Same marks: {WIKIPEDIA.sameRight} fit the paper. Most false alarms came from one rule, so we made it stricter. On {WIKIPEDIA.others} other Wikipedia sentences, the Different marks then fell from {WIKIPEDIA.before} to {WIKIPEDIA.after}. In our third blind test, Different was right {STRICTER.after.join(' of ')} times with the stricter rule and {STRICTER.before.join(' of ')} times without it. Always read the quote.</p>
          </details>
        </div>
        <div className="acc-next">
          <p>We tested it blind three times, on {SEALED.claims} new claims about {SEALED.papers} <span>open-access</span> papers.</p>
          <p>{WHO}</p>
          <Link className="go" href="/accuracy/tests">All tests</Link>
        </div>
      </div>
    </section>
  );
}
