// The machines: a haul truck, a mining shovel, a drill rig, the train, and the service fleet
// (water cart, grader, light vehicle) with the people who work round them. All are built in
// code from the kit's solid shapes; the parts that never move against each other are welded
// into a few meshes, and the parts that do move are posed through each model's userData.
// Each faces +x (the train: +z). three.js r186.

import * as THREE from 'three';
import { M, blob, box, cyl, drum, group, once, ram, weld } from './kit';

/** How thick a handrail's tube is. */
const TUBE = 0.028;
/** Puts a part at a place and hands it back. */
const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T => { o.position.set(x, y, z); return o; };
/** A point turned through an angle about the origin. */
const turned = (x: number, y: number, a: number): [number, number] => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

/** A handrail between two points at the same height: a top rail, a knee rail and posts. */
function rail(x0: number, z0: number, x1: number, z1: number, y: number, h = 0.3, mat: THREE.Material = M.white): THREE.Object3D[] {
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), len = Math.hypot(x1 - x0, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, n = Math.max(1, Math.round(len / 0.5));
  const out: THREE.Object3D[] = [box(alongX ? len : TUBE, TUBE, alongX ? TUBE : len, mat, mx, y + h, mz), box(alongX ? len : TUBE, TUBE, alongX ? TUBE : len, mat, mx, y + h * 0.5, mz)];
  for (let k = 0; k <= n; k++) out.push(box(TUBE, h, TUBE, mat, x0 + (x1 - x0) * k / n, y + h / 2, z0 + (z1 - z0) * k / n));
  return out;
}

/** An upright ladder: two stringers and its rungs. acrossX turns it to face along z. */
function ladder(x: number, z: number, y0: number, y1: number, acrossX = false, mat: THREE.Material = M.frame): THREE.Object3D[] {
  const h = y1 - y0, w = 0.2, out: THREE.Object3D[] = [];
  for (const s of [-w / 2, w / 2]) out.push(box(TUBE, h, TUBE, mat, x + (acrossX ? s : 0), y0 + h / 2, z + (acrossX ? 0 : s)));
  for (let y = y0 + 0.08; y < y1; y += 0.12) out.push(box(acrossX ? w : TUBE, TUBE, acrossX ? TUBE : w, mat, x, y, z));
  return out;
}

/** A wheel on its axle (along z), centred on the origin: tyre, tread lugs, rim, hub and wheel nuts. */
function wheel(r: number, w: number, z = 0, lugs = 16): THREE.Object3D[] {
  const out: THREE.Object3D[] = [drum(r, w, M.tyre, 0, 0, z, 22), drum(r * 0.56, w + 0.02, M.hub, 0, 0, z, 16), drum(r * 0.4, w + 0.04, M.steel, 0, 0, z, 12), drum(r * 0.17, w + 0.1, M.hub, 0, 0, z, 8)];
  for (let k = 0; k < lugs; k++) {
    const a = k / lugs * Math.PI * 2, lug = box(r * 0.2, r * 0.12, w * 0.5, M.tyre, Math.cos(a) * r, Math.sin(a) * r, z + (k % 2 ? w * 0.25 : -w * 0.25));
    lug.rotation.z = a + Math.PI / 2; out.push(lug);
  }
  if (lugs) for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; for (const s of [-1, 1]) out.push(drum(r * 0.045, 0.03, M.frame, Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3, z + s * (w / 2 + 0.03), 6)); }
  return out;
}

/** A crawler track lying along x, its bottom on the ground: the frame, the wheels at each end, the rollers, and a belt of pads all the way round. */
function track(half: number, r: number, w: number, z: number): THREE.Object3D[] {
  const out: THREE.Object3D[] = [drum(r - 0.05, w - 0.06, M.steel, half, r, z, 12), drum(r - 0.05, w - 0.06, M.steel, -half, r, z, 12), box(half * 2, r * 0.9, w - 0.12, M.steel, 0, r, z), box(half * 1.6, r * 0.5, w + 0.02, M.yellowDark, 0, r, z)];
  for (const x of [half, -half]) out.push(drum(r * 0.45, w + 0.02, M.frame, x, r, z, 10));
  const around = Math.PI * r, total = 4 * half + 2 * around, n = Math.round(total / 0.17);
  for (let k = 0; k < n; k++) {
    const s = k / n * total;
    let x = 0, y = 0, a = 0;
    if (s < 2 * half) { x = -half + s; }
    else if (s < 2 * half + around) { a = (s - 2 * half) / r; x = half + Math.sin(a) * r; y = r - Math.cos(a) * r; }
    else if (s < 4 * half + around) { a = Math.PI; x = half - (s - 2 * half - around); y = 2 * r; }
    else { a = Math.PI + (s - 4 * half - around) / r; x = -half + Math.sin(a) * r; y = r - Math.cos(a) * r; }
    const pad = box(0.13, 0.05, w, M.dark, x, y, z); pad.rotation.z = a; out.push(pad);
  }
  for (let x = -half + 0.2; x < half; x += 0.36) out.push(drum(0.09, w - 0.08, M.frame, x, 0.13, z, 8));
  return out;
}

/** A row of yellow and black hazard blocks along z, on a face at x. */
function hazard(x: number, y: number, z0: number, z1: number, h = 0.12): THREE.Object3D[] {
  const n = Math.max(2, Math.round(Math.abs(z1 - z0) / 0.22)), w = (z1 - z0) / n, out: THREE.Object3D[] = [];
  for (let k = 0; k < n; k++) out.push(box(0.02, h, Math.abs(w), k % 2 ? M.dark : M.paint, x, y, z0 + w * (k + 0.5)));
  return out;
}

let heapGeo: THREE.BufferGeometry | null = null;
/** A heap of broken rock: three lumps run together. Its material says what the rock is. */
function heap(mat: THREE.Material, x: number, y: number, z: number, size = 1): THREE.Mesh {
  heapGeo ??= (weld(blob(0.8, mat, 0, 0, 0, 1.15, 0.55, 0.9), blob(0.5, mat, 0.5, 0.1, 0.22, 1, 0.62, 1), blob(0.5, mat, -0.55, 0.06, -0.2, 1, 0.6, 1), blob(0.4, mat, 0.05, 0.2, -0.3, 1, 0.6, 1)).children[0] as THREE.Mesh).geometry;
  const m = new THREE.Mesh(heapGeo, mat); m.position.set(x, y, z); m.scale.setScalar(size); m.castShadow = true; m.receiveShadow = true;
  return m;
}

