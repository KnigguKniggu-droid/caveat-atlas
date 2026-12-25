import {
  AmbientLight, DirectionalLight, DynamicDrawUsage, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, MeshPhysicalMaterial,
  NoToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion, Scene, ShadowMaterial, Shape, Path, Vector3, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, damp, onFrame, onMotion, pixelRatio, still, type Cleanup } from './core';
import { COUNTS } from './accuracy-data';

const MOST = Math.max(...COUNTS.map(c => c.all));
const FOV = 26, THICK = 0.2, MOVE = 0.23;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const noise = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

function square<T extends Shape | Path>(p: T, half: number, r: number): T {
  p.moveTo(-half + r, -half); p.lineTo(half - r, -half); p.quadraticCurveTo(half, -half, half, -half + r);
  p.lineTo(half, half - r); p.quadraticCurveTo(half, half, half - r, half); p.lineTo(-half + r, half);
  p.quadraticCurveTo(-half, half, -half, half - r); p.lineTo(-half, -half + r); p.quadraticCurveTo(-half, -half, -half + r, -half);
  return p;
}
/** One tile: solid ink on the front, an open tray on the back. Turning it over is what changes its meaning. */
function tile() {
  const bevel = { bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 5 };
  const plate = new ExtrudeGeometry(square(new Shape(), 0.42, 0.004), { depth: 0.05, ...bevel }).translate(0, 0, THICK / 2 - 0.062);
  const ring = square(new Shape(), 0.42, 0.004);
  ring.holes.push(square(new Path(), 0.29, 0.002));
  const rim = new ExtrudeGeometry(ring, { depth: 0.126, ...bevel }).translate(0, 0, -THICK / 2 + 0.012);
  // The floor of the tray is a part of its own, because it takes the colour of the page and no shine.
  const floor = new PlaneGeometry(0.62, 0.62).rotateY(Math.PI).toNonIndexed().translate(0, 0, THICK / 2 - 0.076);
  const whole = mergeGeometries([mergeGeometries([plate, rim]), floor], true);
  plate.dispose(); rim.dispose(); floor.dispose();
  return whole;
}

