// The plant in 3D: the ROM crusher, the conveyor to the stockyard, the stockyard, the reclaim
// conveyor, the train load-out and the train; the workshop; and the steel mill with its coal
// bunker, stack and steel bay. Each upgradable stage grows with its level. It draws the mine's
// state and changes none of it. three.js r186.

import * as THREE from 'three';
import type { Pit } from '../pit/sim';
import { NY, PLANT } from '../pit/terrain';
import { M, blob, box, cyl, funnel, gable, group, hash, light } from './kit';
import { MAX_WAGONS, makeTrain } from './models';
import { CELL, wx, wz } from './space';
import type { ViewFrame } from './space';

/** A belt conveyor between two points, on trestles where it is high enough to need them. */
interface Conveyor {
  group: THREE.Group;
  /** Shows a steady stream of lumps while on. */
  stream(t: number, on: boolean): void;
  /** Shows a clump of lumps at each place given, 0 at the tail to 1 at the head. */
  loads(at: number[]): void;
}

function makeConveyor(ax: number, ay: number, az: number, bx: number, by: number, bz: number, lump: THREE.Material = M.ore, slab = false): Conveyor {
  const g = new THREE.Group(), dx = bx - ax, dy = by - ay, dz = bz - az, flat = Math.hypot(dx, dz), len = Math.hypot(flat, dy);
  const span = new THREE.Group(); span.position.set(ax, ay, az); span.rotation.y = -Math.atan2(dz, dx); span.rotation.z = Math.atan2(dy, flat);
  span.add(box(len, 0.1, 0.8, M.belt, len / 2, 0.1, 0), box(len, 0.36, 0.08, M.frame, len / 2, -0.02, 0.48), box(len, 0.36, 0.08, M.frame, len / 2, -0.02, -0.48), box(len, 0.06, 0.9, M.frame, len / 2, -0.22, 0));
  span.add(box(len, 0.05, 0.05, M.paint, len / 2, 0.62, 0.5), box(0.5, 0.5, 1.0, M.steel, 0.1, 0.05, 0), box(0.5, 0.5, 1.0, M.steel, len - 0.1, 0.05, 0)); // a handrail, and the drive at each end
  for (let u = 1.5; u < len; u += 3) span.add(box(0.05, 0.56, 0.05, M.paint, u, 0.34, 0.5));
  const lumps: THREE.Mesh[] = [], n = Math.max(4, Math.floor(len / 0.7));
  for (let k = 0; k < n; k++) {
    const m = slab ? box(1.1, 0.16, 0.6, lump, 0, 0.24, 0) : box(0.36, 0.22, 0.46, lump, 0, 0.26, (hash(k, 51) - 0.5) * 0.14);
    if (!slab) m.rotation.y = hash(k, 52) * 3;
    m.visible = false; span.add(m); lumps.push(m);
  }
  g.add(span);
  const px = -dz / flat * 0.48, pz = dx / flat * 0.48, turn = -Math.atan2(dz, dx);
  for (let u = 2.6; u < flat - 0.4; u += 3.6) {
    const x = ax + dx * u / flat, y = ay + dy * u / flat - 0.22, z = az + dz * u / flat;
    if (y < 0.7) continue;
    g.add(box(0.15, y, 0.15, M.frame, x + px, y / 2, z + pz), box(0.15, y, 0.15, M.frame, x - px, y / 2, z - pz));
    for (let h = 1.2; h < y; h += 1.8) { const tie = box(0.09, 0.09, 0.96, M.frame, x, h, z); tie.rotation.y = turn; g.add(tie); }
  }
  return {
    group: g,
    stream(t, on) {
      const every = slab ? 4 : 1;
      lumps.forEach((m, k) => { m.visible = on && k % every === 0; m.position.x = ((k + (t * 1.6) % every) / n) * len; });
    },
    loads(at) {
      let k = 0;
      for (const u of at) for (let j = 0; j < 4 && k < n; j++) { const v = u - j * 0.028; if (v < 0) break; const m = lumps[k++]; m.visible = true; m.position.x = Math.min(1, v) * len; }
      for (; k < n; k++) lumps[k].visible = false;
    },
  };
}

