import { BufferAttribute, BufferGeometry, BackSide, Camera, CanvasTexture, CustomBlending, FrontSide, LinearFilter, LinearMipmapLinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, RedFormat, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderer } from 'three';
import { clamp, damp, lerp, onFrame, onMotion, pixelRatio, step, still, through, type Cleanup, type Frame } from './core';
import { trace } from './data';
import { CLOUD_FRAG, CLOUD_VERT, instrument } from './hero-ring';

/* The globe is printed the way globes are: eight gores (the pointed strips a globe maker glues on), each one a column of the paper.
   The checked sentence is not in the print. It is the real paragraph of the sheet, each word carried by the same projection,
   so when the flight ends every word stands at its own place in the page and there is nothing to swap. */
const GORES = 8, HALF = Math.PI / GORES, LAT0 = 1.25, ANCHOR = 0.26, TILT = -0.2, PERSP = 0.2, SEEN = 1.18; // SEEN: how much the perspective shrinks the outline

const VERT = /* glsl */ `
attribute vec3 aP; uniform float uYaw, uTilt, uFold, uR, uFlat; uniform vec2 uC, uRes;
varying vec2 vUv; varying float vS, vZ, vG, vLit;
void main() {
  float lat = aP.z, cl = cos(lat), l = aP.y * ${HALF.toFixed(6)} * cl, lon = aP.x + aP.y * ${HALF.toFixed(6)} + uYaw;
  vec3 s = vec3(sin(lon) * cl, sin(lat), cos(lon) * cl);
  float ct = cos(uTilt), st = sin(uTilt);
  s = vec3(s.x, s.y * ct - s.z * st, s.y * st + s.z * ct);
  vec3 f = vec3((aP.x + l) * uFlat, (lat - ${ANCHOR.toFixed(6)}) * uFlat, 1.0);
  float w = clamp(uFold * 1.5 - 0.5 * abs(aP.x) / 3.1416, 0.0, 1.0); w = w * w * (3.0 - 2.0 * w);
  vec3 q = mix(f, s, w);
  vec2 px = uC + vec2(q.x, -q.y) * uR / (1.0 + ${PERSP.toFixed(3)} * (1.0 - q.z));
  gl_Position = vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, 0.0, 1.0);
  float g = floor(aP.x / ${(2 * HALF).toFixed(6)} + 0.5); g = g < 0.0 ? g + ${GORES}.0 : g;
  vUv = vec2((g + 0.5 + aP.y * 0.5 * cl) / ${GORES}.0, 0.5 + lat / ${(2 * LAT0).toFixed(6)});
  vS = aP.y; vZ = mix(1.0, s.z, w); vG = g;
  vLit = mix(1.0, dot(s, normalize(vec3(-0.62, 0.55, 0.62))), w); // light from the upper left
}`;
const FRAG = /* glsl */ `
uniform sampler2D uMap; uniform vec3 uInk, uFill; uniform float uFillA, uInkA, uOthers, uBack, uLine, uAround, uShade; uniform vec2 uKeep;
varying vec2 vUv; varying float vS, vZ, vG, vLit;
void main() {
  float inside = step(0.0, vUv.y) * step(vUv.y, 1.0);
  float ink = texture2D(uMap, vUv).r * inside * uInkA * (vG < 0.5 ? mix(uAround, 1.0, step(uKeep.x, vUv.y) * step(vUv.y, uKeep.y)) : uOthers);
  float edge = (1.0 - smoothstep(0.4, 1.5, (1.0 - abs(vS)) / fwidth(vS))) * uLine;
  float a = max(ink, edge) * (uBack > 0.5 ? 0.17 : mix(0.35, 1.0, smoothstep(0.1, 0.6, vZ)));
  float fill = uBack > 0.5 ? 0.0 : uFillA;
  vec3 paper = uFill * mix(vec3(1.0), vec3(0.79, 0.74, 0.7), uShade * (1.0 - smoothstep(-0.25, 0.72, vLit)));
  gl_FragColor = vec4(paper * fill * (1.0 - a) + uInk * a, fill * (1.0 - a) + a);
}`;

