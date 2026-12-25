'use client';

import { useEffect, type RefObject } from 'react';
import type Lenis from 'lenis';

/** One clock for the whole page: Lenis moves first, then every scene reads the same frame. */
export type Frame = { t: number; dt: number; y: number; v: number; vw: number; vh: number };
export type Cleanup = () => void;
type Task = { fn: (f: Frame) => void; el?: Element; seen: boolean };

const tasks = new Set<Task>();
const frame: Frame = { t: 0, dt: 0, y: 0, v: 0, vw: 1, vh: 1 };
let raf = 0, last = 0, lenis: Lenis | null = null, watcher: IntersectionObserver | null = null;

const loop = (now: number) => {
  raf = requestAnimationFrame(loop);
  lenis?.raf(now);
  frame.dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
  last = now;
  frame.t += frame.dt;
  const y = window.scrollY;
  frame.v += ((y - frame.y) / Math.max(frame.dt, 0.001) - frame.v) * Math.min(1, frame.dt * 10);
  frame.y = y; frame.vw = document.documentElement.clientWidth; frame.vh = window.innerHeight;
  for (const task of tasks) if (task.seen) task.fn(frame);
};

/** Runs `fn` every frame. With `el`, only while that element is near the screen. Returns a stop function. */
export function onFrame(fn: (f: Frame) => void, el?: Element): Cleanup {
  // An element that is watched already sends no new report, so a second task takes the state of the first.
  const same = el && [...tasks].find(t => t.el === el);
  const task: Task = { fn, el, seen: !el || !!same?.seen };
  tasks.add(task);
  if (el) {
    watcher ??= new IntersectionObserver(list => { for (const e of list) for (const t of tasks) if (t.el === e.target) t.seen = e.isIntersecting; }, { rootMargin: '25% 0px' });
    watcher.observe(el);
  }
  if (!raf) { last = 0; raf = requestAnimationFrame(loop); }
  return () => {
    tasks.delete(task);
    if (el && ![...tasks].some(t => t.el === el)) watcher?.unobserve(el);
    if (!tasks.size && raf) { cancelAnimationFrame(raf); raf = 0; }
  };
}

/* ---------- motion preference: the system setting, or the visitor's own switch ---------- */
let stopped = false;
const listeners = new Set<() => void>();
const query = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
query?.addEventListener('change', () => listeners.forEach(f => f()));
/** True when nothing may move by itself. Read it inside each frame, because it can change. */
export const still = () => stopped || !!query?.matches;
export const setStopped = (on: boolean) => {
  // Sections change height between moving and still, so the visitor is put back at the same point of the same section.
  const at = [...document.querySelectorAll<HTMLElement>('.atlas > main > section, .atlas > footer')].find(e => { const r = e.getBoundingClientRect(); return r.top <= innerHeight / 2 && r.bottom > innerHeight / 2; });
  const box = at?.getBoundingClientRect(), part = box ? (innerHeight / 2 - box.top) / box.height : 0;
  stopped = on; document.documentElement.dataset.motion = still() ? 'still' : 'on'; listeners.forEach(f => f());
  if (at) requestAnimationFrame(() => requestAnimationFrame(() => { const r = at.getBoundingClientRect(); window.scrollTo({ top: Math.max(0, r.top + window.scrollY + part * r.height - innerHeight / 2), behavior: 'instant' as ScrollBehavior }); }));
};
export const onMotion = (f: () => void): Cleanup => { listeners.add(f); return () => { listeners.delete(f); }; };

/* ---------- maths ---------- */
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 before `a`, 1 after `b`, smooth between. */
export const step = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const outExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
/** Frame-rate independent smoothing. `rate` is about 8 for soft, 20 for tight. */
export const damp = (from: number, to: number, rate: number, dt: number) => lerp(from, to, 1 - Math.exp(-rate * dt));
/** For a tall section with a sticky stage: 0 when its top meets the top of the screen, 1 when its end meets the bottom. */
export const through = (el: Element, f: Frame) => { const r = el.getBoundingClientRect(); return clamp(-r.top / Math.max(1, r.height - f.vh)); };
/** 0 when the top of `el` is at the bottom of the screen, 1 when it has risen to the top. */
export const entering = (el: Element, f: Frame) => clamp(1 - el.getBoundingClientRect().top / f.vh);
export const pixelRatio = () => Math.min(window.devicePixelRatio || 1, 1.75);

