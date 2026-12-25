import { still, type Cleanup } from './core';

type Poses = { ms: number; delay?: number; frames: Keyframe[] };

/* Each sign acts out its word once. The offsets are uneven on purpose: wind up, act, settle. */
const slide = (way: 1 | -1): Poses => ({ ms: 760, frames: [
  { offset: 0, transform: 'translate(0, 0)', easing: 'cubic-bezier(.4, 0, .6, 1)' },
  { offset: 0.34, transform: `translate(${0.2 * way}em, 0)`, easing: 'cubic-bezier(.5, 0, .1, 1)' },
  { offset: 0.8, transform: `translate(${-0.014 * way}em, 0)`, easing: 'ease-out' },
  { offset: 1, transform: 'translate(0, 0)' },
] });
const part = (way: 1 | -1): Poses => ({ ms: 700, frames: [
  { offset: 0, transform: 'translate(0, 0)' },
  { offset: 0.4, transform: 'translate(0, 0)', easing: 'cubic-bezier(.1, .8, .3, 1)' },
  { offset: 0.54, transform: `translate(0, ${0.055 * way}em)`, easing: 'cubic-bezier(.4, 0, .3, 1)' },
  { offset: 1, transform: 'translate(0, 0)' },
] });
const strike: Poses = { ms: 700, frames: [
  { offset: 0, transform: 'rotate(24deg) translateY(0) scaleY(1)', easing: 'cubic-bezier(.4, 0, .7, 1)' },
  { offset: 0.26, transform: 'rotate(24deg) translateY(-.62em) scaleY(.5)', easing: 'cubic-bezier(.7, 0, .9, .5)' },
  { offset: 0.46, transform: 'rotate(24deg) translateY(.07em) scaleY(1.1)', easing: 'cubic-bezier(.2, .6, .4, 1)' },
  { offset: 1, transform: 'rotate(24deg) translateY(0) scaleY(1)' },
] };
/** One look along the broken bars: each dash lifts out of line as the look passes, and none of them joins up. */
const look = (i: number, way: 1 | -1): Poses => ({ ms: 520, delay: i * 170, frames: [
  { offset: 0, transform: 'translate(0, 0)', easing: 'cubic-bezier(.3, 0, .3, 1)' },
  { offset: 0.38, transform: `translate(0, ${0.1 * way}em)`, easing: 'cubic-bezier(.4, 0, .3, 1)' },
  { offset: 1, transform: 'translate(0, 0)' },
] });

const posesFor = (el: HTMLElement): Poses => {
  const [kind, n] = (el.dataset.part ?? '').split(':');
  const i = Number(n ?? 0);
  if (kind === 'slash') return strike;
  if (kind === 'apart') return part(i ? 1 : -1);
  if (kind === 'meet') return slide(i ? 1 : -1);
  return look(i % 2, i < 2 ? -1 : 1);
};

/** A sign acts out its word when a hand or the keyboard comes to it, and once when its words open. */
export function rows(list: HTMLElement): Cleanup {
  const off = new AbortController(), on = { signal: off.signal };
  const ends = [...list.querySelectorAll<HTMLDetailsElement>('.lim-row')].map(row => {
    const name = row.querySelector('summary')!, parts = [...row.querySelectorAll<HTMLElement>('[data-part]')];
    let runs: Animation[] = [];
    const play = () => {
      if (still() || runs.some(r => r.playState === 'running')) return;
      runs = parts.map(el => { const p = posesFor(el); return el.animate(p.frames, { duration: p.ms, delay: p.delay ?? 0 }); });
    };
    name.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') play(); }, on);
    name.addEventListener('focus', () => { if (name.matches(':focus-visible')) play(); }, on);
    row.addEventListener('toggle', () => { if (row.open) play(); }, on);
    if (row.open) play();
    return () => runs.forEach(r => r.cancel());
  });
  return () => { off.abort(); ends.forEach(end => end()); };
}
