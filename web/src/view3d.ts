import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SLOT_ID, SLOT_XY } from './data';
import { NODES } from './content';
import { TYPE_CLASS, type Packet, type SimState } from './engine';
import { pktLabel } from './view2d';

/*
 * Conceptual 3D drawing of the TrustMesh die on its package and board.
 * The same SimState / Packet objects that drive the 2D view drive this one,
 * so every glow and every moving packet comes from the RTL trace.
 */
const C = { mint: 0x3ee6b0, coral: 0xff6b6b, violet: 0xa78bfa, amber: 0xffc857, blue: 0x4f8cff };
const PX = 15.5, PZ = 14.5; // tile pitch (x, z)
const cellCenter = (s: number): [number, number] => { const [x, y] = SLOT_XY(s); return [(x - 1) * PX - 1.3, (y - 0.5) * PZ + 1.5]; };
const routerPos = (s: number) => { const [cx, cz] = cellCenter(s); return new THREE.Vector3(cx - 6.6, 1.0, cz - 5.8); };
const tilePos = (s: number) => { const [cx, cz] = cellCenter(s); return new THREE.Vector3(cx + 1.3, 2.0, cz + 1.4); };
const TARGET = new THREE.Vector3(0, 0, 1.5);
const PRESETS: Record<string, [number, number, number]> = { angled: [-38, 52, 62], top: [0, 78, 1.52], front: [0, 30, 74], side: [72, 34, 1.5] };
const isCpu = (id: number) => id === 1 || id === 4;

type Tile = { mesh: THREE.Mesh; glow: THREE.Mesh; ring: THREE.Mesh; label: HTMLElement; base: number };

export class View3D {
  ok = true; private r!: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(32, 1.6, 1, 600);
  private ctl!: OrbitControls; private tiles = new Map<number, Tile>(); private extra: { el: HTMLElement; p: THREE.Vector3 }[] = [];
  private packets = new Map<number, THREE.Object3D>(); private pktLayer = new THREE.Group(); private labels!: HTMLElement; private ray = new THREE.Raycaster(); private routers: THREE.Mesh[] = [];
  private links: { a: number; b: number; mats: THREE.MeshStandardMaterial[] }[] = []; private ro!: ResizeObserver; private selected: number | null = null; private down = { x: 0, y: 0 };
  private showLabels = true; private hover: number | null = null; private dirty = true; private lastKey = '';

