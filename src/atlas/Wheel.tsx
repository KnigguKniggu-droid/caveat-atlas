'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type KeyboardEvent as ReactKey } from 'react';
import { LABELS, STATUS, type Status } from '@/check/types';
import { canGL, clamp, damp, onFrame, onMotion, outExpo, smooth, still, step, through, useScene } from './core';
import { DRUM, type Saved } from './data';
import { drum, LAST, position, progress, SLOT } from './wheel-turn';
import './wheel.css';


export function Wheel() {
  const root = useRef<HTMLElement>(null);
  const hold = useRef<HTMLDivElement>(null);
  const [front, setFront] = useState(0);
  useScene(root, () => import('./wheel-scene'));

  useEffect(() => {
    const el = root.current!, grip = hold.current!;
    const answers = [...el.querySelectorAll<HTMLElement>('.wheel-answer')];
    /* The drum needs room for the claim and its answer. A small window gets the plain list. On a phone the height changes when its bars slide away, so only a new width counts there. */
    let wide = 0;
    const fit = () => { wide = innerWidth; if (canGL() && !still() && innerHeight >= (wide < 1000 ? 600 : 560)) el.dataset.pin = ''; else { delete el.dataset.pin; answers.forEach(a => a.removeAttribute('style')); } };
    const resized = () => { if (innerWidth !== wide || wide >= 1000) fit(); };
    fit();
    const offMotion = onMotion(fit);
    window.addEventListener('resize', resized);

    let shown = -1, held = false;
    const stop = onFrame(f => {
      if (el.dataset.pin === undefined) return;
      if (el.dataset.scene === 'nogl') { delete el.dataset.pin; answers.forEach(a => a.removeAttribute('style')); return; }
      drum.pos = position(through(el, f));
      const box = el.getBoundingClientRect();
      drum.lead = still() ? 0 : 0.6 * (clamp((f.vh - box.bottom) / f.vh) ** 2 - clamp(box.top / f.vh) ** 2);
      if (!held) drum.over = Math.abs(drum.over) < 0.0005 ? 0 : damp(drum.over, 0, 11, f.dt);
      const near = Math.round(drum.pos);
      if (near !== shown) { shown = near; setFront(near); }
      answers.forEach((a, i) => {
        const away = i - drum.pos, on = 1 - step(0.3, 0.5, Math.abs(away));
        a.style.opacity = on.toFixed(3);
        a.style.visibility = on > 0.01 ? 'visible' : 'hidden';
        a.style.transform = on < 1 ? `translateY(${(f.vw < 1000 ? Math.abs(away) * 40 : away * 90).toFixed(1)}px)` : '';
      });
    }, el);

    /* A mouse or pen turns the drum by hand. A finger scrolls the page, which turns it too. */
    let from = 0, startY = 0, trail: [number, number][] = [];
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.button || el.dataset.pin === undefined) return;
      held = true; startY = e.clientY; from = drum.pos; trail = [[e.clientY, e.timeStamp]];
      grip.setPointerCapture(e.pointerId); grip.dataset.held = '';
      e.preventDefault();
    };
    const move = (e: PointerEvent) => {
      if (!held) return;
      trail.push([e.clientY, e.timeStamp]);
      while (trail.length > 2 && e.timeStamp - trail[0][1] > 90) trail.shift();
      const want = from - (e.clientY - startY) / (drum.radius * SLOT), kept = clamp(want, 0, LAST), past = want - kept;
      drum.over = (past * 0.55) / (1 + 1.6 * Math.abs(past));
      travel(el, kept, true);
    };
    const up = (e: PointerEvent) => {
      if (!held) return;
      held = false; delete grip.dataset.held;
      const [y0, t0] = trail[0], [y1, t1] = trail[trail.length - 1];
      const speed = e.timeStamp - t1 > 80 || t1 <= t0 ? 0 : (y1 - y0) / (t1 - t0);
      travel(el, clamp(Math.round(drum.pos - (speed * 190) / (drum.radius * SLOT)), 0, LAST));
    };
    /* Arrow keys work while the drum fills the screen. At either end the page has them back. */
    const key = (e: KeyboardEvent) => {
      const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (!by || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || el.dataset.pin === undefined) return;
      const at = document.activeElement;
      if (at && at !== document.body && (!el.contains(at) || at.closest('[data-inner-scroll]'))) return;
      const box = el.getBoundingClientRect();
      if (box.top > 1 || box.bottom < window.innerHeight - 1) return;
      const next = Math.round(drum.pos) + by;
      if (next < 0 || next > LAST) return;
      e.preventDefault(); travel(el, next);
    };
    grip.addEventListener('pointerdown', down); grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
    window.addEventListener('keydown', key);
    return () => {
      stop(); offMotion(); drum.over = 0; window.removeEventListener('resize', resized);
      grip.removeEventListener('pointerdown', down); grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
      window.removeEventListener('keydown', key);
    };
  }, []);

  // What a visitor opened under one claim is closed again when the next claim comes to the front.
  useEffect(() => {
    if (root.current!.dataset.pin === undefined) return;
    root.current!.querySelectorAll<HTMLDetailsElement>('li:not([aria-current]) details[open]').forEach(d => { d.open = false; });
  }, [front]);

  const arrows = (e: ReactKey<HTMLButtonElement>, i: number) => {
    const by = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0, next = i + by;
    if (!by || next < 0 || next > LAST) return;
    e.preventDefault();
    (e.currentTarget.parentElement!.children[next] as HTMLElement).focus({ preventScroll: true });
    travel(root.current!, next);
  };

  return (
    <section ref={root} className="wheel" data-ground="ink" aria-labelledby="wheel-title">
      <div className="wheel-head">
        <h1 id="wheel-title">Examples</h1>
        <p>Saved output from our engine, run on {DRUM[0].saved}.</p>
      </div>
      <div className="wheel-stage">
        <div ref={hold} className="wheel-hold" aria-hidden="true" />
        <ol className="wheel-list">
          {DRUM.map((s, i) => (
            <li key={s.slug} aria-current={i === front ? 'true' : undefined}>
              <h2 className="wheel-claim"><Claim of={s} /></h2>
              <Answer of={s} />
            </li>
          ))}
        </ol>
        <div className="wheel-names scale" role="group" aria-label="Examples">
          {DRUM.map((s, i) => <button key={s.slug} type="button" aria-pressed={i === front} onClick={() => travel(root.current!, i)} onKeyDown={e => arrows(e, i)}>{s.name}</button>)}
        </div>
      </div>
    </section>
  );
}

