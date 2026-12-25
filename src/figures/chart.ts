// Reads approximate values from the pixels of a chart. It proposes marks; the reader confirms two axis values.
// Everything it returns is an estimate with a range. It never decides whether a claim is right.

export type Pixels = { data: ArrayLike<number>; width: number; height: number };
/** The plot area in image pixels. `left` is the y axis and `bottom` is the lower end of it. */
export type Box = { left: number; top: number; right: number; bottom: number; /** Where the bars really end when the axis has a break. */ floor?: number };
/** Two axis values that the reader confirmed, made by confirmAxis. `slack` is the doubt about their rows, in pixels. */
export type Axis = { a: { y: number; value: number }; b: { y: number; value: number }; log?: boolean; slack?: number };
export type Estimate = {
  kind: 'estimate'; value: number; low: number; high: number;
  x: number; y: number; // where the value was read, in image pixels
  left: number; right: number; color: [number, number, number];
};
export type Reading = { kind: 'estimate'; chart: 'bar' | 'point'; items: Estimate[]; note: string; /** The bars run on below the plot area, so its lower edge is a grid line and not the axis. */ deeper?: boolean };

// How far, in pixels, a reading may be off. Set on generated charts, then checked on published ones.
const PIXEL_ERROR = 1.5;

const at = (px: Pixels, x: number, y: number) => (y * px.width + x) * 4;
const luma = (d: Pixels['data'], i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
const far = (d: Pixels['data'], i: number, c: number[]) => Math.max(Math.abs(d[i] - c[0]), Math.abs(d[i + 1] - c[1]), Math.abs(d[i + 2] - c[2]));
const middle = (values: number[]) => { const s = [...values].sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN; };

/** The most common colour in an area, to the nearest 8 levels. */
function ground(px: Pixels, box: Box): [number, number, number] {
  const count = new Map<number, number>();
  let best = 0, key = 0;
  for (let y = box.top; y <= box.bottom; y += 2) for (let x = box.left; x <= box.right; x += 2) {
    const i = at(px, x, y), k = ((px.data[i] >> 3) << 10) | ((px.data[i + 1] >> 3) << 5) | (px.data[i + 2] >> 3), n = (count.get(k) ?? 0) + 1;
    count.set(k, n);
    if (n > best) { best = n; key = k; }
  }
  return [key >> 10, (key >> 5) & 31, key & 31].map(v => Math.min(255, v * 8 + (v === 31 ? 7 : 4))) as [number, number, number];
}

/** The paper colour of a plot. Wide bars can cover more of it than the paper does, so the colour around the plot wins when it also shows inside. */
function paperOf(px: Pixels, box: Box): [number, number, number] {
  const inside = ground(px, box), page = ground(px, { left: 0, top: 0, right: px.width - 1, bottom: px.height - 1 });
  let own = 0, all = 0;
  for (let y = box.top; y <= box.bottom; y += 3) for (let x = box.left; x <= box.right; x += 3) { if (far(px.data, at(px, x, y), page) <= 12) own++; all++; }
  return own > 0.15 * all ? page : inside;
}

type Line = { at: number; from: number; to: number };

/** Long thin dark lines. `swap` looks for vertical ones. Short breaks from JPEG noise are bridged. */
function lines(px: Pixels, swap: boolean, least: number, contrast = 55): Line[] {
  const across = swap ? px.width : px.height, along = swap ? px.height : px.width, paper = luma(ground(px, { left: 0, top: 0, right: px.width - 1, bottom: px.height - 1 }), 0);
  const dark = (a: number, b: number) => a >= 0 && a < across && paper - luma(px.data, swap ? at(px, a, b) : at(px, b, a)) > contrast;
  const raw: Line[] = [];
  for (let a = 0; a < across; a++) {
    let from = -1, last = -9;
    for (let b = 0; b <= along; b++) {
      if (b < along && dark(a, b)) { if (from < 0) from = b; last = b; }
      else if (from >= 0 && (b - last > (contrast < 20 ? 10 : 3) || b === along)) { if (last - from >= least) raw.push({ at: a, from, to: last }); from = -1; }
    }
  }
  const out: (Line & { rows: number })[] = [];
  for (const line of raw) { // neighbouring rows of one thick line; a bar on the axis has another length
    const same = out.find(o => line.at > o.at && line.at - o.at <= 2 && Math.min(o.to, line.to) - Math.max(o.from, line.from) > 0.8 * Math.max(o.to - o.from, line.to - line.from));
    if (same) { same.at = line.at; same.rows++; same.from = Math.min(same.from, line.from); same.to = Math.max(same.to, line.to); }
    else out.push({ ...line, rows: 1 });
  }
  return out.filter(o => o.rows <= Math.max(6, across / 70)).map(o => ({ at: Math.round(o.at - (o.rows - 1) / 2), from: o.from, to: o.to }));
}

/** Plot areas: where a horizontal line starts at a vertical one, else the area that pale grid lines span. Best first. */
export function findPanels(px: Pixels): Box[] {
  const seen: { box: Box; rank: number }[] = [];
  const corners = (contrast: number) => {
    const tall = lines(px, true, Math.max(40, px.height * 0.08), contrast), wide = lines(px, false, Math.max(40, px.width * 0.06), contrast), boxes: Box[] = [];
    const reach = Math.max(16, px.width / 40); // the lowest tick mark can lengthen the x axis to the left
    for (const v of tall) for (const h of wide) {
      const box = { left: v.at, top: v.from, right: h.to, bottom: h.at };
      if (Math.abs(h.from - v.at) > reach || h.at > v.to + 12 || box.right - box.left < 40 || box.bottom - box.top < 40) continue;
      if (!boxes.some(b => Math.abs(b.left - box.left) < 6 && Math.abs(b.right - box.right) < 6 && Math.abs(b.bottom - box.bottom) < 6)) boxes.push(box);
    }
    return boxes;
  };
  // A real axis carries tick marks. The outline of a bar or a picture frame does not.
  const ticked = (b: Box) => marks(px, b, false).length >= 3;
  const grids = () => {
    const groups: Line[][] = [];
    for (const l of lines(px, false, px.width * 0.15, 7)) {
      const own = groups.find(g => Math.abs(g[0].from - l.from) <= 8 && Math.abs(g[0].to - l.to) <= 12);
      if (own) own.push(l); else groups.push([l]);
    }
    return groups.filter(g => g.length >= 3).map(g => ({ left: Math.min(...g.map(l => l.from)), top: g[0].at, right: Math.max(...g.map(l => l.to)), bottom: g[g.length - 1].at }));
  };
  const add = (boxes: Box[], weight: number) => boxes.forEach(box => seen.push({ box, rank: weight * (box.right - box.left) * (box.bottom - box.top) }));
  const strong = corners(55), sure = strong.filter(ticked);
  add(sure, 10); add(strong.filter(b => !sure.includes(b)), 1);
  if (!sure.length) {
    const pale = corners(20), marked = pale.filter(ticked), grid = grids();
    add(marked, 10); add(grid, 5);
    if (!marked.length && !grid.length) add(pale, 1);
  }
  const found = seen.sort((a, b) => b.rank - a.rank).map(s => s.box);
  // A break in the y axis leaves a second, longer line just above the lowest part.
  const sides = lines(px, true, Math.max(40, px.height * 0.08), 55);
  const whole = found.flatMap(b => sides.filter(v => Math.abs(v.at - b.left) <= 3 && v.to < b.top && b.top - v.to < px.height / 20 && v.to - v.from > b.bottom - b.top && through(px, b, v.to)).slice(0, 1).map(v => ({ left: b.left, top: v.from, right: b.right, bottom: v.to, floor: b.bottom })));
  return [...whole, ...found].slice(0, 40);
}

/** True when the bars run on across the break. Two separate charts, one above the other, have open paper or an x axis there. */
function through(px: Pixels, low: Box, foot: number): boolean {
  const paper = ground(px, { ...low, top: Math.max(0, foot - (low.bottom - low.top)) }), full = (x: number, y: number) => far(px.data, at(px, x, y), paper) > 45;
  let both = 0, one = 0, wide = 0;
  for (let x = low.left + 6; x < low.right - 2; x++) { const a = full(x, foot - 4) && full(x, foot - 6), b = full(x, low.top + 4) && full(x, low.top + 6); if (a && b) both++; else if (a || b) one++; wide++; }
  return both > 0.05 * wide && both < 0.95 * wide && one < 0.25 * both;
}

/** Pixel rows of the tick marks on the y axis: outside it, else inside it, else the grid lines. */
export const findTicks = (px: Pixels, box: Box) => tidy(marks(px, box, true));

/** The end of the axis line or a printed digit can stand a few pixels beside a tick mark. The one that fits the other marks stays. */
function tidy(ticks: number[]): number[] {
  const out = [...ticks];
  for (;;) {
    const gaps = out.slice(1).map((t, i) => t - out[i]), usual = middle(gaps), i = gaps.findIndex(g => g < 0.3 * usual && g < 9);
    if (out.length < 4 || i < 0) return out;
    const off = (t: number) => middle(out.filter((_, k) => k !== i && k !== i + 1).map(o => { const n = (o - t) / usual; return Math.abs(n - Math.round(n)); }));
    out.splice(off(out[i]) > off(out[i + 1]) ? i : i + 1, 1);
  }
}

function marks(px: Pixels, box: Box, grid: boolean): number[] {
  const light = luma(paperOf(px, box), 0), top = Math.max(3, box.top - 6), foot = Math.min(px.height - 4, box.bottom + 6);
  const drop = (x: number, y: number) => light - luma(px.data, at(px, Math.min(px.width - 1, Math.max(0, x)), y));
  const peaks = (ink: number[], least: number) => {
    const out: number[] = [], floor = middle(ink);
    for (let i = 0; i < ink.length; i++) {
      if (ink[i] - floor <= least) continue;
      let j = i, sum = 0, at = 0;
      for (; j < ink.length && ink[j] - floor > least; j++) { sum += ink[j] - floor; at += (ink[j] - floor) * j; }
      if (j - i <= Math.max(7, px.height / 70)) out.push(top + at / sum);
      i = j;
    }
    return out;
  };
  const rows = Array.from({ length: Math.max(0, foot - top + 1) }, (_, i) => top + i);
  let half = 0; // half the width of the axis line
  while (half < 6 && middle(rows.map(y => drop(box.left - half - 1, y))) > 60) half++;
  for (const side of [-1, 1]) {
    const found = peaks(rows.map(y => [1, 2, 3, 4].reduce((n, k) => n + Math.max(0, drop(box.left + side * (half + k), y)), 0) / 4), 25);
    if (found.length >= 3 && found.length <= 60) return found;
  }
  if (!grid) return [];
  // A grid line is pale and thin: the paper shows again three rows above and below it.
  const lines = rows.map(y => { let n = 0; for (let x = box.left + 4; x < box.right - 3; x++) { const d = drop(x, y); if (d > 8 && d < 110 && drop(x, y - 3) < 0.4 * d && drop(x, y + 3) < 0.4 * d) n++; } return n / (box.right - box.left); });
  return peaks(lines, 0.12);
}

/** Moves both clicks to the nearest tick mark. Without a tick mark the reader aims at the middle of a label, which is less exact. */
export function confirmAxis(ticks: number[], a: Axis['a'], b: Axis['b'], log = false): Axis {
  let slack = 0;
  const snap = (p: Axis['a']) => { const near = ticks.reduce((n, t) => (Math.abs(t - p.y) < Math.abs(n - p.y) ? t : n), Infinity); if (Math.abs(near - p.y) <= 7) return { ...p, y: near }; slack = 2; return p; };
  return { a: snap(a), b: snap(b), log, slack };
}

export function valueAt(axis: Axis, y: number): number {
  const f = axis.log ? Math.log10 : (v: number) => v, { a, b } = axis, t = f(a.value) + ((y - a.y) * (f(b.value) - f(a.value))) / (b.y - a.y);
  return axis.log ? 10 ** t : t;
}
function rowOf(axis: Axis, value: number): number {
  const { a, b } = axis;
  return a.y + ((value - a.value) * (b.y - a.y)) / (b.value - a.value);
}

function estimate(axis: Axis, y: number, more: number): Pick<Estimate, 'kind' | 'value' | 'low' | 'high' | 'y'> {
  const off = PIXEL_ERROR + more + (axis.slack ?? 0), one = valueAt(axis, y - off), two = valueAt(axis, y + off);
  return { kind: 'estimate', value: valueAt(axis, y), low: Math.min(one, two), high: Math.max(one, two), y };
}

/** Marks every pixel that belongs to a drawn object: coloured ink, plus paper that ink fully encloses, such as a white bar. */
function objects(px: Pixels, box: Box) {
  const w = box.right - box.left + 1, h = box.bottom - box.top + 1, paper = paperOf(px, box), ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ink[y * w + x] = far(px.data, at(px, box.left + x, box.top + y), paper) > 45 ? 1 : 0;
  // A thin pale row or column that crosses most of the plot is a grid line.
  const pale = (x: number, y: number) => { const i = at(px, box.left + x, box.top + y), d = px.data; return luma(d, i) > luma(paper, 0) - 110 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) < 24; };
  const thin = (x: number, y: number) => ink[y * w + x] && !ink[(y - 3) * w + x] && !ink[(y + 3) * w + x] && pale(x, y);
  const rows: number[] = [];
  for (let y = 3; y < h - 3; y++) { let n = 0; for (let x = 0; x < w; x++) if (thin(x, y)) n++; if (n > 0.25 * w) rows.push(y); }
  for (const y of rows) for (let x = 0; x < w; x++) if (pale(x, y) && !(ink[(y - 3) * w + x] && ink[(y + 3) * w + x])) ink[y * w + x] = 0;
  const open = new Uint8Array(w * h), queue: number[] = [];
  const add = (x: number, y: number) => { const k = y * w + x; if (x >= 0 && y >= 0 && x < w && y < h && !ink[k] && !open[k]) { open[k] = 1; queue.push(k); } };
  // Start inside a possible frame.
  for (let x = 0; x < w; x++) add(x, 5);
  for (let y = 5; y < h; y++) { add(4, y); add(w - 6, y); }
  while (queue.length) { const k = queue.pop()!, x = k % w, y = (k - x) / w; add(x - 1, y); add(x + 1, y); add(x, y - 1); add(x, y + 1); }
  /** 0 is open paper, 1 is ink, 2 is enclosed paper. */
  return { w, h, kind: (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h || open[y * w + x] ? 0 : ink[y * w + x] ? 1 : 2) };
}

