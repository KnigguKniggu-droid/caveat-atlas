import { clamp, damp, onFrame, step, still, type Cleanup } from './core';

/**
 * CAVEAT ATLAS, measured from Zalando Sans Expanded at weight 900, in em.
 * [letter, distance to the next letter with kerning and .045 em closer, the letter's own width]
 * A light letter is narrower, so it stands in the middle of its box and the line never moves.
 */
export type Letter = [string, number, number];
export const WORDS: Letter[][] = [
  [['C', 0.876, 0.962], ['A', 0.77, 0.967], ['V', 0.938, 0.983], ['E', 0.777, 0.822], ['A', 0.784, 0.967], ['T', 0.852, 0.852]],
  [['A', 0.784, 0.967], ['T', 0.807, 0.852], ['L', 0.722, 0.759], ['A', 0.898, 0.967], ['S', 0.88, 0.88]],
];
/** The space with its kerning, .09 em closer. The whole line is 9.235 em. */
export const SPACE = 0.147;
export const widthOf = (word: Letter[]) => word.reduce((sum, l) => sum + l[1], 0);

/** Letters go light under the pointer and come back to full weight behind it. Arriving at the page end sets them one by one. */
export function wave(mark: HTMLElement): Cleanup {
  const letters = [...mark.querySelectorAll<HTMLElement>('[data-letter]')];
  const now = letters.map(() => 0), shown = letters.map(() => -1);
  let mid: { x: number; y: number }[] = [], size = 0, px = -1e5, py = -1e5;
  const measure = () => {
    const box = mark.getBoundingClientRect();
    mid = letters.map(l => { const r = l.parentElement!.getBoundingClientRect(); return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 }; });
    size = letters[0].parentElement!.offsetHeight;
  };
  const watch = new ResizeObserver(measure);
  watch.observe(mark);
  const move = (e: PointerEvent) => { px = e.clientX; py = e.clientY; };
  const away = () => { px = py = -1e5; };
  mark.addEventListener('pointermove', move, { passive: true });
  mark.addEventListener('pointerdown', move, { passive: true });
  mark.addEventListener('pointerleave', away);
  mark.addEventListener('pointercancel', away);
  const rest = () => letters.forEach((l, i) => { if (shown[i] !== 0) { l.style.fontVariationSettings = ''; shown[i] = 0; now[i] = 0; } });
  const stop = onFrame(f => {
    if (still()) { rest(); return; }
    const box = mark.getBoundingClientRect();
    const arrived = clamp(1 - (box.bottom - f.vh + 12) / Math.max(1, box.height * 1.1));
    const reach = Math.max(size * 1.5, 150);
    letters.forEach((l, i) => {
      const d = Math.hypot(px - box.left - mid[i].x, (py - box.top - mid[i].y) * 0.5);
      const near = 1 - step(0, reach, d);
      // Quick to give, slow to recover: this is what leaves a wake behind the hand.
      now[i] = damp(now[i], near, near > now[i] ? 14 : 3.6, f.dt);
      const order = (i / letters.length) * 0.62;
      const light = Math.max(now[i], 1 - step(order, order + 0.38, arrived));
      const t = light < 0.004 ? 0 : light;
      if (Math.abs(t - shown[i]) < 0.002 && !(t === 0 && shown[i] !== 0)) return;
      shown[i] = t;
      l.style.fontVariationSettings = t ? `"wght" ${(900 - 650 * t).toFixed(0)}` : '';
    });
  }, mark);
  return () => {
    stop(); watch.disconnect(); rest();
    mark.removeEventListener('pointermove', move); mark.removeEventListener('pointerdown', move);
    mark.removeEventListener('pointerleave', away); mark.removeEventListener('pointercancel', away);
  };
}
