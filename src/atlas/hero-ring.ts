import { SAVED } from './data';
import { clamp, damp, step, type Frame } from './core';

/* The globe stands in its instrument: a broad ring that carries the claims, a degree circle, a compass dial on the floor,
   two comets, and a chart of five stars, one for each condition. Everything is drawn flat and hard-edged, like print. */
const INK = '#101010', SEA = '#1a2bff', DEEP = '#0d17a8', WHITE = '#ffffff', MARK = '#ffe100', RED = '#d00a2c';
const TAU = Math.PI * 2, BAND = 1.34, HALF = 0.105;

type Glyph = { c: string; at: number; w: number; lit: boolean };
type P = [number, number];
export type Pose = { x: number; y: number; r: number };

/** Every claim in one line. The words that differ from the study are lit. */
function letters(g: CanvasRenderingContext2D) {
  const out: Glyph[] = []; let at = 0;
  for (const s of SAVED) {
    const spans = s.rows.filter(r => r.status === 'different' && r.claim).map(r => { const i = s.claim.indexOf(r.claim!); return [i, i + r.claim!.length]; }).filter(([i]) => i >= 0);
    [...s.claim].forEach((c, i) => { const w = g.measureText(c).width - 0.035; out.push({ c, at: at + w / 2, w, lit: spans.some(([a, b]) => i >= a && i < b) }); at += w; });
    at += 0.75; out.push({ c: '*', at, w: 0.8, lit: false }); at += 0.75;
  }
  return { out, length: at };
}
function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, turn = 0, waist = 0.26, points = 4) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) { const a = turn + (i * Math.PI) / points - Math.PI / 2, k = i % 2 ? r * waist : r; g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); }
  g.closePath(); g.fill();
}

