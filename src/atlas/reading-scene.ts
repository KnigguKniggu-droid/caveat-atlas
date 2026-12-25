import {
  BoxGeometry, CanvasTexture, Color, DirectionalLight, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera,
  PlaneGeometry, Quaternion, Raycaster, RepeatWrapping, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, type BufferAttribute, type Texture,
} from 'three';
import { clamp, lerp, onFrame, pixelRatio, step, still, through, type Cleanup } from './core';
import { SAVED, trace } from './data';
import { COLUMNS, ROWS, STEPS, TIMES, TRAP, kept, layout, untitled } from './reading-plan';
import { INK, MARK, RED, SANS, SERIF, WIDE, face, fit, flow, sheet } from './reading-print';

const W = 5.2, D = 3.9, T = 0.42, FOV = 26;
const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

export async function mount(root: HTMLElement): Promise<Cleanup> {
  const holder = root.querySelector<HTMLElement>('.reading-canvas')!;
  const [run] = await Promise.all([trace('handwriting'), document.fonts.load(`800 80px ${WIDE}`), document.fonts.load(`400 80px ${SANS}`), document.fonts.load(`400 80px ${SERIF}`)]);
  const narrow = innerWidth <= 760, fine = narrow ? 1.35 : 1;

  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== 'production'; // the check would wait for the graphics card
  renderer.setPixelRatio(pixelRatio());
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  holder.appendChild(renderer.domElement);
  const scene = new Scene(), camera = new PerspectiveCamera(FOV, 1, 0.5, 80), stack = new Group();
  scene.add(stack, new HemisphereLight('#ffffff', '#d6d6d0', 1.25));
  const sun = new DirectionalLight('#ffffff', 2.5);
  sun.position.set(-5, 9, 2.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 7; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 7, bottom: -7, near: 0.5, far: 30 });
  scene.add(sun, sun.target);

  const waste: { dispose(): void }[] = [renderer, sun.shadow];
  const keep = <X extends { dispose(): void }>(x: X) => { waste.push(x); return x; };
  const print = (canvas: HTMLCanvasElement) => { const t = keep(new CanvasTexture(canvas)) as Texture; t.colorSpace = SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t; };
  const paper = (o: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}) => keep(new MeshStandardMaterial({ roughness: 0.95, metalness: 0, ...o }));

  /* The cut side of a ream: many thin sheets. */
  const cut = sheet(1024, 128, '#f1f1ea');
  for (let y = 0; y < 128; y += 10) { cut.g.fillStyle = `rgba(16,16,16,${(0.2 + 0.35 * Math.abs(Math.sin(y * 12.9))).toFixed(2)})`; cut.g.fillRect(0, y, 1024, 2.6); }
  const edge = print(cut.canvas); edge.wrapS = RepeatWrapping;
  const side = paper({ map: edge }), plain = paper({ color: '#fbfbf7' });

  const TW = 2048, TH = 1536, M = 130, wide = TW - 2 * M;
  const asked = sheet(TW, TH), ruled = sheet(TW, TH), proof = sheet(TW, TH);
  const call = run.calls.find(c => c.model === 'reader')!, found = [...call.sentences].sort((a, b) => b.sure! - a.sure!);
  {
    const { g } = asked; face(g, SANS, 96); let y = flow(g, call.question, M, 230, wide, 112, 96) + 90;
    found.forEach((s, i) => {
      const size = fit(g, s.words!, i ? SANS : WIDE, i ? 150 : 240, i ? 400 : 800, wide - 40), w = g.measureText(s.words!).width; y += size;
      if (!i) { g.fillStyle = MARK; g.fillRect(M - 20, y - size * .86, w + 40, size * 1.14); g.fillStyle = INK; }
      g.fillText(s.words!, M, y); face(g, SANS, 62 * fine); y += (i ? 108 : 138) * fine; g.fillText(`${s.sure!.toFixed(2)} above no answer`, M, y); y += 100;
    });
  }
  const row = SAVED[0].rows[0], studied = 'university students';
  {
    const { g } = ruled; let y = 90;
    for (const [i, words] of [row.claim!, studied].entries()) { const size = fit(g, words, WIDE, 240, 800, wide); y += size * (i ? 1.12 : .95); g.fillText(words, M, y); }
    y += 80; g.fillRect(M, y, wide, 7);
    const size = fit(g, 'Different', WIDE, 400, 850, wide); y += size * .98; g.fillStyle = RED; g.fillText('Different', M - 10, y); g.fillStyle = INK;
    face(g, SANS, 70 * fine); flow(g, row.why, M, y + 160, wide, 88 * fine, 70 * fine);
  }
  const line = run.sentences.find(s => s.id === run.rows[0].paper!.sentenceId)!, quote = run.rows[0].paper!.quote, start = line.text.indexOf(quote);
  const PS = 126, PY = 330;
  { const { g } = proof; face(g, SERIF, PS); flow(g, line.text, M, PY, wide, PS * 1.32, PS); }

  /* ---------- four slabs ---------- */
  const block = keep(new BoxGeometry(W, T, D));
  const slabs = [null, asked, ruled, proof].map(face2 => {
    const top = face2 ? paper({ map: print(face2.canvas) }) : plain, m = new Mesh(block, [side, side, top, plain, side, side]);
    m.castShadow = m.receiveShadow = true; stack.add(m); return m;
  });

  /* ---------- 175 lines on the first slab ---------- */
  const spots = layout(run.sentences), colW = (W - 0.5) / COLUMNS, pitch = (D - 0.5) / ROWS, H = 0.032;
  const bar = keep(new BoxGeometry(1, H, pitch * 0.36)), ink = paper({ roughness: 0.7 });
  const lines = new InstancedMesh(bar, ink, run.sentences.length); keep(lines);
  lines.castShadow = lines.receiveShadow = true; slabs[0].add(lines);
  const top = run.sentences.reduce((a, s, i) => (s.score > run.sentences[a].score ? i : a), 0), stays = run.sentences.map(kept);
  const X = (i: number) => -W / 2 + 0.25 + spots[i].col * colW + (spots[i].len * colW * 0.92) / 2, Z = (i: number) => -D / 2 + 0.28 + spots[i].row * pitch;
  const matrix = new Matrix4(), turn = new Quaternion(), at = new Vector3(), size = new Vector3(), dark = new Color(INK), pale = new Color('#bdbdb5'), yellow = new Color('#f5d400'), tint = new Color();
  const setLines = (sink: number, lift: number, hot: number) => {
    run.sentences.forEach((s, i) => {
      const out = !stays[i];
      at.set(X(i), T / 2 + H / 2 - 0.004 - (out ? sink * (H - 0.008) : 0) + (i === top ? lift * 0.5 * (1 - sink) : 0) + (i === hot ? 0.05 : 0), Z(i));
      size.set(spots[i].len * colW * 0.92, 1, i === hot ? 1.5 : 1);
      lines.setMatrixAt(i, matrix.compose(at, turn, size));
      tint.copy(dark); if (out) tint.lerp(pale, sink); if (i === top) tint.lerp(yellow, lift * (1 - sink)); if (i === hot) tint.copy(yellow);
      lines.setColorAt(i, tint);
    });
    lines.instanceMatrix.needsUpdate = true; if (lines.instanceColor) lines.instanceColor.needsUpdate = true;
  };

  /* ---------- the closest sentence, lifted out ---------- */
  const words = untitled(run.sentences[top]), SW = narrow ? 1150 : 2048, SF = narrow ? 68 : 84, SM = narrow ? 70 : 110;
  const rough = sheet(8, 8).g; face(rough, SERIF, SF);
  const probe = flow(rough, words, 0, 0, SW - 2 * SM, SF * 1.3, SF), SH = Math.ceil(probe + SF * .8 + 2 * SM);
  const strip = sheet(SW, SH); face(strip.g, SERIF, SF);
  const c0 = words.indexOf('(Longcamp'), c1 = words.indexOf('2014)') + 5;
  flow(strip.g, words, SM, SM + SF * .85, SW - 2 * SM, SF * 1.3, SF, c0, c1);
  const LW = 4.7, LH = LW * SH / SW, slipBox = keep(new BoxGeometry(LW, LH, 0.035));
  const slip = new Mesh(slipBox, [plain, plain, plain, plain, paper({ map: print(strip.canvas) }), plain]);
  slip.castShadow = true; scene.add(slip);

  /* ---------- the quote, one tile for each letter ---------- */
  const { g } = proof; face(g, SERIF, PS);
  const x0 = M + g.measureText(line.text.slice(0, start)).width, qw = g.measureText(quote).width;
  const over = sheet(Math.ceil(qw), Math.ceil(PS * 1.12), MARK); face(over.g, SERIF, PS); over.g.fillText(quote, 0, PS * .84);
  const film = paper({ map: print(over.canvas) }), tiles = [...quote].map((_, i) => {
    const a = g.measureText(quote.slice(0, i)).width, b = g.measureText(quote.slice(0, i + 1)).width, geo = keep(new PlaneGeometry((b - a) / TW * W, PS * 1.12 / TH * D)), uv = geo.attributes.uv as BufferAttribute;
    for (let k = 0; k < 4; k++) uv.setX(k, lerp(a / qw, Math.min(1, b / qw), uv.getX(k)));
    const m = new Mesh(geo, film); m.rotation.x = -Math.PI / 2; m.castShadow = true;
    m.position.set(((x0 + (a + b) / 2) / TW - .5) * W, 0, ((PY - PS * .84 + PS * .56) / TH - .5) * D);
    slabs[3].add(m); return m;
  });

  /* ---------- the hand: point at a line to read it ---------- */
  const ray = new Raycaster(), mouse = new Vector2(), hit = new Vector3();
  let hot = -1, over1 = false;
  const point = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || !over1) return;
    const r = holder.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
    ray.setFromCamera(mouse, camera); const h = ray.intersectObject(slabs[0], false)[0]; if (!h) return;
    slabs[0].worldToLocal(hit.copy(h.point));
    const col = Math.floor((hit.x + W / 2 - 0.25) / colW), r2 = Math.round((hit.z + D / 2 - 0.28) / pitch), i = col * ROWS + r2;
    if (col < 0 || col >= COLUMNS || r2 < 0 || r2 >= ROWS || i >= run.sentences.length || i === hot) return;
    root.dispatchEvent(new CustomEvent('sentence', { detail: i }));
  };
  root.addEventListener('pointermove', point);

  /* ---------- one frame, all of it from the scroll ---------- */
  let was = '', lastP = -1;
  const eye = new Vector3(), look = new Vector3(), near = new Vector3(), right = new Vector3(1, 0, 0), held = new Quaternion(), lean = new Quaternion().setFromAxisAngle(new Vector3(0.75, 0.66, 0).normalize(), -0.26), aside = new Vector3(), q0 = new Quaternion(), tilt = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.22);
  const draw = (p: number, vw: number, vh: number) => {
    const open = smooth(clamp((p - TIMES.open[0]) / (TIMES.open[1] - TIMES.open[0]))), dive = step(0.11, 0.2, p);
    const level = step(STEPS[0][1] - 0.02, STEPS[1][0] + 0.04, p) + step(STEPS[1][1] - 0.02, STEPS[2][0] + 0.04, p) + step(STEPS[2][1] - 0.02, STEPS[3][0] + 0.04, p);
    slabs.forEach((s, i) => {
      const d = i - level, spread = lerp(T, 1.35, open) * (1.5 - i), focus = d > 0 ? -(0.35 + d * (narrow ? 0.72 : 0.95)) + (d < 1 ? 0.35 * (1 - d) : 0) : -d * 14;
      s.position.y = lerp(spread, focus, dive);
      s.visible = d > -1.02;
    });
    const sink = step(TRAP.aside, TRAP.done + 0.02, p), lift = step(TRAP.lift - 0.03, TRAP.lift + 0.02, p);
    setLines(sink, lift, over1 ? hot : -1);

    const aspect = vw / vh, reach = Math.tan(FOV * Math.PI / 360) * 2, share = narrow ? 0.95 : 0.55;
    const close = Math.max(6 / (reach * aspect * share), narrow ? 5.7 / (reach * 0.42) : 4.7 / (reach * 0.8)), far = Math.max(close * 1.32, 7.2 / (reach * (narrow ? 0.5 : 0.86)));
    const dist = lerp(lerp(close * 1.12, far, open), close, dive), tip = lerp(lerp(0.52, 0.36, open), 0.92, dive), yaw = lerp(lerp(-0.72, -0.5, open), -0.3 + 0.34 * clamp((p - 0.2) / 0.8), dive);
    look.set(0, lerp(0, -0.25, dive), 0);
    eye.set(Math.sin(yaw) * Math.cos(tip), Math.sin(tip), Math.cos(yaw) * Math.cos(tip)).multiplyScalar(dist).add(look);
    camera.position.copy(eye); camera.lookAt(look); camera.aspect = aspect;
    if (narrow) camera.setViewOffset(vw, vh, 0, vh * lerp(0.02, 0.225, dive), vw, vh); else camera.setViewOffset(vw, vh, -vw * lerp(0.17, 0.18, dive), 0, vw, vh);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();

    /* From its place on the page to the front of the camera, then out of the way. */
    const up = smooth(clamp((p - TRAP.lift) / 0.055)), off = smooth(clamp((p - TRAP.aside) / (TRAP.done - TRAP.aside)));
    slip.visible = up > 0 && off < 1;
    if (slip.visible) {
      at.set(X(top), T / 2 + 0.3, Z(top)); slabs[0].localToWorld(at);
      const hold = dist * 0.6;
      near.set(narrow ? 0 : -0.045 * hold * reach * aspect, narrow ? 0.12 : 0, -hold).applyMatrix4(camera.matrixWorld); aside.set(hold * reach * aspect * 0.95, -0.9, -hold).applyMatrix4(camera.matrixWorld);
      slip.position.lerpVectors(at, near, up).lerp(aside, off);
      q0.setFromAxisAngle(right, -Math.PI / 2);
      slip.quaternion.slerpQuaternions(q0, held.copy(camera.quaternion).multiply(lean), up); slip.quaternion.multiply(spin.identity().slerp(tilt, -off));
      slip.scale.setScalar(lerp(0.2, 1, up) * (narrow ? 0.62 : 0.58));
    }

    tiles.forEach((t, i) => {
      const k = smooth(clamp((p - 0.87 - i * 0.0026) / 0.035));
      t.position.y = T / 2 + 0.006 + (1 - k) * (0.95 + 0.05 * (i % 3)); t.visible = p > 0.8;
    });
    renderer.render(scene, camera);
  };
  const spin = new Quaternion();

  await renderer.compileAsync(scene, camera);
  const stop = onFrame(f => {
    if (still()) { was = ''; return; }
    const p = through(root, f), w = holder.clientWidth, h = holder.clientHeight;
    if (!w || !h) return;
    over1 = p > TRAP.done && p < STEPS[0][1]; hot = Number(root.dataset.line ?? -1);
    const now = `${w} ${h} ${over1 ? hot : ''}`;
    if (now === was && p === lastP) return;
    if (!was.startsWith(`${w} ${h} `)) renderer.setSize(w, h, false);
    was = now; lastP = p; draw(p, w, h);
  }, holder);

  return () => { stop(); root.removeEventListener('pointermove', point); waste.forEach(x => x.dispose()); renderer.forceContextLoss(); renderer.domElement.remove(); };
}
