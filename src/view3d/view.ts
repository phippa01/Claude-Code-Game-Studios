// The 3D view of the pit (three.js r186): it draws the state in src/pit/ and changes none of
// it. The ground is land.ts (sloped walls, berms and ramps, kept up to date as the mine
// changes); the country round the mine (mesas, gum trees, rocks, clouds) is built once;
// machines come from models.ts and the plant from plant.ts. Design: design/game-brief.md (3D pit).

import * as THREE from 'three';
import type { Drill, Pit, Shovel, Truck } from '../pit/sim';
import { NX, NY, blockKind, cell, inGrid } from '../pit/terrain';
import { M, col, hash, setDark, smooth, soft } from './kit';
import { LAND, makeLand } from './land';
import { makeLife } from './life';
import type { Rover } from './life';
import { DRILL_RUN, MAST, SHOVEL_STACK, TRUCK_STACK, makeDrill, makeShovel, makeTruck } from './models';
import type { DrillParts, ShovelParts, TruckParts } from './models';
import { makePlant } from './plant';
import { makePost } from './post';
import type { Post } from './post';
import { benchAt } from './shape';
import { makeSky } from './sky';
import { BENCH, CELL, wx, wz } from './space';
import type { ViewFrame } from './space';

export { CELL } from './space';
export type { ViewFrame } from './space';

/** The orbiting camera: what it looks at on the ground, and from where. */
export interface Cam { tx: number; tz: number; yaw: number; pitch: number; dist: number }

const C = LAND;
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

