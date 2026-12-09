// The 3D view of the pit (three.js r186): it draws the state in src/pit/ and changes none of
// it. The ground is rebuilt as stepped benches whenever it changes; the country round the mine
// (mesas, gum trees, rocks, clouds) is built once; machines come from models.ts and the plant
// from plant.ts. Design: design/game-brief.md (3D pit).

import * as THREE from 'three';
import type { Pit, Shovel, Truck } from '../pit/sim';
import { COAL, DEPTH, DX4, DY4, NC, NX, NY, ORE, PLANT, blockKind, cell, inGrid, oreBelow } from '../pit/terrain';
import { M, col, hash, smooth } from './kit';
import { makeShovel, makeTruck } from './models';
import { makePlant } from './plant';
import { BENCH, CELL, wx, wz } from './space';
import type { ViewFrame } from './space';

export { CELL } from './space';
export type { ViewFrame } from './space';

/** A ramp between benches: how far back from the cell's middle it starts, and its half width. */
const RAMP_BACK = CELL * 0.275, RAMP_HALF = CELL * 0.42;

/** The orbiting camera: what it looks at on the ground, and from where. */
export interface Cam { tx: number; tz: number; yaw: number; pitch: number; dist: number }

const C = {
  earth: col('#b0603f'), earth2: col('#9a5236'), rock: col('#a8826a'), rockDeep: col('#857870'), ore: col('#5e5478'), oreHi: col('#8272a0'), coal: col('#363940'), coalHi: col('#5a606e'),
  rubble: col('#a89480'), road: col('#7a6657'), pad: col('#8f877c'), plan: col('#f2c21b'), dump: col('#9fd0f0'), survey: col('#ff4fa0'), surveyCoal: col('#22d3c5'),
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

/** The view: one scene, built once, then synced to the mine each frame. */
export function createView(canvas: HTMLCanvasElement): {
  cam: Cam;
  resize(w: number, h: number, ratio: number): void;
  sync(p: Pit, f: ViewFrame): void;
  render(): void;
  pick(ndcX: number, ndcY: number): number;
  project(x: number, y: number, z: number): { x: number; y: number; front: boolean };
  top(p: Pit, i: number): { x: number; y: number; z: number };
  /** Where a shovel or truck is drawn, by its id, or null when it has no model yet. */
  where(id: number): { x: number; y: number; z: number } | null;
} {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const haze = col('#dcc7a8');
  scene.background = haze; scene.fog = new THREE.Fog(haze, 260, 950);
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 1, 4200);
  // the sky: haze at the horizon, blue overhead
  const SKY = 1900, skyGeo = new THREE.SphereGeometry(SKY, 24, 14), skyCol: number[] = [], skyTop = col('#5f97d4'), skyK = new THREE.Color();
  for (let n = 0; n < skyGeo.attributes.position.count; n++) { skyK.copy(haze).lerp(skyTop, Math.max(0, Math.min(1, skyGeo.attributes.position.getY(n) / SKY / 0.42)) ** 0.7); skyCol.push(skyK.r, skyK.g, skyK.b); }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(skyCol, 3));
  scene.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
  scene.add(new THREE.HemisphereLight('#dbe8ff', '#b07a55', 1.7));
  // the sun follows the camera, so its shadows stay sharp wherever on the big map you look
  const sun = new THREE.DirectionalLight('#fff0d2', 2.6), SUN = new THREE.Vector3(-70, 150, 56), SHADOW = 125;
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096); sun.shadow.intensity = 0.74; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.07;
  Object.assign(sun.shadow.camera, { left: -SHADOW, right: SHADOW, top: SHADOW, bottom: -SHADOW, near: 10, far: 460 });
  scene.add(sun, sun.target);
  const mtx = new THREE.Matrix4(), quat = new THREE.Quaternion(), vPos = new THREE.Vector3(), vScale = new THREE.Vector3(), tint = new THREE.Color();

  // the country around the map: flat ground to the haze
  const grain = grainTexture(), GRAIN = 11;
  const farMat = new THREE.MeshLambertMaterial({ color: C.earth.clone().lerp(C.earth2, 0.5), map: grain }), FAR = 2600, mw = NX * CELL / 2, md = NY * CELL / 2;
  // four slabs around the map, so the pit can go down through the middle
  for (const [x0, x1, z0, z1] of [[-FAR, FAR, -FAR, -md], [-FAR, FAR, md, FAR], [-FAR, -mw, -md, md], [mw, FAR, -md, md]]) {
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0), uvs = geo.attributes.uv;
    for (let n = 0; n < uvs.count; n++) uvs.setXY(n, uvs.getX(n) * (x1 - x0) / GRAIN, uvs.getY(n) * (z1 - z0) / GRAIN);
    const slab = new THREE.Mesh(geo, farMat);
    slab.rotation.x = -Math.PI / 2; slab.position.set((x0 + x1) / 2, -0.01, (z0 + z1) / 2); slab.receiveShadow = true; scene.add(slab);
  }
  // mesas on the horizon: a slope of fallen rock, a cliff in banded strata, and a flat cap
  const strata = ['#8d3f2a', '#a8553a', '#7e3a2b', '#b9673f', '#94482f'].map(h => new THREE.MeshLambertMaterial({ color: h, flatShading: true }));
  const talus = new THREE.MeshLambertMaterial({ color: '#a45c3d', flatShading: true });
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

  // the ground: rebuilt whenever the mine's version changes
  const groundMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, map: grain });
  const ground = new THREE.Mesh(new THREE.BufferGeometry(), groundMat);
  ground.receiveShadow = true; ground.castShadow = true; scene.add(ground);
  let builtVer = -1, builtSurvey = false;
  /** The ramps worth drawing: steps between benches on a haul road, not every step a truck once crossed. */
  const shownRamps = new Set<number>();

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
  const lit = new THREE.MeshLambertMaterial({ color: '#ffffff' }), litFlat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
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
  // dust behind moving trucks: puffs that swell, drift up and thin out
  const DUST = 320, DUST_LIFE = 1.9, DUST_EVERY = 0.2;
  const dust = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshLambertMaterial({ color: '#e0b890', transparent: true, opacity: 0.34, depthWrite: false }), DUST);
  dust.frustumCulled = false; dust.renderOrder = 1; scene.add(dust);
  const puffs: { x: number; y: number; z: number; t: number; big: number }[] = [];
  let puffN = 0, puffSlot = -1, puffT = 0;

  const plant = makePlant(scene);

  // ---- machines, kept by id ----------------------------------------------------------------
  const trucks = new Map<number, THREE.Group>(), shovels = new Map<number, THREE.Group>();
  const cam: Cam = { tx: wx(34), tz: wz(24), yaw: 0.3, pitch: 0.8, dist: 150 };
  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2(), v3 = new THREE.Vector3();

  /** A cell's top colour: what the ground there is, and what is marked on it. */
  function topColor(p: Pit, i: number, survey: boolean, out: THREE.Color): void {
    const x = i % NX, y = (i / NX) | 0, h = p.h[i], kind = blockKind(p, i);
    if (h > 0 || p.fill[i] > 0) out.copy(C.rubble);
    else if (kind === 'ore') out.copy(C.ore).lerp(C.oreHi, smooth(x / 1.7, y / 1.7, 7));
    else if (kind === 'coal') out.copy(C.coal).lerp(C.coalHi, smooth(x / 1.3, y / 1.3, 8));
    else if (h < 0) out.copy(C.rock).lerp(C.rockDeep, Math.min(1, -h / DEPTH));
    else if (x >= PLANT.apron.x && x < PLANT.railX && y >= PLANT.apron.y && y < PLANT.apron.y + PLANT.apron.h) out.copy(C.pad);
    else out.copy(C.earth).lerp(C.earth2, smooth(x / 4.5, y / 4.5, 3));
    if (p.traffic[i] > 0 && !(h === 0 && p.keep[i])) out.lerp(C.road, Math.min(0.6, p.traffic[i] / 14));
    if (survey && kind === 'waste') { // what lies under: iron ore in pink, coal in teal
      const n = oreBelow(p, i), m = oreBelow(p, i, COAL);
      if (n >= 0 && (m < 0 || n <= m)) out.lerp(C.survey, Math.max(0.16, 0.6 - 0.11 * n)); else if (m >= 0) out.lerp(C.surveyCoal, Math.max(0.16, 0.6 - 0.11 * m));
    }
    if (p.plan[i]) out.lerp(C.plan, h === 0 ? 0.32 : kind !== 'waste' ? 0 : 0.1); // the plan shows at the surface; in the pit the rock does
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
          const block = L >= 0 ? -1 : p.ore[i * DEPTH - L - 1];
          if (L >= 0) w.copy(C.rubble); else if (block === ORE) w.copy(C.ore); else if (block === COAL) w.copy(C.coal).multiplyScalar(1.25); else w.copy(C.rock).lerp(C.rockDeep, Math.min(1, (-L - 1) / DEPTH));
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
    shownRamps.clear();
    let busiest = 0;
    const use = (key: number): number => { const lo = Math.floor(key / NC), hi = key % NC; return p.h[hi] - p.h[lo] === 1 ? Math.min(p.traffic[lo], p.traffic[hi]) : 0; };
    for (const key of p.ramps) busiest = Math.max(busiest, use(key));
    for (const key of p.ramps) if (use(key) >= Math.max(3, busiest * 0.14)) shownRamps.add(key);
    for (const key of shownRamps) {
      const lo = Math.floor(key / NC), hi = key % NC;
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
    plantOut(p);
  }

  function rebuildOverlay(p: Pit, f: ViewFrame): void {
    const key = `${f.hover}:${f.box ? `${f.box.x0},${f.box.y0},${f.box.x1},${f.box.y1},${f.box.kind}` : ''}:${p.ver}:${f.areas.home.length},${f.areas.home[0] ?? -1}:${f.areas.aim.length},${f.areas.aim[0] ?? -1}`;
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
    } else if (f.hover >= 0 && !f.areas.aim.length) add(f.hover, col('#ffffff'), 0.08);
    // the area a selected machine is sent to (soft green), and the one a click would send it to (bright)
    for (const i of f.areas.home) if (!f.areas.aim.includes(i)) add(i, col('#3f9e58'), 0.06);
    for (const i of f.areas.aim) add(i, col('#4dff74'), 0.1);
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
      if (p.h[n] - p.h[i] !== 1 || !shownRamps.has(i * NC + n)) continue;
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
    if (sh) want = sh.ang + Math.PI; else if (tr.st === 'atCrusher' || tr.st === 'atMill') want = Math.PI;
    const ang = turn(g, want, 0.22); // the heading eases round a corner
    if (sh) { const k = sh.queue.indexOf(tr.id); g.position.x += -Math.sin(sh.ang) * 1.9 - Math.cos(sh.ang) * k * 3.3; g.position.z += Math.cos(sh.ang) * 1.9 - Math.sin(sh.ang) * k * 3.3; }
    else if (tr.st === 'atCrusher' || tr.st === 'atMill') { const k = Math.max(0, (tr.st === 'atMill' ? p.coalQueue : p.tipQueue).indexOf(tr.id)); g.position.x -= k * 3.4; g.position.z += k ? 1.3 : 0; }
    else if (tr.path.length) { g.position.x += -Math.sin(ang) * 0.7; g.position.z += Math.cos(ang) * 0.7; } // keep right
    g.rotation.y = -ang;
    // on a ramp the truck leans with it: the ground a little ahead against a little behind
    const here = settle(p, g), bx = Math.floor(g.position.x / CELL + NX / 2), by = Math.floor(g.position.z / CELL + NY / 2), cellBase = inGrid(bx, by) ? p.h[cell(bx, by)] * BENCH : 0;
    const ahead = groundAt(p, g.position.x + Math.cos(ang) * 0.8, g.position.z + Math.sin(ang) * 0.8), behind = groundAt(p, g.position.x - Math.cos(ang) * 0.8, g.position.z - Math.sin(ang) * 0.8);
    const body = g.userData.body as THREE.Group, lean = Math.abs(here - cellBase) > 0.03 ? Math.max(-0.6, Math.min(0.6, Math.atan2(ahead - behind, 1.6))) : 0;
    body.rotation.z += (lean - body.rotation.z) * 0.4;
    (g.userData.tray as THREE.Group).rotation.z = tr.tip * 0.9;
    const load = g.userData.load as THREE.Mesh;
    load.visible = tr.load !== null && tr.tip < 0.8;
    if (tr.load) load.material = tr.load === 'ore' ? M.ore : tr.load === 'coal' ? M.coal : M.waste;
    (g.userData.beacon as THREE.Mesh).visible = (p.t * 1.6 + tr.id * 0.37) % 1 < 0.5;
  }

  function syncShovel(p: Pit, sh: Shovel, g: THREE.Group, f: ViewFrame): void {
    place(sh, g.position); g.position.x += Math.sin(sh.ang) * 0.45; g.position.z -= Math.cos(sh.ang) * 0.45; settle(p, g);
    (g.userData.beacon as THREE.Mesh).visible = sh.st === 'loading' && (p.t * 1.6 + sh.id * 0.37) % 1 < 0.5;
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
        const puff = (x: number, y: number, z: number, big: number, n: number): void => { puffs[puffN++ % DUST] = { x: x + (hash(slot, n, 41) - 0.5) * 0.8, y, z: z + (hash(slot, n, 42) - 0.5) * 0.8, t: p.t, big }; };
        for (const tr of p.trucks) {
          const g = trucks.get(tr.id)!, moving = tr.path.length && tr.st !== 'atShovel' && tr.st !== 'atCrusher' && tr.st !== 'atMill';
          if (moving) puff(g.position.x - Math.cos(tr.ang) * 1.3, g.position.y + 0.3, g.position.z - Math.sin(tr.ang) * 1.3, 1, tr.id);
          else if (tr.tip > 0.4 && tr.load) { const a = (g.userData.ang as number | undefined) ?? tr.ang; puff(g.position.x - Math.cos(a) * 2.4, g.position.y + 0.6, g.position.z - Math.sin(a) * 2.4, 1.7, tr.id); } // the load going over the edge
        }
        for (const sh of p.shovels) if (sh.st === 'loading' && sh.tgt >= 0 && (sh.t / f.loadTime * 3) % 1 < 0.4) puff(wx(sh.tgt % NX) + CELL / 2, p.h[sh.tgt] * BENCH + 0.3, wz((sh.tgt / NX) | 0) + CELL / 2, 1.4, 1000 + sh.id); // the bucket biting the face
      }
      for (let n = 0; n < DUST; n++) {
        const pf = puffs[n], u = pf ? (p.t - pf.t) / DUST_LIFE : 1, sc = u >= 1 || u < 0 ? 0 : (0.5 + 2.1 * u) * Math.sqrt(1 - u) * (pf ? pf.big : 1);
        mtx.makeScale(sc, sc * 0.7, sc).setPosition(pf ? pf.x : 0, pf ? pf.y + u * 1.3 : -50, pf ? pf.z : 0);
        dust.setMatrixAt(n, mtx);
      }
      dust.instanceMatrix.needsUpdate = true;
      plant.sync(p, f);
      const chosen = trucks.get(f.select) ?? shovels.get(f.select);
      ring.visible = !!chosen;
      if (chosen) { ring.position.set(chosen.position.x, chosen.position.y + 0.12, chosen.position.z); ring.scale.setScalar((shovels.has(f.select) ? 1.25 : 1) * (1 + 0.06 * Math.sin(f.time * 6))); }
      clouds.forEach((g, k) => { g.position.x = ((g.userData.x as number) + f.time * (2 + k % 3) + 1300) % 2600 - 1300; });
      const cp = Math.cos(cam.pitch);
      camera.position.set(cam.tx + cam.dist * cp * Math.sin(cam.yaw), cam.dist * Math.sin(cam.pitch), cam.tz + cam.dist * cp * Math.cos(cam.yaw));
      camera.lookAt(cam.tx, 0, cam.tz);
      const grid = SHADOW * 2 / 4096 * 8; // the light moves in steps, so shadow edges do not crawl
      sun.target.position.set(Math.round(cam.tx / grid) * grid, 0, Math.round(cam.tz / grid) * grid); sun.position.copy(sun.target.position).add(SUN);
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
    where(id) { const g = trucks.get(id) ?? shovels.get(id); return g ? { x: g.position.x, y: g.position.y, z: g.position.z } : null; },
  };
}