export function instrument(back: HTMLCanvasElement, front: HTMLCanvasElement, stage: HTMLElement) {
  const B = back.getContext('2d')!, F = front.getContext('2d')!;
  let W = 1, H = 1, ratio = 1, text = { out: [] as Glyph[], length: 1 }, sky: { x: number; y: number; drop: number; name: string; red: boolean; turn: number }[] = [], spin = 0, lean = 0, clear = true;

  const measure = (w: number, h: number, pr: number) => {
    W = w; H = h; ratio = pr;
    for (const c of [back, front]) { c.width = Math.round(w * pr); c.height = Math.round(h * pr); }
    F.font = '750 100px "Zalando Sans Expanded Variable"';
    const probe = { measureText: (c: string) => ({ width: F.measureText(c).width / 100 }) } as CanvasRenderingContext2D;
    text = letters(probe);
    // The star chart hangs in the free space between the name and the headline, if there is enough of it.
    const s = stage.getBoundingClientRect(), word = stage.querySelector('.hero-word')!.getBoundingClientRect(), copy = stage.querySelector('.hero-copy')!.getBoundingClientRect(), globe = stage.querySelector('.hero-globe')!.getBoundingClientRect();
    const top = word.bottom - s.top + 26, room = copy.top - s.top - top - 24, left = copy.left - s.left, right = globe.left - s.left - globe.width * 0.2;
    const names = ['Who or what', 'Method', 'Setting', 'Measure', 'Value'], keys = ['who', 'method', 'setting', 'measure', 'value'], rows = SAVED[0].rows;
    const level = [0.1, 0.34, 0.04, 0.4, 0.16], hang = [0.44, 0.3, 0.5, 0.26, 0.4];
    sky = w > 1000 && room > 210 && right - left > 380 ? names.map((name, i) => {
      const row = rows.find(r => r.key === keys[i]) ?? rows[i], status = row?.status;
      return { x: left + 34 + ((right - left - 122) * i) / 4, y: top + room * level[i], drop: Math.max(46, (room - 40) * hang[i]), name, red: status === 'different', turn: status === 'different' ? 0.62 : status === 'same' ? 0 : 1.57 };
    }) : [];
  };

  const draw = (pose: Pose, f: Frame, fade: number, away: number, quiet: boolean, pull: number, arrive: number) => {
    if (fade <= 0.003) { if (!clear) { for (const g of [B, F]) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, back.width, back.height); } clear = true; } return; }
    clear = false;
    // On the way in the instrument opens round the visitor and passes behind them.
    const R = pose.r * (1 + 5.2 * away * away), t = quiet ? 0 : f.t;
    if (!quiet) spin += f.dt * 0.075 + pull; lean = damp(lean, clamp(pull * 6, -0.05, 0.05), 5, f.dt);
    for (const g of [B, F]) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, back.width, back.height); g.setTransform(ratio, 0, 0, ratio, 0, 0); g.globalAlpha = fade; g.lineJoin = 'round'; }

    /* a point on a tilted circle round the globe; z above 0 is in front of it */
    const roll = 0.13 + lean, cr = Math.cos(roll), sr = Math.sin(roll);
    const on = (a: number, v: number, r = BAND, tilt = 0.27, c = cr, s = sr): [number, number, number] => {
      const z = Math.cos(a) * r, k = 1 + 0.1 * z, x = Math.sin(a) * r * k, y = (z * tilt - v * 0.963) * k;
      return [pose.x + (x * c - y * s) * R, pose.y + (0.1 + x * s + y * c) * R, z];
    };
    const strip = (g: CanvasRenderingContext2D, a: number, b: number, lo: number, hi: number, fill: string, r1 = BAND, r2 = BAND) => {
      const n = Math.max(1, Math.ceil(Math.abs(b - a) / 0.07)); g.beginPath();
      for (let i = 0; i <= n; i++) { const [x, y] = on(a + ((b - a) * i) / n, lo, r1); g.lineTo(x, y); }
      for (let i = n; i >= 0; i--) { const [x, y] = on(a + ((b - a) * i) / n, hi, r2); g.lineTo(x, y); }
      g.closePath(); g.fillStyle = fill; g.fill();
    };
    const grown = step(0.15, 1, arrive), from = -Math.PI / 2, to = from + Math.PI * grown;

    /* the dial on the floor: a compass rose inside a ring of degrees */
    const fy = pose.y + 0.93 * R, dial = 1.52 * R * (0.7 + 0.3 * grown), flat = 0.235, turn = -spin * 0.6;
    const spot = (a: number, r: number): P => [pose.x + Math.sin(a) * r * dial, fy - Math.cos(a) * r * dial * flat];
    const ring = (r: number, w: number, color: string) => { B.beginPath(); B.ellipse(pose.x, fy, r * dial, r * dial * flat, 0, 0, TAU); B.lineWidth = w; B.strokeStyle = color; B.stroke(); };
    B.beginPath(); B.ellipse(pose.x, fy, dial, dial * flat, 0, 0, TAU); B.fillStyle = SEA; B.fill();
    for (let i = 0; i < 72; i++) { const a = turn + (i * TAU) / 72, b = a + TAU / 72; B.beginPath(); for (const [q, r] of [[a, 1], [b, 1], [b, 0.95], [a, 0.95]]) B.lineTo(...spot(q, r)); B.closePath(); B.fillStyle = i % 2 ? INK : WHITE; B.fill(); }
    B.beginPath(); for (let i = 0; i < 72; i++) { const a = turn + (i * TAU) / 72; B.moveTo(...spot(a, 0.92)); B.lineTo(...spot(a, i % 6 ? 0.88 : 0.82)); } B.lineWidth = 1.5; B.strokeStyle = WHITE; B.stroke();
    ring(0.78, 1.5, WHITE); ring(1, 2.5, INK);
    for (const [n, off, len] of [[4, Math.PI / 4, 0.62], [4, 0, 0.9]] as const) for (let i = 0; i < n; i++) {
      const a = turn + off + (i * TAU) / 4, tip = spot(a, len), mid = spot(0, 0);
      for (const side of [-1, 1]) { B.beginPath(); B.moveTo(...mid); B.lineTo(...spot(a + (side * Math.PI) / 4, 0.17)); B.lineTo(...tip); B.closePath(); B.fillStyle = side < 0 ? WHITE : MARK; B.fill(); }
    }

    /* the degree circle that holds the globe */
    B.strokeStyle = INK; B.lineWidth = 2.5; B.beginPath(); B.arc(pose.x, pose.y, 1.1 * R, 0, TAU); B.stroke();
    B.lineWidth = 1.5; B.beginPath();
    for (let i = 0; i < 120; i++) { const a = spin * 0.35 + (i * TAU) / 120, r = i % 10 ? 1.075 : 1.045; B.moveTo(pose.x + Math.cos(a) * 1.1 * R, pose.y + Math.sin(a) * 1.1 * R); B.lineTo(pose.x + Math.cos(a) * r * R, pose.y + Math.sin(a) * r * R); }
    B.stroke();

    /* the ring: its inside behind the globe, its outside in front */
    const S = 0.16 * HALF;
    strip(B, Math.PI / 2, Math.PI / 2 + Math.PI * grown, -HALF, HALF, DEEP);
    B.beginPath(); for (let i = 0; i < 72; i++) { const a = (((spin + (i * TAU) / 72) % TAU) + TAU) % TAU; if (a < Math.PI / 2 || a > Math.PI / 2 + Math.PI * grown) continue; const p = on(a, HALF * 0.96), q = on(a, i % 6 ? HALF * 0.6 : HALF * 0.1); B.moveTo(p[0], p[1]); B.lineTo(q[0], q[1]); } B.strokeStyle = MARK; B.lineWidth = 1.5; B.stroke();
    strip(F, from, to, HALF, HALF, INK, BAND, BAND - 0.045);
    strip(F, from, to, -HALF, HALF, SEA);
    const seg = TAU / 90;
    for (let i = Math.floor((from - spin) / seg); i * seg + spin < to; i++) { const a = Math.max(from, i * seg + spin), b = Math.min(to, a + seg, (i + 1) * seg + spin); if (b <= a) continue; const c = (i & 1) === 0; strip(F, a, b, HALF - S, HALF, c ? WHITE : INK); strip(F, a, b, -HALF, -HALF + S, c ? INK : WHITE); }
    /* The lettering is set on the curve letter by letter, so it narrows towards the sides as it would on metal. */
    const size = HALF * 0.94, span = (Math.PI * BAND) / size, first = ((-(spin * BAND) / size) % text.length + text.length) % text.length;
    F.textAlign = 'center'; F.textBaseline = 'alphabetic'; F.font = `750 100px "Zalando Sans Expanded Variable"`;
    for (const l of text.out) {
      let s = l.at - first; if (s < 0) s += text.length; if (s > span) continue;
      const a = from + (s * size) / BAND; if (a > to - 0.03) continue;
      const v = -0.36 * size, e = 0.01, o = on(a, v), x = on(a + e, v), y = on(a, v + e), m = 100 / size, u = e * BAND;
      if (Math.cos(a) < 0.05) continue;
      F.setTransform(ratio * (x[0] - o[0]) / u / m, ratio * (x[1] - o[1]) / u / m, ratio * (o[0] - y[0]) / e / m, ratio * (o[1] - y[1]) / e / m, ratio * o[0], ratio * o[1]);
      F.fillStyle = l.lit || l.c === '*' ? MARK : WHITE;
      if (l.c === '*') star(F, 0, -36, 40, 0, 0.24); else F.fillText(l.c, 0, 0);
    }
    F.setTransform(ratio, 0, 0, ratio, 0, 0);

    /* two comets: a tail that narrows to nothing, and a star at the head */
    if (arrive > 0.6) for (const [k, r, tilt, rl, speed, long, size2] of [[0, 1.62, 0.3, -0.42, 0.62, 1.7, 0.075], [1, 1.5, 0.52, 0.62, -0.47, 1.3, 0.055]] as const) {
      const c = Math.cos(rl), s = Math.sin(rl), head = 1.9 + k * 2.6 + t * speed + spin * 0.4, n = 34, dir = Math.sign(speed), pts = Array.from({ length: n + 1 }, (_, i) => on(head - (dir * long * i) / n, 0, r, tilt, c, s));
      for (const [wide, color] of [[0.034, SEA], [0.013, WHITE]] as const) for (let i = 0; i < n; i++) {
        const p = pts[i], q = pts[i + 1], g = p[2] > 0 ? F : B, d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = -(q[1] - p[1]) / d, ny = (q[0] - p[0]) / d, w1 = wide * R * (1 - i / n) ** 1.4, w2 = wide * R * (1 - (i + 1) / n) ** 1.4;
        g.beginPath(); g.moveTo(p[0] + nx * w1, p[1] + ny * w1); g.lineTo(q[0] + nx * w2, q[1] + ny * w2); g.lineTo(q[0] - nx * w2, q[1] - ny * w2); g.lineTo(p[0] - nx * w1, p[1] - ny * w1); g.closePath(); g.fillStyle = color; g.fill();
      }
      const h = pts[0], g = h[2] > 0 ? F : B; g.fillStyle = SEA; star(g, h[0], h[1], size2 * R * 1.75, t * 0.5, 0.2, 4); g.fillStyle = WHITE; star(g, h[0], h[1], size2 * R * 1.15, t * 0.5, 0.3, 4);
    }

    /* the chart: five stars, five conditions, and a small compass under each that shows the answer for the first claim */
    if (sky.length) {
      const lift = -90 * away, seen = (i: number) => step(0.3 + i * 0.09, 0.62 + i * 0.09, arrive) * (1 - step(0.02 + i * 0.05, 0.3 + i * 0.05, away));
      B.strokeStyle = INK; B.lineWidth = 2;
      for (let i = 0; i < sky.length - 1; i++) { const a = sky[i], b = sky[i + 1], k = seen(i + 1), d = Math.hypot(b.x - a.x, b.y - a.y), g = 20 / d; if (k <= 0) continue; B.beginPath(); B.moveTo(a.x + (b.x - a.x) * g, a.y + lift + (b.y - a.y) * g); B.lineTo(a.x + (b.x - a.x) * (g + (1 - 2 * g) * k), a.y + lift + (b.y - a.y) * (g + (1 - 2 * g) * k)); B.stroke(); }
      sky.forEach((s, i) => {
        const k = seen(i); if (k <= 0) return; B.globalAlpha = fade * step(0, 0.35, k);
        const sway = quiet ? 0 : Math.sin(t * 0.9 + i * 1.7) * 0.05 - lean * 1.4, y = s.y + lift, len = s.drop * k, ex = s.x + Math.sin(sway) * len, ey = y + Math.cos(sway) * len, r = 17;
        B.lineWidth = 1.5; B.beginPath(); B.moveTo(s.x, y + 14); B.lineTo(ex, ey - r); B.stroke();
        B.fillStyle = SEA; star(B, s.x, y, 17 * k, 0, 0.24);
        B.beginPath(); B.arc(ex, ey, r, 0, TAU); B.fillStyle = s.red ? RED : INK; B.fill(); B.beginPath(); B.arc(ex, ey, r - 4, 0, TAU); B.fillStyle = WHITE; B.fill();
        const n = s.turn + (quiet ? 0 : Math.sin(t * 1.6 + i * 2.1) * 0.13), c = Math.cos(n), q = Math.sin(n);
        for (const d of [1, -1]) { B.beginPath(); B.moveTo(ex + q * 11 * d, ey - c * 11 * d); B.lineTo(ex + c * 3.4, ey + q * 3.4); B.lineTo(ex - c * 3.4, ey - q * 3.4); B.closePath(); B.fillStyle = d > 0 ? (s.red ? RED : INK) : '#b9b9b2'; B.fill(); }
        B.globalAlpha = fade * step(0.6, 1, k); B.textAlign = 'center'; B.textBaseline = 'alphabetic';
        B.fillStyle = s.red ? RED : INK; B.font = '650 15px "Zalando Sans Variable"'; B.fillText(s.name, s.x, y + s.drop + r + 20);
        B.globalAlpha = fade;
      });
    }
  };
  return { measure, draw };
}

