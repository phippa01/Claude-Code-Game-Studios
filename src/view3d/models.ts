// The machines: a haul truck, a mining shovel, a drill rig and the train, built from the kit's solid
// shapes. Each faces +x (the train: +z) and keeps its moving parts in userData for the view
// to pose. three.js r186.

import * as THREE from 'three';
import { M, blob, box, cyl, drum, group } from './kit';

/**
 * A haul truck: six big wheels, the engine and deck out front with the cab to one side, and
 * a tray whose canopy reaches over the cab. userData: body (leans on ramps), tray (tips),
 * load (the heap in the tray), beacon.
 */
export function makeTruck(): THREE.Group {
  const g = new THREE.Group(), body = new THREE.Group();
  g.add(body); g.userData.body = body;
  // chassis and wheels
  body.add(box(2.7, 0.26, 0.62, M.steel, -0.05, 0.72, 0), box(0.5, 0.3, 1.3, M.steel, -0.75, 0.6, 0), box(0.4, 0.3, 1.5, M.steel, 0.85, 0.6, 0));
  for (const [x, z, w] of [[0.85, 0.72, 0.36], [0.85, -0.72, 0.36], [-0.75, 0.6, 0.6], [-0.75, -0.6, 0.6]]) {
    body.add(drum(0.52, w, M.tyre, x, 0.52, z), drum(0.24, w + 0.04, M.hub, x, 0.52, z, 10));
  }
  // the engine, radiator, bumper, deck with its rails, and the cab
  body.add(box(0.75, 0.62, 1.15, M.yellow, 1.12, 1.12, 0), box(0.06, 0.5, 0.95, M.dark, 1.51, 1.12, 0), box(0.18, 0.22, 1.6, M.steel, 1.5, 0.62, 0));
  body.add(box(1.0, 0.07, 1.62, M.yellowDark, 1.02, 1.46, 0), box(0.5, 0.52, 0.58, M.yellow, 0.92, 1.76, -0.48), box(0.52, 0.24, 0.6, M.glass, 0.95, 1.83, -0.48));
  for (const z of [0.78, -0.78]) body.add(box(0.95, 0.04, 0.04, M.white, 1.02, 1.78, z), box(0.04, 0.3, 0.04, M.white, 1.48, 1.64, z), box(0.04, 0.3, 0.04, M.white, 0.58, 1.64, z));
  body.add(box(0.05, 0.12, 0.2, M.lamp, 1.54, 0.95, 0.42), box(0.05, 0.12, 0.2, M.lamp, 1.54, 0.95, -0.42));
  const beacon = blob(0.09, M.beacon, 0.92, 2.08, -0.48); body.add(beacon); g.userData.beacon = beacon;
  // the tray, hinged at the back
  const tray = new THREE.Group(); tray.position.set(-1.2, 1.0, 0); body.add(tray); g.userData.tray = tray;
  const floor = box(2.05, 0.1, 1.6, M.yellow, 0.95, 0.2, 0); floor.rotation.z = 0.12;
  const front = box(0.1, 0.95, 1.6, M.yellow, 1.95, 0.72, 0); front.rotation.z = -0.2;
  tray.add(floor, front, box(2.0, 0.62, 0.1, M.yellow, 0.98, 0.55, 0.78), box(2.0, 0.62, 0.1, M.yellow, 0.98, 0.55, -0.78), box(0.95, 0.08, 1.6, M.yellow, 2.5, 1.2, 0));
  for (const x of [0.4, 1.0, 1.6]) tray.add(box(0.08, 0.6, 0.06, M.yellowDark, x, 0.55, 0.84), box(0.08, 0.6, 0.06, M.yellowDark, x, 0.55, -0.84));
  const load = blob(0.8, M.waste, 0.95, 0.72, 0, 1.15, 0.55, 0.9); tray.add(load); g.userData.load = load;
  return g;
}

/**
 * A hydraulic mining shovel: two tracks, a house that swings with its cab and counterweight,
 * and a boom, stick and bucket. userData: top (swings), boom, stick.
 */