  constructor(private host: HTMLElement, private onSelect: (id: number | null) => void) {
    try { this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { this.ok = false; return; }
    this.r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.0; this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    const cv = this.r.domElement; cv.className = 'v3d'; cv.setAttribute('aria-hidden', 'true'); cv.style.touchAction = 'pan-y'; host.appendChild(cv);
    this.labels = document.createElement('div'); this.labels.className = 'v3d-labels'; this.labels.setAttribute('aria-hidden', 'true'); host.appendChild(this.labels);
    const pm = new THREE.PMREMGenerator(this.r); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.5;
    this.scene.add(new THREE.HemisphereLight(0xb8c6dc, 0x0b0e12, 0.55));
    const key = new THREE.DirectionalLight(0xfff6ea, 1.55); key.position.set(-30, 60, 26); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -60, right: 60, top: 45, bottom: -45, near: 5, far: 160 }); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; this.scene.add(key);
    const warm = new THREE.PointLight(0xffe2b0, 900, 120, 1.8); warm.position.set(46, 16, 34); this.scene.add(warm); // corner glare, like a bench lamp
    this.buildBoard(); this.buildTiles(); this.buildNetwork(); this.scene.add(this.pktLayer);
    this.ctl = new OrbitControls(this.cam, cv); this.ctl.enableDamping = true; this.ctl.dampingFactor = 0.08; this.ctl.minDistance = 22; this.ctl.maxDistance = 150; this.ctl.maxPolarAngle = Math.PI * 0.46; this.ctl.screenSpacePanning = false;
    this.ctl.touches.ONE = null as any; this.ctl.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
    this.preset('angled', true);
    cv.addEventListener('pointerdown', (e) => { this.down = { x: e.clientX, y: e.clientY }; });
    cv.addEventListener('pointerup', (e) => { if (Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) < 5) this.onSelect(this.hit(e)); });
    cv.addEventListener('pointermove', (e) => { this.hover = this.hit(e); cv.style.cursor = this.hover !== null ? 'pointer' : 'grab'; });
    cv.tabIndex = -1;
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host); this.resize();
  }

  // ------------------------------------------------------------------ textures
  private static rnd(seed: number) { let x = seed; return () => { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; }; }
  private static canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
  private boardTexture() {
    const W = 2600, H = 1772, R = View3D.rnd(23);
    return View3D.canvas(W, H, (g) => {
      const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#30353b'); gr.addColorStop(0.6, '#25292e'); gr.addColorStop(1, '#2c3035'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 26000; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},${0.02 + R() * 0.03})`; g.fillRect(R() * W, R() * H, 2, 2); }
      g.lineCap = 'round'; g.lineJoin = 'round';
      const bus = (x: number, y: number, n: number, len: number, dir: number) => { for (let k = 0; k < n; k++) { g.beginPath(); const o = k * 9; g.moveTo(x, y + o); g.lineTo(x + len, y + o); g.lineTo(x + len + 40, y + o + 40 * dir); g.lineTo(x + len + 40 + len * 0.5, y + o + 40 * dir); g.stroke(); } };
      g.strokeStyle = '#3a4048'; g.lineWidth = 4;
      for (let i = 0; i < 90; i++) bus(R() * W, R() * H, 2 + Math.floor(R() * 5), 80 + R() * 260, R() < 0.5 ? 1 : -1);
      for (let i = 0; i < 900; i++) { const x = R() * W, y = R() * H; g.fillStyle = '#b89a55'; g.beginPath(); g.arc(x, y, 5.5, 0, 6.3); g.fill(); g.fillStyle = '#16191c'; g.beginPath(); g.arc(x, y, 2.2, 0, 6.3); g.fill(); }
      g.fillStyle = 'rgba(230,232,236,.4)'; g.font = '600 13px monospace';
      for (let i = 0; i < 40; i++) g.fillText(['R', 'C', 'U', 'L', 'J', 'TP'][Math.floor(R() * 6)] + Math.floor(R() * 90 + 1), R() * W, R() * H);
      g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 3; g.strokeRect(18, 18, W - 36, H - 36);
    });
  }
  private packageTexture() {
    const W = 2100, H = 1440, R = View3D.rnd(5);
    return View3D.canvas(W, H, (g) => {
      const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#59603f'); gr.addColorStop(1, '#4a5137'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 30000; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + R() * 0.05})`; g.fillRect(R() * W, R() * H, 2, 2); }
      g.strokeStyle = '#ece6d4'; g.lineWidth = 6; g.strokeRect(30, 30, W - 60, H - 60);
      g.fillStyle = '#c9a85e'; for (const [x, y] of [[70, 70], [W - 70, 70], [70, H - 70]]) { g.beginPath(); g.arc(x, y, 16, 0, 6.3); g.fill(); }
      g.fillStyle = '#f6f2e6'; g.beginPath(); g.arc(W - 70, H - 70, 16, 0, 6.3); g.fill();
      // die cavity: dark green with gold double frame
      const x0 = 300, y0 = 200, w = W - 600, h = H - 400;
      g.fillStyle = '#d8c89a'; g.fillRect(x0 - 34, y0 - 34, w + 68, h + 68); g.fillStyle = '#3c3a2c'; g.fillRect(x0 - 20, y0 - 20, w + 40, h + 40);
      g.fillStyle = '#e3d6ad'; g.fillRect(x0 - 12, y0 - 12, w + 24, h + 24);
      const gd = g.createLinearGradient(x0, y0, x0 + w, y0 + h); gd.addColorStop(0, '#22322f'); gd.addColorStop(1, '#1a2523'); g.fillStyle = gd; g.fillRect(x0, y0, w, h);
      g.globalAlpha = 0.55; g.strokeStyle = '#2c403c'; g.lineWidth = 2; for (let i = 0; i < 160; i++) { const x = x0 + R() * w, y = y0 + R() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 30 + R() * 160, y); g.stroke(); }
      g.globalAlpha = 0.25; for (let i = 0; i < 4000; i++) { g.fillStyle = R() < 0.5 ? '#3d5a54' : '#101816'; g.fillRect(x0 + R() * w, y0 + R() * h, 3, 3); } g.globalAlpha = 1;
    });
  }
  private chipTexture(label: string, sub: string, body: string, ink: string, frame = true) {
    return View3D.canvas(256, 256, (g) => {
      g.fillStyle = body; g.fillRect(0, 0, 256, 256);
      const R = View3D.rnd(label.length * 31 + 7); for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},.04)`; g.fillRect(R() * 256, R() * 256, 2, 2); }
      if (frame) { g.strokeStyle = ink; g.globalAlpha = 0.3; g.lineWidth = 3; g.strokeRect(18, 18, 220, 220); g.globalAlpha = 1; }
      g.fillStyle = ink; g.textAlign = 'center'; g.font = `700 ${label.length > 10 ? 26 : 32}px Inter, Arial, sans-serif`; g.fillText(label, 128, sub ? 124 : 140);
      if (sub) { g.font = '500 20px Inter, Arial, sans-serif'; g.globalAlpha = 0.75; g.fillText(sub, 128, 156); g.globalAlpha = 1; }
      g.beginPath(); g.arc(36, 36, 7, 0, 6.3); g.fill();
    });
  }
  private mat(tex: THREE.Texture | null, color = 0xffffff, rough = 0.5, metal = 0.2) { return new THREE.MeshStandardMaterial({ map: tex ?? undefined, color, roughness: rough, metalness: metal }); }
  private topMats(tex: THREE.Texture, side: number, rough = 0.45, metal = 0.3) { const s = this.mat(null, side, 0.5, 0.4); return [s, s, this.mat(tex, 0xffffff, rough, metal), s, s, s]; }
  private chip(w: number, d: number, h: number, tex: THREE.Texture, side = 0x2b2f35, rough = 0.45, metal = 0.3) {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(0.18, h / 3)), this.topMats(tex, side, rough, metal)); m.castShadow = true; m.receiveShadow = true; return m;
  }
  /** Gull-wing / QFN pins along all four sides of a w x d body, as one instanced mesh. */
  private pins(w: number, d: number, pitch: number, color = 0xc9ccd2, len = 0.45) {
    const nx = Math.max(2, Math.floor((w - 0.6) / pitch)), nz = Math.max(2, Math.floor((d - 0.6) / pitch)); const count = 2 * (nx + nz);
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.mat(null, color, 0.28, 1), count); const o = new THREE.Object3D(); let k = 0;
    for (let i = 0; i < nx; i++) { const x = -((nx - 1) * pitch) / 2 + i * pitch; for (const sz of [-1, 1]) { o.position.set(x, 0, sz * (d / 2 + len / 2 - 0.05)); o.scale.set(pitch * 0.45, 0.09, len); o.updateMatrix(); im.setMatrixAt(k++, o.matrix); } }
    for (let i = 0; i < nz; i++) { const z = -((nz - 1) * pitch) / 2 + i * pitch; for (const sx of [-1, 1]) { o.position.set(sx * (w / 2 + len / 2 - 0.05), 0, z); o.scale.set(len, 0.09, pitch * 0.45); o.updateMatrix(); im.setMatrixAt(k++, o.matrix); } }
    im.castShadow = true; return im;
  }
  private tag(text: string, p: THREE.Vector3, cls = 'v3d-label part') { const el = document.createElement('div'); el.className = cls; el.textContent = text; this.labels.appendChild(el); this.extra.push({ el, p }); }

  // ------------------------------------------------------------------ board, package, parts
  private buildBoard() {
    const board = new THREE.Mesh(new RoundedBoxGeometry(220, 1.6, 150, 3, 0.8), [0, 1, 2, 3, 4, 5].map((i) => (i === 2 ? this.mat(this.boardTexture(), 0xffffff, 0.72, 0.15) : this.mat(null, 0x15181c, 0.8, 0.1))));
    board.position.y = -1.9; board.receiveShadow = true; this.scene.add(board);
    const pkg = new THREE.Mesh(new RoundedBoxGeometry(70, 1.6, 48, 3, 0.7), [0, 1, 2, 3, 4, 5].map((i) => (i === 2 ? this.mat(this.packageTexture(), 0xffffff, 0.58, 0.1) : this.mat(null, 0x434a33, 0.6, 0.2))));
    pkg.position.set(0, -0.3, 1.5); pkg.receiveShadow = pkg.castShadow = true; this.scene.add(pkg);
    // white edge pads around the package top (like decoupling pads on a substrate)
    const padM = this.mat(null, 0xeeeae0, 0.45, 0.1); const padG = new THREE.BoxGeometry(1.8, 0.22, 0.8);
    const pads = new THREE.InstancedMesh(padG, padM, 26); const o = new THREE.Object3D(); let k = 0;
    for (let i = 0; i < 8; i++) { for (const z of [-21.4, 24.4]) { o.position.set(-26 + i * 7.4, 0.6, z); o.rotation.set(0, 0, 0); o.updateMatrix(); pads.setMatrixAt(k++, o.matrix); } }
    for (let i = 0; i < 5; i++) { for (const x of [-32.4, 32.4]) { o.position.set(x, 0.6, -12.5 + i * 7); o.rotation.set(0, Math.PI / 2, 0); o.updateMatrix(); pads.setMatrixAt(k++, o.matrix); } }
    pads.count = k; pads.castShadow = true; this.scene.add(pads);
    // gold die frame (raised)
    const gold = this.mat(null, 0xd8bd78, 0.28, 1); const fw = 51.6, fd = 33.2;
    for (const [w, d, x, z] of [[fw, 0.7, 0, -fd / 2], [fw, 0.7, 0, fd / 2], [0.7, fd, -fw / 2, 0], [0.7, fd, fw / 2, 0]] as const) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.35, d), gold); m.position.set(x, 0.65, z + 1.5); m.castShadow = true; this.scene.add(m); }
    // SMD parts scattered on the board, outside the package
    const R = View3D.rnd(77); const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.mat(null, 0x6b6253, 0.55, 0.05), 260); const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.mat(null, 0xd9dde3, 0.25, 1), 520);
    let nb = 0, nc = 0;
    for (let i = 0; i < 300 && nb < 170; i++) {
      const x = (R() - 0.5) * 210, z = (R() - 0.5) * 140; if (Math.abs(x) < 40 && Math.abs(z - 1.5) < 29) continue;
      const rot = R() < 0.5 ? 0 : Math.PI / 2, L = 1.4 + R() * 1.4, Wd = L * 0.5; o.rotation.set(0, rot, 0);
      o.position.set(x, -0.85, z); o.scale.set(L * 0.62, 0.5, Wd); o.updateMatrix(); body.setMatrixAt(nb++, o.matrix);
      for (const s of [-1, 1]) { const dx = Math.cos(rot) * s * L * 0.4, dz = -Math.sin(rot) * s * L * 0.4; o.position.set(x + dx, -0.85, z + dz); o.scale.set(L * 0.2, 0.52, Wd * 1.02); o.updateMatrix(); caps.setMatrixAt(nc++, o.matrix); }
    }
    body.count = nb; caps.count = nc; body.castShadow = caps.castShadow = true; this.scene.add(body, caps);
    // a few larger parts that give scale: regulators, a crystal can, a pin header and a slide switch
    const ic = (w: number, d: number, x: number, z: number, t: string) => { const m = this.chip(w, d, 0.8, this.chipTexture(t, '', '#202429', '#9aa3ae', false)); m.position.set(x, -0.7, z); this.scene.add(m); const p = this.pins(w, d, 0.8); p.position.set(x, -0.92, z); this.scene.add(p); };
    ic(6, 6, -56, -24, 'PMIC'); ic(4.5, 4.5, 58, -26, 'LDO'); ic(8, 5, 60, 30, 'FLASH'); ic(5, 5, -62, 32, 'USB-UART');
    const xtal = new THREE.Mesh(new RoundedBoxGeometry(5, 1.3, 2.6, 3, 0.6), this.mat(null, 0xe4e7eb, 0.2, 1)); xtal.position.set(-48, -0.5, 6); xtal.castShadow = true; this.scene.add(xtal);
    const hdr = new THREE.Mesh(new THREE.BoxGeometry(13, 1.5, 2.6), this.mat(null, 0x16181b, 0.6, 0.1)); hdr.position.set(-76, -0.35, 8); hdr.castShadow = true; this.scene.add(hdr);
    const pinG = new THREE.InstancedMesh(new THREE.BoxGeometry(0.35, 2.6, 0.35), this.mat(null, 0xd8b968, 0.25, 1), 10); for (let i = 0; i < 10; i++) { o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); o.position.set(-81.4 + (i % 5) * 2.7, 0.6, 8 + (i < 5 ? -0.6 : 0.6)); o.updateMatrix(); pinG.setMatrixAt(i, o.matrix); } this.scene.add(pinG);
    const sw = new THREE.Mesh(new RoundedBoxGeometry(8, 1.8, 4, 2, 0.3), this.mat(null, 0xd3d6da, 0.3, 0.8)); sw.position.set(-66, -0.2, 46); sw.castShadow = true; this.scene.add(sw);
    const knob = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1, 2.4), this.mat(null, 0x1b1d20, 0.5, 0.1)); knob.position.set(-67.6, 1.1, 46); this.scene.add(knob);
    this.tag('Switch: UART select', new THREE.Vector3(-66, 2.4, 46)); this.tag('Debug header', new THREE.Vector3(-76, 2.4, 8)); this.tag('100 MHz crystal', new THREE.Vector3(-48, 1.6, 6));
  }

  private buildTiles() {
    for (let s = 0; s < 6; s++) {
      const id = SLOT_ID[s], info = NODES[id]; const p = tilePos(s); const group = new THREE.Group(); group.position.set(p.x, 0.75, p.z); this.scene.add(group);
      const add = (m: THREE.Object3D, x: number, y: number, z: number) => { m.position.set(x, y, z); group.add(m); return m; };
      // invisible hit target + selection glow + outline ring
      const hit = new THREE.Mesh(new THREE.BoxGeometry(10, 2.4, 10), new THREE.MeshBasicMaterial({ visible: false })); hit.userData.id = id; add(hit, 0, 1, 0);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 11.4), new THREE.MeshBasicMaterial({ color: C.blue, transparent: true, opacity: 0, depthWrite: false })); glow.rotation.x = -Math.PI / 2; add(glow, 0, 0.06, 0);
      const ringShape = new THREE.Shape(); ringShape.moveTo(-5.7, -5.7); ringShape.lineTo(5.7, -5.7); ringShape.lineTo(5.7, 5.7); ringShape.lineTo(-5.7, 5.7); ringShape.lineTo(-5.7, -5.7);
      const holeP = new THREE.Path(); holeP.moveTo(-5.35, -5.35); holeP.lineTo(-5.35, 5.35); holeP.lineTo(5.35, 5.35); holeP.lineTo(5.35, -5.35); holeP.lineTo(-5.35, -5.35); ringShape.holes.push(holeP);
      const base = isCpu(id) ? 0x5b8cff : 0x56657a;
      const ring = new THREE.Mesh(new THREE.ShapeGeometry(ringShape), new THREE.MeshBasicMaterial({ color: base, transparent: true, opacity: isCpu(id) ? 0.9 : 0.45, depthWrite: false })); ring.rotation.x = -Math.PI / 2; add(ring, 0, 0.08, 0);
      // a dotted silkscreen outline, like the reference drawings of a block's keep-out
      const dots = new THREE.InstancedMesh(new THREE.BoxGeometry(0.28, 0.05, 0.28), this.mat(null, 0xe9e5d8, 0.6, 0), 72); const o = new THREE.Object3D(); let k = 0;
      for (let i = 0; i < 18; i++) { const t = -5 + (i * 10) / 17; for (const [x, z] of [[t, -5], [t, 5], [-5, t], [5, t]]) { o.position.set(x, 0.05, z); o.updateMatrix(); dots.setMatrixAt(k++, o.matrix); } } add(dots, 0, 0, 0);
      if (isCpu(id)) {                // CPU tile: carrier with four dies
        const carrier = this.chip(9.2, 9.2, 0.45, this.chipTexture('', '', '#1c2b45', '#6f95d8', false), 0x1c2638, 0.5, 0.3); add(carrier, 0, 0.25, 0);
        [['CORE', 'RV32I'], ['IMEM', '2 KB'], ['NI', 'stamps ID'], ['AGENT', 'SHA-3']].forEach(([a, b], i) => add(this.chip(3.8, 3.8, 0.7, this.chipTexture(a, b, '#262b33', '#aab9d0'), 0x22262c), i % 2 ? 2.15 : -2.15, 0.85, i < 2 ? -2.15 : 2.15));
        add(this.pins(9.2, 9.2, 0.62, 0xc7cbd2, 0.4), 0, 0.1, 0);
      } else if (id === 0) {          // root of trust: white ceramic body, gold lid
        add(this.chip(9.0, 9.0, 0.9, this.chipTexture('', '', '#efe9da', '#b3a582', false), 0xe8e2d1, 0.5, 0.05), 0, 0.45, 0);
        add(this.chip(6.8, 6.8, 0.35, this.chipTexture('ROOT OF TRUST', 'FSM · SHA3-256', '#c8a457', '#4a3810'), 0xc9a75c, 0.3, 0.9), 0, 1.05, 0);
        add(this.pins(9.0, 9.0, 0.6, 0xe7e2d4, 0.42), 0, 0.15, 0);
      } else if (id === 2) {          // shared memory + access gate
        add(this.chip(7.2, 4.8, 0.85, this.chipTexture('SHARED RAM', '1 KB · gated', '#2b2f36', '#d5dbe4'), 0x24282e), 0, 0.5, -1.9);
        add(this.pins(7.2, 4.8, 0.6), 0, 0.15, -1.9);
        add(this.chip(6.4, 2.8, 0.7, this.chipTexture('ACCESS GATE', 'per-source', '#efe9da', '#5f4b14'), 0xe8e2d1, 0.5, 0.05), 0, 0.45, 2.9);
      } else if (id === 6) {          // untrusted port: edge connector + PHY
        add(new THREE.Mesh(new RoundedBoxGeometry(7.4, 1.6, 3, 2, 0.2), this.mat(null, 0x15171a, 0.45, 0.3)), 0, 0.85, 1.6).castShadow = true;
        for (let i = 0; i < 6; i++) add(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.3, 2.2), this.mat(null, 0xd8b968, 0.25, 1)), -2.6 + i * 1.04, 1.75, 1.6);
        add(this.chip(5, 3, 0.6, this.chipTexture('UNTRUSTED', 'stamps src=6', '#2a2326', '#ff9d9d'), 0x26202a), 0, 0.4, -2.7);
      } else {                        // spare router-only tile
        add(this.chip(3.4, 3.4, 0.5, this.chipTexture('SPARE', 'no endpoint', '#1b2026', '#7f8ea3'), 0x1b2026), 0, 0.3, 0);
      }
      const label = document.createElement('div'); label.className = 'v3d-label'; label.textContent = `N${id} · ${info.name}`; this.labels.appendChild(label);
      this.tiles.set(id, { mesh: hit, glow, ring, label, base });
    }
  }
  private buildNetwork() {
    for (let s = 0; s < 6; s++) {
      const p = routerPos(s); const m = this.chip(3.6, 3.6, 0.7, this.chipTexture(`R${SLOT_ID[s]}`, 'XY · 5-port', '#30353c', '#b9c2cf'), 0x2c3036, 0.4, 0.5); m.position.copy(p); this.scene.add(m); this.routers.push(m);
      const pins = this.pins(3.6, 3.6, 0.42, 0xcfd2d8, 0.35); pins.position.set(p.x, p.y - 0.22, p.z); this.scene.add(pins);
      const t = tilePos(s); this.bundle(p, new THREE.Vector3(t.x - 4.2, 0, t.z - 4.2), 3); // router to its tile's network interface
    }
    for (let s = 0; s < 6; s++) { const [x, y] = SLOT_XY(s);
      if (x < 2) this.links.push({ a: s, b: s + 1, mats: this.bundle(routerPos(s), routerPos(s + 1), 5) });
      if (y < 1) this.links.push({ a: s, b: s + 3, mats: this.bundle(routerPos(s), routerPos(s + 3), 5) }); }
  }
  /** A bus of parallel gold traces between two points, with via pads at both ends. */
  private bundle(a: THREE.Vector3, b: THREE.Vector3, n: number) {
    const dir = b.clone().sub(a).setY(0); const len = Math.max(0.5, dir.length() - (n === 3 ? 1.8 : 3.6)); const shift = n === 3 ? 0.9 : 0; const perp = new THREE.Vector3(-dir.z, 0, dir.x).normalize(); const mid0 = a.clone().lerp(b, 0.5); const mats: THREE.MeshStandardMaterial[] = [];
    const along = dir.clone().normalize(); const mid = mid0.add(along.clone().multiplyScalar(shift));
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * 0.42; const mt = new THREE.MeshStandardMaterial({ color: 0xd6b867, roughness: 0.26, metalness: 1, emissive: 0x000000 }); mats.push(mt);
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, len), mt); m.position.copy(mid).add(perp.clone().multiplyScalar(off)); m.position.y = 0.58; m.lookAt(m.position.clone().add(along)); m.receiveShadow = true; this.scene.add(m);
    }
    return mats;
  }

  // ------------------------------------------------------------------ camera API (used by the explorer's controls)
  preset(name: string, instant = false) { const p = PRESETS[name] ?? PRESETS.angled; this.cam.position.set(...p); this.ctl.target.copy(TARGET); this.cam.lookAt(TARGET); if (!instant) this.ctl.update(); this.dirty = true; }
  reset() { this.preset('angled'); }
  pan(dx: number, dz: number) { const fwd = TARGET.clone().sub(this.cam.position).setY(0).normalize(); const right = new THREE.Vector3(-fwd.z, 0, fwd.x); const d = right.multiplyScalar(dx * 6).add(fwd.multiplyScalar(dz * 6)); this.cam.position.add(d); this.ctl.target.add(d); this.dirty = true; }
  zoom(f: number) { const v = this.cam.position.clone().sub(this.ctl.target).multiplyScalar(f); const L = Math.min(150, Math.max(22, v.length())); this.cam.position.copy(this.ctl.target.clone().add(v.setLength(L))); this.dirty = true; }
  setLabels(on: boolean) { this.showLabels = on; this.labels.style.display = on ? '' : 'none'; this.dirty = true; }
  resize() { const w = this.host.clientWidth || 800, h = this.host.clientHeight || 500; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.dirty = true; }
  private hit(e: PointerEvent): number | null {
    const rc = this.r.domElement.getBoundingClientRect(); const v = new THREE.Vector2(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
    this.ray.setFromCamera(v, this.cam); const h = this.ray.intersectObjects([...this.tiles.values()].map((t) => t.mesh), false)[0]; return h ? (h.object.userData.id as number) : null;
  }
  private pos(loc: string): THREE.Vector3 { const s = +loc.slice(1); return loc[0] === 'R' ? routerPos(s) : tilePos(s); }

  // ------------------------------------------------------------------ per-frame state
  render(st: SimState, pkts: Packet[], selected: number | null, focus: string[]) {
    // Draw only when something changed (camera, sim cycle, selection, hover, focus): an idle 3D view costs ~nothing.
    const moved = this.ctl.update(); const key = `${st.cycle}|${selected}|${this.hover}|${focus.join(',')}`;
    if (!moved && !this.dirty && key === this.lastKey) return;
    this.dirty = false; this.lastKey = key;
    const c = st.cycle; this.selected = selected;
    for (const [id, t] of this.tiles) {
      let col = 0, k = 0;
      const cpuState = isCpu(id) ? st.cpu[id] : null;
      if (cpuState === 'OK') { col = C.mint; k = 0.16; } else if (cpuState === 'DENIED') { col = C.coral; k = 0.14; }
      if (isCpu(id) && st.agent[id] !== 'Idle') { col = C.violet; k = 0.24; }
      if (id === 0 && /Challeng|Verif/.test(st.rot)) { col = C.violet; k = 0.22; } if (id === 0 && /Grant/.test(st.rot)) { col = C.mint; k = 0.16; } if (id === 0 && /Refus|Revok/.test(st.rot)) { col = C.coral; k = 0.16; }
      if (id === 2 && st.gateFlash && c - st.gateFlash.t < 3) { col = st.gateFlash.ok ? C.mint : C.coral; k = 0.3; }
      if (id === 6 && st.ctlFlash?.kind === 'drop' && c - st.ctlFlash.t < 4) { col = C.coral; k = 0.3; }
      const sel = id === selected, hov = id === this.hover, foc = focus.includes(NODES[id].key);
      const gm = t.glow.material as THREE.MeshBasicMaterial; gm.color.setHex(sel ? C.blue : col || C.blue); gm.opacity = sel ? 0.34 : col ? k + 0.08 : hov ? 0.16 : foc ? 0.1 : 0;
      const rm = t.ring.material as THREE.MeshBasicMaterial; rm.color.setHex(sel ? 0x8db4ff : col || (foc ? 0xdfe6f2 : t.base)); rm.opacity = sel || col || foc ? 1 : isCpu(id) ? 0.9 : 0.45;
    }
    const hotR = new Set<number>(), hotL = new Set<string>(); const live: Packet[] = [];
    for (const p of pkts) { if (c < p.born || c > p.end) continue; live.push(p); for (const sg of p.segs) if (c >= sg.t0 && c <= sg.t1 + 0.25 && sg.to[0] === 'R') { hotR.add(+sg.to.slice(1)); if (sg.from[0] === 'R') hotL.add(`${Math.min(+sg.from.slice(1), +sg.to.slice(1))}-${Math.max(+sg.from.slice(1), +sg.to.slice(1))}`); } }
    this.routers.forEach((m, s) => (m.material as THREE.MeshStandardMaterial[]).forEach((mt) => { mt.emissive.setHex(hotR.has(s) ? C.mint : 0); mt.emissiveIntensity = 0.55; }));
    for (const l of this.links) { const hot = hotL.has(`${l.a}-${l.b}`); for (const m of l.mats) { m.emissive.setHex(hot ? C.mint : 0); m.emissiveIntensity = 1.6; } }
    const seen = new Set<number>();
    for (const p of live) {
      if (c < p.segs[0].t0) continue; let from = p.segs[0].from, to = from, f = 0;
      for (const sg of p.segs) { if (c >= sg.t0 && c <= sg.t1) { from = sg.from; to = sg.to; f = (c - sg.t0) / (sg.t1 - sg.t0); break; } if (c > sg.t1) { from = sg.to; to = sg.to; f = 0; } }
      let o = this.packets.get(p.id); if (!o) { o = this.makePacket(p); this.packets.set(p.id, o); this.pktLayer.add(o); }
      o.position.copy(this.pos(from)).lerp(this.pos(to), f); o.position.y += 1.3 + Math.sin(f * Math.PI) * 0.6; o.rotation.y += 0.06; seen.add(p.id);
    }
    for (const [id, o] of this.packets) if (!seen.has(id)) { this.pktLayer.remove(o); this.packets.delete(id); }
    this.r.render(this.scene, this.cam);
    if (!this.showLabels) return;
    const w = this.host.clientWidth, h = this.host.clientHeight; const v = new THREE.Vector3();
    const place = (el: HTMLElement, p: THREE.Vector3, edge = 1.05) => { v.copy(p).project(this.cam); const on = v.z < 1 && Math.abs(v.x) < edge && v.y < edge && v.y > -edge; el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`; el.style.opacity = on ? '1' : '0'; };
    for (const [id, t] of this.tiles) { place(t.label, t.mesh.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1.4, -5.2))); t.label.classList.toggle('sel', id === this.selected); }
    for (const x of this.extra) place(x.el, x.p, 0.78);
  }
  private makePacket(p: Packet) {
    const cls = TYPE_CLASS[p.ty] ?? 'mem'; const refused = p.ty === 3 && (p.aux & 1);
    const color = refused ? C.coral : cls === 'attest' ? C.violet : cls === 'ctl' ? C.amber : C.mint;
    const geo = cls === 'attest' ? new THREE.OctahedronGeometry(0.8) : cls === 'ctl' ? new THREE.BoxGeometry(1.05, 1.05, 1.05) : new THREE.SphereGeometry(0.62, 18, 14);
    const g = new THREE.Group(); const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.8, roughness: 0.25 })); g.add(m);
    const halo = new THREE.Mesh(new THREE.SphereGeometry(1.35, 16, 12), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, depthWrite: false })); g.add(halo);
    g.userData.label = pktLabel(p.ty, p.seq); return g;
  }
  destroy() { this.ro.disconnect(); this.r.dispose(); this.r.domElement.remove(); this.labels.remove(); }
}
