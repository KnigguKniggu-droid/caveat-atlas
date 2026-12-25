import { BufferGeometry, CanvasTexture, Color, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, NoColorSpace, PerspectiveCamera, Scene, ShaderMaterial, Shape, WebGLRenderer } from 'three';
import { onFrame, pixelRatio, step } from './core';
import { DRUM, type Saved } from './data';
import { drawn, drum, SLOT } from './wheel-turn';

/* One unit is one CSS pixel at the front of the drum, so the claim there is drawn at its true size. */
const FACE = '"Zalando Sans Expanded Variable"', SLOTS = 10, LINE = 0.98, TIGHT = -0.055;
const font = (px: number) => `850 ${px}px ${FACE}, system-ui, sans-serif`;

type Line = { text: string; start: number; width: number };
function wrap(ctx: CanvasRenderingContext2D, claim: string, n: number): Line[] | null {
  const words = [...claim.matchAll(/\S+/g)].map(m => ({ text: m[0], at: m.index }));
  if (words.length < n) return null;
  const width = (a: number, b: number) => ctx.measureText(claim.slice(words[a].at, words[b].at + words[b].text.length)).width;
  let best: { max: number; cuts: number[] } | null = null;
  const go = (from: number, left: number, max: number, cuts: number[]) => {
    if (left === 1) { const m = Math.max(max, width(from, words.length - 1)); if (!best || m < best.max) best = { max: m, cuts }; return; }
    for (let to = from; to <= words.length - left; to++) { const m = Math.max(max, width(from, to)); if (best && m >= (best as { max: number }).max) break; go(to + 1, left - 1, m, [...cuts, to]); }
  };
  go(0, n, 0, []);
  let from = 0;
  return [...best!.cuts, words.length - 1].map(to => { const line = { text: claim.slice(words[from].at, words[to].at + words[to].text.length), start: words[from].at, width: width(from, to) }; from = to + 1; return line; });
}

/** Red channel: the letters. Green: words that differ. Blue: the line under words that are the same. */
function print(saved: Saved, w: number, high: number, scale: number) {
  let h = high;
  const c = document.createElement('canvas'), ctx = c.getContext('2d')!;
  c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  const spacing = (px: number) => { if ('letterSpacing' in ctx) ctx.letterSpacing = `${(TIGHT * px).toFixed(2)}px`; };
  ctx.font = font(100); spacing(100);
  let lines: Line[] = [], size = 0;
  for (let n = 1; n <= 5; n++) {
    const l = wrap(ctx, saved.claim, n);
    if (!l) continue;
    const s = Math.min((w * 100) / (Math.max(...l.map(x => x.width)) + 12), h / (n * LINE + 0.16));
    if (s > size) { size = s; lines = l; }
  }
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, c.width, c.height);
  /* Measured at 100, then scaled to fit. */
  const zoom = size / 100; ctx.scale(scale * zoom, scale * zoom); h /= zoom; size = 100; ctx.globalCompositeOperation = 'lighter'; ctx.textBaseline = 'alphabetic';
  const top = (h - lines.length * LINE * size) / 2;
  lines.forEach((line, i) => {
    const base = top + (i * LINE + 0.77) * size, x0 = 0.03 * size;
    for (const r of saved.rows) {
      if (!r.claim || (r.status !== 'different' && r.status !== 'same')) continue;
      const at = saved.claim.indexOf(r.claim), a = Math.max(at, line.start), b = Math.min(at + r.claim.length, line.start + line.text.length);
      if (at < 0 || a >= b) continue;
      const x = ctx.measureText(line.text.slice(0, a - line.start)).width, x2 = ctx.measureText(line.text.slice(0, b - line.start)).width;
      if (r.status === 'different') { ctx.fillStyle = '#0f0'; ctx.fillRect(x0 + x - 0.07 * size, base - 0.77 * size, x2 - x + 0.12 * size, 0.98 * size); }
      else { ctx.fillStyle = '#00f'; ctx.fillRect(x0 + x, base + 0.09 * size, x2 - x - 0.03 * size, 0.055 * size); }
    }
    ctx.fillStyle = '#f00'; ctx.fillText(line.text, x0, base);
  });
  return c;
}

