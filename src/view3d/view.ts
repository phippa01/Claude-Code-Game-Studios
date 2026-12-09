// The 3D view of the pit (three.js r186): it draws the state in src/pit/ and changes none of
// it. The ground is rebuilt as stepped benches whenever it changes; machines, the plant and
// the train are simple solid models. Design: design/game-brief.md (3D pit).

import * as THREE from 'three';
import type { Pit, Shovel, Truck } from '../pit/sim';
import { DEPTH, DX4, DY4, NC, NX, NY, PLANT, blockKind, cell, inGrid, oreBelow } from '../pit/terrain';

/** A cell's width and a bench's height, in world units. */
export const CELL = 3, BENCH = 1.4;
/** A ramp between benches: how far back from the cell's middle it starts, and its half width. */
const RAMP_BACK = CELL * 0.275, RAMP_HALF = CELL * 0.42;

/** What the view needs each frame besides the mine itself. */
export interface ViewFrame {
  /** Seconds, for animation. */
  time: number;
  /** Show the orebody under the ground. */
  survey: boolean;
  /** The cell under the mouse, or -1. */
  hover: number;
  /** A box being dragged, in cells, and what it will do. */
  box: { x0: number; y0: number; x1: number; y1: number; kind: 'dig' | 'dump' | 'erase' } | null;
  loadTime: number;
  /** Loads the crusher's hopper holds, for how full to draw it. */
  hopperCapacity: number;
  trainTravel: number;
  trainCapacity: number;
  stockCapacity: number;
}

/** The orbiting camera: what it looks at on the ground, and from where. */
export interface Cam { tx: number; tz: number; yaw: number; pitch: number; dist: number }

const col = (hex: string): THREE.Color => new THREE.Color(hex);
const C = {
  earth: col('#b0603f'), earth2: col('#9a5236'), rock: col('#a8826a'), rockDeep: col('#857870'), ore: col('#5e5478'), oreHi: col('#8272a0'),
  rubble: col('#a89480'), road: col('#7a6657'), pad: col('#8f877c'), plan: col('#f2c21b'), dump: col('#9fd0f0'), survey: col('#ff4fa0'),
};
const hash = (x: number, y: number, k = 0): number => {
  let h = Math.imul(x * 374761393 + y * 668265263 + k * 2246822519, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Smooth noise in 0..1: the hash on a lattice, blended between its points. */
const smooth = (x: number, y: number, k: number, wrap = 0): number => {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const at = (ix: number, iy: number): number => hash(wrap ? ((ix % wrap) + wrap) % wrap : ix, wrap ? ((iy % wrap) + wrap) % wrap : iy, k);
  const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
/** How light the ground is at a point of the map (in cells): slow drifts, so it reads as country, not tiles. */
const shade = (x: number, y: number): number => 0.84 + 0.2 * smooth(x / 7, y / 7, 21) + 0.1 * smooth(x / 2.3, y / 2.3, 22);
/** A tiling grain of grit and pebbles, drawn once; it multiplies the ground's colours. */
function grainTexture(): THREE.CanvasTexture {
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d')!, img = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const speck = hash(x, y, 31), v = 228 + (hash(x, y, 30) - 0.5) * 34 + (smooth(x / 16, y / 16, 32, 16) - 0.5) * 46 + (smooth(x / 5, y / 5, 33, 51) - 0.5) * 26 + (speck > 0.985 ? 30 : speck < 0.02 ? -46 : 0);
    const o = (y * N + x) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.max(0, Math.min(255, v)); img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** World x of a cell column's west edge, and world z of a row's north edge. */
const wx = (x: number): number => (x - NX / 2) * CELL, wz = (y: number): number => (y - NY / 2) * CELL;

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
const lam = (hex: string): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color: hex });
const M = {
  yellow: lam('#e8b21a'), yellowDark: lam('#b8860f'), steel: lam('#3a3d42'), tyre: lam('#1b1b1d'), glass: lam('#22323c'), white: lam('#e9e6df'),
  concrete: lam('#9c9a94'), shed: lam('#7f96a6'), shedDark: lam('#5d7282'), belt: lam('#2c2c30'), rail: lam('#5a5148'), sleeper: lam('#4a3b30'),
  ballast: lam('#8a8178'), loco: lam('#d8662a'), wagon: lam('#6e3a2c'), ore: lam('#5e5478'), waste: lam('#94705a'), shrub: lam('#7d8a4c'), hill: lam('#a35a3c'),
  clad: lam('#cfc8b6'), roof: lam('#6f8797'), frame: lam('#a9b0b3'), dark: lam('#24262a'),
};

/** A ridged roof, its ridge running along z. */
function gable(w: number, d: number, rise: number, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(0, rise); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false }); geo.translate(0, 0, -d / 2);
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
/** A square funnel: a bin's bottom, or a hopper. */
function funnel(top: number, bottom: number, h: number, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(top * Math.SQRT1_2, bottom * Math.SQRT1_2, h, 4), mat);
  m.rotation.y = Math.PI / 4; m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
/** A belt conveyor on trestles from one point up to another, with lumps of ore that ride it while it runs. */
function makeConveyor(ax: number, ay: number, az: number, bx: number, by: number, bz: number): { group: THREE.Group; run(t: number, on: boolean): void } {
  const group = new THREE.Group(), dx = bx - ax, dy = by - ay, dz = bz - az, flat = Math.hypot(dx, dz), len = Math.hypot(flat, dy);
  const span = new THREE.Group(); span.position.set(ax, ay, az); span.rotation.y = -Math.atan2(dz, dx); span.rotation.z = Math.atan2(dy, flat);
  span.add(box(len, 0.1, 0.72, M.belt, len / 2, 0.1, 0), box(len, 0.34, 0.08, M.frame, len / 2, -0.02, 0.44), box(len, 0.34, 0.08, M.frame, len / 2, -0.02, -0.44), box(len, 0.06, 0.8, M.frame, len / 2, -0.2, 0));
  const lumps: THREE.Mesh[] = [], n = Math.max(2, Math.floor(len / 0.85));
  for (let k = 0; k < n; k++) { const m = box(0.34, 0.2, 0.42, M.ore, 0, 0.24, (hash(k, 51) - 0.5) * 0.14); m.rotation.y = hash(k, 52) * 3; span.add(m); lumps.push(m); }
  group.add(span);
  const px = -dz / flat * 0.44, pz = dx / flat * 0.44;
  for (let u = 3.2; u < flat - 0.6; u += 3.4) { // a trestle every few metres
    const x = ax + dx * u / flat, y = ay + dy * u / flat - 0.2, z = az + dz * u / flat;
    if (y < 0.6) continue;
    group.add(box(0.14, y, 0.14, M.frame, x + px, y / 2, z + pz), box(0.14, y, 0.14, M.frame, x - px, y / 2, z - pz));
    const tie = box(0.1, 0.1, 0.88, M.frame, x, y * 0.55, z); tie.rotation.y = -Math.atan2(dz, dx); group.add(tie);
  }
  return { group, run(t, on) { lumps.forEach((m, k) => { m.visible = on; m.position.x = ((k + (t * 1.6) % 1) / n) * len; }); } };
}

/** A haul truck, facing +x: chassis, six wheels, cab, and a tray that tips. */
function makeTruck(): THREE.Group {
  const g = new THREE.Group(), body = new THREE.Group();
  g.add(body); g.userData.body = body;
  body.add(box(2.1, 0.3, 0.9, M.steel, 0, 0.62, 0));
  const wheel = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 14); wheel.rotateX(Math.PI / 2);
  for (const [x, z] of [[0.7, 0.55], [0.7, -0.55], [-0.45, 0.55], [-0.45, -0.55], [-0.8, 0.55], [-0.8, -0.55]]) {
    const w = new THREE.Mesh(wheel, M.tyre); w.position.set(x, 0.4, z); w.castShadow = true; body.add(w);
  }
  body.add(box(0.5, 0.6, 0.55, M.yellow, 0.72, 1.12, -0.22), box(0.52, 0.22, 0.5, M.glass, 0.74, 1.22, -0.22), box(0.35, 0.5, 0.9, M.yellowDark, 1.0, 0.75, 0));
  const tray = new THREE.Group(); tray.position.set(-0.95, 0.82, 0); body.add(tray); g.userData.tray = tray;
  tray.add(box(1.7, 0.12, 1.25, M.yellow, 0.75, 0.06, 0), box(1.7, 0.55, 0.1, M.yellow, 0.75, 0.36, 0.62), box(1.7, 0.55, 0.1, M.yellow, 0.75, 0.36, -0.62),
    box(0.1, 0.7, 1.25, M.yellow, 1.58, 0.42, 0), box(0.6, 0.08, 1.25, M.yellow, 1.85, 0.78, 0));
  const load = new THREE.Mesh(new THREE.SphereGeometry(0.72, 10, 6), M.waste); load.scale.set(1.1, 0.5, 0.8); load.position.set(0.75, 0.55, 0); load.castShadow = true;
  tray.add(load); g.userData.load = load;
  return g;
}