// ---- the haul truck ---------------------------------------------------------------------------

/** How big a haul truck's tyres are, and where its tray hinges. */
const TYRE = 0.52, HINGE = { x: -1.2, y: 1.0 };
/** Where the top of a haul truck's exhaust stack is, in the truck's own space. */
export const TRUCK_STACK = { x: 0.95, y: 2.45, z: 0.9 };

const frontWheel = once(() => weld(...wheel(TYRE, 0.38)));
const rearWheel = once(() => weld(...wheel(TYRE, 0.3, -0.16), ...wheel(TYRE, 0.3, 0.16)));

/** Everything on a haul truck's chassis that does not move: frame, axles, engine, deck, cab. */
function chassis(): THREE.Object3D[] {
  const out: THREE.Object3D[] = [
    // the frame, its axles and suspension
    box(2.95, 0.2, 0.12, M.steel, -0.05, 0.74, 0.27), box(2.95, 0.2, 0.12, M.steel, -0.05, 0.74, -0.27), box(0.12, 0.2, 0.7, M.steel, -1.47, 0.74, 0), box(0.12, 0.26, 0.7, M.steel, HINGE.x, 0.9, 0),
    box(0.42, 0.36, 0.5, M.steel, -0.75, 0.52, 0), drum(0.1, 1.3, M.steel, -0.75, 0.52, 0, 8), drum(0.07, 1.3, M.steel, 0.85, 0.52, 0, 8), drum(0.07, 0.75, M.frame, HINGE.x, HINGE.y, 0, 8),
    // the engine, the radiator grille and the bumper
    box(0.78, 0.6, 1.12, M.yellow, 1.1, 1.14, 0), box(0.05, 0.56, 0.98, M.dark, 1.5, 1.14, 0), box(0.2, 0.22, 1.72, M.steel, 1.5, 0.66, 0),
    box(0.21, 0.1, 0.2, M.paint, 1.5, 0.66, 0.72), box(0.21, 0.1, 0.2, M.paint, 1.5, 0.66, -0.72),
    // the deck over the front wheels, and what stands on it
    box(1.1, 0.06, 1.74, M.yellowDark, 1.02, 1.47, 0), box(0.4, 0.3, 0.5, M.yellow, 1.27, 1.65, 0.4), cyl(0.1, 0.1, 0.26, M.frame, 0.75, 1.63, 0.5, 10), cyl(0.1, 0.1, 0.26, M.frame, 0.75, 1.63, 0.24, 10),
    cyl(0.045, 0.045, 0.95, M.dark, TRUCK_STACK.x, 1.95, TRUCK_STACK.z, 8), cyl(0.06, 0.06, 0.3, M.chrome, TRUCK_STACK.x, 1.8, TRUCK_STACK.z, 8),
    // the cab: a low body, glass all round between four posts, a white roof
    box(0.56, 0.22, 0.64, M.yellow, 0.95, 1.61, -0.48), box(0.52, 0.3, 0.6, M.glass, 0.95, 1.87, -0.48), box(0.62, 0.05, 0.7, M.white, 0.95, 2.045, -0.48),
    box(0.03, 0.03, 0.14, M.dark, 1.22, 1.9, -0.86), box(0.02, 0.16, 0.09, M.chrome, 1.22, 1.9, -0.95), box(0.03, 0.5, 0.03, M.dark, 1.52, 1.72, 0.9), box(0.02, 0.16, 0.09, M.chrome, 1.52, 1.92, 0.97),
    // tanks between the wheels, mud flaps, tail lights
    drum(0.2, 0.5, M.tank, 0.05, 0.72, 0.6, 12, true), drum(0.21, 0.04, M.dark, -0.08, 0.72, 0.6, 12, true), drum(0.21, 0.04, M.dark, 0.18, 0.72, 0.6, 12, true), box(0.5, 0.4, 0.26, M.yellow, 0.05, 0.75, -0.62),
    box(0.03, 0.42, 0.6, M.dark, -1.36, 0.5, 0.6), box(0.03, 0.42, 0.6, M.dark, -1.36, 0.5, -0.6), box(0.04, 0.07, 0.12, M.red, -1.54, 0.78, 0.24), box(0.04, 0.07, 0.12, M.red, -1.54, 0.78, -0.24),
  ];
  for (let k = 0; k < 6; k++) out.push(box(0.03, 0.025, 0.98, M.frame, 1.53, 0.9 + k * 0.095, 0));
  for (const z of [0.5, -0.5]) out.push(cyl(0.06, 0.06, 0.5, M.chrome, 0.85, 0.85, z, 8), cyl(0.085, 0.085, 0.3, M.yellow, 0.85, 1.0, z, 8), box(0.07, 0.6, 0.06, M.yellow, 1.5, 1.14, z * 1.06));
  for (const z of [0.72, -0.72]) out.push(box(1.05, 0.05, 0.42, M.yellow, 0.88, 1.12, z), box(0.08, 0.16, 0.3, M.dark, 1.52, 0.95, z * 0.94), box(0.03, 0.1, 0.1, M.lamp, 1.57, 0.95, z * 0.86), box(0.03, 0.1, 0.1, M.lamp, 1.57, 0.95, z * 1.03));
  for (const [x, z] of [[1.21, -0.18], [1.21, -0.78], [0.69, -0.18], [0.69, -0.78]]) out.push(box(0.04, 0.3, 0.04, M.yellow, x, 1.87, z));
  out.push(...rail(0.5, 0.85, 1.55, 0.85, 1.5), ...rail(0.5, -0.85, 1.55, -0.85, 1.5), ...rail(1.55, -0.85, 1.55, 0.05, 1.5));
  // the stair that climbs across the grille from the bumper to the deck
  const rise = 0.87, run = 0.8, len = Math.hypot(rise, run), lean = -Math.atan2(run, rise);
  for (const [x, y] of [[1.63, 1.035], [1.75, 1.035], [1.75, 1.36]]) { const s = box(TUBE, len, TUBE, M.white, x, y, 0.35); s.rotation.x = lean; out.push(s); }
  for (let k = 0; k < 6; k++) out.push(box(0.14, 0.02, 0.1, M.frame, 1.69, 0.6 + rise * (k + 0.5) / 6, 0.75 - run * (k + 0.5) / 6));
  return out;
}
const truckBody = once(() => weld(...chassis()));