/** The view: one scene, built once, then synced to the mine each frame. */
export function createView(canvas: HTMLCanvasElement, fine = true): {
  cam: Cam;
  resize(w: number, h: number, ratio: number): void;
  sync(p: Pit, f: ViewFrame): void;
  render(): void;
  /** Turns the finishing passes (soft corner shadows and glow) on or off; true when they are on. */
  quality(fine?: boolean): boolean;
  pick(ndcX: number, ndcY: number): number;
  project(x: number, y: number, z: number): { x: number; y: number; front: boolean };
  top(p: Pit, i: number): { x: number; y: number; z: number };
  /** Where a shovel, a truck or a drill rig is drawn, by its id, or null when it has no model yet. Ids below zero are the service fleet: -1 the water cart, -2 the grader, -3 and -4 the light vehicles. */
  where(id: number): { x: number; y: number; z: number } | null;
} {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 1, 4200);
  const sky = makeSky(scene, renderer);
  let post: Post | null = null, wantFine = fine, size = { w: 1280, h: 720, ratio: 1 };
  const mtx = new THREE.Matrix4(), quat = new THREE.Quaternion(), vPos = new THREE.Vector3(), vScale = new THREE.Vector3(), tint = new THREE.Color();

  // the country around the map: flat ground to the haze
  const grain = grainTexture(), GRAIN = 11;
  const farMat = new THREE.MeshStandardMaterial({ color: C.earth.clone().lerp(C.earth2, 0.5), map: grain, roughness: 0.96 }), FAR = 2600, mw = NX * CELL / 2, md = NY * CELL / 2;
  // four slabs around the map, so the pit can go down through the middle
  for (const [x0, x1, z0, z1] of [[-FAR, FAR, -FAR, -md], [-FAR, FAR, md, FAR], [-FAR, -mw, -md, md], [mw, FAR, -md, md]]) {
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0), uvs = geo.attributes.uv;
    for (let n = 0; n < uvs.count; n++) uvs.setXY(n, uvs.getX(n) * (x1 - x0) / GRAIN, uvs.getY(n) * (z1 - z0) / GRAIN);
    const slab = new THREE.Mesh(geo, farMat);
    slab.rotation.x = -Math.PI / 2; slab.position.set((x0 + x1) / 2, -0.01, (z0 + z1) / 2); slab.receiveShadow = true; scene.add(slab);
  }
  // mesas on the horizon: a slope of fallen rock, a cliff in banded strata, and a flat cap
  const strata = ['#8d3f2a', '#a8553a', '#7e3a2b', '#b9673f', '#94482f'].map(h => new THREE.MeshStandardMaterial({ color: h, flatShading: true, roughness: 1 }));
  const talus = new THREE.MeshStandardMaterial({ color: '#a45c3d', flatShading: true, roughness: 1 });
  for (let k = 0; k < 22; k++) {
    const a = k / 22 * Math.PI * 2 + hash(k, 1) * 0.25, r = 400 + hash(k, 2) * 330, w = 46 + hash(k, 3) * 80, h = 22 + hash(k, 4) * 34, g = new THREE.Group();
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.72, w * 1.3, h * 0.55, 11), talus); skirt.position.y = h * 0.27; g.add(skirt);
    let y = h * 0.45, rad = w * 0.78;
    for (let b = 0; b < 4; b++) {
      const bh = h * (0.1 + hash(k, 20 + b) * 0.12), band = new THREE.Mesh(new THREE.CylinderGeometry(rad * (0.95 + (b % 2) * 0.05), rad, bh, 11), strata[(k + b) % strata.length]);
      band.position.y = y + bh / 2; band.rotation.y = b * 0.3; g.add(band); y += bh; rad *= 0.94 + (b % 2) * 0.05;
    }
    g.position.set(Math.cos(a) * r, -1, Math.sin(a) * r); g.rotation.y = hash(k, 5) * 3; g.scale.set(1, 1, 0.55 + hash(k, 6) * 0.6); scene.add(g);
  }
  // clouds, drifting
  const clouds: THREE.Group[] = [];
  for (let k = 0; k < 16; k++) {
    const g = new THREE.Group(), n = 4 + Math.floor(hash(k, 61) * 4);
    for (let j = 0; j < n; j++) { const b = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 6), M.cloud); b.scale.set(34 + hash(k, 62 + j) * 30, 9 + hash(k, 70 + j) * 7, 22 + hash(k, 78 + j) * 20); b.position.set((j - n / 2) * 30 + hash(k, 86 + j) * 14, hash(k, 94 + j) * 6, (hash(k, 102 + j) - 0.5) * 30); g.add(b); }
    g.userData.x = (hash(k, 63) - 0.5) * 2400; g.position.set(0, 230 + hash(k, 64) * 130, (hash(k, 65) - 0.5) * 2200); g.renderOrder = -1; scene.add(g); clouds.push(g);
  }

  // the ground: brought up to date whenever the mine's version changes
  const land = makeLand(grain, GRAIN), ground = land.mesh;
  scene.add(ground);
  let builtVer = -1, builtSurvey = false;

  // marks being dragged, and the cell under the mouse
  const overlayMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  const overlay = new THREE.Mesh(new THREE.BufferGeometry(), overlayMat); overlay.renderOrder = 2; scene.add(overlay);
  let overlayKey = '';
  // a ring on the ground round the machine the player has selected
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.75, 40), new THREE.MeshBasicMaterial({ color: '#7ef08a', transparent: true, opacity: 0.95, depthTest: false, side: THREE.DoubleSide, toneMapped: false }));
  ring.rotation.x = -Math.PI / 2; ring.renderOrder = 3; ring.visible = false; scene.add(ring);

  // what grows and lies on the country: spinifex, gum trees and loose rock. On the map they go where the ground is disturbed
  const SCRUB = 1000, TREES = 300, ROCKS = 280;
  /** A spot for a plant or a rock: on the map (i is its cell) or out in the country (i is -1). */
  const scatter = (k: number, ch: number, onMap: number): { i: number; x: number; z: number; s: number } => {
    if (hash(k, ch) < onMap) {
      const x = 1 + Math.floor(hash(k, ch + 1) * (NX - 2)), y = 1 + Math.floor(hash(k, ch + 2) * (NY - 2));
      return { i: cell(x, y), x: wx(x) + (0.15 + hash(k, ch + 3) * 0.7) * CELL, z: wz(y) + (0.15 + hash(k, ch + 4) * 0.7) * CELL, s: 0.6 + hash(k, ch + 5) * 0.8 };
    }
    for (let n = 0; ; n++) {
      const a = hash(k, ch + 6 + n) * Math.PI * 2, r = 60 + hash(k, ch + 7 + n) ** 1.6 * 480, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.abs(x) > mw + 2 || Math.abs(z) > md + 2 || n > 6) return { i: -1, x, z, s: 0.7 + hash(k, ch + 5) * 0.9 };
    }
  };
  const lit = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 }), litFlat = new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 0.95 });
  const shrubs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 7, 5), lit, SCRUB), shrubAt = Array.from({ length: SCRUB }, (_, k) => scatter(k, 110, 0.6));
  const trunkGeo = new THREE.CylinderGeometry(0.07, 0.13, 1, 6); trunkGeo.translate(0, 0.5, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, M.trunk, TREES), crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), litFlat, TREES * 2), treeAt = Array.from({ length: TREES }, (_, k) => scatter(k, 130, 0.2));
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.5, 0), litFlat, ROCKS), rockAt = Array.from({ length: ROCKS }, (_, k) => scatter(k, 150, 0.45));
  for (const m of [shrubs, trunks, crowns, rocks]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
  for (let k = 0; k < SCRUB; k++) shrubs.setColorAt(k, tint.set('#8f9450').lerp(col('#cdbb72'), hash(k, 16)).multiplyScalar(0.8 + hash(k, 17) * 0.3));
  for (let k = 0; k < TREES * 2; k++) crowns.setColorAt(k, tint.set('#566f45').lerp(col('#8c9a62'), hash(k, 18)).multiplyScalar(0.85 + hash(k, 19) * 0.3));
  for (let k = 0; k < ROCKS; k++) rocks.setColorAt(k, tint.set('#8a5a44').lerp(col('#b08a72'), hash(k, 23)));
  /** Sets out everything that grows; what stands on worked ground is gone. */
  function plantOut(p: Pit): void {
    const gone = (i: number): boolean => i >= 0 && (p.h[i] !== 0 || !!p.plan[i] || !!p.dump[i] || !!p.keep[i] || !!p.solid[i] || p.traffic[i] > 0 || p.fill[i] > 0 || blockKind(p, i) !== 'waste');
    const put = (mesh: THREE.InstancedMesh, k: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, turnY = 0): void => {
      mesh.setMatrixAt(k, mtx.compose(vPos.set(x, y, z), quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, turnY), vScale.set(sx, sy, sz)));
    };
    shrubAt.forEach((s, k) => { const v = gone(s.i) ? 0 : s.s; put(shrubs, k, s.x, 0.08, s.z, v, v * 0.55, v); });
    rockAt.forEach((s, k) => { const v = gone(s.i) ? 0 : s.s * (hash(k, 24) < 0.15 ? 2.2 : 1); put(rocks, k, s.x, v * 0.18, s.z, v * 1.3, v * 0.8, v, hash(k, 25) * 6); });
    treeAt.forEach((s, k) => {
      const v = gone(s.i) ? 0 : 1, h = 1.7 + s.s * 1.5, w = 0.75 + s.s * 0.6;
      put(trunks, k, s.x, 0, s.z, v * (0.8 + s.s), v * h, v * (0.8 + s.s));
      put(crowns, k * 2, s.x + 0.2, h + w * 0.25, s.z, v * w, v * w * 0.62, v * w, k);
      put(crowns, k * 2 + 1, s.x - w * 0.55, h - w * 0.05, s.z + w * 0.4, v * w * 0.7, v * w * 0.45, v * w * 0.7, k * 2);
    });
    for (const m of [shrubs, trunks, crowns, rocks]) m.instanceMatrix.needsUpdate = true;
  }
  // dust behind moving trucks, diesel smoke from engines under load, spray behind the water cart:
  // soft puffs that swell, drift up and thin out
  /** How many times a standard machine's size a large truck or shovel is drawn. */
  const BIG = 1.3;
  const DUST = 640, DUST_EVERY = 0.2, ROAD = 0, SMOKE = 1, SPRAY = 2;
  /** Each kind of puff: its colour, how long it lasts in seconds, and how far it climbs. */
  const PUFF = [{ c: col('#e3bd96'), life: 1.9, rise: 1.3 }, { c: col('#3d3a38'), life: 1.2, rise: 2.6 }, { c: col('#c3d0d8'), life: 0.6, rise: 0.2 }];
  const dust = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 2), soft(new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false })), DUST);
  dust.frustumCulled = false; dust.renderOrder = 1; scene.add(dust);
  for (let n = 0; n < DUST; n++) dust.setColorAt(n, PUFF[ROAD].c);
  const puffs: { x: number; y: number; z: number; t: number; big: number; kind: number }[] = [];
  let puffN = 0, puffSlot = -1, puffT = 0;

  // pools of light on the ground at night: ahead of each truck, and at each shovel's face
  const POOLS = 96, poolTex = (() => {
    const N = 64, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d')!, grad = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.45, 'rgba(255,255,255,0.45)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, N, N);
    return new THREE.CanvasTexture(cv);
  })();
  const poolGeo = new THREE.PlaneGeometry(1, 1); poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, color: '#ffe9b8', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, POOLS);
  pools.frustumCulled = false; pools.renderOrder = 1; scene.add(pools);

  // what a drill rig leaves: a pile of cuttings round each hole of the pattern
  const HOLES = 1600, holes = new THREE.InstancedMesh(new THREE.ConeGeometry(0.24, 0.15, 7), new THREE.MeshStandardMaterial({ color: '#e2dacb', roughness: 1 }), HOLES);
  holes.frustumCulled = false; holes.receiveShadow = true; holes.count = 0; scene.add(holes);
  // a blast: a flash at each block, then a plume of dust that climbs, spreads and thins
  const PLUMES = 220, PLUME_LIFE = 3.4, RIPPLE = 0.045;
  const plumes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 2), soft(new THREE.MeshLambertMaterial({ color: '#c9b192', transparent: true, opacity: 0.62, depthWrite: false }), 1.1), PLUMES * 3);
  const flashMat = new THREE.MeshBasicMaterial({ color: '#ffd9a0', transparent: true, opacity: 0.9, depthWrite: false, fog: false }); flashMat.color.multiplyScalar(4);
  const flashes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), flashMat, PLUMES);
  for (const m of [plumes, flashes]) { m.frustumCulled = false; m.renderOrder = 1; m.count = 0; scene.add(m); }
  const boom = new THREE.PointLight('#ffb060', 0, 90, 1.6); scene.add(boom);

  const plant = makePlant(scene), life = makeLife(scene);

  // ---- machines, kept by id ----------------------------------------------------------------
  const trucks = new Map<number, THREE.Group>(), shovels = new Map<number, THREE.Group>(), drills = new Map<number, THREE.Group>();
  const cam: Cam = { tx: wx(34), tz: wz(24), yaw: 0.3, pitch: 0.8, dist: 150 };
  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2(), v3 = new THREE.Vector3();
  /** The mine last drawn: what a click lands on. */
  let picked: Pit | null = null;
  /** Where the service fleet was last drawn. */
  let roving: Rover[] = [];

  function rebuildOverlay(p: Pit, f: ViewFrame): void {
    const key = `${f.hover}:${f.box ? `${f.box.x0},${f.box.y0},${f.box.x1},${f.box.y1},${f.box.kind}` : ''}:${p.ver}:${f.areas.home.length},${f.areas.home[0] ?? -1}:${f.areas.aim.length},${f.areas.aim[0] ?? -1}`;
    if (key === overlayKey) return;
    overlayKey = key;
    const pos: number[] = [], colr: number[] = [];
    const add = (i: number, k: THREE.Color, lift: number): void => {
      const from = pos.length;
      land.drape(i, lift, pos);
      for (let n = from; n < pos.length; n += 3) colr.push(k.r, k.g, k.b);
    };
    if (f.box) {
      const k = f.box.kind === 'dig' ? C.plan : f.box.kind === 'dump' ? C.dump : col('#ff6a52');
      for (let y = Math.min(f.box.y0, f.box.y1); y <= Math.max(f.box.y0, f.box.y1); y++) for (let x = Math.min(f.box.x0, f.box.x1); x <= Math.max(f.box.x0, f.box.x1); x++) if (inGrid(x, y)) add(cell(x, y), k, 0.08);
    } else if (f.hover >= 0 && !f.areas.aim.length) add(f.hover, col('#ffffff'), 0.08);
    // the area a selected machine is sent to (soft green), and the one a click would send it to (bright)
    for (const i of f.areas.home) if (!f.areas.aim.includes(i)) add(i, col('#3f9e58'), 0.06);
    for (const i of f.areas.aim) add(i, col('#4dff74'), 0.1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    overlay.geometry.dispose(); overlay.geometry = g;
  }

  /** The height a machine stands at, at a point of the world: the bench there, or the ramp built on it. */
  const groundAt = (p: Pit, X: number, Z: number): number => benchAt(p.h, land.roads, X, Z);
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

  /** How far a machine has moved over the ground since it was last drawn: what turns its wheels. */
  function driven(g: THREE.Group): number {
    const was = g.userData.at as THREE.Vector3 | undefined;
    if (!was) { g.userData.at = g.position.clone(); return 0; }
    const d = Math.hypot(g.position.x - was.x, g.position.z - was.z);
    was.copy(g.position);
    return d < 2 ? d : 0; // further than that in one frame is a new mine, not a drive
  }
  /** A point of a machine heading at an angle, in the world: lx ahead of its middle, lz to its right. */
  const reach = (g: THREE.Group, ang: number, lx: number, lz: number): { x: number; z: number } => ({ x: g.position.x + Math.cos(ang) * lx - Math.sin(ang) * lz, z: g.position.z + Math.sin(ang) * lx + Math.cos(ang) * lz });

  /** A machine's model at the size of its class: a large truck or shovel is the same machine, bigger. */
  const sized = (g: THREE.Group, big: boolean): THREE.Group => { if (big) g.scale.setScalar(BIG); return g; };

  function syncTruck(p: Pit, tr: Truck, g: THREE.Group): void {
    const parts = g.userData as TruckParts;
    place(tr, g.position);
    let want = tr.ang;
    const sh = tr.st === 'atShovel' ? p.shovels.find(o => o.id === tr.tgt) : undefined;
    if (sh) want = sh.ang + Math.PI; else if (tr.st === 'atCrusher' || tr.st === 'atMill') want = Math.PI; else if (tr.st === 'atShop') want = 0; // nose to the workshop doors
    const ang = turn(g, want, 0.22); // the heading eases round a corner
    if (sh) { const k = sh.queue.indexOf(tr.id); const side = 1.9 * (sh.big ? BIG : 1) + (tr.big ? 0.35 : 0), back = k * 3.3 * (tr.big ? BIG : 1); g.position.x += -Math.sin(sh.ang) * side - Math.cos(sh.ang) * back; g.position.z += Math.cos(sh.ang) * side - Math.sin(sh.ang) * back; }
    else if (tr.st === 'atCrusher' || tr.st === 'atMill') { const k = Math.max(0, (tr.st === 'atMill' ? p.coalQueue : p.tipQueue).indexOf(tr.id)); g.position.x -= k * 3.4; g.position.z += k ? 1.3 : 0; }
    else if (tr.st === 'atShop') { const k = Math.max(0, p.shopQueue.indexOf(tr.id)); g.position.x += CELL * 0.9 - (k >> 1) * 4.4; g.position.z += (k & 1) * 3.6; } // two abreast at the doors, the rest behind
    else if (tr.path.length) { g.position.x += -Math.sin(ang) * 0.45; g.position.z += Math.cos(ang) * 0.45; } // keep right
    g.rotation.y = -ang;
    // on a ramp the truck leans with it: the ground a little ahead against a little behind
    const here = settle(p, g), bx = Math.floor(g.position.x / CELL + NX / 2), by = Math.floor(g.position.z / CELL + NY / 2), cellBase = inGrid(bx, by) ? p.h[cell(bx, by)] * BENCH : 0;
    const ahead = groundAt(p, g.position.x + Math.cos(ang) * 0.8, g.position.z + Math.sin(ang) * 0.8), behind = groundAt(p, g.position.x - Math.cos(ang) * 0.8, g.position.z - Math.sin(ang) * 0.8);
    const lean = Math.abs(here - cellBase) > 0.03 ? Math.max(-0.6, Math.min(0.6, Math.atan2(ahead - behind, 1.6))) : 0;
    parts.body.rotation.z += (lean - parts.body.rotation.z) * 0.4;
    parts.tip(tr.tip); parts.roll(driven(g));
    parts.load.visible = tr.load !== null && tr.tip < 0.8;
    if (tr.load) parts.load.material = tr.load === 'ore' ? M.ore : tr.load === 'coal' ? M.coal : M.waste;
    parts.beacon.visible = tr.down > 0 ? (p.t * 4 + tr.id * 0.37) % 1 < 0.5 : (p.t * 1.6 + tr.id * 0.37) % 1 < 0.5; // out of action, it flashes fast
  }

  /** How far a shovel is through the pass of its bucket, 0 to 1: a standard shovel takes three passes to a load, a large one takes one. */
  const passPhase = (sh: Shovel, f: ViewFrame): number => (sh.big ? sh.t / (f.loadTime / f.bigRate) : sh.t / f.loadTime * 3) % 1;

  function syncShovel(p: Pit, sh: Shovel, g: THREE.Group, f: ViewFrame): void {
    place(sh, g.position); g.position.x += Math.sin(sh.ang) * 0.45; g.position.z -= Math.cos(sh.ang) * 0.45; settle(p, g);
    const parts = g.userData as ShovelParts;
    parts.beacon.visible = sh.down > 0 ? (p.t * 4 + sh.id * 0.37) % 1 < 0.5 : sh.st === 'loading' && (p.t * 1.6 + sh.id * 0.37) % 1 < 0.5;
    g.rotation.y = -turn(g, sh.ang, 0.12);
    let dip = 0, out = 0, curl = -0.2, full = false;
    if (sh.st === 'loading') { // three passes a truck: crowd the bucket into the face, swing to the truck, tip it out, swing back
      const ph = passPhase(sh, f), swing = ph < 0.35 ? 0 : ph < 0.55 ? (ph - 0.35) / 0.2 : ph < 0.8 ? 1 : 1 - (ph - 0.8) / 0.2;
      parts.top.rotation.y = -swing * 1.75;
      dip = ph < 0.35 ? Math.sin(ph / 0.35 * Math.PI) * 0.45 : 0;
      out = ph < 0.35 ? ph / 0.35 * 0.6 : ph < 0.55 ? 0.6 : ph < 0.8 ? 0.6 - (ph - 0.55) / 0.25 * 0.6 : 0;
      curl = ph < 0.35 ? -0.2 + ph / 0.35 * 0.8 : ph < 0.6 ? 0.6 : ph < 0.72 ? 0.6 - (ph - 0.6) / 0.12 * 1.6 : ph < 0.85 ? -1 : -1 + (ph - 0.85) / 0.15 * 0.8;
      full = ph > 0.2 && ph < 0.68;
    } else parts.top.rotation.y *= 0.9;
    parts.pose(dip, out, curl);
    parts.load.visible = full;
    if (full && sh.tgt >= 0) { const kind = blockKind(p, sh.tgt); parts.load.material = kind === 'ore' ? M.ore : kind === 'coal' ? M.coal : M.waste; }
  }

  function syncDrill(p: Pit, dr: Drill, g: THREE.Group, f: ViewFrame): void {
    place(dr, g.position); settle(p, g);
    g.rotation.y = -turn(g, dr.ang, 0.15);
    const parts = g.userData as DrillParts, drilling = dr.st === 'drilling';
    parts.raise(parts.lean + ((drilling ? 0 : 1.22) - parts.lean) * 0.1); // the mast stands up to drill and lies back to travel
    parts.head.position.y = MAST - 1.35 - (drilling ? Math.min(1, dr.t / f.drillTime) * DRILL_RUN : 0);
    if (drilling) parts.pipe.rotation.y = f.time * 11;
    parts.beacon.visible = dr.down > 0 ? (p.t * 4 + dr.id * 0.37) % 1 < 0.5 : drilling && (p.t * 1.6 + dr.id * 0.37) % 1 < 0.5;
  }
  /** Sets out the cuttings round every drilled hole: four holes a block. */
  function setHoles(p: Pit): void {
    let n = 0;
    for (let i = 0; i < p.holes.length && n + 4 <= HOLES; i++) {
      if (!p.holes[i]) continue;
      const cx = wx(i % NX) + CELL / 2, cz = wz((i / NX) | 0) + CELL / 2, y = p.h[i] * BENCH + 0.07;
      for (let k = 0; k < 4; k++) holes.setMatrixAt(n++, mtx.makeTranslation(cx + (k & 1 ? 0.75 : -0.75) + (hash(i, k, 91) - 0.5) * 0.2, y, cz + (k & 2 ? 0.75 : -0.75) + (hash(i, k, 92) - 0.5) * 0.2));
    }
    holes.count = n; holes.instanceMatrix.needsUpdate = true;
  }
  /** Draws the last blast for as long as its dust hangs: the blocks go off one after another, in a ripple. */
  function syncBlast(p: Pit): void {
    const shot = p.shot, age = shot ? p.t - shot.t : -1;
    if (!shot || age < 0 || age > PLUME_LIFE + PLUMES * RIPPLE) { plumes.count = 0; flashes.count = 0; boom.intensity = 0; return; }
    let n = 0, m = 0;
    const cells = shot.cells.length > PLUMES ? shot.cells.slice(0, PLUMES) : shot.cells;
    cells.forEach((i, k) => {
      const cx = wx(i % NX) + CELL / 2, cz = wz((i / NX) | 0) + CELL / 2, y = p.h[i] * BENCH, a = age - k * RIPPLE, u = a / PLUME_LIFE;
      if (a >= 0 && a < 0.14) flashes.setMatrixAt(m++, mtx.makeScale(2.4, 1.6, 2.4).setPosition(cx, y + 0.5, cz));
      if (u < 0 || u >= 1) return;
      const rise = 1 - (1 - u) ** 3, thin = Math.sqrt(1 - u), wide = (1.2 + 3.6 * Math.sqrt(u)) * thin;
      plumes.setMatrixAt(n++, mtx.makeScale(wide, (1.6 + 4.4 * rise) * thin, wide).setPosition(cx + (hash(i, 1, 93) - 0.5) * 0.8, y + 0.4 + rise * 3.2, cz + (hash(i, 2, 93) - 0.5) * 0.8));
      plumes.setMatrixAt(n++, mtx.makeScale(wide * 1.5, (0.7 + 1.1 * rise) * thin, wide * 1.5).setPosition(cx, y + 0.3 + rise * 0.6, cz)); // the low skirt of dust rolling out
      plumes.setMatrixAt(n++, mtx.makeScale(wide * 0.8, wide * 0.7, wide * 0.8).setPosition(cx + (hash(i, 3, 93) - 0.5) * 1.6 + u * 1.5, y + 1 + rise * 6.5, cz + (hash(i, 4, 93) - 0.5) * 1.6)); // the head of the plume, drifting off
    });
    plumes.count = n; flashes.count = m; plumes.instanceMatrix.needsUpdate = true; flashes.instanceMatrix.needsUpdate = true;
    // the light of it runs along the pattern with the block going off
    const at = cells[Math.min(cells.length - 1, Math.floor(age / RIPPLE))], since = age - (cells.length - 1) * RIPPLE;
    boom.position.set(wx(at % NX) + CELL / 2, p.h[at] * BENCH + 3, wz((at / NX) | 0) + CELL / 2);
    boom.intensity = since < 0 ? 260 : 260 * Math.max(0, 1 - since / 0.3);
  }

  function syncFleet<T extends { id: number }>(list: T[], pool: Map<number, THREE.Group>, make: (v: T) => THREE.Group, each: (v: T, g: THREE.Group) => void): void {
    for (const [id, g] of pool) if (!list.some(v => v.id === id)) { scene.remove(g); pool.delete(id); }
    for (const v of list) {
      let g = pool.get(v.id);
      if (!g) { g = make(v); pool.set(v.id, g); scene.add(g); }
      each(v, g);
    }
  }

  return {
    cam,
    resize(w, h, ratio) { size = { w, h, ratio }; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); post?.resize(w, h, ratio); camera.aspect = w / h; camera.updateProjectionMatrix(); },
    quality(to) {
      if (to !== undefined) wantFine = to;
      return wantFine;
    },
    sync(p, f) {
      picked = p;
      if (p.ver !== builtVer || f.survey !== builtSurvey) { land.rebuild(p, f.survey); plantOut(p); setHoles(p); builtVer = p.ver; builtSurvey = f.survey; }
      rebuildOverlay(p, f);
      syncFleet(p.trucks, trucks, v => sized(makeTruck(), v.big), (v, g) => syncTruck(p, v, g));
      syncFleet(p.shovels, shovels, v => sized(makeShovel(), v.big), (v, g) => syncShovel(p, v, g, f));
      syncFleet(p.drills, drills, () => makeDrill(), (v, g) => syncDrill(p, v, g, f));
      syncBlast(p);
      const rovers = roving = life.sync(p, f.ground, f.time, (X, Z) => groundAt(p, X, Z));
      if (p.t < puffT) { puffs.length = 0; puffSlot = -1; } // a new mine
      puffT = p.t;
      const slot = Math.floor(p.t / DUST_EVERY);
      if (slot !== puffSlot) {
        puffSlot = slot;
        const puff = (x: number, y: number, z: number, big: number, n: number, kind = ROAD): void => {
          const at = puffN++ % DUST, wide = kind === ROAD ? 0.8 : 0.15;
          puffs[at] = { x: x + (hash(slot, n, 41) - 0.5) * wide, y, z: z + (hash(slot, n, 42) - 0.5) * wide, t: p.t, big, kind };
          dust.setColorAt(at, PUFF[kind].c);
        };
        for (const tr of p.trucks) {
          const g = trucks.get(tr.id)!, a = (g.userData.ang as number | undefined) ?? tr.ang, moving = tr.path.length && tr.down <= 0 && tr.st !== 'atShovel' && tr.st !== 'atCrusher' && tr.st !== 'atMill';
          if (tr.why === 'repair') { const s = reach(g, a, TRUCK_STACK.x, TRUCK_STACK.z); puff(s.x, g.position.y + TRUCK_STACK.y, s.z, 1.1, 6000 + tr.id, SMOKE); } // a broken-down truck smokes
          if (moving) puff(g.position.x - Math.cos(tr.ang) * 1.3, g.position.y + 0.3, g.position.z - Math.sin(tr.ang) * 1.3, 1, tr.id);
          else if (tr.tip > 0.4 && tr.load) puff(g.position.x - Math.cos(a) * 2.4, g.position.y + 0.6, g.position.z - Math.sin(a) * 2.4, 1.7, tr.id); // the load going over the edge
          if (moving && tr.load) { const k = g.scale.x, s = reach(g, a, TRUCK_STACK.x * k, TRUCK_STACK.z * k); puff(s.x, g.position.y + TRUCK_STACK.y * k, s.z, 0.42 * k, 3000 + tr.id, SMOKE); } // a loaded truck works its engine hard
        }
        for (const sh of p.shovels) {
          if (sh.why === 'repair') { const g = shovels.get(sh.id)!; puff(g.position.x, g.position.y + SHOVEL_STACK.y, g.position.z, 1.2, 6000 + sh.id, SMOKE); }
          if (sh.st !== 'loading' || sh.down > 0) continue;
          const g = shovels.get(sh.id)!, top = (g.userData as ShovelParts).top, k = g.scale.x, s = reach(g, ((g.userData.ang as number | undefined) ?? sh.ang) - top.rotation.y, SHOVEL_STACK.x * k, SHOVEL_STACK.z * k);
          puff(s.x, g.position.y + SHOVEL_STACK.y * k, s.z, 0.5 * k, 4000 + sh.id, SMOKE);
          if (sh.tgt >= 0 && passPhase(sh, f) < 0.4) puff(wx(sh.tgt % NX) + CELL / 2, p.h[sh.tgt] * BENCH + 0.3, wz((sh.tgt / NX) | 0) + CELL / 2, 1.4, 1000 + sh.id); // the bucket biting the face
        }
        for (const dr of p.drills) if (dr.why === 'repair') { const g = drills.get(dr.id)!; puff(g.position.x, g.position.y + 2.2, g.position.z, 1.1, 6000 + dr.id, SMOKE); }
        for (const dr of p.drills) if (dr.st === 'drilling') { const g = drills.get(dr.id)!, s = reach(g, dr.ang, 1, 0.3); puff(s.x, g.position.y + 0.2, s.z, 0.8, 2000 + dr.id); } // cuttings blown out of the hole
        for (const r of rovers) {
          if (!r.moving) continue;
          const cos = Math.cos(r.ang), sin = Math.sin(r.ang), back = r.kind === 'ute' ? 0.7 : 1.5, n = 5000 + Math.round(r.x * 7);
          if (r.kind !== 'cart') puff(r.x - cos * back, r.y + 0.2, r.z - sin * back, r.kind === 'ute' ? 0.45 : 0.8, n);
          else for (const side of [-0.6, 0, 0.6]) puff(r.x - cos * 1.9 - sin * side, r.y + 0.25, r.z - sin * 1.9 + cos * side, 0.5, n + side * 10, SPRAY); // the spray bar wetting the road
        }
        dust.instanceColor!.needsUpdate = true;
      }
      for (let n = 0; n < DUST; n++) {
        const pf = puffs[n], k = PUFF[pf ? pf.kind : ROAD], u = pf ? (p.t - pf.t) / k.life : 1, sc = u >= 1 || u < 0 ? 0 : (0.5 + 2.1 * u) * Math.sqrt(1 - u) * (pf ? pf.big : 1);
        mtx.makeScale(sc, sc * 0.7, sc).setPosition(pf ? pf.x : 0, pf ? pf.y + u * k.rise : -50, pf ? pf.z : 0);
        dust.setMatrixAt(n, mtx);
      }
      dust.instanceMatrix.needsUpdate = true;
      plant.sync(p, f);
      const chosen = trucks.get(f.select) ?? shovels.get(f.select) ?? drills.get(f.select);
      ring.visible = !!chosen;
      if (chosen) { ring.position.set(chosen.position.x, chosen.position.y + 0.12, chosen.position.z); ring.scale.setScalar((shovels.has(f.select) ? 1.25 : 1) * chosen.scale.x * (1 + 0.06 * Math.sin(f.time * 6))); }
      clouds.forEach((g, k) => { g.position.x = ((g.userData.x as number) + f.time * (2 + k % 3) + 1300) % 2600 - 1300; });
      const cp = Math.cos(cam.pitch);
      camera.position.set(cam.tx + cam.dist * cp * Math.sin(cam.yaw), cam.dist * Math.sin(cam.pitch), cam.tz + cam.dist * cp * Math.cos(cam.yaw));
      if (f.shake > 0) { // a blast shakes the camera
        const k = f.shake * cam.dist * 0.014, n = Math.floor(f.time * 50);
        camera.position.x += (hash(n, 1, 77) - 0.5) * k; camera.position.y += (hash(n, 2, 77) - 0.5) * k; camera.position.z += (hash(n, 3, 77) - 0.5) * k;
      }
      camera.lookAt(cam.tx, 0, cam.tz);
      sky.set(f.hour, camera, cam.tx, cam.tz);
      setDark(sky.dark);
      // headlights and work lights
      let nPool = 0;
      const pool = (x: number, y: number, z: number, ang: number, long: number, wide: number): void => {
        if (nPool >= POOLS) return;
        pools.setMatrixAt(nPool++, mtx.compose(vPos.set(x, y + 0.09, z), quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -ang), vScale.set(long, 1, wide)));
      };
      if (sky.dark > 0.02) {
        for (const tr of p.trucks) { const g = trucks.get(tr.id); if (!g) continue; const a = (g.userData.ang as number | undefined) ?? tr.ang; pool(g.position.x + Math.cos(a) * 4.6, groundAt(p, g.position.x + Math.cos(a) * 3.4, g.position.z + Math.sin(a) * 3.4), g.position.z + Math.sin(a) * 4.6, a, 7.5, 4.6); }
        for (const r of rovers) if (r.moving) { const reach = r.kind === 'ute' ? 2.6 : 4; pool(r.x + Math.cos(r.ang) * reach, r.y, r.z + Math.sin(r.ang) * reach, r.ang, reach * 1.5, reach); }
        for (const dr of p.drills) { const g = drills.get(dr.id); if (!g) continue; pool(g.position.x + Math.cos(dr.ang) * 1.6, g.position.y, g.position.z + Math.sin(dr.ang) * 1.6, dr.ang, 6, 6); }
        for (const sh of p.shovels) { const g = shovels.get(sh.id); if (!g) continue; pool(g.position.x + Math.cos(sh.ang) * 3.2, groundAt(p, g.position.x + Math.cos(sh.ang) * 3.2, g.position.z + Math.sin(sh.ang) * 3.2), g.position.z + Math.sin(sh.ang) * 3.2, sh.ang, 9, 8); }
      }
      pools.count = nPool; pools.instanceMatrix.needsUpdate = true; poolMat.opacity = 0.75 * sky.dark;
    },
    render() {
      if (wantFine && !post) { post = makePost(renderer, scene, camera); post.resize(size.w, size.h, size.ratio); }
      if (wantFine && post) post.render(); else renderer.render(scene, camera);
    },
    pick(ndcX, ndcY) {
      camera.updateMatrixWorld();
      ray.setFromCamera(v2.set(ndcX, ndcY), camera);
      return picked ? land.pick(picked, ray.ray.origin, ray.ray.direction) : -1;
    },
    project(x, y, z) {
      camera.updateMatrixWorld();
      v3.set(x, y, z).project(camera);
      return { x: (v3.x + 1) / 2, y: (1 - v3.y) / 2, front: v3.z < 1 };
    },
    top(p, i) { return { x: wx(i % NX) + CELL / 2, y: p.h[i] * BENCH, z: wz((i / NX) | 0) + CELL / 2 }; },
    where(id) { const g = id < 0 ? roving[-id - 1] : (trucks.get(id) ?? shovels.get(id) ?? drills.get(id))?.position; return g ? { x: g.x, y: g.y, z: g.z } : null; },
  };
}
