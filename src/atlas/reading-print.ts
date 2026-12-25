/** Prints words on a canvas, so they can be laid on a slab. */
export const SANS = '"Zalando Sans Variable"', WIDE = '"Zalando Sans Expanded Variable"', SERIF = '"STIX Two Text"';
export const INK = '#101010', MARK = '#ffe100', RED = '#d00a2c';

export function sheet(w: number, h: number, ground: string | null = '#ffffff') {
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d')!;
  if (ground) { g.fillStyle = ground; g.fillRect(0, 0, w, h); }
  g.fillStyle = INK; g.textBaseline = 'alphabetic';
  return { canvas, g };
}
export const face = (g: CanvasRenderingContext2D, family: string, size: number, weight = 400, tight = 0) => {
  g.font = `${weight} ${size}px ${family}`; g.letterSpacing = `${tight * size}px`;
};
/** The largest size up to `size` at which `text` fits in `width`. */
export const fit = (g: CanvasRenderingContext2D, text: string, family: string, size: number, weight: number, width: number) => {
  const tight = family === WIDE ? -0.05 : -0.012;
  face(g, family, size, weight, tight);
  const real = g.measureText(text).width;
  if (real > width) { size = Math.floor(size * width / real); face(g, family, size, weight, tight); }
  return size;
};
/** Sets a paragraph and marks the characters from `from` up to `to`. Returns the baseline of the last line. */
export function flow(g: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, leading: number, size: number, from = -1, to = -1) {
  const words = text.split(' '), space = g.measureText(' ').width;
  let cx = x, i = 0;
  for (const w of words) {
    const wide = g.measureText(w).width;
    if (cx > x && cx + wide > x + width) { cx = x; y += leading; }
    if (i >= from && i < to) { g.fillStyle = MARK; g.fillRect(cx - size * .04, y - size * .8, wide + (i + w.length + 1 < to && cx + wide + space < x + width ? space : 0) + size * .08, size * 1.06); g.fillStyle = INK; }
    g.fillText(w, cx, y);
    cx += wide + space; i += w.length + 1;
  }
  return y;
}