/** A haul truck's tray, its hinge at the origin: floor, a kicked-up tail, ribbed sides, and the canopy over the cab. */
const truckTray = once(() => {
  const tail = box(0.55, 0.1, 1.6, M.yellow, -0.28, 0.23, 0), front = box(0.1, 1.0, 1.6, M.yellow, 1.97, 0.72, 0);
  tail.rotation.z = -0.3; front.rotation.z = -0.2;
  const out: THREE.Object3D[] = [box(1.98, 0.1, 1.6, M.yellow, 0.97, 0.16, 0), box(1.9, 0.02, 1.5, M.steel, 0.97, 0.22, 0), tail, front,
    box(1.0, 0.07, 1.66, M.yellow, 2.5, 1.2, 0), box(0.06, 0.14, 1.66, M.yellowDark, 3.0, 1.16, 0)];
  for (const z of [0.78, -0.78]) {
    out.push(box(2.3, 0.62, 0.08, M.yellow, 0.85, 0.52, z), box(2.4, 0.08, 0.14, M.yellowDark, 0.85, 0.85, z * 1.02), box(1.0, 0.24, 0.06, M.yellow, 2.5, 1.08, z * 1.06));
    for (const x of [-0.1, 0.4, 0.9, 1.4, 1.9]) out.push(box(0.07, 0.6, 0.06, M.yellowDark, x, 0.5, z * 1.08));
  }
  for (const x of [0.3, 0.8, 1.3, 1.8]) out.push(box(0.08, 0.1, 1.5, M.yellowDark, x, 0.07, 0));
  for (const z of [-0.5, 0, 0.5]) out.push(box(0.9, 0.05, 0.06, M.yellowDark, 2.5, 1.14, z));
  return weld(...out);
});

/** What the view poses on a haul truck. */
export interface TruckParts {
  /** Leans on a ramp. */
  body: THREE.Group;
  /** The heap in the tray: its material says what the truck carries. */
  load: THREE.Mesh;
  beacon: THREE.Mesh;
  /** Raises the tray (0 down, 1 fully tipped) on its hoist rams. */
  tip(t: number): void;
  /** Turns the wheels for a distance driven. */
  roll(d: number): void;
}

/**
 * A haul truck: six big tyres, the engine and deck out front with the cab to one side, a
 * stair across the grille, and a tray whose canopy reaches over the cab. Its userData is a
 * TruckParts.
 */
export function makeTruck(): THREE.Group {
  const g = new THREE.Group(), body = group(truckBody());
  g.add(body);
  const wheels = [put(frontWheel(), 0.85, TYRE, 0.72), put(frontWheel(), 0.85, TYRE, -0.72), put(rearWheel(), -0.75, TYRE, 0.6), put(rearWheel(), -0.75, TYRE, -0.6)];
  const tray = put(group(truckTray()), HINGE.x, HINGE.y, 0), load = heap(M.waste, 0.95, 0.72, 0), beacon = blob(0.07, M.beacon, 1.55, 1.9, -0.85);
  tray.add(load); body.add(...wheels, tray, beacon, box(TUBE, 0.12, TUBE, M.dark, 1.55, 1.84, -0.85));
  const hoist = [ram(body, 0.14, 0.45, 0.06), ram(body, -0.14, 0.45, 0.06)];
  const parts: TruckParts = {
    body, load, beacon,
    tip(t) {
      tray.rotation.z = t * 0.9;
      const [bx, by] = turned(0.85, 0.1, tray.rotation.z);
      for (const h of hoist) h.set(-0.25, 0.7, HINGE.x + bx, HINGE.y + by);
    },
    roll(d) { for (const w of wheels) w.rotation.z -= d / TYRE; },
  };
  parts.tip(0);
  Object.assign(g.userData, parts);
  return g;
}

/**
 * A water cart: a haul truck's chassis carrying a tank, with a spray bar across the back.
 * It wets the haul roads to keep the dust down. userData: beacon, roll(d).
 */
export function makeWaterCart(): THREE.Group {
  const g = group(truckBody());
  const wheels = [put(frontWheel(), 0.85, TYRE, 0.72), put(frontWheel(), 0.85, TYRE, -0.72), put(rearWheel(), -0.75, TYRE, 0.6), put(rearWheel(), -0.75, TYRE, -0.6)];
  const top = drum(0.78, 2.2, M.tank, -0.4, 1.78, 0, 18, true); top.scale.x = 0.42;
  const tank: THREE.Object3D[] = [box(2.2, 0.8, 1.56, M.tank, -0.4, 1.38, 0), top, box(2.24, 0.12, 1.58, M.roof, -0.4, 1.3, 0), cyl(0.16, 0.16, 0.1, M.dark, -0.4, 2.12, 0, 10),
    box(0.06, 0.06, 1.7, M.dark, -1.56, 0.62, 0), box(0.05, 0.5, 0.05, M.dark, -1.53, 0.85, 0), ...ladder(-1.52, 0.5, 0.95, 2.05)];
  for (const x of [-1.2, -0.4, 0.4]) tank.push(box(0.05, 0.84, 1.6, M.cladDark, x, 1.38, 0));
  for (const z of [-0.7, -0.35, 0, 0.35, 0.7]) tank.push(cyl(0.035, 0.05, 0.08, M.frame, -1.56, 0.56, z, 6));
  const beacon = blob(0.07, M.beacon, 1.55, 1.9, -0.85);
  g.add(...wheels, weld(...tank), beacon);
  g.userData.beacon = beacon;
  g.userData.roll = (d: number): void => { for (const w of wheels) w.rotation.z -= d / TYRE; };
  return g;
}

// ---- the mining shovel ------------------------------------------------------------------------

/** Where a shovel's boom is pinned to its house, how long the boom and the stick are, and how the arm sits at rest. */
const BOOM = { x: 0.6, y: 0.75, len: 2.9, rest: 0.75 }, STICK = { len: 1.8, rest: -1.9 };
/** Where the top of a shovel's exhaust stacks is, in the space of its house (which swings). */
export const SHOVEL_STACK = { x: -1.2, y: 2.85, z: 0.35 };
/** How high a shovel's house sits above the ground. */
const HOUSE_Y = 0.9;

