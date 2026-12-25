// Draws small charts into a pixel buffer, so every test knows the true values.
export const INK = [20, 20, 20], BLUE = [60, 110, 190], RED = [200, 70, 60], GREY = [150, 150, 150];
export function sheet(width = 600, height = 400) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const px = { data, width, height };
  const rect = (x0, y0, x1, y1, c = INK) => { for (let y = Math.max(0, Math.round(y0)); y <= Math.min(height - 1, Math.round(y1)); y++) for (let x = Math.max(0, Math.round(x0)); x <= Math.min(width - 1, Math.round(x1)); x++) data.set(c, (y * width + x) * 4); };
  const line = (x0, y0, x1, y1, c = INK, r = 1) => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)); for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n; rect(x - r, y - r, x + r, y + r, c); } };
  return { px, rect, line };
}
/** An upright bar chart. `lo` and `hi` are the values at the foot and the top of the axis, `step` the distance of the tick marks. */
export function chart({ s = sheet(), left = 80, right = 560, top = 20, foot = 360, lo = 0, hi = 10, step = 2, bars = [], log = false, base = lo, error = 0, ticks = true, color = BLUE, axisTop = top } = {}) {
  const f = log ? Math.log10 : v => v, y = v => foot - ((f(v) - f(lo)) / (f(hi) - f(lo))) * (foot - top);
  const marks = []; if (log) for (let v = lo; v <= hi * 1.0001; v *= 10) marks.push(v); else for (let v = lo; v <= hi + step / 1e6; v += step) marks.push(v);
  s.rect(left, axisTop, left + 1, foot); s.rect(left, foot, right, foot + 1);
  if (ticks) for (const v of marks) s.rect(left - 7, y(v), left - 1, y(v) + 1);
  if (base !== lo) s.rect(left, y(base), right, y(base) + 1);
  const wide = (right - left - 20) / Math.max(1, bars.length);
  bars.forEach((v, i) => { const x0 = left + 14 + i * wide, x1 = x0 + wide * 0.62, parts = Array.isArray(v) ? v : [v]; let from = base;
    parts.forEach((p, k) => { const to = Array.isArray(v) ? from + p : p; if (Math.abs(y(to) - y(from)) >= 1) s.rect(x0, Math.min(y(from), y(to)), x1, Math.max(y(from), y(to)) - 1, k ? RED : color); from = to; });
    if (error) { const m = (x0 + x1) / 2, e = parts.reduce((a, b) => a + b, 0); s.rect(m, y(e + error), m + 1, y(e - error)); for (const w of [e + error, e - error]) s.rect(m - 7, y(w), m + 7, y(w) + 1); } });
  return { ...s, y, axis: { a: { y: y(marks[marks.length - 1]), value: marks[marks.length - 1] }, b: { y: y(marks[0]), value: marks[0] } } };
}