/** A mining shovel, facing +x: tracks, a house that swings, boom, stick and bucket. */
function makeShovel(): THREE.Group {
  const g = new THREE.Group();
  g.add(box(2.3, 0.5, 0.5, M.steel, 0, 0.25, 0.75), box(2.3, 0.5, 0.5, M.steel, 0, 0.25, -0.75), box(1.4, 0.3, 1.2, M.steel, 0, 0.6, 0));
  const top = new THREE.Group(); top.position.y = 0.75; g.add(top); g.userData.top = top;
  top.add(box(1.8, 1.0, 1.5, M.yellow, -0.35, 0.55, 0), box(0.6, 0.7, 0.55, M.white, 0.45, 0.8, 0.5), box(0.62, 0.3, 0.5, M.glass, 0.47, 0.9, 0.5), box(0.5, 0.6, 1.5, M.yellowDark, -1.25, 0.55, 0));
  const boom = new THREE.Group(); boom.position.set(0.45, 0.6, 0); boom.rotation.z = 0.75; top.add(boom); g.userData.boom = boom;
  boom.add(box(2.3, 0.28, 0.32, M.yellow, 1.15, 0, 0));
  const stick = new THREE.Group(); stick.position.set(2.3, 0, 0); stick.rotation.z = -1.9; boom.add(stick); g.userData.stick = stick;
  stick.add(box(1.5, 0.22, 0.26, M.yellowDark, 0.75, 0, 0), box(0.6, 0.55, 0.7, M.steel, 1.6, -0.1, 0));
  return g;
}

