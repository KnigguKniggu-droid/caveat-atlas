'use client';

import { Fragment, useEffect, useRef, type CSSProperties } from 'react';
import { clamp, goTo, onFrame, still, step, type Cleanup } from './core';
import { SAVED } from './data';
import { COLUMNS, SPLIT, crestStyle, inkAt, layout, type Columns } from './statement-type';
import './statement.css';

/* Every line fills the column, so each has its own size: the column divided by the length of that line in em at its heaviest.
   The breaks are fixed per screen shape, so a word that swells can never fall to the next line. */
const WIDE = [23.8, 7.24, 6.86, 4.65], TALL = [10.35, 13.22, 5.3, 5.71, 2.89, 2.17, 2.28];
/** Two sentences. Each word, then its line on a wide screen and on a tall one. */
const LINES: [string, number, number][][] = [
  [['A', 0, 0], ['citation', 0, 0], ['checker', 0, 0], ['asks', 0, 1], ['if', 0, 1], ['the', 0, 1], ['paper', 0, 1], ['exists.', 0, 1]],
  [['This', 1, 2], ['asks', 1, 2], ['if', 1, 3], ['it', 1, 3], ['tested', 2, 3], ['what', 2, 4], ['you', 3, 5], ['say.', 3, 6]],
];
const SENTENCE = LINES.flat().map(([w]) => w).join(' ');
const COUNT = SENTENCE.replace(/ /g, '').length;
const HOLD = COUNT - 'testedwhatyousay.'.length;

function Line() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const letters = [...el.querySelectorAll<HTMLElement>('.st-l')], was = letters.map(l => l.style.fontVariationSettings);
    const stop = onFrame(f => {
      const flat = still();
      const mode = flat ? 'still' : 'live'; if (el.dataset.scene !== mode) el.dataset.scene = mode;
      const box = el.getBoundingClientRect(), lead = f.vh * 0.85;
      const p = flat ? 1 : clamp((lead - box.top) / Math.max(1, box.height - f.vh + lead) / 0.9);
      letters.forEach((l, i) => { const now = crestStyle(inkAt(i, p, COUNT, HOLD)); if (now !== was[i]) l.style.fontVariationSettings = was[i] = now; });
    }, el);
    return stop;
  }, []);
  let at = 0;
  return (
    <div className="st-line" data-ground="blue" ref={root}>
      <h1 className="st-stage">
        <span className="visually-hidden">{SENTENCE}</span>
        {LINES.map((words, s) => (
          <span className="st-words" aria-hidden="true" key={s}>
            {words.map(([word, wide, tall], i) => {
              const next = words[i + 1], held = at >= HOLD;
              return (
                <Fragment key={i}>
                  <span className={held ? 'st-word st-held' : 'st-word'} style={{ '--w': WIDE[wide], '--t': TALL[tall] } as CSSProperties}>
                    {[...word].map((c, k) => { const n = at++; return <span className="st-l" key={k} style={{ fontVariationSettings: crestStyle(n >= HOLD ? 1 : 0) }}>{c}</span>; })}{' '}
                  </span>
                  {next && next[1] !== wide && <br className="st-wide" />}
                  {next && next[2] !== tall && <br className="st-tall" />}
                </Fragment>
              );
            })}
          </span>
        ))}
      </h1>
    </div>
  );
}

const saved = SAVED.find(s => s.slug === 'fasting')!;
const people = saved.rows.find(r => r.key === 'population')!;
const [before, after] = saved.claim.split(people.claim!);

const paint = (svg: SVGSVGElement, c: Columns) => {
  svg.querySelectorAll('g').forEach((g, i) => {
    const { red, old, fresh } = c[i], [r, a, b] = g.children;
    r.setAttribute('x', red[0]); r.setAttribute('y', red[1]); r.setAttribute('width', red[2]); r.setAttribute('height', red[3]);
    a.setAttribute('transform', old); b.setAttribute('transform', fresh);
  });
};

function Swap() {
  const root = useRef<HTMLDivElement>(null), end = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const svg = el.querySelector('svg')!, panel = el.querySelector<HTMLElement>('.st-paper')!, word = el.querySelector<HTMLElement>('.st-women')!;
    let share = 0, last = '';
    const measure = () => { share = panel.offsetHeight / Math.max(1, svg.clientHeight); last = ''; };
    const watch = new ResizeObserver(measure);
    watch.observe(panel); watch.observe(svg);
    const stop: Cleanup = onFrame(f => {
      const flat = still();
      const mode = flat ? 'still' : 'live'; if (el.dataset.scene !== mode) el.dataset.scene = mode;
      const box = el.getBoundingClientRect(), p = clamp(-box.top / Math.max(1, box.height - f.vh)), enter = clamp(1 - box.top / f.vh);
      const key = flat ? 'still' : `${p.toFixed(4)} ${enter.toFixed(4)}`;
      if (key === last) return;
      last = key;
      if (flat) { paint(svg, SPLIT); panel.style.transform = ''; word.style.setProperty('--k', '1'); return; }
      const turn = clamp((p - 0.1) / 0.62), room = step(0.5, 0.8, p);
      paint(svg, layout(turn, enter, 100 * (1 - share * room)));
      panel.style.transform = `translate3d(0, ${((1 - room) * 100).toFixed(2)}%, 0)`;
      word.style.setProperty('--k', step(0.62, 0.8, p).toFixed(3));
    }, el);
    return () => { stop(); watch.disconnect(); };
  }, []);
  const { paper } = saved;
  return (
    <div className="st-swap" data-ground="yellow" data-bar="away" ref={root}>
      <div className="st-screen">
        <p className="st-claim">{before}<span className="st-women" data-word={people.claim}>{people.claim}</span>{after}</p>
        <svg className="st-type" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {COLUMNS.map(([a, b], i) => (
            <g key={i}>
              <rect x={SPLIT[i].red[0]} y={SPLIT[i].red[1]} width={SPLIT[i].red[2]} height={SPLIT[i].red[3]} />
              <text transform={SPLIT[i].old}>{a}</text>
              <text transform={SPLIT[i].fresh}>{b}</text>
            </g>
          ))}
        </svg>
        <div className="st-paper">
          <div>
            <blockquote>&ldquo;{people.quote}&rdquo;</blockquote>
            <p className="st-why">{people.why}</p>
          </div>
          <details className="more st-credit"><summary className="quiet">Source</summary><p><a href={paper.url} onFocus={e => { if (!still() && end.current && e.currentTarget.matches(':focus-visible')) goTo(end.current, true); }}>{paper.title}</a>. {paper.authors}. {paper.journal}, {paper.year}. {paper.licence}.</p></details>
        </div>
      </div>
      <span className="st-end" ref={end} aria-hidden="true" />
    </div>
  );
}

export function Statement() {
  return <section className="statement" data-ground="paper"><Line /><Swap /></section>;
}