function start(root: HTMLElement): Cleanup {
  const pin = root.querySelector<HTMLElement>('.acc-pin')!, stage = root.querySelector<HTMLElement>('.acc-stage')!;
  const field = root.querySelector<HTMLElement>('.acc-field')!, words = [...root.querySelectorAll<HTMLElement>('.acc-state')];
  const old = root.querySelector<HTMLCanvasElement>('.acc-canvas')!, canvas = old.cloneNode() as HTMLCanvasElement;
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  // A canvas whose context was given up cannot be used again, so every start brings a fresh one.
  old.replaceWith(canvas);
  root.dataset.pin = 'on';
  renderer.setPixelRatio(pixelRatio());
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== 'production'; // the check would wait for the graphics card
  renderer.toneMapping = NoToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene(), camera = new PerspectiveCamera(FOV, 1, 1, 10), board = new Group();
  const pmrem = new PMREMGenerator(renderer), room = new RoomEnvironment(), env = pmrem.fromScene(room, 0.03);
  scene.environment = env.texture; scene.environmentIntensity = 0.07;
  room.dispose(); pmrem.dispose();
  const geometry = tile(), ink = new MeshPhysicalMaterial({ color: '#101010', roughness: 0.75, specularIntensity: 0.08 }), hollow = new MeshLambertMaterial({ color: '#e6c900' });
  const tiles = new InstancedMesh(geometry, [ink, hollow], MOST);
  tiles.instanceMatrix.setUsage(DynamicDrawUsage); tiles.castShadow = tiles.receiveShadow = true; tiles.frustumCulled = false;
  const ground = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ opacity: 0.3 }));
  ground.receiveShadow = true;
  const sun = new DirectionalLight('#ffffff', 2.3);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 3; sun.shadow.normalBias = 0.6; sun.shadow.bias = -0.0004;
  board.add(tiles, ground); scene.add(board, sun, sun.target, new AmbientLight('#ffffff', 0.5));

  let w = 0, h = 0, fw = 0, fh = 0, phone = false, dirty = true, shown = NaN, tiltX = 0, tiltY = 0, aimX = 0, aimY = 0;
  // One unit is one CSS pixel at the board, so the tiles fill the space the layout gives them.
  const size = () => {
    w = stage.clientWidth; h = stage.clientHeight; phone = w < 800 || w <= h;
    fw = field.offsetWidth; fh = field.offsetHeight;
    const far = h / 2 / Math.tan((FOV * Math.PI) / 360);
    camera.aspect = w / h; camera.position.z = far; camera.near = far * 0.15; camera.far = far * 2.5; camera.updateProjectionMatrix();
    board.position.set(field.offsetLeft + fw / 2 - w / 2, h / 2 - field.offsetTop - fh / 2, 0);
    const reach = Math.max(fw, fh);
    ground.scale.set(w * 4, h * 4, 1);
    sun.target.position.copy(board.position);
    sun.position.copy(board.position).add(new Vector3(-0.65 * reach, 0.92 * reach, 1.18 * reach));
    const c = sun.shadow.camera;
    c.left = c.bottom = -reach * 0.85; c.right = c.top = reach * 0.85; c.near = 1; c.far = reach * 4; c.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    dirty = true;
  };
  const watch = new ResizeObserver(size); watch.observe(stage); size();
  const aim = (e: PointerEvent) => { if (e.pointerType === 'mouse') { aimX = e.clientX / w - 0.5; aimY = e.clientY / h - 0.5; } };
  stage.addEventListener('pointermove', aim, { passive: true });

  type Place = { x: number; y: number; size: number; turn: number; on: boolean };
  const place = (k: number, i: number): Place => {
    const c = COUNTS[k];
    if (!c || i >= c.all) return { x: w - board.position.x + (0.1 + noise(i)) * w * 0.4, y: (noise(i + 90) - 0.5) * h * 0.9, size: Math.min(fw, fh) / 9, turn: 0, on: false };
    const rows = Math.ceil(c.all / c.cols), pitch = Math.min((fw * 0.9) / c.cols, (fh * 0.94) / rows);
    return { x: ((i % c.cols) - (c.cols - 1) / 2) * pitch, y: ((rows - 1) / 2 - Math.floor(i / c.cols)) * pitch, size: pitch, turn: i < c.right ? 0 : Math.PI, on: true };
  };
  const m = new Matrix4(), at = new Vector3(), q = new Quaternion(), roll = new Quaternion(), s = new Vector3(), SPREAD = 0.42;
  const pose = (seg: number) => {
    const from = Math.min(COUNTS.length - 2, Math.floor(seg)), u = seg - from;
    for (let i = 0; i < MOST; i++) {
      const a = place(from, i), b = place(from + 1, i);
      const late = SPREAD * ((i / MOST) * 0.7 + noise(i + 7) * 0.3), raw = clamp((u - late) / (1 - SPREAD)), t = raw * raw * (3 - 2 * raw);
      const air = Math.sin(Math.PI * t), scale = a.size + (b.size - a.size) * t, here = (a.on && t < 1) || (b.on && t > 0);
      at.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + air * (noise(i + 31) - 0.5) * fh * 0.3, (THICK / 2) * scale + air * (0.18 + noise(i + 3) * 0.34) * fh);
      q.setFromAxisAngle(i % 2 ? X : Y, a.turn + (b.turn - a.turn + Math.PI * 2) * t);
      roll.setFromAxisAngle(Z, air * (noise(i + 57) - 0.5) * 2.4);
      m.compose(at, roll.multiply(q), s.setScalar(here ? scale : 0));
      tiles.setMatrixAt(i, m);
    }
    tiles.instanceMatrix.needsUpdate = true;
  };

  const off = onFrame(f => {
    const r = pin.getBoundingClientRect(), p = clamp(-r.top / Math.max(1, r.height - f.vh)), rise = clamp((0.75 - r.top / f.vh) / 0.7);
    // The three counts stay on the screen for the same time, so the weak one is as easy to see as the strong ones.
    const seg = rise < 1 ? rise - 1 : clamp((p - 0.18) / MOVE) + clamp((p - 0.82 + MOVE) / MOVE);
    const tx = damp(tiltX, aimY * 0.1, 5, f.dt), ty = damp(tiltY, aimX * 0.14, 5, f.dt);
    if (!dirty && seg === shown && Math.abs(tx - tiltX) + Math.abs(ty - tiltY) < 0.00002) return;
    tiltX = tx; tiltY = ty;
    if (dirty || seg !== shown) {
      pose(seg);
      words.forEach((el, k) => {
        const gap = Math.max(k ? -9 : 0, seg - k), seen = clamp(1 - (Math.abs(gap) - 0.34) / 0.14);
        el.style.opacity = String(seen); el.style.transform = `translate3d(0, ${(-gap * 60).toFixed(1)}px, 0)`;
      });
    }
    board.rotation.set((phone ? -0.26 : -0.32) + tiltX, (phone ? -0.1 : -0.26) + tiltY, phone ? 0.015 : 0.04);
    renderer.render(scene, camera);
    shown = seg; dirty = false;
  }, pin);

  return () => {
    off(); watch.disconnect(); stage.removeEventListener('pointermove', aim);
    delete root.dataset.pin;
    for (const el of words) el.style.removeProperty('opacity'), el.style.removeProperty('transform');
    tiles.dispose(); geometry.dispose(); ink.dispose(); hollow.dispose(); ground.geometry.dispose(); (ground.material as ShadowMaterial).dispose();
    env.dispose(); sun.shadow.map?.dispose(); renderer.dispose(); renderer.forceContextLoss();
  };
}

/** Under reduced motion the page keeps its three still grids; the pinned scene starts only when motion is allowed. */
export function mount(root: HTMLElement): Cleanup {
  let stop: Cleanup | undefined;
  const choose = () => { if (still()) { stop?.(); stop = undefined; } else stop ??= start(root); };
  const off = onMotion(choose);
  choose();
  return () => { off(); stop?.(); };
}
