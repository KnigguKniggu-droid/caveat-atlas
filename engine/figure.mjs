// Names the kind of picture in a figure (bar chart, gel, photo ...). A small trained model; it says "unsure" when its score is low.
import { ort } from './runtime.mjs';

const SIZE = 224, WHITE = 255;

/** Shrinks a box of an ImageData-like picture by averaging areas, over white. The training pictures went through this same code. */
function shrink({ data, width }, [x, y, w, h], W, H) {
  const out = new Float32Array(W * H * 3), row = new Float32Array(W * 3), sx = w / W, sy = h / H;
  for (let j = 0; j < H; j++) {
    const y0 = j * sy, y1 = Math.min(h, y0 + sy);
    for (let v = Math.floor(y0); v < y1; v++) {
      const part = (Math.min(v + 1, y1) - Math.max(v, y0)) / sy;
      row.fill(0);
      for (let i = 0; i < W; i++) {
        const x0 = i * sx, x1 = Math.min(w, x0 + sx);
        for (let u = Math.floor(x0); u < x1; u++) {
          const p = ((y + v) * width + x + u) * 4, a = data[p + 3] / 255, k = (Math.min(u + 1, x1) - Math.max(u, x0)) / sx;
          for (let c = 0; c < 3; c++) row[i * 3 + c] += k * (data[p + c] * a + WHITE * (1 - a));
        }
      }
      for (let i = 0; i < row.length; i++) out[j * W * 3 + i] += part * row[i];
    }
  }
  return out;
}

/** One box as the model's input: fitted into a white square, colour planes in a row, values 0 to 255. */
export function square(image, box = [0, 0, image.width, image.height]) {
  const fit = SIZE / Math.max(box[2], box[3]), W = Math.max(1, Math.round(box[2] * fit)), H = Math.max(1, Math.round(box[3] * fit));
  const small = shrink(image, box, W, H), out = new Float32Array(3 * SIZE * SIZE).fill(WHITE), left = (SIZE - W) >> 1, top = (SIZE - H) >> 1;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) for (let c = 0; c < 3; c++) out[(c * SIZE + top + j) * SIZE + left + i] = small[(j * W + i) * 3 + c];
  return out;
}

/** Cuts a figure into its panels along empty white gutters. Returns [x, y, width, height] boxes, or the whole figure when no gutter is found. */
export function panels(image, most = 12) {
  const scale = Math.min(1, 640 / Math.max(image.width, image.height)), W = Math.max(1, Math.round(image.width * scale)), H = Math.max(1, Math.round(image.height * scale));
  const small = shrink(image, [0, 0, image.width, image.height], W, H), ink = new Uint8Array(W * H);
  for (let i = 0; i < ink.length; i++) ink[i] = Math.min(small[i * 3], small[i * 3 + 1], small[i * 3 + 2]) < 236 ? 1 : 0;
  const long = Math.max(W, H), least = long * 0.15, gap = Math.max(4, long * 0.012);
  const lines = ([x, y, w, h], down) => { const n = new Int32Array(down ? h : w); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) n[down ? j : i] += ink[(y + j) * W + x + i]; return n; };
  const trim = box => {
    const r = lines(box, true), c = lines(box, false), a = r.findIndex(Boolean), l = c.findIndex(Boolean);
    return a < 0 ? null : [box[0] + l, box[1] + a, c.findLastIndex(Boolean) - l + 1, r.findLastIndex(Boolean) - a + 1];
  };
  const cut = box => {
    let best = null;
    for (const down of [true, false]) {
      const n = lines(box, down);
      for (let i = 0, from = -1; i < n.length; i++) {
        if (!n[i]) { if (from < 0) from = i; continue; }
        const wide = from < 0 ? 0 : i - from;
        if (wide >= gap && wide > (best?.wide ?? 0)) {
          const [x, y, w, h] = box, two = (down ? [[x, y, w, from], [x, y + i, w, h - i]] : [[x, y, from, h], [x + i, y, w - i, h]]).map(trim);
          // A legend, a title or an axis label is too small to be a panel of its own.
          if (two.every(b => b && Math.min(b[2], b[3]) >= least)) best = { wide, two };
        }
        from = -1;
      }
    }
    return best;
  };
  const done = [], open = [trim([0, 0, W, H]) ?? [0, 0, W, H]];
  while (open.length) {
    const box = open.shift(), split = done.length + open.length + 1 < most ? cut(box) : null;
    if (split) open.push(...split.two); else done.push(box);
  }
  const grow = ([x, y, w, h]) => { const l = Math.max(0, Math.floor((x - 2) / scale)), t = Math.max(0, Math.floor((y - 2) / scale)); return [l, t, Math.min(image.width, Math.ceil((x + w + 2) / scale)) - l, Math.min(image.height, Math.ceil((y + h + 2) / scale)) - t]; };
  return done.map(grow).sort((a, b) => Math.abs(a[1] - b[1]) > image.height * 0.08 ? a[1] - b[1] : a[0] - b[0]);
}