type Word = { el: HTMLElement; text: string; x: number; y: number; dx: number; dy: number; left: number; base: number; key: boolean; bold: boolean };

function gores() {
  const nx = 14, ny = 64, pos: number[] = [], index: number[] = [];
  for (let g = 0; g < GORES; g++) {
    const lon = (g > GORES / 2 ? g - GORES : g) * 2 * HALF, start = pos.length / 3;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pos.push(lon, (i / nx) * 2 - 1, (0.5 - j / ny) * Math.PI);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = start + j * (nx + 1) + i, b = a + nx + 1; index.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  const geo = new BufferGeometry();
  const list = new BufferAttribute(new Float32Array(pos), 3);
  geo.setAttribute('aP', list); geo.setAttribute('position', list); geo.setIndex(index);
  return geo;
}

export async function mount(root: HTMLElement): Promise<Cleanup> {
  const $ = <T extends Element>(s: string) => root.querySelector(s) as T;
  const stage = $<HTMLElement>('.hero-stage'), canvas = $<HTMLCanvasElement>('.hero-canvas'), globe = $<HTMLElement>('.hero-globe'), para = $<HTMLElement>('.hero-para');
  const white = $<HTMLElement>('.hero-white'), title = $<HTMLElement>('.hero-word'), copy = $<HTMLElement>('.hero-copy'), tag = $<HTMLElement>('.hero-tag');
  const head = $<HTMLElement>('.hero-paper header'), verdict = $<HTMLElement>('.hero-verdict'), rest = [...root.querySelectorAll<HTMLElement>('.hero-rest')];
  const ring = instrument($<HTMLCanvasElement>('.hero-back'), $<HTMLCanvasElement>('.hero-front'), stage);
  const [paper] = await Promise.all([trace('handwriting'), document.fonts.load('400 20px "STIX Two Text"'), document.fonts.load('600 20px "STIX Two Text"'), document.fonts.load('750 80px "Zalando Sans Expanded Variable"'), document.fonts.load('650 15px "Zalando Sans Variable"')]);

  // React mounts twice in development, and a canvas whose context was given back cannot be used again.
  const view = canvas.cloneNode() as HTMLCanvasElement;
  canvas.style.display = 'none'; canvas.after(view);
  const renderer = new WebGLRenderer({ canvas: view, alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0, 0);
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== 'production'; // the check would wait for the graphics card
  const small = window.innerWidth <= 760, TW = Math.min(renderer.capabilities.maxTextureSize, small ? 3072 : 6144), RAD = TW / (2 * Math.PI), GW = TW / GORES;
  const print = document.createElement('canvas'); print.width = TW; print.height = Math.round(2 * LAT0 * RAD);
  const map = new CanvasTexture(print);
  map.format = RedFormat; map.minFilter = LinearMipmapLinearFilter; map.magFilter = LinearFilter; map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const shared = {
    uMap: { value: map }, uYaw: { value: 0 }, uTilt: { value: TILT }, uFold: { value: 1 }, uR: { value: 1 }, uFlat: { value: 1 }, uC: { value: new Vector2() }, uRes: { value: new Vector2(1, 1) },
    uInk: { value: new Vector3(16 / 255, 16 / 255, 16 / 255) }, uFill: { value: new Vector3(1, 1, 1) }, uFillA: { value: 0.8 }, uInkA: { value: 1 }, uOthers: { value: 1 }, uLine: { value: 0.4 }, uAround: { value: 1 }, uShade: { value: 1 }, uKeep: { value: new Vector2(0, 1) },
  };
  const geo = gores(), scene = new Scene(), camera = new Camera();
  const sides = [BackSide, FrontSide].map((side, i) => {
    const m = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...shared, uBack: { value: i ? 0 : 1 } }, side, transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
    const mesh = new Mesh(geo, m); mesh.frustumCulled = false; mesh.renderOrder = i; scene.add(mesh);
    return m;
  });

  const cloud = new ShaderMaterial({ vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG, uniforms: { uRes: shared.uRes, uC: shared.uC, uR: { value: 1 }, uT: { value: 0 }, uA: { value: 0 }, uRatio: { value: 1 }, uTop: { value: 0 }, uLeft: { value: -200 }, uPitch: { value: 11 } }, transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
  const veil = new Mesh(new PlaneGeometry(2, 2), cloud); veil.frustumCulled = false; veil.renderOrder = -1; scene.add(veil);

  /* ---------- measure the page, then print the paper on the gores in the same type ---------- */
  let words: Word[] = [], REND = 1, W = 1, H = 1, home = { x: 0, y: 0, r: 1 }, land = { x: 0, y: 0 }, flow = false, tagW = 0, tagH = 0, printed = '';
  const setPrint = () => {
    const size = parseFloat(getComputedStyle(para).fontSize), lead = parseFloat(getComputedStyle(para).lineHeight), wide = para.clientWidth;
    const k = GW * 0.93 * Math.cos(ANCHOR + 0.1) / wide, key = `${wide}|${size}|${flow}`;
    REND = RAD / k;
    if (key === printed) return;
    printed = key;
    const c = print.getContext('2d')!; c.fillStyle = '#000'; c.fillRect(0, 0, print.width, print.height); c.fillStyle = '#fff'; c.textBaseline = 'alphabetic';
    const yOf = (dy: number) => (LAT0 - ANCHOR) * RAD + dy * k;
    for (const w of words) if (!w.key || flow) { c.font = `${w.bold ? 600 : 400} ${size * k}px "STIX Two Text"`; c.fillText(w.text, GW / 2 + w.left * k, yOf(w.base)); }
    c.font = `400 ${size * k}px "STIX Two Text"`;
    const first = Math.min(...words.map(w => w.base)), lines = Math.round((Math.max(...words.map(w => w.base)) - first) / lead) + 1, L = lead * k, y0 = yOf(first), space = c.measureText(' ').width;
    shared.uKeep.value.set(1 - (y0 + (lines - 0.7) * L) / print.height, 1 - (y0 - 0.75 * L) / print.height);
    const top = -Math.floor((y0 - L) / L), end = Math.floor((print.height - y0) / L);
    type Slot = [number, number];
    const room = ([, r]: Slot) => { const y = y0 + r * L, lat = Math.max(Math.abs(LAT0 - (y - L * 0.8) / RAD), Math.abs(LAT0 - y / RAD)); return GW * 0.92 * Math.cos(Math.min(lat, 1.5)); };
    /** Sets sentences into rows. Returns the lines, and how many sentences found room. */
    const set = (list: typeof paper.sentences, slots: Slot[]) => {
      const lines: string[] = []; let line = '', used = 0, whole = 0, section = '';
      for (const s of list) {
        if (section && s.section !== section && line) { lines.push(line); line = ''; used = 0; }
        section = s.section;
        for (const w of s.text.split(' ')) {
          const ww = c.measureText(w).width;
          if (line && lines.length < slots.length && used + space + ww > room(slots[lines.length])) { lines.push(line); line = ''; used = 0; }
          if (lines.length >= slots.length) return { lines, whole, fits: false };
          used += (line ? space : 0) + ww; line += (line ? ' ' : '') + w;
        }
        whole++;
      }
      if (line) lines.push(line);
      return { lines, whole, fits: true };
    };
    const ink = (lines: string[], slots: Slot[]) => lines.forEach((t, i) => c.fillText(t, (slots[i][0] + 0.5) * GW - room(slots[i]) / 2, y0 + slots[i][1] * L));
    const list = paper.sentences, s33 = list.findIndex(s => s.id === 's33'), next = s33 + new Set(words.map(w => w.el.closest('.hero-line, .hero-rest'))).size;
    // Above the sentence stand the sentences that come before it in the paper, ending on the row right over it.
    let first32 = s33, over: { lines: string[]; slots: Slot[] } = { lines: [], slots: [] };
    for (let j = s33 - 1, start = -1; j >= 0; j--) {
      let done = false;
      for (; start >= top; start--) { const slots: Slot[] = []; for (let r = start; r < 0; r++) slots.push([0, r]); const got = set(list.slice(j, s33), slots); if (got.fits) { over = { lines: got.lines, slots: slots.slice(slots.length - got.lines.length) }; first32 = j; done = true; break; } }
      if (!done) break;
    }
    ink(over.lines, over.slots);
    const slots: Slot[] = [];
    for (let r = lines; r <= end; r++) slots.push([0, r]);
    for (let g = 1; g < GORES; g++) for (let r = top; r <= end; r++) slots.push([g, r]);
    const main = set([...list.slice(next), ...list.slice(0, first32)], slots);
    ink(main.lines, slots);
    root.dataset.sentences = String(main.whole + (s33 - first32) + (next - s33));
    map.needsUpdate = true;
  };
  const measure = () => {
    flow = still(); root.toggleAttribute('data-flow', flow);
    for (const w of words) w.el.style.transform = '';
    const s = stage.getBoundingClientRect(), g = globe.getBoundingClientRect(), b = $<HTMLElement>('.hero-base').getBoundingClientRect();
    W = s.width; H = flow ? window.innerHeight : s.height;
    home = { x: g.left - s.left + g.width / 2, y: g.top - s.top + g.height / 2, r: g.width / 2 * SEEN };
    const els = [...para.querySelectorAll<HTMLElement>('.w')].filter(e => e.offsetParent), box = els.map(e => e.getBoundingClientRect()), p = para.getBoundingClientRect();
    const own = els.map(e => !!e.closest('.hero-line')), lineBoxes = box.filter((_, i) => own[i]);
    land = { x: p.left + p.width / 2 - s.left, y: (lineBoxes[0].top + lineBoxes[lineBoxes.length - 1].bottom) / 2 - s.top };
    const ax = land.x + s.left, ay = land.y + s.top, drop = b.bottom - box[0].top;
    words = els.map((el, i) => ({ el, text: el.textContent!, x: box[i].left + box[i].width / 2, y: 0, dx: box[i].left + box[i].width / 2 - ax, dy: box[i].top + box[i].height / 2 - ay, left: box[i].left - ax, base: box[i].top + drop - ay, key: own[i], bold: el.classList.contains('q') }));
    renderer.setPixelRatio(pixelRatio()); renderer.setSize(W, H, false);
    shared.uRes.value.set(W, H);
    ring.measure(W, H, pixelRatio()); cloud.uniforms.uRatio.value = renderer.getPixelRatio(); cloud.uniforms.uTop.value = title.getBoundingClientRect().bottom - s.top - 6; if (small) cloud.uniforms.uTop.value = copy.getBoundingClientRect().bottom - s.top - 10; cloud.uniforms.uLeft.value = small ? -200 : copy.getBoundingClientRect().right - s.left - 10; cloud.uniforms.uPitch.value = small ? 8 : 10.5;
    tagW = tag.offsetWidth; tagH = tag.offsetHeight;
    setPrint();
  };

  /* ---------- the same projection as the shader, for the words and the tag ---------- */
  const pose = { yaw: 0, tilt: TILT, fold: 1, r: 1, flat: 1, x: 0, y: 0 };
  const point = (dx: number, dy: number) => {
    const lat = ANCHOR - dy / REND, l = dx / REND, cl = Math.cos(lat), lon = l / cl + pose.yaw, ct = Math.cos(pose.tilt), st = Math.sin(pose.tilt);
    const sx = Math.sin(lon) * cl, sy0 = Math.sin(lat), sz0 = Math.cos(lon) * cl, sy = sy0 * ct - sz0 * st, sz = sy0 * st + sz0 * ct;
    let w = clamp(pose.fold * 1.5); w = w * w * (3 - 2 * w);
    const qx = lerp(l * pose.flat, sx, w), qy = lerp(-dy / REND * pose.flat, sy, w), qz = lerp(1, sz, w), m = pose.r / (1 + PERSP * (1 - qz));
    return { x: pose.x + qx * m, y: pose.y - qy * m, z: qz };
  };

  /* ---------- hand ---------- */
  let was = 0.16, free = 0.16, spin = 0, held = false, lastX = 0, lookX = 0, lookY = 0, eyeX = 0, eyeY = 0, intro = 0, p = 0;
  const over = (e: PointerEvent) => { const r = view.getBoundingClientRect(); return Math.hypot(e.clientX - r.left - home.x, e.clientY - r.top - home.y) < home.r / SEEN; };
  const down = (e: PointerEvent) => { if (p > 0.05 || !over(e)) return; held = true; spin = 0; lastX = e.clientX; view.setPointerCapture(e.pointerId); view.style.cursor = 'grabbing'; };
  const move = (e: PointerEvent) => {
    if (held) { const d = (e.clientX - lastX) / home.r; lastX = e.clientX; free += d; spin = lerp(spin, d * 60, 0.4); return; }
    if (e.pointerType === 'mouse') { eyeX = e.clientX / W - 0.5; eyeY = e.clientY / H - 0.5; view.style.cursor = p < 0.05 && over(e) ? 'grab' : ''; }
  };
  const up = () => { held = false; view.style.cursor = ''; };
  const skip = () => { intro = 1; };
  view.addEventListener('pointerdown', down); window.addEventListener('pointermove', move, { passive: true });
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  const inputs = ['wheel', 'pointerdown', 'keydown', 'touchstart'] as const;
  inputs.forEach(n => window.addEventListener(n, skip, { passive: true }));

  const show = (el: HTMLElement | SVGElement, o: number, y = 0, extra = '') => { el.style.opacity = o.toFixed(3); el.style.transform = y || extra ? `translate3d(0,${y.toFixed(1)}px,0) ${extra}` : ''; el.style.visibility = o < 0.004 ? 'hidden' : ''; };

  let wasFlow = false;
  const draw = (f: Frame) => {
    const quiet = still();
    if (quiet !== flow) measure();
    p = quiet ? 0 : through(root, f);
    if (quiet || p > 0.004) intro = 1;
    if (intro < 1) intro = Math.min(1, intro + f.dt / 1.3);

    // The globe turns by itself only while nobody scrolls or holds it.
    if (!held && !quiet && p < 0.01) { free += (spin + (intro < 1 ? 0 : 0.035)) * f.dt; spin *= Math.exp(-2.2 * f.dt); }
    if (free > Math.PI) free -= 2 * Math.PI; if (free < -Math.PI) free += 2 * Math.PI;
    lookX = damp(lookX, quiet ? 0 : eyeX, 4, f.dt); lookY = damp(lookY, quiet ? 0 : eyeY, 4, f.dt);

    const turn = step(0.03, 0.36, p), fly = step(0.05, 0.5, p), settle = step(0.58, 0.86, p), loose = 1 - turn;
    const close = Math.max(REND * (W * 0.9) / para.clientWidth, home.r);
    const fold = 1 - Math.pow(1 - intro, 3);
    pose.yaw = (free + lookX * 0.16) * loose; pose.tilt = lerp(TILT + lookY * 0.08, ANCHOR, turn);
    pose.r = Math.exp(lerp(lerp(Math.log(home.r), Math.log(close), fly), Math.log(REND), settle));
    pose.fold = intro < 1 ? fold : 1 - settle; pose.flat = intro < 1 ? 0.27 : 1;
    pose.x = lerp(lerp(home.x, W / 2, fly), land.x, settle); pose.y = lerp(lerp(home.y, H / 2, fly), land.y, settle);
    if (intro < 1) pose.y -= home.r * 0.25 * (1 - fold);
    const dawn = step(0, 0.2, intro);

    const pale = step(0.18, 0.44, p), arrive = step(0.86, 0.9, p), landed = step(0.9, 0.94, p);
    shared.uYaw.value = pose.yaw; shared.uTilt.value = pose.tilt; shared.uFold.value = pose.fold; shared.uR.value = pose.r; shared.uFlat.value = pose.flat; shared.uC.value.set(pose.x, pose.y);
     shared.uFillA.value = 1; shared.uShade.value = 1 - step(0.04, 0.24, p);
    shared.uInkA.value = 1 - landed; shared.uAround.value = 1 - step(0.7, 0.81, p); shared.uOthers.value = 1 - step(0.46, 0.6, p); shared.uLine.value = 0.4 * (1 - step(0.4, 0.55, p));
    const ground = p > 0.48 ? 'white' : 'yellow'; if (root.dataset.ground !== ground) root.dataset.ground = ground;
    white.style.opacity = String(step(0.44, 0.52, p));
    view.style.opacity = dawn.toFixed(3);
    if (landed < 1) { view.style.visibility = ''; renderer.render(scene, camera); } else view.style.visibility = 'hidden';

    if (!quiet) {
      const e = 6;
      for (const w of words) {
        if (!w.key) continue;
        if (p >= 0.9) { w.el.style.transform = ''; w.el.style.opacity = ''; continue; }
        const c = point(w.dx, w.dy), a = point(w.dx + e, w.dy), b = point(w.dx, w.dy + e);
        w.el.style.transform = `matrix(${((a.x - c.x) / e).toFixed(4)},${((a.y - c.y) / e).toFixed(4)},${((b.x - c.x) / e).toFixed(4)},${((b.y - c.y) / e).toFixed(4)},${(c.x - land.x - w.dx).toFixed(2)},${(c.y - land.y - w.dy).toFixed(2)})`;
        w.el.style.opacity = (dawn * (0.15 + 0.85 * step(0.1, 0.5, c.z))).toFixed(3);
      }
      for (const r of rest) r.style.opacity = arrive.toFixed(3);
      show(head, step(0.78, 0.87, p)); show(verdict, step(0.75, 0.88, p), 30 * (1 - step(0.75, 0.88, p)));
      wasFlow = false;
    } else if (!wasFlow) {
      for (const el of [head, verdict, ...rest, ...words.map(w => w.el)]) { el.style.opacity = ''; el.style.transform = ''; el.style.visibility = ''; }
      wasFlow = true;
    }
    const pin = point(words[0].dx - 20, words[0].dy - 32), seen = step(0.45, 0.7, pin.z) * step(0.6, 0.9, intro) * (1 - step(0.012, 0.035, p));
    tag.style.opacity = seen.toFixed(3); tag.style.transform = `translate(${clamp(pin.x, 12, W - tagW - 12).toFixed(1)}px,${(pin.y - tagH).toFixed(1)}px)`;

    const away = step(0.03, 0.24, p);
    show(copy, 1 - step(0.012, 0.065, p), -60 * away);
    title.style.opacity = (1 - step(0.24, 0.4, p)).toFixed(3); title.style.translate = `0 ${(-0.2 * H * step(0.02, 0.4, p)).toFixed(1)}px`;
    const near = 1 - step(0.02, 0.1, p), last = 1 - step(0.15, 0.18, p), pull = held ? (free - was) * 0.8 : 0; was = free;
    ring.draw({ x: pose.x, y: intro < 1 ? home.y : pose.y, r: pose.r / SEEN }, f, last, step(0.015, 0.18, p), quiet, Math.abs(pull) < 1 ? pull : 0, intro);
    cloud.uniforms.uR.value = pose.r / SEEN; if (!quiet) cloud.uniforms.uT.value = f.t; cloud.uniforms.uA.value = near * step(0.2, 0.9, intro); veil.visible = near > 0.003;
  };

  measure();
  let wait = 0;
  const resize = new ResizeObserver(() => { clearTimeout(wait); wait = window.setTimeout(measure, 120); });
  resize.observe(stage);
  await renderer.compileAsync(scene, camera);
  const offMotion = onMotion(measure), off = onFrame(draw, stage);
  return () => {
    off(); offMotion(); resize.disconnect(); clearTimeout(wait);
    window.removeEventListener('pointermove', move); inputs.forEach(n => window.removeEventListener(n, skip));
    for (const w of words) { w.el.style.transform = ''; w.el.style.opacity = ''; }
    geo.dispose(); veil.geometry.dispose(); cloud.dispose(); map.dispose(); sides.forEach(m => m.dispose()); renderer.dispose(); renderer.forceContextLoss(); view.remove(); canvas.style.display = '';
  };
}