const shovelBase = once(() => weld(...track(1.2, 0.3, 0.62, 0.95), ...track(1.2, 0.3, 0.62, -0.95), box(1.7, 0.3, 1.5, M.steel, 0, 0.6, 0), cyl(0.62, 0.62, 0.16, M.dark, 0, 0.82, 0, 20)));

const shovelHouse = once(() => {
  const out: THREE.Object3D[] = [
    box(3.2, 0.08, 2.1, M.steel, -0.5, 0.06, 0),
    // the engine house, its roof, and the counterweight with its hazard stripes
    box(1.6, 1.1, 1.9, M.yellow, -0.7, 0.65, 0), box(1.7, 0.06, 2.0, M.yellowDark, -0.7, 1.23, 0), box(0.6, 0.95, 2.0, M.yellowDark, -1.8, 0.58, 0), ...hazard(-2.11, 0.28, -0.9, 0.9, 0.16),
    box(0.5, 0.2, 0.9, M.dark, -1.2, 1.36, 0), cyl(0.3, 0.3, 0.04, M.dark, -0.55, 1.27, 0.45, 14), cyl(0.12, 0.12, 0.3, M.frame, -0.3, 1.4, -0.55, 10), cyl(0.12, 0.12, 0.3, M.frame, -0.3, 1.4, -0.25, 10),
    // the cab on its riser, with a ladder up the outside and work lights over the windscreen
    box(0.8, 0.5, 0.68, M.yellow, 0.6, 0.35, 0.72), box(0.8, 0.3, 0.7, M.white, 0.6, 0.75, 0.72), box(0.76, 0.5, 0.66, M.glass, 0.6, 1.15, 0.72), box(0.9, 0.06, 0.8, M.white, 0.62, 1.43, 0.72),
    box(0.05, 0.05, 0.7, M.dark, 1.04, 1.5, 0.72), ...ladder(0.6, 1.09, 0.1, 0.9, true),
    // the hydraulic tank on the other side of the boom, and the boom's foot
    box(0.75, 0.7, 0.55, M.yellow, 0.5, 0.45, -0.72), box(0.6, 0.04, 0.45, M.steel, 0.5, 0.82, -0.72), box(0.05, 0.08, 0.12, M.lamp, 0.9, 0.7, -0.72),
    box(0.34, 0.6, 0.08, M.yellowDark, BOOM.x, 0.55, 0.28), box(0.34, 0.6, 0.08, M.yellowDark, BOOM.x, 0.55, -0.28), box(0.2, 0.16, 0.9, M.yellowDark, 1.0, 0.18, 0),
    ...rail(-1.5, -0.97, 0.1, -0.97, 1.26), ...rail(-1.5, 0.97, -0.2, 0.97, 1.26), ...rail(-1.5, -0.97, -1.5, 0.97, 1.26),
  ];
  for (const z of [0.35, -0.35]) out.push(cyl(0.07, 0.07, 0.6, M.dark, SHOVEL_STACK.x, 1.62, z, 8), cyl(0.09, 0.09, 0.04, M.chrome, SHOVEL_STACK.x, 1.93, z, 8));
  for (const z of [0.96, -0.96]) {
    out.push(box(0.9, 0.5, 0.02, M.dark, -0.95, 0.75, z), box(0.02, 0.9, 0.02, M.yellowDark, -0.3, 0.65, z), box(0.02, 0.9, 0.02, M.yellowDark, -0.05, 0.65, z));
    for (let k = 0; k < 5; k++) out.push(box(0.9, 0.02, 0.04, M.frame, -0.95, 0.55 + k * 0.1, z));
  }
  for (const [x, z] of [[0.97, 0.4], [0.97, 1.04], [0.23, 0.4], [0.23, 1.04]]) out.push(box(0.05, 0.5, 0.05, M.white, x, 1.15, z));
  for (const z of [0.47, 0.72, 0.97]) out.push(box(0.04, 0.07, 0.1, M.lamp, 1.07, 1.5, z));
  return weld(...out);
});

const shovelBoom = once(() => weld(box(BOOM.len, 0.4, 0.44, M.yellow, BOOM.len / 2, 0, 0), box(2.0, 0.1, 0.36, M.yellowDark, 1.3, 0.24, 0), drum(0.2, 0.5, M.steel, 0, 0, 0, 12), drum(0.18, 0.5, M.steel, BOOM.len, 0, 0, 12),
  box(0.2, 0.18, 0.8, M.yellowDark, 1.35, -0.14, 0), box(0.2, 0.2, 0.2, M.yellowDark, 1.2, 0.3, 0), box(2.2, 0.04, 0.04, M.dark, 1.5, 0.22, 0.2), box(2.2, 0.04, 0.04, M.dark, 1.5, 0.22, -0.2)));

const shovelStick = once(() => weld(box(STICK.len, 0.3, 0.34, M.yellowDark, STICK.len / 2, 0, 0), box(0.5, 0.26, 0.3, M.yellowDark, -0.2, 0.05, 0), drum(0.14, 0.5, M.steel, STICK.len, 0, 0, 10), box(0.2, 0.2, 0.2, M.yellowDark, 0.4, -0.22, 0)));

/** A shovel's bucket, its pin at the origin: it hangs along +x and opens toward +y, with teeth on its lip. */
const shovelBucket = once(() => {
  const out: THREE.Object3D[] = [box(0.85, 0.07, 1.0, M.steel, 0.42, -0.32, 0), box(0.07, 0.8, 1.0, M.steel, 0.85, 0.05, 0), box(0.85, 0.72, 0.06, M.steel, 0.42, 0.02, 0.5), box(0.85, 0.72, 0.06, M.steel, 0.42, 0.02, -0.5),
    box(0.2, 0.3, 0.6, M.yellowDark, 0.05, -0.2, 0), box(0.16, 0.16, 0.24, M.yellowDark, 0.1, -0.42, 0), box(0.1, 0.08, 1.06, M.frame, 0.85, 0.47, 0)];
  for (const z of [-0.44, -0.22, 0, 0.22, 0.44]) out.push(box(0.06, 0.2, 0.08, M.frame, 0.85, 0.6, z));
  return weld(...out);
});