export function makeShovel(): THREE.Group {
  const g = new THREE.Group();
  for (const z of [0.95, -0.95]) {
    g.add(box(2.6, 0.5, 0.6, M.steel, 0, 0.3, z), drum(0.3, 0.62, M.dark, 1.3, 0.3, z, 10), drum(0.3, 0.62, M.dark, -1.3, 0.3, z, 10));
    for (const x of [-0.8, -0.27, 0.27, 0.8]) g.add(drum(0.14, 0.64, M.frame, x, 0.12, z, 8));
  }
  g.add(box(1.7, 0.3, 1.5, M.steel, 0, 0.6, 0), cyl(0.6, 0.6, 0.16, M.dark, 0, 0.82, 0));
  const top = new THREE.Group(); top.position.y = 0.9; g.add(top); g.userData.top = top;
  top.add(box(2.4, 1.15, 2.0, M.yellow, -0.45, 0.62, 0), box(0.7, 0.9, 2.0, M.yellowDark, -1.75, 0.55, 0), box(1.6, 0.1, 1.5, M.yellowDark, -0.6, 1.25, 0));
  top.add(box(0.8, 0.95, 0.7, M.white, 0.65, 1.05, 0.72), box(0.82, 0.42, 0.72, M.glass, 0.68, 1.2, 0.72), cyl(0.07, 0.07, 0.7, M.dark, -1.3, 1.6, -0.6, 8), cyl(0.07, 0.07, 0.7, M.dark, -1.3, 1.6, -0.3, 8));
  const beacon = blob(0.1, M.beacon, 0.65, 1.6, 0.72); top.add(beacon); g.userData.beacon = beacon;
  const boom = new THREE.Group(); boom.position.set(0.6, 0.75, 0); boom.rotation.z = 0.75; top.add(boom); g.userData.boom = boom;
  boom.add(box(2.9, 0.36, 0.42, M.yellow, 1.45, 0, 0), box(1.5, 0.14, 0.14, M.frame, 0.9, 0.32, 0.3), box(1.5, 0.14, 0.14, M.frame, 0.9, 0.32, -0.3));
  const stick = new THREE.Group(); stick.position.set(2.9, 0, 0); stick.rotation.z = -1.9; boom.add(stick); g.userData.stick = stick;
  stick.add(box(1.8, 0.28, 0.34, M.yellowDark, 0.9, 0, 0), box(0.8, 0.75, 0.95, M.steel, 1.95, -0.12, 0), box(0.12, 0.2, 0.95, M.frame, 2.4, -0.42, 0));
  return g;
}

/** How tall a drill rig's mast is, how high its hinge stands, and how far the drill head runs down it. */
export const MAST = 4.6, MAST_HINGE = 1.3, DRILL_RUN = 2.4;

/**
 * A blast-hole drill rig: two tracks, an engine house and a cab, and a lattice mast at the
 * front that lies back to travel and stands up to drill. userData: mast (tilts), head (runs
 * down the mast as the hole deepens), pipe (spins), beacon.
 */
export function makeDrill(): THREE.Group {
  const g = new THREE.Group();
  for (const z of [0.75, -0.75]) {
    g.add(box(2.4, 0.42, 0.46, M.steel, 0, 0.26, z), drum(0.26, 0.48, M.dark, 1.2, 0.26, z, 10), drum(0.26, 0.48, M.dark, -1.2, 0.26, z, 10));
    for (const x of [-0.7, -0.23, 0.23, 0.7]) g.add(drum(0.12, 0.5, M.frame, x, 0.11, z, 8));
  }
  g.add(box(2.3, 0.22, 1.35, M.steel, 0, 0.58, 0));
  // the engine and compressor house at the back, its exhaust, and the cab beside the mast
  g.add(box(1.5, 0.85, 1.25, M.yellow, -0.5, 1.1, 0), box(0.5, 0.7, 1.25, M.yellowDark, -1.35, 1.02, 0), box(1.3, 0.06, 1.1, M.yellowDark, -0.5, 1.56, 0), cyl(0.06, 0.06, 0.5, M.dark, -1.05, 1.8, 0.4, 8));
  g.add(box(0.62, 0.82, 0.6, M.white, 0.6, 1.1, -0.42), box(0.64, 0.36, 0.62, M.glass, 0.62, 1.24, -0.42));
  g.add(box(0.05, 0.1, 0.16, M.lamp, 0.93, 0.95, -0.42));
  const beacon = blob(0.08, M.beacon, 0.6, 1.6, -0.42); g.add(beacon); g.userData.beacon = beacon;
  for (const [x, z] of [[1.1, 0.62], [1.1, -0.62], [-1.25, 0.62], [-1.25, -0.62]]) g.add(cyl(0.07, 0.07, 0.5, M.frame, x, 0.45, z, 8)); // levelling jacks
  // the mast's A-frame, and the mast hinged on it
  g.add(box(0.5, MAST_HINGE - 0.6, 0.12, M.yellowDark, 1.0, (MAST_HINGE + 0.6) / 2, 0.62), box(0.5, MAST_HINGE - 0.6, 0.12, M.yellowDark, 1.0, (MAST_HINGE + 0.6) / 2, -0.02));
  const mast = new THREE.Group(); mast.position.set(1.0, MAST_HINGE, 0.3); g.add(mast); g.userData.mast = mast;
  const foot = -0.95, mid = MAST / 2 + foot;
  for (const [x, z] of [[0.17, 0.17], [0.17, -0.17], [-0.17, 0.17], [-0.17, -0.17]]) mast.add(box(0.07, MAST, 0.07, M.yellow, x, mid, z));
  for (let k = 0; k < 7; k++) {
    const y = foot + 0.3 + k * 0.7;
    mast.add(box(0.4, 0.05, 0.05, M.yellowDark, 0, y, 0.17), box(0.4, 0.05, 0.05, M.yellowDark, 0, y, -0.17), box(0.05, 0.05, 0.4, M.yellowDark, 0.17, y, 0), box(0.05, 0.05, 0.4, M.yellowDark, -0.17, y, 0));
  }
  mast.add(box(0.5, 0.12, 0.5, M.yellowDark, 0, MAST + foot, 0));
  const head = new THREE.Group(); head.position.y = MAST + foot - 0.4; mast.add(head); g.userData.head = head;
  const pipe = cyl(0.07, 0.07, MAST - 0.9, M.frame, 0, -(MAST - 0.9) / 2, 0, 8);
  head.add(box(0.26, 0.4, 0.26, M.dark, 0, 0, 0), pipe); g.userData.pipe = pipe;
  return g;
}