// Name for the reader, then the first thing to look at in this kind of picture.
export const KINDS = {
  bar: ['Bar chart', 'Does the axis start at zero? What do the error bars mean?'],
  line: ['Line or survival chart', 'How many subjects are left at the right end? Is an axis cut or logarithmic?'],
  scatter: ['Scatter plot', 'Would the trend survive without the few most extreme points?'],
  box: ['Box, violin or dot plot by group', 'How many points are in each group, and how much do the groups overlap?'],
  heat: ['Heat map', 'Are the colours raw values or scaled within each row?'],
  photo: ['Microscopy, scan or photo', 'Is there a control picture taken the same way? Is this one example or a count?'],
  gel: ['Gel or blot', 'Are the loading control bands equally dark in every lane?'],
  diagram: ['Diagram or flow chart', 'This shows a plan or an idea, not a result. Follow the numbers who dropped out.'],
  table: ['Table', 'Find the row and the unit that the claim uses.'],
  forest: ['Forest plot', 'Does the pooled diamond or the interval cross the line of no effect?'],
  other: ['Something else, or several kinds at once', ''],
};
const LABELS = Object.keys(KINDS);
// Below this score the model was wrong too often on validation papers.
export const SURE = 0.8;
// "Scatter plot" was right 26 of 33 times on unseen papers, under our bar of 80%, so readers do not see that name.
const UNNAMED = ['other', 'scatter'];

export class FigureModel {
  /** @param {Uint8Array} weights the bytes of figure-kind.onnx */
  static async load(weights) {
    const model = new FigureModel();
    model.session = await ort.InferenceSession.create(weights, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    return model;
  }

  /** Names each panel. `kind` is null when the model is not sure. */
  async classify(image, boxes = panels(image)) {
    const out = [];
    for (const box of boxes) {
      // The model sees the picture and its mirror image. The mean of the two is right more often than one view.
      const one = square(image, box), two = new Float32Array(2 * one.length);
      two.set(one); for (let i = 0; i < one.length; i++) two[one.length + i] = one[i - (i % SIZE) + SIZE - 1 - (i % SIZE)];
      const { logits } = await this.session.run({ image: new ort.Tensor('float32', two, [2, 3, SIZE, SIZE]) });
      const n = LABELS.length, mean = LABELS.map((_, i) => (logits.data[i] + logits.data[n + i]) / 2);
      logits.dispose();
      const top = Math.max(...mean), e = mean.map(v => Math.exp(v - top)), sum = e.reduce((a, b) => a + b), score = 1 / sum;
      const guess = LABELS[mean.indexOf(top)], kind = score >= SURE && !UNNAMED.includes(guess) ? guess : null;
      out.push({ box, kind, name: kind ? KINDS[kind][0] : 'Not sure', check: kind ? KINDS[kind][1] : '', guess, score, scores: Object.fromEntries(LABELS.map((l, i) => [l, e[i] / sum])) });
    }
    return out;
  }
}
