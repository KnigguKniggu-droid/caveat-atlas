import { clamp, lerp, outExpo } from './core';

/** Cuts the quote into one strip of paper for each line. The wrong words are struck first, then every strip slides sideways off the sheet. */
type Strip = { el: HTMLElement; bars: { el: HTMLElement; old: boolean }[]; x: number; from: number };
const STRIKE = 0.5, HOLD = 0.95, GAP = 0.11, OUT = 1.05, BACK = 0.8, END = 9;
/** How far each strip goes, as a share of the stage. The start of every line stays on the screen, so it can still be read. */
const FAR = [0.3, 0.52, 0.38, 0.6, 0.45];

export function letters(stage: HTMLElement, quote: HTMLElement) {
  const layer = stage.querySelector<HTMLElement>('.thrown-strips')!;
  let strips: Strip[] = [], struck = new Set<number>(), before = new Set<number>(), out = false, clock = END, W = 1, awake = false;

  const make = (name: string, top: number, high: number) => { const el = document.createElement('div'); el.className = name; el.style.top = `${top}px`; el.style.height = `${high}px`; return el; };

  /** Reads where the lines break and copies each one onto its own strip. A strip that is already out stays out. */
  function measure() {
    W = stage.clientWidth;
    const rows: { top: number; words: HTMLElement[] }[] = [];
    quote.querySelectorAll<HTMLElement>('.thrown-word').forEach(word => {
      const top = word.offsetTop, row = rows[rows.length - 1];
      if (row && Math.abs(row.top - top) < 4) row.words.push(word); else rows.push({ top, words: [word] });
    });
    const high = quote.clientHeight / Math.max(1, rows.length), now = strips;
    layer.replaceChildren();
    strips = rows.map((row, i) => {
      const el = make('thrown-strip', i * high, high), text = document.createElement('span'), bars: Strip['bars'] = [];
      row.words.forEach((word, n) => { if (n) text.append(' '); text.append(word.cloneNode(true)); });
      el.append(text); layer.append(make('thrown-hole', i * high, high), el);
      text.querySelectorAll<HTMLElement>('.thrown-word').forEach(word => {
        const ids = [...word.querySelectorAll<HTMLElement>('[data-id]')].map(c => Number(c.dataset.id));
        if (!ids.some(id => struck.has(id))) return;
        const bar = document.createElement('i'); bar.style.left = `${word.offsetLeft}px`; bar.style.width = `${word.offsetWidth}px`;
        el.append(bar); bars.push({ el: bar, old: ids.every(id => before.has(id)) });
      });
      const x = now[i]?.x ?? (now.length && out ? 1 : 0);
      return { el, bars, x, from: now[i]?.from ?? x };
    });
    awake = true; frame(0);
  }
  const turn = (to: boolean) => { out = to; clock = 0; for (const s of strips) s.from = s.x; awake = true; };

  /** Strikes the words with these letters, then lets the strips go. */
  function release(wrong: Set<number>) { before = struck; struck = wrong; measure(); turn(true); }
  function restore(now = false) {
    before = struck = new Set();
    measure();
    if (strips.some(s => s.x > 0)) turn(false); else out = false;
    if (now) settle();
  }

  function frame(dt: number) {
    if (!awake) return;
    clock += dt;
    let moving = clock < STRIKE, cut = 0;
    const line = out ? outExpo(clamp(clock / STRIKE)) : 0;
    strips.forEach((s, i) => {
      const t = clamp(out ? (clock - HOLD - i * GAP) / OUT : (clock - i * 0.06) / BACK);
      s.x = lerp(s.from, out ? 1 : 0, outExpo(t)); if (t < 1) moving = true;
      cut = Math.max(cut, clamp(s.x * 12), line);
      s.el.style.transform = `translateX(${(s.x * FAR[i % FAR.length] * W).toFixed(1)}px)`;
      for (const b of s.bars) b.el.style.transform = `scaleX(${b.old ? 1 : line.toFixed(3)})`;
    });
    layer.style.setProperty('--cut', cut.toFixed(3));
    stage.toggleAttribute('data-cut', cut > 0);
    if (!moving) awake = false;
  }
  /** Shows the finished state at once. */
  function settle() { clock = END; awake = true; frame(0); }

  return { measure, release, restore, frame, settle, clear() { layer.replaceChildren(); strips = []; stage.removeAttribute('data-cut'); } };
}