/** What the view poses on a shovel. */
export interface ShovelParts {
  /** The house: it swings. */
  top: THREE.Group;
  /** The rock in the bucket: its material says what it is. */
  load: THREE.Mesh;
  beacon: THREE.Mesh;
  /** Sets the arm: the boom's dip below rest, the stick's reach beyond rest, and the bucket's curl (up is positive, tipping out negative). */
  pose(dip: number, reach: number, curl: number): void;
}

/**
 * A hydraulic mining shovel: two crawler tracks, a house that swings with its cab, engine
 * house and counterweight, and a boom, stick and toothed bucket worked by hydraulic rams.
 * Its userData is a ShovelParts.
 */
export function makeShovel(): THREE.Group {
  const g = group(shovelBase()), top = put(group(shovelHouse()), 0, HOUSE_Y, 0);
  g.add(top);
  const beacon = blob(0.09, M.beacon, 0.35, 1.52, 0.72); top.add(beacon);
  const boom = put(group(shovelBoom()), BOOM.x, BOOM.y, 0), stick = put(group(shovelStick()), BOOM.len, 0, 0), bucket = put(group(shovelBucket()), STICK.len, 0, 0);
  const load = blob(0.42, M.waste, 0.45, 0.1, 0, 1, 0.85, 1.05);
  top.add(boom); boom.add(stick); stick.add(bucket); bucket.add(load);
  const lift = [ram(top, 0.34, 1.1, 0.075), ram(top, -0.34, 1.1, 0.075)], crowd = ram(boom, 0, 1.2, 0.07), curler = ram(stick, 0, 0.75, 0.06);
  const parts: ShovelParts = {
    top, load, beacon,
    pose(dip, reach, curl) {
      boom.rotation.z = BOOM.rest - dip; stick.rotation.z = STICK.rest + reach; bucket.rotation.z = curl;
      const [lx, ly] = turned(1.35, -0.14, boom.rotation.z), [sx, sy] = turned(-0.4, 0.05, stick.rotation.z), [cx, cy] = turned(0.1, -0.42, curl);
      for (const r of lift) r.set(1.0, 0.2, BOOM.x + lx, BOOM.y + ly);
      crowd.set(1.2, 0.38, BOOM.len + sx, sy);
      curler.set(0.4, -0.3, STICK.len + cx, cy);
    },
  };
  parts.pose(0, 0, 0);
  Object.assign(g.userData, parts);
  return g;
}

// ---- the drill rig ----------------------------------------------------------------------------

/** How tall a drill rig's mast is, how high its hinge stands, and how far the drill head runs down it. */
export const MAST = 4.6, MAST_HINGE = 1.3, DRILL_RUN = 2.4;
/** Where a drill rig's mast hinges, and how far below the hinge its foot hangs. */
const MAST_AT = { x: 1.0, z: 0.3 }, MAST_FOOT = -0.95;

const drillBase = once(() => weld(...track(1.1, 0.26, 0.48, 0.75), ...track(1.1, 0.26, 0.48, -0.75), box(2.3, 0.22, 1.35, M.steel, 0, 0.58, 0), box(2.5, 0.04, 1.6, M.steel, -0.1, 0.7, 0),
  // the engine and compressor house, its counterweight, exhaust and dust collector
  box(1.5, 0.85, 1.15, M.yellow, -0.5, 1.14, 0), box(0.5, 0.7, 1.25, M.yellowDark, -1.35, 1.06, 0), ...hazard(-1.61, 0.86, -0.55, 0.55), box(1.3, 0.06, 1.0, M.yellowDark, -0.5, 1.6, 0),
  cyl(0.06, 0.06, 0.5, M.dark, -1.05, 1.84, 0.35, 8), cyl(0.08, 0.08, 0.04, M.chrome, -1.05, 2.1, 0.35, 8), cyl(0.18, 0.18, 0.7, M.frame, -0.2, 1.95, -0.3, 10), cyl(0.18, 0.02, 0.25, M.frame, -0.2, 1.5, -0.3, 10),
  box(0.7, 0.4, 0.02, M.dark, -0.6, 1.14, 0.585), box(0.7, 0.4, 0.02, M.dark, -0.6, 1.14, -0.585),
  // the cab beside the mast
  box(0.62, 0.3, 0.6, M.white, 0.6, 0.87, -0.42), box(0.58, 0.44, 0.56, M.glass, 0.6, 1.24, -0.42), box(0.7, 0.05, 0.68, M.white, 0.6, 1.49, -0.42),
  box(0.04, 0.44, 0.04, M.white, 0.9, 1.24, -0.71), box(0.04, 0.44, 0.04, M.white, 0.9, 1.24, -0.13), box(0.04, 0.44, 0.04, M.white, 0.3, 1.24, -0.71), box(0.04, 0.44, 0.04, M.white, 0.3, 1.24, -0.13),
  box(0.05, 0.08, 0.14, M.lamp, 0.97, 1.5, -0.55), box(0.05, 0.08, 0.14, M.lamp, 0.97, 1.5, -0.3), ...ladder(0.6, -0.76, 0.2, 0.72, true),
  // levelling jacks, the mast's A-frame, and rails round the deck
  ...[[1.1, 0.62], [1.1, -0.62], [-1.25, 0.62], [-1.25, -0.62]].flatMap(([x, z]) => [cyl(0.07, 0.07, 0.5, M.frame, x, 0.45, z, 8), cyl(0.12, 0.12, 0.05, M.dark, x, 0.2, z, 8)]),
  box(0.5, MAST_HINGE - 0.6, 0.12, M.yellowDark, MAST_AT.x, (MAST_HINGE + 0.6) / 2, 0.62), box(0.5, MAST_HINGE - 0.6, 0.12, M.yellowDark, MAST_AT.x, (MAST_HINGE + 0.6) / 2, -0.02),
  ...rail(-1.3, 0.78, 0.6, 0.78, 0.72), ...rail(-1.3, -0.78, 0.2, -0.78, 0.72)));