/** Upright bars that stand on the zero line, or on the foot of the plot when the axis does not reach zero. */
export function readBars(px: Pixels, box: Box, axis: Axis): Reading {
  const { w, h, kind } = objects(px, box);
  const zero = axis.log ? NaN : rowOf(axis, 0) - box.top, base = Math.round(zero > -2 && zero < h + 1 ? Math.min(zero, h - 1) : h - 1);
  const reach = (x: number, step: 1 | -1) => { // height of the solid column that stands on the base line
    // Enclosed paper belongs to a white or hatched bar only if the bar shows it at its foot. Elsewhere it is the gap under an error bar.
    let white = false;
    for (let k = 3; k < 14; k++) white ||= kind(x, base + k * step) === 2;
    const solid = (a: number, b: number) => kind(a, b) === 1 || (white && kind(a, b) === 2);
    let y = base + 3 * step;
    while (y >= 0 && y < h && (solid(x, y) || solid(x, y + step))) y += step;
    return Math.max(0, Math.abs(y - base) - 1);
  };
  // A stacked bar shows two or more lasting colours on its way up, each across its whole width.
  const stacked = (own: number[], tall: number, step: number) => {
    const gap = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i]))), lasting: number[][] = [];
    let first: number[] = [], run = 0;
    for (let n = 1; n < 20; n++) {
      const y = box.top + base + step * Math.round((tall * n) / 20), tone = [0, 1, 2].map(ch => middle(own.map(c => px.data[at(px, box.left + c, y) + ch])));
      if (run && gap(tone, first) < 24) run++; else { first = tone; run = 1; }
      if (run === 3) lasting.push(first);
    }
    return lasting.some(t => gap(t, lasting[0]) > 30);
  };
  const found: { from: number; to: number; y: number; stack: boolean; color: [number, number, number] }[] = [];
  for (const step of [-1, 1] as const) {
    const height = Array.from({ length: w }, (_, x) => (x < 3 || x > w - 3 ? 0 : reach(x, step))).map(v => (v < 4 ? 0 : v));
    const tones = height.map((top, x) => [0, 1, 2].map(ch => middle([0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75].map(part => px.data[at(px, box.left + x, box.top + base + step * Math.max(3, Math.round(top * part))) + ch]))) as [number, number, number]);
    const shade = (a: number, b: number) => Math.max(...tones[a].map((v, i) => Math.abs(v - tones[b][i]))) <= 48;
    const alike = (a: number, b: number) => Math.abs(height[a] - height[b]) <= 2 && shade(a, b);
    for (let x = 3; x < w; x++) {
      if (!height[x]) continue;
      // One bar is a run of like columns. An outline or whisker may interrupt it, and so may the cap of a very short error bar.
      const own = [x];
      for (let c = x + 1, cap = true; c < w && height[c]; c++) {
        const mid = own[own.length >> 1], gap = c - own[own.length - 1];
        if (alike(mid, c)) { own.push(c); cap = true; continue; }
        cap &&= shade(mid, c) && height[c] > height[mid] && height[c] < height[mid] + 12;
        if (gap > (cap ? Math.max(7, Math.min(28, own.length)) : 7)) break;
      }
      const to = own[own.length - 1];
      if (own.length < 4 || own.length < 0.5 * (to - x + 1)) continue;
      // An outline is drawn half inside and half outside the bar, so the value lies in its middle.
      const outline = middle(own.map(c => {
        let n = 0;
        for (let y = base + step * height[c]; n < 8 && far(px.data, at(px, box.left + c, box.top + y), tones[c]) > 70; y -= step) n++;
        return n < 8 && n < height[c] / 2 ? n : 0;
      }));
      found.push({ from: x, to, stack: middle(own.map(c => height[c])) > 20 && stacked(own, middle(own.map(c => height[c])), step), y: base + step * (middle(own.map(c => height[c])) - (outline > 1 ? outline / 2 : 0)), color: [0, 1, 2].map(ch => middle(own.map(c => tones[c][ch]))) as [number, number, number] });
      x = to;
    }
  }
  const widths = found.map(f => f.to - f.from + 1).sort((a, b) => a - b), usual = widths[Math.floor(widths.length * 0.75)] ?? 0;
  const none = (note: string): Reading => ({ kind: 'estimate', chart: 'bar', items: [], note });
  // Points drawn over a bar cut it into pieces of one colour with different widths and heights. A histogram has equal widths.
  const pieces = found.filter((f, i) => {
    const g = found[i + 1], v = f.to - f.from + 1, w = g ? g.to - g.from + 1 : v;
    return g && g.from > f.to && g.from - f.to <= 12 && Math.abs(g.y - f.y) > 2 && Math.min(v, w) < 0.8 * Math.max(v, w) && f.color.every((c, k) => Math.abs(c - g.color[k]) <= 48);
  }).length;
  if (pieces >= 2 && pieces > found.length / 4) return none('Something is drawn over the bars, so they cannot be read here.');
  if (found.filter(f => f.stack).length > found.length / 4) return none('These bars look stacked. Stacked bars cannot be read here.');
  const items = found.filter(f => f.to - f.from + 1 >= 0.5 * usual)
    .map((f): Estimate => ({ ...estimate(axis, box.top + f.y, 0), x: box.left + (f.from + f.to) / 2, left: box.left + f.from, right: box.left + f.to, color: f.color }));
  const paper = paperOf(px, box), below = items.filter(e => { let same = 0, n = 0; if (far(e.color, 0, paper) > 45) for (let x = Math.ceil(e.left); x <= e.right; x++) for (const y of [box.bottom + 7, box.bottom + 11]) if (y < px.height) { n++; if (far(px.data, at(px, x, y), e.color) <= 40) same++; } return n > 0 && same > 0.7 * n; }).length;
  return { kind: 'estimate', chart: 'bar', ...(!box.floor && below > 0.3 * items.length && { deeper: true }), items: items.sort((a, b) => a.x - b.x), note: items.length ? 'Estimates read from the pixels of the figure. Very low bars can be missing.' : 'No bars that stand on the axis were found.' };
}

