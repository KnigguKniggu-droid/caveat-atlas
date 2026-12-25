import { clamp, step } from './core';

/** Where the drum stands: 0 is the first claim in front, 4 the last. The scroll position is the only source. `lead` rolls it in and out while its section slides past. */
export const drum = { pos: 0, over: 0, lead: 0, radius: 500 };
export const LAST = 4;
/** One claim takes a tenth of the drum, so the five go round twice and it is never bare. */
export const SLOT = Math.PI / 5;

const LEAD = 0.05, FROM = 0.2, TO = 0.8;
/** Scroll progress to position. Each claim rests a moment before the drum moves on. */
export const position = (p: number) => {
  const q = clamp((p - LEAD) / (1 - 2 * LEAD)) * LAST, i = Math.min(LAST - 1, Math.floor(q));
  return i + step(FROM, TO, q - i);
};
/** The way back, so that a hand on the drum moves the page and both always agree. */
export const progress = (pos: number) => {
  const x = clamp(pos, 0, LAST), i = Math.min(LAST - 1, Math.floor(x)), y = x - i;
  const q = Math.abs(x - Math.round(x)) < 1e-4 ? Math.round(x) : i + FROM + (TO - FROM) * (0.5 - Math.sin(Math.asin(1 - 2 * y) / 3));
  return LEAD + (q / LAST) * (1 - 2 * LEAD);
};
/** How far a claim's marks are drawn, 0 to 1, for its distance from the front. */
export const drawn = (away: number) => clamp(1 - (Math.abs(away) - 0.03) / 0.42);