/** The view: one scene, built once, then synced to the mine each frame. */
export function createView(canvas: HTMLCanvasElement): {
  cam: Cam;
  resize(w: number, h: number, ratio: number): void;
  sync(p: Pit, f: ViewFrame): void;
  render(): void;
  pick(ndcX: number, ndcY: number): number;
  project(x: number, y: number, z: number): { x: number; y: number; front: boolean };
  top(p: Pit, i: number): { x: number; y: number; z: number };
} {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const haze = col('#dcc7a8');
  scene.background = haze; scene.fog = new THREE.Fog(haze, 170, 520);
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 1, 2400);
  // the sky: haze at the horizon, blue overhead
  const skyGeo = new THREE.SphereGeometry(1100, 24, 14), skyCol: number[] = [], skyTop = col('#6fa3d8'), skyK = new THREE.Color();
  for (let n = 0; n < skyGeo.attributes.position.count; n++) { skyK.copy(haze).lerp(skyTop, Math.max(0, Math.min(1, skyGeo.attributes.position.getY(n) / 1100 / 0.42)) ** 0.7); skyCol.push(skyK.r, skyK.g, skyK.b); }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(skyCol, 3));
  scene.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
  scene.add(new THREE.HemisphereLight('#dbe8ff', '#b07a55', 1.75));
  const sun = new THREE.DirectionalLight('#fff0d2', 2.5);
  sun.position.set(-52, 110, 40); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.intensity = 0.72; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06;
  Object.assign(sun.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 10, far: 320 });
  scene.add(sun, sun.target);

  // the country around the map: flat ground to the haze, and low hills on the horizon
  const grain = grainTexture(), GRAIN = 11;
  const farMat = new THREE.MeshLambertMaterial({ color: C.earth.clone().lerp(C.earth2, 0.5), map: grain }), FAR = 1600, mw = NX * CELL / 2, md = NY * CELL / 2;
  // four slabs around the map, so the pit can go down through the middle
  for (const [x0, x1, z0, z1] of [[-FAR, FAR, -FAR, -md], [-FAR, FAR, md, FAR], [-FAR, -mw, -md, md], [mw, FAR, -md, md]]) {
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0), uvs = geo.attributes.uv;
    for (let n = 0; n < uvs.count; n++) uvs.setXY(n, uvs.getX(n) * (x1 - x0) / GRAIN, uvs.getY(n) * (z1 - z0) / GRAIN);
    const slab = new THREE.Mesh(geo, farMat);
    slab.rotation.x = -Math.PI / 2; slab.position.set((x0 + x1) / 2, -0.01, (z0 + z1) / 2); slab.receiveShadow = true; scene.add(slab);
  }
  for (let k = 0; k < 26; k++) {
    const a = k / 26 * Math.PI * 2 + hash(k, 1) * 0.2, r = 250 + hash(k, 2) * 90;
    const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), M.hill);
    hill.scale.set(50 + hash(k, 3) * 60, 9 + hash(k, 4) * 16, 40 + hash(k, 5) * 50); hill.position.set(Math.cos(a) * r, -2, Math.sin(a) * r); scene.add(hill);
  }

  // the ground: rebuilt whenever the mine's version changes
  const groundMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, map: grain });
  const ground = new THREE.Mesh(new THREE.BufferGeometry(), groundMat);
  ground.receiveShadow = true; ground.castShadow = true; scene.add(ground);
  let builtVer = -1, builtSurvey = false;

  // marks being dragged, and the cell under the mouse
  const overlayMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  const overlay = new THREE.Mesh(new THREE.BufferGeometry(), overlayMat); overlay.renderOrder = 2; scene.add(overlay);
  let overlayKey = '';

  // shrubs on untouched ground
  const SHRUBS = 520;
  const shrubs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.46, 7, 5), new THREE.MeshLambertMaterial({ color: '#ffffff' }), SHRUBS);
  shrubs.castShadow = true; scene.add(shrubs);
  const shrubAt: { i: number; x: number; z: number; s: number }[] = [];
  for (let k = 0; k < SHRUBS; k++) {
    const x = 1 + Math.floor(hash(k, 11) * (NX - 2)), y = 1 + Math.floor(hash(k, 12) * (NY - 2));
    shrubAt.push({ i: cell(x, y), x: wx(x) + (0.15 + hash(k, 13) * 0.7) * CELL, z: wz(y) + (0.15 + hash(k, 14) * 0.7) * CELL, s: 0.5 + hash(k, 15) * 0.9 });
    shrubs.setColorAt(k, col('#8f9450').lerp(col('#c2b56a'), hash(k, 16)).multiplyScalar(0.8 + hash(k, 17) * 0.3));
  }
  // dust behind moving trucks: puffs that swell, drift up and thin out
  const DUST = 200, DUST_LIFE = 1.7, DUST_EVERY = 0.2;
  const dust = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshLambertMaterial({ color: '#e0b890', transparent: true, opacity: 0.34, depthWrite: false }), DUST);
  dust.frustumCulled = false; dust.renderOrder = 1; scene.add(dust);
  const puffs: { x: number; y: number; z: number; t: number }[] = [];
  let puffN = 0, puffSlot = -1, puffT = 0;

  // ---- the plant: ROM crusher, conveyor, stockpile, load-out, rail --------------------------
  const plant = new THREE.Group(); scene.add(plant);
  const cx = wx(PLANT.crusher.x) + CELL, cz = wz(PLANT.crusher.y) + CELL;
  const sx = wx(PLANT.stockpile.x) + CELL, sz = wz(PLANT.stockpile.y) + CELL;
  const railWX = wx(PLANT.railX) + CELL / 2, tipZ = wz(PLANT.tip.y) + CELL / 2;
  // the ROM pocket: trucks back up to the kerb and tip into the hopper
  plant.add(box(0.45, 0.9, 3.6, M.concrete, cx - 2.8, 0.45, tipZ), box(3.1, 0.6, 3.4, M.concrete, cx - 1.2, 0.3, tipZ), funnel(3.0, 1.3, 1.5, M.steel, cx - 1.2, 1.35, tipZ));
  for (const dz of [-1.2, -0.6, 0, 0.6, 1.2]) plant.add(box(2.9, 0.08, 0.1, M.dark, cx - 1.2, 2.12, tipZ + dz)); // the grizzly bars
  const hopperOre = new THREE.Mesh(new THREE.SphereGeometry(1.25, 10, 6), M.ore); hopperOre.position.set(cx - 1.2, 1.95, tipZ); hopperOre.castShadow = true; plant.add(hopperOre);
  // the crusher house, and the feeder that climbs into it from under the hopper
  const hx = cx + 1.5, hz = cz - 0.4;
  plant.add(box(3.4, 0.5, 5.0, M.concrete, hx, 0.25, hz), box(3.0, 4.6, 4.6, M.clad, hx, 2.8, hz), gable(3.3, 4.9, 0.9, M.roof, hx, 5.1, hz));
  plant.add(box(0.06, 1.9, 1.3, M.dark, hx - 1.52, 1.45, hz - 1.2), box(0.06, 0.7, 2.6, M.glass, hx - 1.52, 4.1, hz), box(1.5, 1.5, 0.9, M.clad, hx - 0.2, 1.2, tipZ + 0.2));
  const feederRun = makeConveyor(cx - 1.0, 0.55, tipZ, hx - 0.8, 2.6, tipZ); plant.add(feederRun.group);
  // the product belt up to the stacker, and the stockpile under it
  const productRun = makeConveyor(hx + 1.4, 1.1, cz, sx - 0.2, 5.3, sz); plant.add(productRun.group);
  plant.add(box(0.9, 0.7, 0.95, M.frame, sx, 5.35, sz), box(0.35, 0.9, 0.35, M.steel, sx + 0.15, 4.7, sz));
  const pile = new THREE.Mesh(new THREE.ConeGeometry(2.9, 3.4, 18), M.ore); pile.castShadow = true; pile.receiveShadow = true; plant.add(pile);
  // the reclaim belt from the stockpile up to the load-out bin over the track
  plant.add(box(1.6, 0.7, 1.2, M.concrete, sx + 2.6, 0.35, sz));
  const reclaimRun = makeConveyor(sx + 2.6, 0.75, sz, railWX - 0.3, 6.5, sz); plant.add(reclaimRun.group);
  plant.add(box(2.7, 1.7, 2.9, M.clad, railWX, 6.1, sz), gable(3.0, 3.2, 0.6, M.roof, railWX, 6.95, sz), funnel(2.6, 0.8, 1.1, M.steel, railWX, 4.7, sz), box(0.5, 0.7, 0.5, M.steel, railWX, 3.85, sz));
  for (const [dx, dz] of [[-1.25, -1.3], [1.25, -1.3], [-1.25, 1.3], [1.25, 1.3]]) plant.add(box(0.2, 5.3, 0.2, M.frame, railWX + dx, 2.65, sz + dz));
  plant.add(box(2.7, 0.12, 0.12, M.frame, railWX, 3.0, sz - 1.3), box(2.7, 0.12, 0.12, M.frame, railWX, 3.0, sz + 1.3));
  // the rail line
  const railLen = NY * CELL + 240;
  plant.add(box(2.6, 0.2, railLen, M.ballast, railWX, 0.1, 0), box(0.12, 0.14, railLen, M.rail, railWX - 0.55, 0.3, 0), box(0.12, 0.14, railLen, M.rail, railWX + 0.55, 0.3, 0));
  const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, 0.1, 0.24), M.sleeper, Math.floor(railLen / 0.9));
  const mtx = new THREE.Matrix4();
  for (let k = 0; k < sleepers.count; k++) { mtx.makeTranslation(railWX, 0.22, -railLen / 2 + k * 0.9); sleepers.setMatrixAt(k, mtx); }
  plant.add(sleepers);
  // the workshop by the yard, its fuel tank, and light masts round the pad
  const yx = wx(PLANT.yard.x) + CELL * 2.6, yz = wz(PLANT.yard.y) + CELL * 2.3;
  plant.add(box(7, 3.2, 4.6, M.clad, yx, 1.6, yz), gable(4.9, 7.2, 1.0, M.roof, 0, 0, 0));
  const shedRoof = plant.children[plant.children.length - 1]; shedRoof.rotation.y = Math.PI / 2; shedRoof.position.set(yx, 3.2, yz);
  for (const dx of [-1.9, 1.3]) plant.add(box(2.4, 2.5, 0.1, M.dark, yx + dx, 1.25, yz - 2.31));
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 3, 14), M.white); tank.rotation.z = Math.PI / 2; tank.position.set(yx + 6, 1.1, yz + 1); tank.castShadow = true;
  plant.add(tank, box(0.2, 0.6, 1.2, M.steel, yx + 5, 0.3, yz + 1), box(0.2, 0.6, 1.2, M.steel, yx + 7, 0.3, yz + 1));
  for (const [mx, mz] of [[cx - 5.5, cz - 5], [sx + 1, sz + 5.5], [yx - 5, yz + 3.5]]) plant.add(box(0.16, 7, 0.16, M.frame, mx, 3.5, mz), box(1.1, 0.25, 0.5, M.white, mx, 7.05, mz));
  // the train: a locomotive and wagons that fill
  const train = new THREE.Group(); scene.add(train);
  train.add(box(1.7, 1.7, 5.2, M.loco, 0, 1.3, 0), box(1.5, 0.6, 1.4, M.glass, 0, 2.2, 1.5), box(1.75, 0.35, 5.3, M.steel, 0, 0.5, 0));
  const WAGONS = 8, wagonLoads: THREE.Mesh[] = [];
  for (let k = 0; k < WAGONS; k++) {
    const z = -4.6 - k * 3.7;
    train.add(box(1.7, 1.2, 3.4, M.wagon, 0, 1.15, z), box(1.75, 0.3, 3.5, M.steel, 0, 0.5, z));
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 5), M.ore); m.scale.set(0.75, 0.45, 1.5); m.position.set(0, 1.7, z); m.castShadow = true;
    train.add(m); wagonLoads.push(m);
  }

  // ---- machines, kept by id ----------------------------------------------------------------
  const trucks = new Map<number, THREE.Group>(), shovels = new Map<number, THREE.Group>();
  const cam: Cam = { tx: wx(27), tz: wz(20), yaw: 0.55, pitch: 0.82, dist: 92 };
  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2(), v3 = new THREE.Vector3();

  /** A cell's top colour: what the ground there is, and what is marked on it. */
  function topColor(p: Pit, i: number, survey: boolean, out: THREE.Color): void {
    const x = i % NX, y = (i / NX) | 0, h = p.h[i];
    if (h > 0 || p.fill[i] > 0) out.copy(C.rubble);
    else if (blockKind(p, i) === 'ore') out.copy(C.ore).lerp(C.oreHi, smooth(x / 1.7, y / 1.7, 7));
    else if (h < 0) out.copy(C.rock).lerp(C.rockDeep, Math.min(1, -h / DEPTH));
    else if (p.keep[i] && x >= PLANT.apron.x && x < PLANT.railX) out.copy(C.pad);
    else out.copy(C.earth).lerp(C.earth2, smooth(x / 4.5, y / 4.5, 3));
    if (p.traffic[i] > 0 && !(h === 0 && p.keep[i])) out.lerp(C.road, Math.min(0.6, p.traffic[i] / 14));
    if (survey && blockKind(p, i) !== 'ore') { const n = oreBelow(p, i); if (n >= 0) out.lerp(C.survey, Math.max(0.16, 0.6 - 0.11 * n)); }
    if (p.plan[i]) out.lerp(C.plan, h === 0 ? 0.32 : blockKind(p, i) === 'ore' ? 0 : 0.1); // the plan shows at the surface; in the pit the rock does
    if (p.dump[i]) out.lerp(C.dump, h > 0 || p.fill[i] > 0 ? 0.1 : 0.4); // a dump is marked where it will grow, not where it has
    out.multiplyScalar(0.97 + 0.06 * hash(x, y, 5));
  }

  function rebuildGround(p: Pit, survey: boolean): void {
    const pos: number[] = [], colr: number[] = [], nor: number[] = [], uv: number[] = [];
    const c = new THREE.Color(), w = new THREE.Color(), SKIRT = 0.42;
    // a four-cornered face; sa..sd lighten or darken each corner, so same-level ground blends across cells
    const quad = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, qx: number, qy: number, qz: number, dx: number, dy: number, dz: number, nx: number, ny: number, nz: number, k: THREE.Color, sa = 1, sb = 1, sq = 1, sd = 1): void => {
      const flat = Math.abs(ny) > 0.6;
      for (const [vx, vy, vz, sh] of [[ax, ay, az, sa], [bx, by, bz, sb], [qx, qy, qz, sq], [ax, ay, az, sa], [qx, qy, qz, sq], [dx, dy, dz, sd]]) {
        pos.push(vx, vy, vz); colr.push(k.r * sh, k.g * sh, k.b * sh); nor.push(nx, ny, nz);
        if (flat) uv.push(vx / GRAIN, vz / GRAIN); else uv.push((vx + vz) / GRAIN, vy / GRAIN * 2.2);
      }
    };
    for (let i = 0; i < NC; i++) {
      const x = i % NX, y = (i / NX) | 0, h = p.h[i], x0 = wx(x), x1 = x0 + CELL, z0 = wz(y), z1 = z0 + CELL, ty = h * BENCH;
      topColor(p, i, survey, c);
      quad(x0, ty, z0, x0, ty, z1, x1, ty, z1, x1, ty, z0, 0, 1, 0, c, shade(x, y), shade(x, y + 1), shade(x + 1, y + 1), shade(x + 1, y));
      for (let d = 0; d < 4; d++) {
        const nx = x + DX4[d], ny = y + DY4[d], edge = !inGrid(nx, ny);
        const hn = edge ? 0 : p.h[cell(nx, ny)]; // off the map the ground is level
        if (edge && h < 0) { // the map's edge: the country beyond shows as a wall above a pit cell
          w.copy(C.rock).multiplyScalar(0.7);
          const y0 = h * BENCH;
          if (d === 0) quad(x1, y0, z0, x1, 0, z0, x1, 0, z1, x1, y0, z1, -1, 0, 0, w);
          else if (d === 2) quad(x0, y0, z0, x0, 0, z0, x0, 0, z1, x0, y0, z1, 1, 0, 0, w);
          else if (d === 1) quad(x0, y0, z1, x0, 0, z1, x1, 0, z1, x1, y0, z1, 0, 0, -1, w);
          else quad(x0, y0, z0, x0, 0, z0, x1, 0, z0, x1, y0, z0, 0, 0, 1, w);
          continue;
        }
        for (let L = hn; L < h; L++) { // one face a bench: the wall shows what it was cut through
          if (L >= 0) w.copy(C.rubble); else if (p.ore[i * DEPTH - L - 1]) w.copy(C.ore); else w.copy(C.rock).lerp(C.rockDeep, Math.min(1, (-L - 1) / DEPTH));
          w.multiplyScalar(0.8 + 0.12 * hash(x * 7 + d, y * 5 + L, 9));
          const y0 = L * BENCH, y1 = y0 + BENCH;
          if (d === 0) quad(x1, y0, z0, x1, y1, z0, x1, y1, z1, x1, y0, z1, 1, 0, 0, w);
          else if (d === 2) quad(x0, y0, z0, x0, y1, z0, x0, y1, z1, x0, y0, z1, -1, 0, 0, w);
          else if (d === 1) quad(x0, y0, z1, x0, y1, z1, x1, y1, z1, x1, y0, z1, 0, 0, 1, w);
          else quad(x0, y0, z0, x0, y1, z0, x1, y1, z0, x1, y0, z0, 0, 0, -1, w);
          if (L > hn) continue; // loose rock lies against the foot of the wall, on the lower cell
          w.multiplyScalar(1.22);
          if (d === 0) quad(x1, y1, z0, x1, y1, z1, x1 + SKIRT, y0, z1, x1 + SKIRT, y0, z0, 0.92, 0.39, 0, w, 1, 1, 0.82, 0.82);
          else if (d === 2) quad(x0, y1, z0, x0, y1, z1, x0 - SKIRT, y0, z1, x0 - SKIRT, y0, z0, -0.92, 0.39, 0, w, 1, 1, 0.82, 0.82);
          else if (d === 1) quad(x0, y1, z1, x1, y1, z1, x1, y0, z1 + SKIRT, x0, y0, z1 + SKIRT, 0, 0.39, 0.92, w, 1, 1, 0.82, 0.82);
          else quad(x0, y1, z0, x1, y1, z0, x1, y0, z0 - SKIRT, x0, y0, z0 - SKIRT, 0, 0.39, -0.92, w, 1, 1, 0.82, 0.82);
        }
      }
    }
    // ramps: where trucks have driven between benches, a graded wedge on the lower cell
    w.copy(C.road);
    for (const key of p.ramps) {
      const lo = Math.floor(key / NC), hi = key % NC;
      if (p.h[hi] - p.h[lo] !== 1) continue;
      const lx = lo % NX, ly = (lo / NX) | 0, ux = hi % NX - lx, uz = ((hi / NX) | 0) - ly;
      if (Math.abs(ux) + Math.abs(uz) !== 1) continue;
      const mx = wx(lx) + CELL / 2, mz = wz(ly) + CELL / 2, y0 = p.h[lo] * BENCH + 0.02, y1 = p.h[hi] * BENCH, half = CELL / 2;
      const px = -uz * RAMP_HALF, pz = ux * RAMP_HALF, ex = mx + ux * half, ez = mz + uz * half, bx = mx - ux * RAMP_BACK, bz = mz - uz * RAMP_BACK;
      quad(bx - px, y0, bz - pz, bx + px, y0, bz + pz, ex + px, y1, ez + pz, ex - px, y1, ez - pz, -ux * 0.5, 0.86, -uz * 0.5, w);
      pos.push(bx + px, y0, bz + pz, ex + px, y1, ez + pz, ex + px, y0, ez + pz, bx - px, y0, bz - pz, ex - px, y1, ez - pz, ex - px, y0, ez - pz);
      for (let n = 0; n < 6; n++) { colr.push(w.r * 0.8, w.g * 0.8, w.b * 0.8); nor.push(n < 3 ? -uz : uz, 0, n < 3 ? ux : -ux); uv.push(n * 0.1, n * 0.07); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeBoundingSphere();
    ground.geometry.dispose(); ground.geometry = g;
    // shrubs only where the ground is still as it was
    for (let k = 0; k < SHRUBS; k++) {
      const s = shrubAt[k], i = s.i, gone = p.h[i] !== 0 || p.plan[i] || p.dump[i] || p.keep[i] || p.traffic[i] > 0 || p.fill[i] > 0 || blockKind(p, i) === 'ore';
      mtx.makeScale(gone ? 0 : s.s, gone ? 0 : s.s * 0.55, gone ? 0 : s.s).setPosition(s.x, 0.08, s.z);
      shrubs.setMatrixAt(k, mtx);
    }
    shrubs.instanceMatrix.needsUpdate = true;
  }

  function rebuildOverlay(p: Pit, f: ViewFrame): void {
    const key = `${f.hover}:${f.box ? `${f.box.x0},${f.box.y0},${f.box.x1},${f.box.y1},${f.box.kind}` : ''}:${p.ver}`;
    if (key === overlayKey) return;
    overlayKey = key;
    const pos: number[] = [], colr: number[] = [];
    const add = (i: number, k: THREE.Color, lift: number): void => {
      const x = i % NX, y = (i / NX) | 0, x0 = wx(x) + 0.12, x1 = x0 + CELL - 0.24, z0 = wz(y) + 0.12, z1 = z0 + CELL - 0.24, ty = p.h[i] * BENCH + lift;
      pos.push(x0, ty, z0, x0, ty, z1, x1, ty, z1, x0, ty, z0, x1, ty, z1, x1, ty, z0);
      for (let n = 0; n < 6; n++) colr.push(k.r, k.g, k.b);
    };
    if (f.box) {
      const k = f.box.kind === 'dig' ? C.plan : f.box.kind === 'dump' ? C.dump : col('#ff6a52');
      for (let y = Math.min(f.box.y0, f.box.y1); y <= Math.max(f.box.y0, f.box.y1); y++) for (let x = Math.min(f.box.x0, f.box.x1); x <= Math.max(f.box.x0, f.box.x1); x++) if (inGrid(x, y)) add(cell(x, y), k, 0.08);
    } else if (f.hover >= 0) add(f.hover, col('#ffffff'), 0.08);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    overlay.geometry.dispose(); overlay.geometry = g;
  }

  /** The height of the ground at a point of the world: the bench there, or the ramp built on it. */
  function groundAt(p: Pit, X: number, Z: number): number {
    const x = Math.floor(X / CELL + NX / 2), y = Math.floor(Z / CELL + NY / 2);
    if (!inGrid(x, y)) return 0;
    const i = cell(x, y), base = p.h[i] * BENCH, mx = wx(x) + CELL / 2, mz = wz(y) + CELL / 2;
    let top = base;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX4[d], ny = y + DY4[d];
      if (!inGrid(nx, ny)) continue;
      const n = cell(nx, ny);
      if (p.h[n] - p.h[i] !== 1 || !p.ramps.has(i * NC + n)) continue;
      const along = (X - mx) * DX4[d] + (Z - mz) * DY4[d], side = Math.abs((Z - mz) * DX4[d] - (X - mx) * DY4[d]);
      if (side <= RAMP_HALF && along > -RAMP_BACK) top = Math.max(top, base + Math.min(1, (along + RAMP_BACK) / (RAMP_BACK + CELL / 2)) * BENCH);
    }
    return top;
  }
  /** Where a machine is on the map: between its cell and the next one on its path. */
  function place(v: { x: number; y: number; s: number; path: number[] }, out: THREE.Vector3): void {
    let x = v.x + 0.5, z = v.y + 0.5;
    if (v.path.length && v.s > 0) { const b = v.path[0]; x += (b % NX - v.x) * v.s; z += (((b / NX) | 0) - v.y) * v.s; }
    out.set((x - NX / 2) * CELL, 0, (z - NY / 2) * CELL);
  }
  /** Eases the heading a machine is drawn at toward where it really points, the short way round. */
  function turn(g: THREE.Group, to: number, k: number): number {
    const was = (g.userData.ang as number | undefined) ?? to, d = Math.atan2(Math.sin(to - was), Math.cos(to - was));
    return (g.userData.ang = was + d * k);
  }
  /** Sets a machine on the ground, easing its height so a bench edge is a short climb and not a jump. */
  function settle(p: Pit, g: THREE.Group): number {
    const y = groundAt(p, g.position.x, g.position.z), was = g.userData.y as number | undefined;
    g.position.y = g.userData.y = was === undefined || Math.abs(y - was) > BENCH * 1.5 ? y : was + (y - was) * 0.5;
    return y;
  }

  function syncTruck(p: Pit, tr: Truck, g: THREE.Group): void {
    place(tr, g.position);
    let want = tr.ang;
    const sh = tr.st === 'atShovel' ? p.shovels.find(o => o.id === tr.tgt) : undefined;
    if (sh) want = sh.ang + Math.PI; else if (tr.st === 'atCrusher') want = Math.PI;
    const ang = turn(g, want, 0.22); // the heading eases round a corner
    if (sh) { const k = sh.queue.indexOf(tr.id); g.position.x += -Math.sin(sh.ang) * 1.5 - Math.cos(sh.ang) * k * 2.5; g.position.z += Math.cos(sh.ang) * 1.5 - Math.sin(sh.ang) * k * 2.5; }
    else if (tr.st === 'atCrusher') { const k = Math.max(0, p.tipQueue.indexOf(tr.id)); g.position.x -= k * 2.6; g.position.z += k ? 1.2 : 0; }
    else if (tr.path.length) { g.position.x += -Math.sin(ang) * 0.55; g.position.z += Math.cos(ang) * 0.55; } // keep right
    g.rotation.y = -ang;
    // on a ramp the truck leans with it: the ground a little ahead against a little behind
    const here = settle(p, g), bx = Math.floor(g.position.x / CELL + NX / 2), by = Math.floor(g.position.z / CELL + NY / 2), cellBase = inGrid(bx, by) ? p.h[cell(bx, by)] * BENCH : 0;
    const ahead = groundAt(p, g.position.x + Math.cos(ang) * 0.8, g.position.z + Math.sin(ang) * 0.8), behind = groundAt(p, g.position.x - Math.cos(ang) * 0.8, g.position.z - Math.sin(ang) * 0.8);
    const body = g.userData.body as THREE.Group, lean = Math.abs(here - cellBase) > 0.03 ? Math.max(-0.6, Math.min(0.6, Math.atan2(ahead - behind, 1.6))) : 0;
    body.rotation.z += (lean - body.rotation.z) * 0.4;
    (g.userData.tray as THREE.Group).rotation.z = tr.tip * 0.9;
    const load = g.userData.load as THREE.Mesh;
    load.visible = tr.load !== null && tr.tip < 0.8;
    if (tr.load) load.material = tr.load === 'ore' ? M.ore : M.waste;
  }

  function syncShovel(p: Pit, sh: Shovel, g: THREE.Group, f: ViewFrame): void {
    place(sh, g.position); settle(p, g);
    g.rotation.y = -turn(g, sh.ang, 0.12);
    const top = g.userData.top as THREE.Group, boom = g.userData.boom as THREE.Group, stick = g.userData.stick as THREE.Group;
    if (sh.st === 'loading') { // three passes a truck: dig at the face, swing to the truck, tip
      const ph = (sh.t / f.loadTime * 3) % 1, swing = ph < 0.35 ? 0 : ph < 0.55 ? (ph - 0.35) / 0.2 : ph < 0.8 ? 1 : 1 - (ph - 0.8) / 0.2;
      top.rotation.y = -swing * 1.75;
      boom.rotation.z = 0.75 - (ph < 0.35 ? Math.sin(ph / 0.35 * Math.PI) * 0.45 : 0);
      stick.rotation.z = -1.9 + (ph < 0.35 ? ph / 0.35 * 0.6 : 0.6 - (ph > 0.55 && ph < 0.8 ? (ph - 0.55) / 0.25 * 0.6 : ph >= 0.8 ? 0.6 : 0));
    } else { top.rotation.y *= 0.9; boom.rotation.z = 0.75; stick.rotation.z = -1.9; }
  }

  function syncFleet<T extends { id: number }>(list: T[], pool: Map<number, THREE.Group>, make: () => THREE.Group, each: (v: T, g: THREE.Group) => void): void {
    for (const [id, g] of pool) if (!list.some(v => v.id === id)) { scene.remove(g); pool.delete(id); }
    for (const v of list) {
      let g = pool.get(v.id);
      if (!g) { g = make(); pool.set(v.id, g); scene.add(g); }
      each(v, g);
    }
  }

  return {
    cam,
    resize(w, h, ratio) { renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); },
    sync(p, f) {
      if (p.ver !== builtVer || f.survey !== builtSurvey) { rebuildGround(p, f.survey); builtVer = p.ver; builtSurvey = f.survey; }
      rebuildOverlay(p, f);
      syncFleet(p.trucks, trucks, makeTruck, (v, g) => syncTruck(p, v, g));
      syncFleet(p.shovels, shovels, makeShovel, (v, g) => syncShovel(p, v, g, f));
      if (p.t < puffT) { puffs.length = 0; puffSlot = -1; } // a new mine
      puffT = p.t;
      const slot = Math.floor(p.t / DUST_EVERY);
      if (slot !== puffSlot) {
        puffSlot = slot;
        for (const tr of p.trucks) if (tr.path.length && tr.st !== 'atShovel' && tr.st !== 'atCrusher') {
          const g = trucks.get(tr.id)!;
          puffs[puffN++ % DUST] = { x: g.position.x - Math.cos(tr.ang) * 1.1 + (hash(slot, tr.id, 41) - 0.5) * 0.8, y: g.position.y + 0.3, z: g.position.z - Math.sin(tr.ang) * 1.1 + (hash(slot, tr.id, 42) - 0.5) * 0.8, t: p.t };
        }
      }
      for (let n = 0; n < DUST; n++) {
        const pf = puffs[n], u = pf ? (p.t - pf.t) / DUST_LIFE : 1, sc = u >= 1 || u < 0 ? 0 : (0.5 + 2.1 * u) * Math.sqrt(1 - u);
        mtx.makeScale(sc, sc * 0.7, sc).setPosition(pf ? pf.x : 0, pf ? pf.y + u * 1.3 : -50, pf ? pf.z : 0);
        dust.setMatrixAt(n, mtx);
      }
      dust.instanceMatrix.needsUpdate = true;
      const k = Math.max(0.12, Math.min(1, p.stock / f.stockCapacity) ** 0.45);
      pile.scale.setScalar(k); pile.position.set(sx, 1.7 * k, sz); pile.visible = p.stock > 0;
      const fullness = Math.min(1, p.hopper / f.hopperCapacity), crushing = p.hopper > 0 && p.stock < f.stockCapacity;
      hopperOre.visible = p.hopper > 0; hopperOre.scale.set(1, 0.2 + 0.4 * fullness, 1);
      feederRun.run(p.t, crushing); productRun.run(p.t, crushing); reclaimRun.run(p.t, p.train.st === 'loading' && p.stock > 0);
      // the train pulls in from the north, loads under the bin, and leaves to the south
      const tn = p.train, travel = 150, ease = (u: number): number => u * u * (3 - 2 * u);
      train.visible = tn.st !== 'away';
      const off = tn.st === 'in' ? -travel * (1 - ease(Math.min(1, tn.t / f.trainTravel))) : tn.st === 'out' ? travel * ease(Math.min(1, tn.t / f.trainTravel)) ** 1.2 : 0;
      const filled = tn.load / f.trainCapacity * WAGONS;
      train.position.set(railWX, 0.3, sz + 4.6 + Math.min(WAGONS - 1, Math.floor(filled)) * 3.7 * (tn.st === 'loading' ? 1 : tn.st === 'out' ? 1 : 0) + off);
      wagonLoads.forEach((m, n) => { m.visible = n < Math.ceil(filled - 0.001); });
      const cp = Math.cos(cam.pitch);
      camera.position.set(cam.tx + cam.dist * cp * Math.sin(cam.yaw), cam.dist * Math.sin(cam.pitch), cam.tz + cam.dist * cp * Math.cos(cam.yaw));
      camera.lookAt(cam.tx, 0, cam.tz);
      sun.target.position.set(cam.tx * 0.3, 0, cam.tz * 0.3);
    },
    render() { renderer.render(scene, camera); },
    pick(ndcX, ndcY) {
      camera.updateMatrixWorld();
      ray.setFromCamera(v2.set(ndcX, ndcY), camera);
      const hit = ray.intersectObject(ground, false)[0];
      if (!hit) return -1;
      v3.copy(hit.point);
      if (hit.face && Math.abs(hit.face.normal.y) < 0.5) v3.addScaledVector(hit.face.normal, -0.05); // a wall belongs to the higher cell
      const x = Math.floor(v3.x / CELL + NX / 2), y = Math.floor(v3.z / CELL + NY / 2);
      return inGrid(x, y) ? cell(x, y) : -1;
    },
    project(x, y, z) {
      camera.updateMatrixWorld();
      v3.set(x, y, z).project(camera);
      return { x: (v3.x + 1) / 2, y: (1 - v3.y) / 2, front: v3.z < 1 };
    },
    top(p, i) { return { x: wx(i % NX) + CELL / 2, y: p.h[i] * BENCH, z: wz((i / NX) | 0) + CELL / 2 }; },
  };
}