/** The mark nearest to a click: the centre of a round or square marker, or the middle of a line. For line and scatter charts. */
export function readPoint(px: Pixels, box: Box, axis: Axis, click: { x: number; y: number }): Estimate | null {
  const R = 16, S = 2 * R + 1, paper = paperOf(px, box), cx = Math.round(click.x), cy = Math.round(click.y);
  const inside = (x: number, y: number) => x > box.left + 1 && x <= box.right && y >= box.top && y < box.bottom + 8 && x < px.width && y < px.height;
  const paperAt = (x: number, y: number) => !inside(x, y) || far(px.data, at(px, x, y), paper) <= 60;
  let seed: [number, number] | null = null, near = 9 ** 2;
  for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) { const d = dx * dx + dy * dy; if (d < near && !paperAt(cx + dx, cy + dy)) { near = d; seed = [cx + dx, cy + dy]; } }
  if (!seed) return null;
  // The edge of a mark is blended with the paper, so take the strongest colour around the seed.
  let color: [number, number, number] = [0, 0, 0], best = -1;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = seed[0] + dx, y = seed[1] + dy; if (paperAt(x, y)) continue; const i = at(px, x, y), d = far(px.data, i, paper) - 6 * (dx * dx + dy * dy); if (d > best) { best = d; color = [px.data[i], px.data[i + 1], px.data[i + 2]]; } }
  const own = new Uint8Array(S * S).map((_, k) => { const x = seed[0] - R + (k % S), y = seed[1] - R + Math.floor(k / S); return !paperAt(x, y) && far(px.data, at(px, x, y), color) < 80 ? 1 : 0; });
  // Fill hollow markers: paper that the window edge cannot reach.
  const open = new Uint8Array(S * S), queue = Array.from({ length: S }, (_, i) => [i, (S - 1) * S + i, i * S, i * S + S - 1]).flat().filter(k => !own[k]);
  queue.forEach(k => (open[k] = 1));
  while (queue.length) { const k = queue.pop()!, x = k % S; for (const n of [x > 0 ? k - 1 : -1, x < S - 1 ? k + 1 : -1, k - S, k + S]) if (n >= 0 && n < S * S && !own[n] && !open[n]) { open[n] = 1; queue.push(n); } }
  // The widest square around each pixel separates a marker from the thin line that runs through it.
  const depth = new Float32Array(S * S);
  for (let r = 1; r < R; r++) { let any = false; for (let y = r; y < S - r; y++) for (let x = r; x < S - r; x++) { const k = y * S + x; if (open[k] || depth[k] < r - 1) continue; let full = true; for (let i = -r; i <= r && full; i++) if (Math.abs(i) <= r * 0.8 && (open[k - r * S + i] || open[k + r * S + i] || open[k + i * S - r] || open[k + i * S + r])) full = false; if (full) { depth[k] = r; any = true; } } if (!any) break; }
  let top = 0, pick = -1;
  for (let k = 0; k < S * S; k++) { const d = Math.hypot(k % S - R, Math.floor(k / S) - R); const score = depth[k] - 0.12 * d; if (depth[k] >= 2 && d <= 12 && score > top) { top = score; pick = k; } }
  // A plain thick line is as thick further along. Then there is no marker, and the value is read at the clicked column.
  const thick = pick < 0 ? 0 : depth.reduce((m, v, k) => { const d = Math.hypot((k % S) - (pick % S), Math.floor(k / S) - Math.floor(pick / S)); return d > depth[pick] + 5 ? Math.max(m, v) : m; }, 0);
  let x = click.x, y = NaN, more = 0;
  if (pick >= 0 && thick < depth[pick]) {
    const same: number[] = [], stack = [pick], seen = new Set(stack);
    while (stack.length) { const k = stack.pop()!; same.push(k); for (const n of [k - 1, k + 1, k - S, k + S]) if (n >= 0 && n < S * S && !seen.has(n) && depth[n] >= Math.max(1, depth[pick] - 1)) { seen.add(n); stack.push(n); } }
    x = seed[0] - R + same.reduce((n, k) => n + (k % S), 0) / same.length; y = seed[1] - R + same.reduce((n, k) => n + Math.floor(k / S), 0) / same.length;
  } else {
    const column = Math.max(0, Math.min(S - 1, cx - seed[0] + R)), rows: number[] = [];
    for (let r = R; r < S && own[r * S + column]; r++) rows.push(r);
    for (let r = R - 1; r >= 0 && own[r * S + column]; r--) rows.push(r);
    if (!rows.length) { rows.push(R); x = seed[0]; }
    y = seed[1] - R + (Math.min(...rows) + Math.max(...rows)) / 2; more = rows.length > 8 ? rows.length / 4 : 0;
  }
  return { ...estimate(axis, y, 2 + more), x, left: x - 4, right: x + 4, color };
}