/** A sheet bent round the drum: x runs along the axis, the arc runs from top to bottom. */
function bent(x0: number, w: number, r: number, arc: number) {
  const g = new BufferGeometry(), p: number[] = [], uv: number[] = [], ix: number[] = [], n = 28;
  for (let i = 0; i <= n; i++) {
    const a = (0.5 - i / n) * arc, y = Math.sin(a) * r, z = Math.cos(a) * r;
    p.push(x0, y, z, x0 + w, y, z); uv.push(0, 1 - i / n, 1, 1 - i / n);
    if (i < n) { const k = i * 2; ix.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(ix);
  return g;
}

const STAVE_V = `varying vec3 vN; varying vec3 vP;
void main(){ vec3 n = normal; vec3 r = normalize(vec3(0., position.yz)); if (abs(n.x) < .3 && abs(dot(n, r)) > .9) n = r * sign(dot(n, r));
 vN = normalize(mat3(modelMatrix) * n); vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const STAVE_F = `varying vec3 vN; varying vec3 vP; uniform float uFront; uniform float uR; uniform vec3 uMark;
void main(){ vec3 n = normalize(vN); float lit = max(0., dot(n, normalize(vec3(.12, .42, .9))));
 vec3 c = mix(vec3(.028), vec3(.165, .165, .155), pow(lit, 1.7));
 float deep = clamp(-vP.z / (2. * uR), 0., 1.);
 if (n.x > .6) c = mix(vec3(.45, .45, .43) * (1. - deep * .9), uMark, uFront);
 else if (vP.z < -uR * .9) c *= .55;
 gl_FragColor = vec4(c, 1.); }`;
/* In front the sheet lies flat, so the claim reads square; turning away it takes the curve of the drum. */
const TYPE_V = `varying vec2 vUv; varying float vFace; uniform float uFlat; uniform float uArc; uniform float uR;
void main(){ vUv = uv; vec3 p = mix(position, vec3(position.x, (uv.y - .5) * uArc * uR, uR), uFlat); vec4 w = modelMatrix * vec4(p, 1.);
 vFace = normalize(mat3(modelMatrix) * mix(normalize(vec3(0., position.yz)), vec3(0., 0., 1.), uFlat)).z; gl_Position = projectionMatrix * viewMatrix * w; }`;
const TYPE_F = `varying vec2 vUv; varying float vFace; uniform sampler2D uMap; uniform float uDrawn; uniform vec3 uDiff;
void main(){ vec3 m = texture2D(uMap, vUv).rgb; float edge = smoothstep(vUv.x - .012, vUv.x + .012, uDrawn * 1.03 - .015);
 float slab = m.g * edge, line = m.b * edge, light = mix(.05, 1., pow(clamp(vFace, 0., 1.), 3.4));
 vec3 c = mix(vec3(.965, .965, .945), mix(uDiff, vec3(1.), m.r), smoothstep(0., .04, slab));
 float a = max(max(m.r, slab), line); if (a < .004 || vFace < 0.) discard;
 gl_FragColor = vec4(c * light, a); }`;

export async function mount(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>('.wheel-stage')!;
  await document.fonts.load(font(100), 'Handwriting').catch(() => []);
  const renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  const canvas = renderer.domElement;
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== 'production'; // the check would wait for the graphics card
  canvas.className = 'wheel-canvas'; canvas.setAttribute('aria-hidden', 'true');
  stage.prepend(canvas);
  renderer.setClearColor(new Color('#101010'), 1);
  const scene = new Scene(), camera = new PerspectiveCamera(40, 1, 100, 6000), axle = new Group();
  scene.add(axle);
  const raw = (hex: string) => new Color().setStyle(hex, NoColorSpace);
  let trash: { dispose(): void }[] = [], staves: { group: Group; slot: number; body: ShaderMaterial; type: ShaderMaterial }[] = [], w = 0, h = 0;

  const empty = () => { axle.clear(); trash.forEach(t => t.dispose()); trash = []; staves = []; };
  const pinned = () => root.dataset.pin !== undefined;
  const build = () => {
    if (!pinned()) return;
    w = stage.clientWidth; h = stage.clientHeight;
    if (!w || !h) return;
    empty();
    const phone = w < 1000, ratio = pixelRatio(), pad = Math.min(40, Math.max(20, w * 0.028));
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    const D = phone ? 900 : Math.max(900, h * 1.25), room = (h * (parseFloat(getComputedStyle(stage).getPropertyValue('--room')) || 100)) / 100, R = room * (phone ? 0.6 : 0.66);
    const left = -w / 2, right = phone ? w * 0.8 : w * 0.155, eye = phone ? 0 : right + w * 0.12, lift = phone ? h / 2 - room * 0.5 : 0;
    drum.radius = R;
    camera.fov = (2 * Math.atan(h / 2 / D) * 180) / Math.PI; camera.aspect = w / h; camera.near = D * 0.3; camera.far = D + 3 * R;
    /* The eye stands beside the end of the drum and the lens is shifted back, so the front stays square and the end shows. */
    camera.position.set(eye, lift, D); camera.setViewOffset(w, h, -eye, lift, w, h);
    axle.position.set(0, lift, -R);

    const half = SLOT / 2 - 0.006, inner = R * 0.9, long = right - left + 400, shape = new Shape();
    shape.absarc(0, 0, R - 2, -half, half, false); shape.absarc(0, 0, inner, half, -half, true); shape.closePath();
    const plank = new ExtrudeGeometry(shape, { depth: long, curveSegments: 40, bevelEnabled: true, bevelSize: 2, bevelThickness: 3, bevelSegments: 1 });
    plank.rotateY(-Math.PI / 2); plank.translate(right, 0, 0);
    const wide = (phone ? w - pad * 2 : right - left - pad - 34), arc = half * 2 * 0.92, sheet = bent(left + pad, wide, R + 1.5, arc);
    trash.push(plank, sheet);
    const maps = DRUM.map(s => {
      const t = new CanvasTexture(print(s, wide, arc * R, Math.min(2, ratio * 1.2)));
      t.colorSpace = NoColorSpace; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      trash.push(t); return t;
    });
    for (let slot = 0; slot < SLOTS; slot++) {
      const group = new Group();
      const body = new ShaderMaterial({ vertexShader: STAVE_V, fragmentShader: STAVE_F, side: DoubleSide, uniforms: { uFront: { value: 0 }, uR: { value: R }, uMark: { value: raw('#ffe100') } } });
      const type = new ShaderMaterial({ vertexShader: TYPE_V, fragmentShader: TYPE_F, transparent: true, depthWrite: false, uniforms: { uMap: { value: maps[slot % 5] }, uDrawn: { value: 0 }, uFlat: { value: 0 }, uArc: { value: arc }, uR: { value: R + 1.5 }, uDiff: { value: raw('#d00a2c') } } });
      const letters = new Mesh(sheet, type); letters.renderOrder = 1;
      group.add(new Mesh(plank, body), letters); axle.add(group); trash.push(body, type); staves.push({ group, slot, body, type });
    }
  };
  let last = -99;
  const draw = () => {
    const pos = drum.pos + drum.over + drum.lead;
    if (!pinned() || !staves.length || pos === last) return;
    last = pos;
    for (const s of staves) {
      let away = s.slot - pos; away -= Math.round(away / SLOTS) * SLOTS;
      s.group.rotation.x = away * SLOT;
      s.type.uniforms.uDrawn.value = drawn(away); s.type.uniforms.uFlat.value = step(0.5, 0.04, Math.abs(away)); s.body.uniforms.uFront.value = drawn(away);
    }
    renderer.render(scene, camera);
  };
  build(); await renderer.compileAsync(scene, camera); draw();
  let wait: ReturnType<typeof setTimeout> | undefined;
  const size = new ResizeObserver(() => { if (!pinned()) return; if (stage.clientWidth === w && Math.abs(stage.clientHeight - h) < 2) return; clearTimeout(wait); wait = setTimeout(() => { build(); last = -99; draw(); }, 90); });
  size.observe(stage);
  const stop = onFrame(draw, stage);
  return () => { stop(); size.disconnect(); clearTimeout(wait); empty(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); };
}