const drillMast = once(() => {
  const mid = MAST / 2 + MAST_FOOT, out: THREE.Object3D[] = [box(0.5, 0.12, 0.5, M.yellowDark, 0, MAST + MAST_FOOT, 0), box(0.1, 0.1, 0.16, M.lamp, 0.2, MAST + MAST_FOOT - 0.5, 0), box(0.2, 0.2, 0.2, M.yellowDark, -0.2, 0.9, 0.3)];
  for (const [x, z] of [[0.17, 0.17], [0.17, -0.17], [-0.17, 0.17], [-0.17, -0.17]]) out.push(box(0.07, MAST, 0.07, M.yellow, x, mid, z));
  for (let k = 0; k < 7; k++) {
    const y = MAST_FOOT + 0.3 + k * 0.7;
    out.push(box(0.4, 0.05, 0.05, M.yellowDark, 0, y, 0.17), box(0.4, 0.05, 0.05, M.yellowDark, 0, y, -0.17), box(0.05, 0.05, 0.4, M.yellowDark, 0.17, y, 0), box(0.05, 0.05, 0.4, M.yellowDark, -0.17, y, 0));
    if (k < 6) for (const z of [0.17, -0.17]) { const brace = box(0.045, 0.8, 0.045, M.yellowDark, 0, y + 0.35, z); brace.rotation.z = k % 2 ? 0.45 : -0.45; out.push(brace); }
  }
  return weld(...out);
});

/** What the view poses on a drill rig. */
export interface DrillParts {
  /** Runs down the mast as the hole deepens. */
  head: THREE.Group;
  /** The drill string: it spins. */
  pipe: THREE.Mesh;
  beacon: THREE.Mesh;
  /** How far the mast lies back, in radians: 0 is upright, ready to drill. */
  lean: number;
  /** Lays the mast back by an angle on its ram. */
  raise(lean: number): void;
}

/**
 * A blast-hole drill rig: two crawler tracks, an engine house and a cab, and a lattice mast
 * at the front that lies back to travel and stands up to drill. Its userData is a DrillParts.
 */
export function makeDrill(): THREE.Group {
  const g = group(drillBase()), mast = put(group(drillMast()), MAST_AT.x, MAST_HINGE, MAST_AT.z);
  const beacon = blob(0.08, M.beacon, 0.6, 1.57, -0.42), head = put(new THREE.Group(), 0, MAST + MAST_FOOT - 0.4, 0), pipe = cyl(0.07, 0.07, MAST - 0.9, M.frame, 0, -(MAST - 0.9) / 2, 0, 8);
  head.add(box(0.26, 0.4, 0.26, M.dark, 0, 0, 0), pipe); mast.add(head); g.add(mast, beacon);
  const prop = ram(g, MAST_AT.z + 0.36, 0.7, 0.06);
  const parts: DrillParts = {
    head, pipe, beacon, lean: 0,
    raise(lean) {
      parts.lean = g.userData.lean = lean; mast.rotation.z = lean;
      const [x, y] = turned(-0.2, 0.9, lean);
      prop.set(0.2, 0.74, MAST_AT.x + x, MAST_HINGE + y);
    },
  };
  Object.assign(g.userData, parts);
  parts.raise(1.22);
  return g;
}

// ---- the train --------------------------------------------------------------------------------

/** How long one wagon is, coupling to coupling; how many wagons the longest train has; and its flat cars for steel. */
export const WAGON = 3.7, MAX_WAGONS = 16, STEEL_CARS = 3;
/** Where the first ore wagon's middle sits when the train is loading, measured along the track from the load-out. */
const FIRST_WAGON = -9.5;

/** A bogie under a car: side frames, springs and two axles of wheels. */
function bogie(z: number): THREE.Object3D[] {
  const out: THREE.Object3D[] = [box(1.3, 0.16, 0.4, M.dark, 0, 0.36, z)];
  for (const x of [0.74, -0.74]) out.push(box(0.1, 0.22, 1.5, M.dark, x, 0.3, z), box(0.12, 0.14, 0.3, M.frame, x, 0.34, z));
  for (const dz of [-0.45, 0.45]) out.push(drum(0.07, 1.5, M.steel, 0, 0.26, z + dz, 8, true), drum(0.26, 0.12, M.steel, 0.66, 0.26, z + dz, 14, true), drum(0.26, 0.12, M.steel, -0.66, 0.26, z + dz, 14, true));
  return out;
}

const loco = once(() => {
  const out: THREE.Object3D[] = [
    // the frame with its stripe, fuel tank, pilots and couplers
    box(1.75, 0.3, 5.8, M.steel, 0, 0.62, 0), box(1.8, 0.1, 5.82, M.paint, 0, 0.82, 0), box(1.4, 0.36, 1.6, M.dark, 0, 0.38, 0), ...bogie(-1.8), ...bogie(1.8),
    box(1.7, 0.4, 0.12, M.locoDark, 0, 0.45, 2.95), box(1.7, 0.4, 0.12, M.locoDark, 0, 0.45, -2.95), box(0.2, 0.2, 0.4, M.dark, 0, 0.6, 3.1), box(0.2, 0.2, 0.4, M.dark, 0, 0.6, -3.1),
    // the long hood: engine doors, grilles high on its sides, the radiator section with its fans, the exhaust
    box(1.3, 1.45, 3.5, M.loco, 0, 1.6, -0.85), box(1.1, 0.12, 3.4, M.locoDark, 0, 2.36, -0.85), box(1.32, 0.12, 3.5, M.paint, 0, 1.12, -0.85), box(1.5, 1.6, 0.9, M.loco, 0, 1.67, -2.4),
    cyl(0.3, 0.3, 0.05, M.dark, 0, 2.5, -2.4, 14), cyl(0.3, 0.3, 0.05, M.dark, 0, 2.44, -1.7, 14), cyl(0.16, 0.16, 0.25, M.dark, 0, 2.5, -0.9, 8), cyl(0.16, 0.16, 0.25, M.dark, 0, 2.5, -0.3, 8),
    // the cab, its windows between posts, the roof with its horns and headlight, and the short nose
    box(1.7, 1.2, 1.3, M.loco, 0, 1.45, 1.55), box(1.66, 0.5, 1.26, M.glass, 0, 2.25, 1.55), box(1.8, 0.1, 1.45, M.locoDark, 0, 2.55, 1.55), box(1.4, 1.05, 0.9, M.loco, 0, 1.37, 2.5), box(1.42, 0.12, 0.92, M.paint, 0, 1.12, 2.5),
    box(0.36, 0.14, 0.06, M.lamp, 0, 2.52, 2.26), box(0.5, 0.2, 0.04, M.white, 0, 1.6, 2.96), box(0.08, 0.08, 0.34, M.chrome, 0.2, 2.66, 1.6), box(0.08, 0.08, 0.26, M.chrome, -0.2, 2.66, 1.56), box(0.12, 0.12, 0.2, M.chrome, 0, 2.66, 1.4),
    ...rail(0.84, -2.85, 0.84, 0.9, 0.86, 0.5), ...rail(-0.84, -2.85, -0.84, 0.9, 0.86, 0.5), ...rail(-0.84, 2.92, 0.84, 2.92, 0.86, 0.5), ...rail(-0.84, -2.92, 0.84, -2.92, 0.86, 0.5),
  ];
  for (const x of [0.66, -0.66]) {
    out.push(box(0.02, 0.35, 2.4, M.dark, x, 2.1, -0.9), box(0.02, 0.7, 0.7, M.dark, x * 1.16, 1.95, -2.4), box(0.14, 0.14, 0.06, M.lamp, x * 0.9, 0.98, 2.96));
    for (let k = 0; k < 7; k++) out.push(box(0.02, 1.0, 0.03, M.locoDark, x, 1.55, -2.0 + k * 0.4));
    for (const z of [2.2, 0.92]) out.push(box(0.06, 0.5, 0.06, M.loco, x * 1.27, 2.25, z));
    for (const z of [2.75, -2.75]) out.push(box(0.3, 0.04, 0.25, M.steel, x * 1.2, 0.5, z), box(0.3, 0.04, 0.25, M.steel, x * 1.2, 0.3, z));
  }
  return weld(...out);
});