/** The flood lamps on the masts: lit at night. */
const floods: THREE.PointLight[] = [];
/** A light mast with its lamp. */
const mast = (x: number, z: number, h = 8): THREE.Object3D => {
  const lamp = new THREE.PointLight('#ffe2a8', 0, 60, 1.5); lamp.position.set(x, h - 0.6, z); floods.push(lamp);
  return group(box(0.18, h, 0.18, M.frame, x, h / 2, z), box(1.2, 0.22, 0.5, M.white, x, h + 0.05, z), box(1.0, 0.06, 0.36, M.lamp, x, h - 0.08, z), lamp);
};
/** A light vehicle: a white ute. */
function ute(x: number, z: number, turn: number): THREE.Object3D {
  const g = group(box(1.5, 0.35, 0.7, M.white, 0, 0.42, 0), box(0.6, 0.34, 0.66, M.white, 0.1, 0.75, 0), box(0.62, 0.2, 0.68, M.glass, 0.1, 0.78, 0), box(0.04, 0.5, 0.04, M.beacon, -0.55, 0.85, 0.25));
  for (const [wxp, wzp] of [[0.5, 0.36], [0.5, -0.36], [-0.5, 0.36], [-0.5, -0.36]]) { const w = cyl(0.17, 0.17, 0.12, M.tyre, wxp, 0.17, wzp, 8); w.rotation.x = Math.PI / 2; g.add(w); }
  g.position.set(x, 0, z); g.rotation.y = turn;
  return g;
}