let gl: boolean | null = null;
export function canGL() {
  if (gl !== null) return gl;
  try { const c = document.createElement('canvas'), g = c.getContext('webgl2'); gl = !!g; g?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { gl = false; }
  return gl;
}

/**
 * Loads a heavy scene after the first paint, and only when its section comes near the screen.
 * The section must already be complete without it: `data-scene` is 'none' until the scene has drawn.
 */
export function useScene<T extends HTMLElement>(ref: RefObject<T | null>, load: () => Promise<{ mount: (root: T) => Cleanup | Promise<Cleanup> }>, webgl = true) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    if (webgl && !canGL()) { root.dataset.scene = 'nogl'; return; }
    let gone = false, losses = 0, stop: Cleanup | undefined;
    const start = async () => {
      try { const m = await load(); if (gone) return; stop = await m.mount(root); if (gone) stop(); else root.dataset.scene = 'live'; } catch (error) { console.warn('A scene did not start; the page stays complete without it.', error); root.dataset.scene = 'nogl'; }
    };
    // A phone can take the graphics context away. The scene is built again once; after that the finished page stays without it.
    const lost = () => {
      if (gone || still() || root.dataset.scene !== 'live') return;
      stop?.(); stop = undefined; root.dataset.scene = 'none';
      if (++losses > 1) root.dataset.scene = 'nogl'; else setTimeout(() => { if (!gone) void start(); }, 400);
    };
    root.addEventListener('webglcontextlost', lost, true);
    const near = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      near.disconnect();
      const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 60));
      idle(() => void start());
    }, { rootMargin: '90% 0px' });
    near.observe(root);
    // Scenes are composed for a phone or for a wide screen, so they are built again when the window crosses the limit.
    const wide = matchMedia('(max-width: 760px)'), recompose = () => { if (root.dataset.scene !== 'live') return; stop?.(); stop = undefined; root.dataset.scene = 'none'; void start(); };
    wide.addEventListener('change', recompose);
    return () => { gone = true; wide.removeEventListener('change', recompose); near.disconnect(); root.removeEventListener('webglcontextlost', lost, true); stop?.(); };
    // The loader is a constant import.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** Areas with a scroll of their own. */
const INNER = '.paper, textarea, [data-inner-scroll]';
/** Smooth wheel scrolling. Never starts under reduced motion; touch and keyboard stay native. */
export function useSmoothScroll() {
  useEffect(() => {
    let gone = false, aimed: Element | null = null, x = -1, y = -1;
    // The wheel moves an inner area only after the pointer itself has moved onto it. A page that slides under a resting pointer keeps scrolling.
    const aim = (e: PointerEvent) => { if (e.clientX === x && e.clientY === y) return; x = e.clientX; y = e.clientY; aimed = (e.target as Element).closest?.(INNER) ?? null; };
    const slid = () => { aimed = null; };
    addEventListener('pointermove', aim, { passive: true }); addEventListener('scroll', slid, { passive: true });
    const begin = async () => {
      if (still() || lenis) return;
      const { default: L } = await import('lenis');
      if (gone || lenis) return;
      lenis = new L({ autoRaf: false, lerp: 0.11, prevent: node => node === aimed || node.nodeName === 'DIALOG' });
      (window as unknown as { __lenis?: Lenis }).__lenis = lenis;
      document.documentElement.dataset.lenis = 'on';
    };
    const end = () => { lenis?.destroy(); lenis = null; delete (window as unknown as { __lenis?: Lenis }).__lenis; delete document.documentElement.dataset.lenis; };
    const off = onMotion(() => (still() ? end() : void begin()));
    const keep = onFrame(() => {});
    void begin();
    return () => { gone = true; off(); keep(); end(); removeEventListener('pointermove', aim); removeEventListener('scroll', slid); };
  }, []);
}
/** The smooth scroller while it runs, otherwise null. */
export const smooth = () => lenis;
/** Keeps the page still while a sheet lies over it. */
export const hold = (on: boolean) => { document.documentElement.classList.toggle('held', on); if (on) lenis?.stop(); else lenis?.start(); };
/** Goes to a section, smoothly when motion is allowed. */
export function goTo(target: string | HTMLElement, immediate = false) {
  if (lenis && !immediate) lenis.scrollTo(target, { duration: 1.2, onComplete: () => {
    // The page may have grown on the way, when a figure or a table arrived.
    const el = typeof target === 'string' ? document.querySelector(target) : target;
    if (el && Math.abs(el.getBoundingClientRect().top) > 2) lenis?.scrollTo(target, { immediate: true, force: true });
  } });
  else (typeof target === 'string' ? document.querySelector(target) : target)?.scrollIntoView({ behavior: 'instant' as ScrollBehavior });
}