const oreWagon = once(() => {
  const len = WAGON - 0.5, out: THREE.Object3D[] = [box(1.75, 0.22, WAGON - 0.3, M.steel, 0, 0.62, 0), ...bogie(-1.05), ...bogie(1.05), box(0.2, 0.18, WAGON, M.dark, 0, 0.6, 0),
    box(1.7, 1.1, 0.1, M.wagon, 0, 1.28, len / 2), box(1.7, 1.1, 0.1, M.wagon, 0, 1.28, -len / 2), box(1.6, 0.1, len, M.rust, 0, 0.8, 0), ...ladder(0.6, len / 2 + 0.07, 0.75, 1.8, true, M.frame)];
  for (const x of [0.82, -0.82]) {
    out.push(box(0.1, 1.1, len, M.wagon, x, 1.28, 0), box(0.16, 0.1, len + 0.1, M.rust, x, 1.86, 0));
    for (let k = 0; k < 7; k++) out.push(box(0.07, 1.06, 0.08, M.rust, x * 1.09, 1.28, -len / 2 + 0.2 + k * (len - 0.4) / 6));
  }
  for (const z of [len / 2, -len / 2]) out.push(box(1.8, 0.1, 0.16, M.rust, 0, 1.86, z));
  return weld(...out);
});

const flatCar = once(() => {
  const out: THREE.Object3D[] = [box(1.75, 0.22, WAGON - 0.3, M.steel, 0, 0.62, 0), ...bogie(-1.05), ...bogie(1.05), box(0.2, 0.18, WAGON, M.dark, 0, 0.6, 0), box(1.6, 0.05, WAGON - 0.4, M.sleeper, 0, 0.75, 0)];
  for (const z of [-1.2, 0, 1.2]) for (const x of [0.8, -0.8]) out.push(box(0.07, 0.7, 0.07, M.flat, x, 1.1, z));
  return weld(...out);
});

/**
 * The train, heading +z, placed so the load-out is at its z = 0: ore wagons run from just
 * north of the load-out to the locomotive at the south end, and flat cars for steel trail to
 * the north. userData.set(wagons, flats) sets its length; userData.wagons and userData.flats
 * hold each car, with its load in userData.load.
 */
export function makeTrain(): THREE.Group {
  const g = new THREE.Group(), engine = loco();
  g.add(engine);
  const car = (ore: boolean): THREE.Group => {
    const c = ore ? oreWagon() : flatCar();
    if (ore) { const pile = blob(1, M.ore, 0, 1.72, 0, 0.78, 0.42, 1.5); c.add(pile); c.userData.load = pile; }
    else {
      const slabs = group(); c.add(slabs); c.userData.load = slabs;
      for (let k = 0; k < 4; k++) slabs.add(box(1.35, 0.2, 2.5, M.slab, 0, 0.88 + k * 0.22, k % 2 ? 0.15 : -0.15));
    }
    return c;
  };
  const wagons: THREE.Group[] = [], flats: THREE.Group[] = [];
  for (let k = 0; k < MAX_WAGONS; k++) { const c = car(true); c.position.z = FIRST_WAGON + k * WAGON; wagons.push(c); g.add(c); }
  for (let k = 0; k < STEEL_CARS; k++) { const c = car(false); c.position.z = FIRST_WAGON - (k + 1) * WAGON; flats.push(c); g.add(c); }
  g.userData.wagons = wagons; g.userData.flats = flats;
  g.userData.set = (n: number, steel: boolean): void => {
    wagons.forEach((c, k) => { c.visible = k < n; });
    flats.forEach(c => { c.visible = steel; });
    engine.position.z = FIRST_WAGON + n * WAGON + 1.3;
  };
  return g;
}

// ---- the service fleet and the people ---------------------------------------------------------

