import { clamp, damp, onFrame, still, type Cleanup } from './core';
import { groundOf } from './frame-ground';

/**
 * Drives the fixed bar. It is painted twice, once for the ground above a section edge and once for the ground below it,
 * and both copies are cut at that edge. So the bar is always the true opposite of what passes under it.
 */
export function drive(bar: HTMLElement): Cleanup {
  const [upper, lower] = [...bar.querySelectorAll<HTMLElement>('.nav-face')];
  let tucked = 0, lastY = window.scrollY, idle = 0, count = 0, grounds: Element[] = [], full: Element[] = [];
  const collect = () => {
    const root = bar.closest('.atlas') ?? document.body;
    // Named grounds, and outer sections that name none. Sections inside a loaded paper are not grounds.
    grounds = [...root.querySelectorAll('[data-ground], section, footer')].filter(el => !bar.contains(el) && !el.closest('dialog, .paper') && (el.hasAttribute('data-ground') || !el.parentElement?.closest('section, footer')));
    full = [...root.querySelectorAll('[data-bar="away"]')];
  };
  const dress = (face: HTMLElement, el: Element | null) => {
    const g = groundOf(el);
    if (face.dataset.ground !== g.name) face.dataset.ground = g.name;
    if (face.style.getPropertyValue('--ground') !== g.paint) face.style.setProperty('--ground', g.paint);
  };
  collect();
  return onFrame(f => {
    const dy = f.y - lastY; lastY = f.y;
    const h = bar.offsetHeight, focus = document.activeElement?.matches(':focus-visible') ? document.activeElement : null, held = bar.contains(focus);
    // A control with keyboard focus is never left under the bar.
    const box = focus && !held ? focus.getBoundingClientRect() : null, covers = !!box && box.top < h && box.bottom > 0 && box.height < f.vh / 2;
    // The bar goes with the page 1:1, then finishes the way it was going once the page rests.
    // Some pinned screens use the whole window; the bar waits until they are over.
    const away = !still() && full.some(el => { const r = el.getBoundingClientRect(); return r.top <= 0 && r.bottom > f.vh; });
    if (held || f.y < 8) tucked = 0;
    else if (covers && still()) tucked = h;
    else if (still()) tucked = 0;
    else if (away || covers) tucked = Math.min(h, Math.max(tucked, damp(tucked, h + 1, 14, f.dt)));
    else if (dy) { tucked = clamp(tucked + dy, 0, h); idle = 0; }
    else if (tucked > 0 && tucked < h) { idle += f.dt; if (idle > 0.12) { const to = tucked > h / 2 ? h : 0; tucked = damp(tucked, to, 14, f.dt); if (Math.abs(tucked - to) < 0.4) tucked = to; } }
    bar.style.transform = tucked ? `translate3d(0, ${-tucked.toFixed(1)}px, 0)` : '';
    if (!dy && count++ % 10) return;
    if (count % 60 === 1) collect();
    bar.toggleAttribute('data-top', f.y < 8);

    if (tucked >= h) return;

    // The last match in document order is the innermost, or the one painted on top.
    const show = h - tucked;
    let first: Element | null = null, second: Element | null = null, edge = show;
    for (const el of grounds) {
      const r = el.getBoundingClientRect();
      if (r.height < 1 || r.width < f.vw * 0.9 || r.bottom <= 0 || r.top >= show) continue;
      if (r.top <= 0) { first = el; if (r.bottom < show) edge = Math.min(edge, r.bottom); }
      else { second = el; edge = r.top; }
    }
    dress(upper, first ?? second); dress(lower, second);
    const cut = clamp(edge + tucked, 0, h), split = !!second && cut < h && cut > 0;
    upper.style.clipPath = split ? `inset(0 0 ${(h - cut).toFixed(1)}px 0)` : '';
    lower.style.visibility = split ? '' : 'hidden';
    lower.style.clipPath = split ? `inset(${cut.toFixed(1)}px 0 0 0)` : 'inset(100% 0 0 0)';
  });
}