/** The plant: built once, then posed from the mine each frame. */
export function makePlant(scene: THREE.Scene): { sync(p: Pit, f: ViewFrame): void } {
  const plant = new THREE.Group(); scene.add(plant);
  const cx = wx(PLANT.crusher.x) + CELL, lineZ = wz(PLANT.lineY), tipZ = wz(PLANT.tip.y) + CELL / 2;
  const yx0 = wx(PLANT.stockpile.x), yx1 = wx(PLANT.stockpile.x + PLANT.stockpile.w), yz0 = wz(PLANT.stockpile.y), yz1 = wz(PLANT.stockpile.y + PLANT.stockpile.h), sx = (yx0 + yx1) / 2;
  const railWX = wx(PLANT.railX) + CELL / 2;
  /** Parts that appear from a level of a stage up. */
  const from: { part: THREE.Object3D; stage: 'crusher' | 'yard' | 'loadout'; level: number }[] = [];
  const at = (stage: 'crusher' | 'yard' | 'loadout', level: number, ...parts: THREE.Object3D[]): void => { for (const part of parts) { plant.add(part); from.push({ part, stage, level }); } };

  // ---- the ROM crusher: trucks back up to the kerb and tip into the hopper ------------------
  const hopX = cx - 1.2;
  plant.add(box(0.45, 0.9, 3.6, M.concrete, cx - 2.8, 0.45, tipZ), box(3.1, 0.6, 3.4, M.concrete, hopX, 0.3, tipZ), funnel(3.0, 1.3, 1.5, M.steel, hopX, 1.35, tipZ));
  for (const dz of [-1.2, -0.6, 0, 0.6, 1.2]) plant.add(box(2.9, 0.08, 0.1, M.dark, hopX, 2.12, tipZ + dz)); // the grizzly bars
  const hopperOre = blob(1.25, M.ore, hopX, 1.95, tipZ); plant.add(hopperOre);
  const hx = cx + 1.5, hz = lineZ;
  plant.add(box(3.6, 0.5, 5.4, M.concrete, hx, 0.25, hz), box(3.0, 4.6, 4.6, M.clad, hx, 2.8, hz), gable(3.3, 4.9, 0.9, M.roof, hx, 5.1, hz), box(3.04, 0.5, 4.64, M.cladDark, hx, 1.0, hz));
  plant.add(box(0.06, 1.9, 1.3, M.dark, hx - 1.52, 1.45, hz - 1.4), box(0.06, 0.7, 2.6, M.glass, hx - 1.52, 4.1, hz), box(1.5, 1.5, 0.9, M.cladDark, hx - 0.2, 1.2, tipZ + 0.2), box(0.1, 4.2, 0.9, M.frame, hx + 1.56, 2.6, hz + 1.6));
  const feeder = makeConveyor(cx - 1.0, 0.55, tipZ, hx - 0.8, 2.6, tipZ); plant.add(feeder.group);
  // level 2: a second crushing stage beside the first, and a wider pocket
  at('crusher', 2, box(2.8, 6.4, 3.0, M.clad, hx, 3.7, hz - 4.2), gable(3.1, 3.3, 0.8, M.roof, hx, 6.9, hz - 4.2), box(2.84, 0.5, 3.04, M.cladDark, hx, 1.0, hz - 4.2), box(0.9, 0.9, 1.6, M.frame, hx, 5.2, hz - 2.2),
    funnel(2.4, 1.1, 1.3, M.steel, hopX, 1.25, tipZ - 3.0), box(3.1, 0.6, 2.6, M.concrete, hopX, 0.3, tipZ - 3.0), box(0.45, 0.9, 2.8, M.concrete, cx - 2.8, 0.45, tipZ - 3.0));
  // level 3: a surge bin and a dust stack
  at('crusher', 3, cyl(1.5, 1.5, 6.5, M.frame, hx + 0.4, 3.75, hz + 4.3), cyl(0.2, 1.5, 1.0, M.roof, hx + 0.4, 7.5, hz + 4.3), box(3.6, 0.5, 3.4, M.concrete, hx + 0.4, 0.25, hz + 4.3),
    cyl(0.28, 0.34, 9, M.frame, hx - 0.9, 4.5, hz - 6.3, 10), box(0.9, 0.9, 0.9, M.steel, hx - 0.9, 0.6, hz - 6.3));

  // ---- the conveyor to the stockyard, and the gallery over the piles --------------------------
  const topY = 7.4;
  const cv1 = makeConveyor(hx + 1.5, 1.1, lineZ, sx - 0.3, topY, lineZ); plant.add(cv1.group);
  plant.add(box(1.3, 0.3, yz1 - yz0 - 3, M.frame, sx, topY - 0.1, (yz0 + yz1) / 2), box(0.06, 0.5, yz1 - yz0 - 3, M.paint, sx + 0.65, topY + 0.3, (yz0 + yz1) / 2), box(0.06, 0.5, yz1 - yz0 - 3, M.paint, sx - 0.65, topY + 0.3, (yz0 + yz1) / 2));
  for (const z of [yz0 + 1.2, yz1 - 1.2]) for (const s of [-1, 1]) { const leg = box(0.2, topY + 0.6, 0.2, M.frame, sx + s * 2.6, topY / 2 - 0.2, z); leg.rotation.z = s * 0.33; plant.add(leg); }
  plant.add(box(1.5, 1.0, 1.5, M.cladDark, sx, topY + 0.6, lineZ), box(0.3, 0.4, yz1 - yz0, M.concrete, yx0 + 0.15, 0.2, (yz0 + yz1) / 2), box(0.3, 0.4, yz1 - yz0, M.concrete, yx1 - 0.15, 0.2, (yz0 + yz1) / 2));
  // the piles: one for each level of the stockyard
  const PILE_Z = [0, -7.6, 7.6], piles = PILE_Z.map(dz => { const m = new THREE.Mesh(new THREE.ConeGeometry(3.7, 4.6, 20), M.ore); m.castShadow = true; m.receiveShadow = true; m.userData.z = lineZ + dz; plant.add(m); return m; });
  at('yard', 2, box(1.0, 0.8, 1.0, M.cladDark, sx, topY + 0.5, lineZ + PILE_Z[1]), box(0.36, 1.0, 0.36, M.steel, sx, topY - 0.7, lineZ + PILE_Z[1]));
  at('yard', 3, box(1.0, 0.8, 1.0, M.cladDark, sx, topY + 0.5, lineZ + PILE_Z[2]), box(0.36, 1.0, 0.36, M.steel, sx, topY - 0.7, lineZ + PILE_Z[2]));

  // ---- the reclaim conveyor and the load-out over the track ---------------------------------
  plant.add(box(1.8, 0.8, 1.4, M.concrete, yx1 + 0.9, 0.4, lineZ));
  const cv2 = makeConveyor(yx1 + 0.9, 0.85, lineZ, railWX - 0.2, 7.2, lineZ); plant.add(cv2.group);
  const bin = (z: number): THREE.Object3D[] => [box(2.7, 1.9, 2.9, M.clad, railWX, 6.3, z), box(2.74, 0.4, 2.94, M.cladDark, railWX, 5.5, z), gable(3.0, 3.2, 0.6, M.roof, railWX, 7.25, z), funnel(2.6, 0.8, 1.1, M.steel, railWX, 4.8, z), box(0.5, 0.7, 0.5, M.steel, railWX, 3.95, z),
    ...[[-1.25, -1.3], [1.25, -1.3], [-1.25, 1.3], [1.25, 1.3]].map(([dx, dz]) => box(0.2, 5.4, 0.2, M.frame, railWX + dx, 2.7, z + dz)), box(2.7, 0.12, 0.12, M.frame, railWX, 3.1, z - 1.3), box(2.7, 0.12, 0.12, M.frame, railWX, 3.1, z + 1.3)];
  plant.add(...bin(lineZ));
  at('loadout', 2, ...bin(lineZ + 3.2));
  at('loadout', 3, ...bin(lineZ - 3.2));

  // ---- the rail line ------------------------------------------------------------------------
  const railLen = NY * CELL + 320;
  plant.add(box(2.8, 0.2, railLen, M.ballast, railWX, 0.1, 0), box(0.12, 0.14, railLen, M.rail, railWX - 0.6, 0.3, 0), box(0.12, 0.14, railLen, M.rail, railWX + 0.6, 0.3, 0));
  const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(2.0, 0.1, 0.24), M.sleeper, Math.floor(railLen / 0.9));
  const mtx = new THREE.Matrix4();
  for (let k = 0; k < sleepers.count; k++) { mtx.makeTranslation(railWX, 0.22, -railLen / 2 + k * 0.9); sleepers.setMatrixAt(k, mtx); }
  sleepers.receiveShadow = true; plant.add(sleepers);
  const signal = blob(0.16, M.red, railWX + 1.9, 3.3, lineZ + 14);
  plant.add(box(0.14, 3.4, 0.14, M.dark, railWX + 1.9, 1.7, lineZ + 14), box(0.4, 0.8, 0.3, M.dark, railWX + 1.9, 3.3, lineZ + 14.05), signal);
  const train = makeTrain(); scene.add(train);

  // ---- the workshop, the yard, the site office ----------------------------------------------
  const w = PLANT.workshop, wcx = wx(w.x + w.w / 2), wcz = wz(w.y + w.h / 2), ww = w.w * CELL - 1, wd = w.h * CELL - 1.4;
  plant.add(box(ww, 4.2, wd, M.clad, wcx, 2.1, wcz), gable(wd + 0.4, ww + 0.4, 1.3, M.roof, wcx, 4.2, wcz, true), box(ww + 0.04, 0.6, wd + 0.04, M.cladDark, wcx, 0.3, wcz));
  for (const dz of [-2.2, 0.6]) plant.add(box(0.1, 3.3, 2.4, M.dark, wcx - ww / 2 - 0.02, 1.65, wcz + dz));
  const tank = cyl(0.9, 0.9, 3.4, M.white, wcx - 1, 1.2, wcz + wd / 2 + 2); tank.rotation.z = Math.PI / 2;
  plant.add(tank, box(0.2, 0.6, 1.4, M.steel, wcx - 2.2, 0.3, wcz + wd / 2 + 2), box(0.2, 0.6, 1.4, M.steel, wcx + 0.2, 0.3, wcz + wd / 2 + 2), box(0.5, 1.2, 0.4, M.paint, wcx + 1.6, 0.6, wcz + wd / 2 + 2));
  plant.add(cyl(1.3, 1.3, 2.4, M.frame, wcx + ww / 2 + 2.5, 4.2, wcz - 1), cyl(0.1, 1.3, 0.5, M.roof, wcx + ww / 2 + 2.5, 5.65, wcz - 1));
  for (const [dx, dz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) plant.add(box(0.14, 3, 0.14, M.frame, wcx + ww / 2 + 2.5 + dx, 1.5, wcz - 1 + dz));
  const ox = wx(PLANT.apron.x + 2.5), oz = wz(PLANT.apron.y + PLANT.apron.h - 2.5); // the site office: two cabins and the cars outside
  plant.add(box(4.2, 1.5, 1.7, M.white, ox, 0.95, oz), box(4.2, 1.5, 1.7, M.white, ox, 0.95, oz + 2.3), box(4.3, 0.1, 1.8, M.frame, ox, 1.75, oz), box(4.3, 0.1, 1.8, M.frame, ox, 1.75, oz + 2.3), box(0.6, 0.5, 0.05, M.glass, ox - 1, 1.1, oz - 0.86), box(0.6, 0.5, 0.05, M.glass, ox + 0.8, 1.1, oz - 0.86));
  plant.add(ute(ox + 4, oz - 0.4, 0.2), ute(ox + 4.2, oz + 1.6, 0.05), ute(wcx - ww / 2 - 2.6, wcz + 3.4, 1.4), ute(cx - 1, lineZ - 9, -0.4));
  plant.add(mast(cx - 5.5, tipZ - 5.5), mast(sx + 6.5, lineZ + 12.5), mast(wcx - ww / 2 - 4, wcz + wd / 2 + 1), mast(sx - 7, lineZ - 11));

  // ---- the steel mill: a pegged-out site until it is built ----------------------------------
  const mr = PLANT.mill, mx0 = wx(mr.x), mx1 = wx(mr.x + mr.w), mz0 = wz(mr.y), mz1 = wz(mr.y + mr.h), mcx = (mx0 + mx1) / 2, mcz = (mz0 + mz1) / 2;
  const site = group(box(mx1 - mx0, 0.08, 0.3, M.paint, mcx, 0.05, mz0 + 0.15), box(mx1 - mx0, 0.08, 0.3, M.paint, mcx, 0.05, mz1 - 0.15), box(0.3, 0.08, mz1 - mz0, M.paint, mx0 + 0.15, 0.05, mcz), box(0.3, 0.08, mz1 - mz0, M.paint, mx1 - 0.15, 0.05, mcz),
    box(0.14, 2.2, 0.14, M.frame, mcx - 1.6, 1.1, mz1 - 1), box(0.14, 2.2, 0.14, M.frame, mcx + 1.6, 1.1, mz1 - 1), box(4.2, 1.3, 0.12, M.white, mcx, 2.2, mz1 - 1), box(3.6, 0.3, 0.14, M.paint, mcx, 2.45, mz1 - 0.99));
  for (const [x, z] of [[mx0 + 0.3, mz0 + 0.3], [mx1 - 0.3, mz0 + 0.3], [mx0 + 0.3, mz1 - 0.3], [mx1 - 0.3, mz1 - 0.3]]) site.add(box(0.12, 1.0, 0.12, M.red, x, 0.5, z));
  plant.add(site);
  const mill = new THREE.Group(); plant.add(mill);
  mill.add(box(mx1 - mx0, 0.3, mz1 - mz0, M.concrete, mcx, 0.15, mcz));
  // the melt shop: a tall shed with a raised ridge, and a strip of glowing windows
  const shopX = mx0 + 12.2, shopZ = mcz + 0.4, shopW = 10, shopD = 11;
  mill.add(box(shopW, 7.2, shopD, M.clad, shopX, 3.9, shopZ), gable(shopD + 0.4, shopW + 0.4, 1.6, M.roof, shopX, 7.5, shopZ, true), box(shopW - 2, 0.8, 2.0, M.cladDark, shopX, 9.0, shopZ), box(shopW - 1.6, 0.14, 2.4, M.roof, shopX, 9.45, shopZ), box(shopW + 0.04, 1.0, shopD + 0.04, M.cladDark, shopX, 0.8, shopZ));
  const hot = [box(shopW - 2.4, 0.7, 0.08, M.hot, shopX, 5.2, shopZ + shopD / 2 + 0.03), box(0.08, 0.7, shopD - 3, M.hot, shopX + shopW / 2 + 0.03, 5.2, shopZ), box(2.6, 2.6, 0.08, M.hot, shopX - 1.5, 1.9, shopZ + shopD / 2 + 0.04)];
  for (const h of hot) { h.castShadow = false; mill.add(h); }
  // the blast furnace with its stoves, and the stack
  const bfX = mx0 + 4.3, bfZ = mz0 + 4.2;
  mill.add(cyl(1.5, 1.9, 7.5, M.rust, bfX, 4.05, bfZ, 16), cyl(0.7, 1.5, 1.6, M.rust, bfX, 8.6, bfZ, 16), cyl(1.95, 1.95, 0.3, M.dark, bfX, 3.2, bfZ, 16), cyl(1.6, 1.6, 0.25, M.dark, bfX, 6.4, bfZ, 16), box(4.6, 0.3, 4.6, M.frame, bfX, 0.45, bfZ));
  for (const dx of [-1.6, 1.6]) { const pipe = cyl(0.22, 0.22, 4.2, M.frame, bfX + dx * 0.9, 9.6, bfZ, 8); pipe.rotation.z = dx > 0 ? -0.6 : 0.6; mill.add(pipe); }
  for (let k = 0; k < 3; k++) mill.add(cyl(0.8, 0.8, 5.6, M.frame, bfX - 1.9 + k * 1.9, 3.1, bfZ - 3.0, 12), blob(0.8, M.frame, bfX - 1.9 + k * 1.9, 5.9, bfZ - 3.0, 1, 0.7, 1));
  const stackX = mx0 + 8.0, stackZ = mz0 + 1.6, stackH = 15;
  mill.add(cyl(0.42, 0.62, stackH, M.brick, stackX, stackH / 2, stackZ, 12), cyl(0.45, 0.47, 0.9, M.white, stackX, stackH - 1.6, stackZ, 12), cyl(0.5, 0.52, 0.9, M.white, stackX, stackH - 4.2, stackZ, 12), blob(0.14, M.red, stackX, stackH + 0.2, stackZ));
  // the coal bunker on the west side: trucks back up to its kerb
  const ctZ = wz(PLANT.coalTip.y) + CELL / 2, cbX = mx0 + 1.4;
  mill.add(box(0.45, 0.9, 3.6, M.concrete, mx0 - 0.2, 0.45, ctZ), box(3.0, 0.6, 3.4, M.concrete, cbX, 0.3, ctZ), funnel(2.9, 1.2, 1.5, M.steel, cbX, 1.35, ctZ));
  const bunkerCoal = blob(1.2, M.coal, cbX, 1.95, ctZ); mill.add(bunkerCoal);
  const coalBelt = makeConveyor(cbX + 0.6, 0.6, ctZ, bfX, 8.4, bfZ + 0.4, M.coal); mill.add(coalBelt.group);
  // the ore feed from the stockyard, and the roller table out to the steel bay by the track
  const feed = makeConveyor(sx, 0.8, yz0 - 0.4, sx, 4.4, shopZ + shopD / 2 - 0.2); mill.add(feed.group);
  const bayX = railWX - 3.6, bayZ = wz(PLANT.steelY) + CELL / 2;
  const rollers = makeConveyor(shopX + shopW / 2 - 0.5, 0.7, shopZ + shopD / 2 - 1.5, bayX - 1.5, 0.7, bayZ, M.hot, true); mill.add(rollers.group);
  mill.add(box(4.4, 0.24, 6.4, M.concrete, bayX, 0.12, bayZ));
  const slabs: THREE.Mesh[] = [];
  for (let k = 0; k < 30; k++) { const s = box(1.5, 0.2, 2.6, M.slab, bayX - 1 + Math.floor(k / 10) * 1.0 + (k % 2) * 0.1, 0.34 + (k % 10) * 0.21, bayZ + (Math.floor(k / 10) - 1) * 0.2); s.rotation.y = Math.floor(k / 10) * 0.04; mill.add(s); slabs.push(s); }
  // the gantry crane that lifts slabs onto the flat cars
  mill.add(box(0.26, 6, 0.26, M.paint, bayX - 2.0, 3, bayZ - 2.6), box(0.26, 6, 0.26, M.paint, bayX - 2.0, 3, bayZ + 2.6), box(0.26, 6, 0.26, M.paint, railWX + 1.8, 3, bayZ - 2.6), box(0.26, 6, 0.26, M.paint, railWX + 1.8, 3, bayZ + 2.6),
    box(railWX + 1.8 - bayX + 2.4, 0.4, 0.4, M.paint, (railWX + 1.8 + bayX - 2.0) / 2, 6.1, bayZ - 2.6), box(railWX + 1.8 - bayX + 2.4, 0.4, 0.4, M.paint, (railWX + 1.8 + bayX - 2.0) / 2, 6.1, bayZ + 2.6));
  const hoist = group(box(0.6, 0.5, 5.6, M.steel, 0, 6.2, 0), box(0.06, 2.6, 0.06, M.dark, 0, 4.7, 0), box(1.4, 0.16, 0.5, M.steel, 0, 3.4, 0)); hoist.position.set(bayX, 0, bayZ); mill.add(hoist);
  const fire = new THREE.PointLight('#ff8a2a', 0, 34, 1.8); fire.position.set(shopX - 1.5, 2.4, shopZ + shopD / 2 + 5); mill.add(fire);
  // smoke from the stack
  const SMOKE = 26, smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 1, color: '#f1ece4', transparent: true, opacity: 0.62, depthWrite: false }), SMOKE);
  smoke.frustumCulled = false; smoke.renderOrder = 1; scene.add(smoke);

  return {
    sync(p, f) {
      for (const o of from) o.part.visible = p.lvl[o.stage] >= o.level;
      // the crusher and the conveyor: one clump on the belt for each load on its way
      const crushing = p.hopper > 0 && p.stock + p.belt.length < f.yardSize;
      hopperOre.visible = p.hopper > 0; hopperOre.scale.set(1, 0.2 + 0.4 * Math.min(1, p.hopper / f.hopperSize), 1);
      feeder.stream(p.t, crushing);
      cv1.loads(p.belt.map(age => age / f.conveyorTime));
      // the stockyard fills its piles in turn
      const each = f.yardSize / p.lvl.yard;
      piles.forEach((m, k) => {
        const share = Math.max(0, Math.min(1, (p.stock - k * each) / each)), s = Math.max(0.1, share ** 0.4);
        m.visible = k < p.lvl.yard && share > 0; m.scale.setScalar(s); m.position.set(sx, 2.3 * s, m.userData.z as number);
      });
      // the train pulls in from the north, loads under the bin, and leaves to the south
      const tn = p.train, far = 190, ease = (u: number): number => u * u * (3 - 2 * u), wagons = Math.min(MAX_WAGONS, Math.max(3, Math.round(f.trainSize / 3.4)));
      (train.userData.set as (n: number, steel: boolean) => void)(wagons, p.mill);
      train.visible = tn.st !== 'away';
      const off = tn.st === 'in' ? -far * (1 - ease(Math.min(1, tn.t / f.trainTravel))) : tn.st === 'out' ? far * ease(Math.min(1, tn.t / f.trainTravel)) ** 1.3 : 0;
      train.position.set(railWX, 0.3, lineZ + off);
      const ore = tn.load - tn.steel, full = ore / f.trainSize * wagons;
      (train.userData.wagons as THREE.Group[]).forEach((c, k) => { const heap = c.userData.load as THREE.Mesh, share = Math.max(0, Math.min(1, full - k)); heap.visible = share > 0.02; heap.scale.set(0.78, 0.42 * share, 1.5); });
      (train.userData.flats as THREE.Group[]).forEach((c, k) => { (c.userData.load as THREE.Group).children.forEach((s, j) => { s.visible = tn.steel > k * 4 + j; }); });
      const loading = tn.st === 'loading' && tn.load < f.trainSize;
      cv2.stream(p.t, loading && p.stock > 0);
      signal.material = tn.st === 'away' ? M.red : M.lamp;
      // the steel mill
      site.visible = !p.mill; mill.visible = p.mill;
      const lit = p.millOn ? 0.75 + 0.25 * Math.sin(p.t * 9) * Math.sin(p.t * 2.3) : 0.16;
      (M.hot as THREE.MeshBasicMaterial).color.setRGB(1.0 * lit + 0.1, 0.5 * lit * lit + 0.04, 0.12 * lit * lit).multiplyScalar(1 + (0.5 + 1.7 * light.dark) * lit);
      fire.intensity = p.mill && p.millOn ? (70 + 90 * light.dark) * lit : 0;
      for (const lamp of floods) lamp.intensity = 130 * light.dark;
      bunkerCoal.visible = p.coal > 0; bunkerCoal.scale.set(1, 0.2 + 0.4 * Math.min(1, p.coal / f.coalBunker), 1);
      coalBelt.stream(p.t, p.millOn); feed.stream(p.t, p.mill && p.millOn); rollers.stream(p.t * 0.5, p.millOn);
      slabs.forEach((s, k) => { s.visible = k < Math.ceil(p.steel / f.steelYard * slabs.length); });
      hoist.position.x = bayX + (loading && p.steel > 0 ? (0.5 + 0.5 * Math.sin(p.t * 1.5)) * (railWX - bayX) : 0);
      for (let k = 0; k < SMOKE; k++) {
        const u = p.mill ? ((p.t * (p.millOn ? 0.16 : 0.07) + k / SMOKE) % 1) : 1, s = p.mill ? (0.5 + 3.2 * u) * Math.sqrt(1 - u) * (p.millOn ? 1 : 0.5) : 0;
        mtx.makeScale(s, s * 0.8, s).setPosition(stackX + u * 9 + Math.sin(k * 2.4 + u * 5) * 0.6 * u, stackH + 0.5 + u * 11, stackZ + u * 3 + Math.cos(k * 1.7) * 0.5 * u);
        smoke.setMatrixAt(k, mtx);
      }
      smoke.instanceMatrix.needsUpdate = true;
    },
  };
}