const smallWheel = once(() => weld(...wheel(0.14, 0.1, 0, 0)));
const utePaint = once(() => weld(
  box(1.3, 0.1, 0.46, M.dark, 0, 0.2, 0), box(0.42, 0.17, 0.5, M.white, 0.42, 0.35, 0), box(0.44, 0.2, 0.5, M.white, 0.0, 0.37, 0), box(0.4, 0.17, 0.46, M.glass, 0.0, 0.55, 0), box(0.42, 0.03, 0.5, M.white, -0.01, 0.65, 0),
  box(0.52, 0.04, 0.52, M.frame, -0.44, 0.3, 0), box(0.03, 0.22, 0.5, M.frame, -0.2, 0.42, 0), box(0.5, 0.1, 0.02, M.frame, -0.44, 0.36, 0.25), box(0.5, 0.1, 0.02, M.frame, -0.44, 0.36, -0.25), box(0.02, 0.1, 0.5, M.frame, -0.69, 0.36, 0),
  box(0.9, 0.05, 0.51, M.lime, 0.2, 0.31, 0), box(0.04, 0.16, 0.46, M.dark, 0.65, 0.28, 0), box(0.02, 0.05, 0.08, M.lamp, 0.635, 0.36, 0.19), box(0.02, 0.05, 0.08, M.lamp, 0.635, 0.36, -0.19),
  box(0.02, 0.04, 0.06, M.red, -0.7, 0.3, 0.2), box(0.02, 0.04, 0.06, M.red, -0.7, 0.3, -0.2), cyl(0.008, 0.008, 0.95, M.frame, -0.17, 1.0, 0.2, 5), box(0.15, 0.1, 0.012, M.flag, -0.09, 1.42, 0.2)));

/**
 * A light vehicle: a white ute with a hi-vis stripe, a flag on a whip aerial so the truck
 * drivers can see it, and an amber beacon. userData: beacon, roll(d).
 */
export function makeUte(): THREE.Group {
  const g = group(utePaint()), wheels = [put(smallWheel(), 0.42, 0.14, 0.22), put(smallWheel(), 0.42, 0.14, -0.22), put(smallWheel(), -0.42, 0.14, 0.22), put(smallWheel(), -0.42, 0.14, -0.22)];
  const beacon = blob(0.035, M.beacon, 0, 0.69, 0);
  g.add(...wheels, beacon);
  g.userData.beacon = beacon;
  g.userData.roll = (d: number): void => { for (const w of wheels) w.rotation.z -= d / 0.14; };
  return g;
}

const graderWheel = once(() => weld(...wheel(0.3, 0.22, 0, 12)));
const graderBody = once(() => {
  const neck = box(1.55, 0.14, 0.16, M.yellow, 0.72, 0.86, 0), blade = box(0.06, 0.3, 1.7, M.steel, 0.55, 0.2, 0), edge = box(0.07, 0.06, 1.72, M.frame, 0.56, 0.05, 0);
  neck.rotation.z = -0.22; blade.rotation.y = 0.4; edge.rotation.y = 0.4;
  return weld(
    // the engine at the back over the tandem wheels, the cab ahead of it
    box(1.15, 0.5, 0.62, M.yellow, -0.75, 0.78, 0), box(0.04, 0.4, 0.5, M.dark, -1.33, 0.78, 0), box(1.2, 0.2, 0.3, M.steel, -0.75, 0.42, 0), box(0.9, 0.2, 0.08, M.yellowDark, -0.75, 0.32, 0.3), box(0.9, 0.2, 0.08, M.yellowDark, -0.75, 0.32, -0.3),
    box(0.5, 0.3, 0.56, M.yellow, 0.0, 0.95, 0), box(0.46, 0.42, 0.52, M.glass, 0.0, 1.3, 0), box(0.56, 0.05, 0.62, M.white, 0.0, 1.535, 0), cyl(0.04, 0.04, 0.5, M.dark, -0.9, 1.28, 0.2, 8),
    box(0.04, 0.42, 0.04, M.yellow, 0.23, 1.3, 0.26), box(0.04, 0.42, 0.04, M.yellow, 0.23, 1.3, -0.26), box(0.04, 0.42, 0.04, M.yellow, -0.23, 1.3, 0.26), box(0.04, 0.42, 0.04, M.yellow, -0.23, 1.3, -0.26),
    // the long neck out to the front axle, and the blade slung under it
    neck, box(0.12, 0.4, 0.16, M.yellow, 1.42, 0.55, 0), box(0.1, 0.1, 0.9, M.steel, 1.42, 0.32, 0), box(0.9, 0.06, 0.1, M.yellowDark, 0.95, 0.5, 0), cyl(0.3, 0.3, 0.05, M.steel, 0.55, 0.42, 0, 14), blade, edge,
    cyl(0.03, 0.03, 0.5, M.chrome, 0.55, 0.68, 0.2, 6), cyl(0.03, 0.03, 0.5, M.chrome, 0.55, 0.68, -0.2, 6), box(0.03, 0.06, 0.1, M.lamp, 0.26, 1.5, 0.2), box(0.03, 0.06, 0.1, M.lamp, 0.26, 1.5, -0.2));
});

/** A motor grader: it keeps the haul roads smooth. Tandem wheels under the engine, a long neck to the front axle, a blade slung between. userData: beacon, roll(d). */
export function makeGrader(): THREE.Group {
  const g = group(graderBody());
  const wheels = [put(graderWheel(), -1.07, 0.3, 0.44), put(graderWheel(), -1.07, 0.3, -0.44), put(graderWheel(), -0.43, 0.3, 0.44), put(graderWheel(), -0.43, 0.3, -0.44), put(graderWheel(), 1.42, 0.3, 0.52), put(graderWheel(), 1.42, 0.3, -0.52)];
  const beacon = blob(0.05, M.beacon, 0, 1.6, 0);
  g.add(...wheels, beacon);
  g.userData.beacon = beacon;
  g.userData.roll = (d: number): void => { for (const w of wheels) w.rotation.z -= d / 0.3; };
  return g;
}

const person = (vest: THREE.Material): (() => THREE.Group) => once(() => weld(
  box(0.045, 0.2, 0.05, M.navy, 0, 0.1, 0.035), box(0.045, 0.2, 0.05, M.navy, 0, 0.1, -0.035), box(0.07, 0.17, 0.13, vest, 0, 0.285, 0), box(0.075, 0.025, 0.135, M.white, 0, 0.26, 0),
  box(0.04, 0.16, 0.035, vest, 0, 0.28, 0.085), box(0.04, 0.16, 0.035, vest, 0, 0.28, -0.085), blob(0.04, M.skin, 0, 0.405, 0), blob(0.047, M.white, 0, 0.428, 0, 1, 0.62, 1)));
const inOrange = person(M.hivis), inLime = person(M.lime);

/** Someone on site, in a hard hat and a hi-vis shirt (orange, or lime when asked). About a fifth as tall as a haul truck. */
export function makePerson(lime = false): THREE.Group {
  return lime ? inLime() : inOrange();
}
