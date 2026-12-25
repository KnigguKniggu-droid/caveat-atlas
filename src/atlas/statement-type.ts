import { clamp, lerp, step } from './core';

/* ---------- the line: ink travels through the letters like one swell ---------- */
const REACH = 8; // letters on each side of the crest that feel it
/** How much ink letter `i` carries, 0 to 1. Letters from `hold` on keep what the crest brings them. */
export function inkAt(i: number, p: number, count: number, hold: number) {
  const crest = lerp(-REACH, count + 1, p), d = i - crest;
  if (i >= hold && d <= 0) return 1;
  return step(REACH, 0, Math.abs(d)) || 0;
}
export const crestStyle = (k: number) => `"wght" ${Math.round(lerp(200, 900, k))}`;

/* ---------- the swap: five columns, each holding a letter of both words ---------- */
/** Ink box of each capital in the expanded face at weight 800, for a 100 unit font: left, right, top, bottom. */
const INK: Record<string, [number, number, number, number]> = {
  W: [2, 125.5, -71.4, 0], O: [2.2, 95.2, -72.8, 1.4], M: [5.9, 101.5, -71.4, 0], E: [5.9, 77.3, -71.4, 0], N: [5.9, 87.3, -71.4, 0],
  A: [0.8, 94.5, -71.4, 0], L: [5.9, 73.3, -71.4, 0], S: [3, 84.6, -72.8, 1.4],
};
export const COLUMNS = [['W', 'M'], ['O', 'A'], ['M', 'L'], ['E', 'E'], ['N', 'S']] as const;
export type Columns = { red: [string, string, string, string]; old: string; fresh: string }[];

const wide = (c: string) => Math.pow(INK[c][1] - INK[c][0], 0.72);
const LEAN = [3.4, 1.7, 1, 0.62, 0.4]; // the shape the word has while the screen is still arriving
const n = (x: number) => x.toFixed(3);

function fit(c: string, x: number, y: number, w: number, h: number) {
  const [l, r, t, b] = INK[c], mx = Math.min(0.55, w * 0.06), my = Math.min(1.1, h * 0.07);
  const sx = Math.max(0, w - 2 * mx) / (r - l), sy = Math.max(0, h - 2 * my) / (b - t);
  return `matrix(${n(sx)} 0 0 ${n(sy)} ${n(x + mx - l * sx)} ${n(y + my - t * sy)})`;
}

/** `turn` 0 to 1 raises the second word column by column; the two letters of a column always fill `height` together. */
export function layout(turn: number, enter: number, height: number, even = false): Columns {
  const lag = 0.14, span = 1 - lag * 4;
  const f = COLUMNS.map((_, i) => (even ? 0.5 : step(0, 1, (turn - i * lag) / span)));
  const w = COLUMNS.map(([a, b], i) => lerp(wide(a), wide(b), f[i]) * lerp(LEAN[i], 1, step(0.25, 1, enter)) * (even ? 1 : 1 + 0.85 * Math.sin(Math.PI * f[i])));
  const all = w.reduce((s, x) => s + x, 0);
  let x = 0;
  return COLUMNS.map(([a, b], i) => {
    const cell = (w[i] / all) * 100, cut = height * (1 - clamp(f[i])), left = x;
    x += cell;
    return { red: [n(left), n(cut), n(cell + 0.06), n(100 - cut)], old: cut < 0.9 ? 'scale(0)' : fit(a, left, 0, cell, cut), fresh: fit(b, left, cut, cell, height - cut) };
  });
}
/** Both words at rest, one above the other: the still version, and the page before any script runs. */
export const SPLIT = layout(0.5, 1, 100, true);