export type Scale = { fair: boolean; base: number; looks: number; is: number; high: Estimate; low: Estimate };
const STEPS = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10];
/** True when the tick marks prove an even scale: equal distances, and a round step such as 2 or 25 that the typed values are multiples of.
 *  A log axis, a break in the axis and a mistyped value all fail this. */
export function isEven(ticks: number[], axis: Axis, box: Box): boolean {
  const [up, down] = axis.a.y < axis.b.y ? [axis.a, axis.b] : [axis.b, axis.a];
  if (axis.log || axis.slack || up.value <= down.value) return false;
  const own = ticks.filter(t => t >= up.y - 0.5 && t <= down.y + 0.5).sort((a, b) => a - b), gaps = own.slice(1).map((t, i) => t - own[i]);
  if (gaps.length < 2) return false;
  const least = Math.min(...gaps), near = middle(gaps.filter(g => g < 1.4 * least)), count = Math.round((down.y - up.y) / near), unit = (down.y - up.y) / count;
  // Marks beyond the two typed ones count too: a break or a log scale can start below them. The ends of the axis line are no marks.
  if (ticks.some(t => { if (!own.includes(t) && (Math.abs(t - box.bottom) < 5 || Math.abs(t - box.top) < 5)) return false; const n = (t - up.y) / unit; return Math.abs(n - Math.round(n)) * unit > 2 + 0.01 * Math.abs(t - up.y); })) return false;
  // One missing tick mark is fine. If most are missing, the marks prove nothing.
  if (own.length < 0.6 * (count + 1)) return false;
  const step = (up.value - down.value) / count, size = step / 10 ** Math.floor(Math.log10(step) + 1e-9), whole = down.value / step;
  return STEPS.some(n => Math.abs(size - n) < 1e-6 * n) && Math.abs(whole - Math.round(whole)) < 1e-6 * Math.max(1, Math.abs(whole));
}