/* ---------- the cloud round the globe, as a halftone: dots of one ink, large where it is thick ---------- */
export const CLOUD_VERT = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export const CLOUD_FRAG = /* glsl */ `
uniform vec2 uRes, uC; uniform float uR, uT, uA, uRatio, uTop, uLeft, uPitch;
float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uRatio - gl_FragCoord.y) / uRatio;
  const float c = 0.9659, s = 0.2588; mat2 turn = mat2(c, s, -s, c);
  vec2 g = turn * p / uPitch, id = floor(g) + 0.5, q = (transpose(turn) * id * uPitch - uC) / uR;
  float r = length(q), a = atan(q.y, q.x);
  vec2 w = vec2(cos(a + uT * 0.09 - r * 0.9), sin(a + uT * 0.09 - r * 0.9)) * r;
  float cloud = n2(w * 2.3 + 7.0) * 0.62 + n2(w * 5.1 - uT * 0.05) * 0.38;
  float halo = exp(-pow((r - 1.12) / 0.36, 2.0));
  vec2 k = vec2(q.x * 0.86, (q.y - 0.86) / 0.36); float bed = exp(-pow((length(k) - 1.05) / 0.62, 2.0));
  float d = uA * clamp((halo * 0.95 + bed * 0.95) * smoothstep(0.24, 0.86, cloud) * 1.35, 0.0, 0.86) * smoothstep(uTop, uTop + 70.0, p.y) * smoothstep(uLeft, uLeft + 110.0, p.x);
  float rad = 0.66 * sqrt(d) * step(0.03, d), e = length(fract(g) - 0.5), aa = 0.75 / (uPitch * uRatio);
  float m = (1.0 - smoothstep(rad - aa, rad + aa, e)) * step(0.001, rad);
  gl_FragColor = vec4(vec3(0.102, 0.169, 1.0) * m, m);
}`;
