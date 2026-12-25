import { clamp, damp, onFrame, still, type Cleanup } from './core';

/** A round magnifier over a page of real text. It holds one enlarged copy of the page, so the letters stay sharp. */
export function lens(sheet: HTMLElement): Cleanup {
  const page = sheet.querySelector<HTMLElement>('.lim-page')!, glass = sheet.querySelector<HTMLElement>('.lim-lens')!;
  const holder = glass.querySelector<HTMLElement>('.lim-rings')!, quote = page.querySelector<HTMLElement>('mark')!;
  const off = new AbortController(), on = { signal: off.signal };
  let d = 0, w = 0, h = 0, x = 0, y = 0, tx = 0, ty = 0, own = false, gone = false;
  let glide: Cleanup | null = null;

  const disc = document.createElement('div'), copy = page.cloneNode(true) as HTMLElement; copy.removeAttribute('id');
  let big = 1.8;
  disc.className = 'lim-disc'; disc.append(copy); holder.append(disc);

  const draw = () => {
    glass.style.transform = `translate(${x - d / 2}px, ${y - d / 2}px)`;
    copy.style.transform = `translate(${d / 2 - big * x}px, ${d / 2 - big * y}px) scale(${big})`;
  };
  const hold = (px: number, py: number): [number, number] => [clamp(px, d * 0.3, w - d * 0.3), clamp(py, d * 0.3, h - d * 0.3)];
  const place = (px: number, py: number) => { glide?.(); glide = null; [x, y] = hold(px, py); tx = x; ty = y; draw(); };
  const go = (px: number, py: number) => {
    [tx, ty] = hold(px, py);
    if (still()) return place(tx, ty);
    glide ??= onFrame(f => {
      x = damp(x, tx, 16, f.dt); y = damp(y, ty, 16, f.dt);
      if (Math.hypot(tx - x, ty - y) < 0.2) place(tx, ty); else draw();
    });
  };
  const home = (): [number, number] => {
    const q = quote.getBoundingClientRect(), s = page.getBoundingClientRect();
    return [q.left - s.left + q.width / 2, q.top - s.top + q.height / 2];
  };
  const measure = () => {
    if (gone) return;
    const box = page.getBoundingClientRect(), oldW = w || box.width, oldH = h || box.height;
    w = box.width; h = box.height; d = glass.offsetWidth;
    big = parseFloat(getComputedStyle(glass).getPropertyValue('--zoom')) || 1.8;
    copy.toggleAttribute('data-whole', page.hasAttribute('data-whole')); disc.style.clipPath = `circle(${d / 2}px at 50% 50%)`; copy.style.width = `${w}px`;
    if (own) place((x / oldW) * w, (y / oldH) * h); else place(...home());
    glass.dataset.ready = '';
  };

  let grab: { id: number; dx: number; dy: number } | null = null;
  glass.addEventListener('pointerdown', e => {
    if (e.button) return;
    const s = page.getBoundingClientRect();
    place(x, y);
    grab = { id: e.pointerId, dx: e.clientX - s.left - x, dy: e.clientY - s.top - y };
    glass.setPointerCapture(e.pointerId);
    glass.dataset.held = '';
  }, on);
  glass.addEventListener('pointermove', e => {
    if (grab?.id !== e.pointerId) return;
    const s = page.getBoundingClientRect();
    own = true;
    place(e.clientX - s.left - grab.dx, e.clientY - s.top - grab.dy);
  }, on);
  const drop = () => { grab = null; delete glass.dataset.held; };
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) glass.addEventListener(name, drop, on);
  // A vertical swipe still scrolls the screen, so on touch a tap also brings the lens.
  page.addEventListener('click', e => {
    if (!(getSelection()?.isCollapsed ?? true)) return;
    const s = page.getBoundingClientRect();
    own = true;
    go(e.clientX - s.left, e.clientY - s.top);
  }, on);
  glass.addEventListener('keydown', e => {
    const by = e.shiftKey ? 72 : 24;
    const move = ({ ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] } as Record<string, [number, number]>)[e.key];
    if (move) {
      e.preventDefault();
      own = true;
      go(tx + move[0], ty + move[1]);
      // Keep the lens on the screen when the keys carry it past the edge.
      const at = page.getBoundingClientRect().top + ty, over = Math.max(0, at + d / 2 + 16 - innerHeight) || Math.min(0, at - d / 2 - 16);
      if (over) scrollBy({ top: over, behavior: 'instant' });
    }
    else if (e.key === 'Home') { e.preventDefault(); own = false; go(...home()); }
  }, on);

  const size = new ResizeObserver(measure);
  size.observe(page);
  measure();
  void document.fonts?.ready.then(measure);
  return () => { gone = true; off.abort(); size.disconnect(); glide?.(); holder.replaceChildren(); delete glass.dataset.ready; };
}