/** How long one wagon is, coupling to coupling; how many wagons the longest train has; and its flat cars for steel. */
export const WAGON = 3.7, MAX_WAGONS = 16, STEEL_CARS = 3;
/** Where the first ore wagon's middle sits when the train is loading, measured along the track from the load-out. */
const FIRST_WAGON = -9.5;

/**
 * The train, heading +z, placed so the load-out is at its z = 0: ore wagons run from just
 * north of the load-out to the locomotive at the south end, and flat cars for steel trail to
 * the north. userData.set(wagons, flats) sets its length; userData.wagons and userData.flats
 * hold each car, with its load in userData.load.
 */
export function makeTrain(): THREE.Group {
  const g = new THREE.Group();
  const bogie = (z: number): THREE.Object3D => group(box(1.5, 0.3, 1.5, M.dark, 0, 0.32, z), drum(0.26, 1.7, M.steel, 0, 0.26, z - 0.45, 10, true), drum(0.26, 1.7, M.steel, 0, 0.26, z + 0.45, 10, true));
  // the locomotive: long hood, cab, nose, a stripe along the frame
  const loco = group(box(1.75, 0.35, 5.6, M.steel, 0, 0.62, 0), box(1.5, 1.45, 3.4, M.loco, 0, 1.5, -0.8), box(1.7, 1.75, 1.3, M.loco, 0, 1.65, 1.55), box(1.72, 0.5, 1.32, M.glass, 0, 2.15, 1.55),
    box(1.4, 1.0, 0.8, M.locoDark, 0, 1.28, 2.45), box(1.78, 0.16, 5.62, M.paint, 0, 0.88, 0), box(0.5, 0.12, 0.3, M.lamp, 0, 1.7, 2.86), cyl(0.16, 0.16, 0.3, M.dark, 0, 2.38, -1.4, 8), cyl(0.16, 0.16, 0.3, M.dark, 0, 2.38, -0.6, 8),
    bogie(-1.7), bogie(1.7));
  g.add(loco);
  const car = (ore: boolean): THREE.Group => {
    const c = group(box(1.75, 0.22, WAGON - 0.3, M.steel, 0, 0.62, 0), bogie(-1.05), bogie(1.05));
    if (ore) {
      const len = WAGON - 0.5;
      c.add(box(0.1, 1.1, len, M.wagon, 0.82, 1.28, 0), box(0.1, 1.1, len, M.wagon, -0.82, 1.28, 0), box(1.7, 1.1, 0.1, M.wagon, 0, 1.28, len / 2), box(1.7, 1.1, 0.1, M.wagon, 0, 1.28, -len / 2), box(1.6, 0.1, len, M.rust, 0, 0.8, 0));
      const heap = blob(1, M.ore, 0, 1.72, 0, 0.78, 0.42, 1.5); c.add(heap); c.userData.load = heap;
    } else {
      const slabs = group(); c.add(slabs); c.userData.load = slabs;
      for (let k = 0; k < 4; k++) slabs.add(box(1.35, 0.2, 2.5, M.slab, 0, 0.84 + k * 0.22, k % 2 ? 0.15 : -0.15));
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
    loco.position.z = FIRST_WAGON + n * WAGON + 1.2;
  };
  return g;
}