/** Compares how tall two bars are drawn with how high their values are. Null when that would not be fair or not sure:
 *  a false "looks 40% taller" is worse than no answer. */
export function scaleOf({ items, deeper }: Reading, box: Box, axis: Axis, ticks: number[]): Scale | null {
  const base = valueAt(axis, box.bottom), floor = box.floor ?? box.bottom, bars = items.filter(e => e.value > 0 && floor - e.y > 3);
  if (deeper || !isEven(ticks, axis, box) || bars.length < 2 || items.some(e => e.value < 0)) return null;
  const sorted = [...bars].sort((a, b) => b.value - a.value), high = sorted[0], low = sorted[sorted.length - 1], span = high.value - Math.min(0, base);
  if (base < -0.03 * span) return null; // bars that hang from a zero line inside the plot
  if (floor - high.y < 0.2 * (floor - box.top)) return null; // dots of a scatter plot that lie on the axis look like tiny bars
  const looks = (floor - high.y) / (floor - low.y), is = high.value / low.value;
  if (base <= 0.03 * span && !box.floor) return { fair: true, base, looks, is, high, low };
  // Speak only when the gap in height is clearly more than the gap in value, also after the reading error.
  const surely = (floor - high.y - PIXEL_ERROR) / (floor - low.y + PIXEL_ERROR);
  if (floor - low.y < 15 || low.low <= 0 || surely < 1.1 * (high.high / low.low)) return null;
  return { fair: false, base, looks, is, high, low };
}