/** Turns the drum to a position by moving the page there. */
function travel(el: HTMLElement, pos: number, now = false) {
  const top = el.getBoundingClientRect().top + window.scrollY, y = top + progress(pos) * (el.offsetHeight - window.innerHeight), l = smooth();
  if (l) l.scrollTo(y, now ? { immediate: true, force: true } : { duration: 1, easing: outExpo });
  else window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
}

/** The claim with its checked words marked where they stand: a red block for Different, a line under Same. */
function Claim({ of }: { of: Saved }) {
  const marks = of.rows.filter(r => r.claim && (r.status === 'different' || r.status === 'same')).map(r => ({ at: of.claim.indexOf(r.claim!), text: r.claim!, status: r.status })).filter(m => m.at >= 0).sort((a, b) => a.at - b.at);
  let at = 0;
  return <>{marks.map(m => { const before = of.claim.slice(at, m.at); at = m.at + m.text.length; return <span key={m.at}>{before}<mark data-status={m.status}>{m.text}</mark></span>; })}{of.claim.slice(at)}</>;
}

/** One very long sentence stands on the drum by the words that decide it. The whole sentence is one press away. */
const SHORT: Record<string, [string, string]> = { 'blue-light': ['HeLa cells', 'tissue culture dishes'] };
function brief(slug: string, quote: string) {
  const [a, b] = SHORT[slug] ?? [];
  return a && b && quote.indexOf(a) >= 0 && quote.indexOf(b) > quote.indexOf(a) ? `${a} … ${b}` : quote;
}

type Row = Saved['rows'][number];
const Said = ({ row, quote = row.quote, why = true }: { row: Row; quote?: string | null; why?: boolean }) => (
  <div className="wheel-row" data-status={row.status}>
    <p className="wheel-mark"><b>{STATUS[row.status]}</b> {LABELS[row.key].name}</p>
    {quote && <blockquote data-size={quote.length < 60 ? 'l' : 'm'}>&ldquo;{quote}&rdquo;</blockquote>}
    {why && row.why && <p className="wheel-why">{row.why}</p>}
  </div>
);

/** The verdict with the paper's words. Without a red word, the shortest quote speaks and the others wait with the rest. */
function Answer({ of }: { of: Saved }) {
  const red = of.rows.filter(r => r.status === 'different'), same = of.rows.filter(r => r.status === 'same');
  const main = red.length ? red : [...same].sort((a, b) => (a.quote?.length ?? 0) - (b.quote?.length ?? 0)).slice(0, 1);
  const more = red.length ? red.filter(r => r.quote && brief(of.slug, r.quote) !== r.quote) : same.filter(r => !main.includes(r));
  const rest = (['same', 'not-stated', 'not-in-claim'] as Status[]).map(s => ({ s, names: of.rows.filter(r => r.status === s && !main.includes(r) && !more.includes(r)).map(r => LABELS[r.key].name) })).filter(r => r.names.length);
  return (
    <div className="wheel-answer">
      <div className="wheel-said">{main.map(r => <Said key={r.key} row={r} quote={r.quote && brief(of.slug, r.quote)} />)}</div>
      <div className="wheel-acts">
        {!red.length && <p className="wheel-note">No red does not mean no problem. The check misses many real differences, so read the quotes.</p>}
        <Link className="go" href={`/check#example=${of.slug}`}>Open this check</Link>
        <details className="more">
          <summary className="quiet">Other conditions and paper</summary>
          <div className="wheel-rest" data-inner-scroll="" data-long={more.length ? '' : undefined}>
            {more.map(r => <Said key={r.key} row={r} why={false} />)}
            <dl>{rest.map(r => <div key={r.s}><dt>{STATUS[r.s]}</dt><dd>{r.names.join(', ')}</dd></div>)}</dl>
            <p className="wheel-paper"><a href={of.paper.url} target="_blank" rel="noreferrer">{of.paper.title}</a><span>{of.paper.journal}, {of.paper.year}, {of.paper.licence}</span></p>
          </div>
        </details>
      </div>
    </div>
  );
}
