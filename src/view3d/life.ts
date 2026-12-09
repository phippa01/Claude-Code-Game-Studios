// Life on site: the service fleet that looks after the haul roads (a water cart, a grader and
// two light vehicles), the people on foot round the plant, and eagles overhead. None of it
// costs or earns anything. It is drawn from the mine's clock, so it stops when the game is
// paused and runs fast when the game does. Where the vehicles go is src/pit/service.ts; this
// file draws them. three.js r186.

import * as THREE from 'three';
import { newService, stepService } from '../pit/service';
import type { Service } from '../pit/service';
import type { Pit } from '../pit/sim';
import { NX } from '../pit/terrain';
import type { GroundCfg } from '../pit/terrain';
import { M, box, group, hash } from './kit';
import { makeGrader, makePerson, makeUte, makeWaterCart } from './models';
import { wx, wz } from './space';

/** A service vehicle out on the mine, as the view needs it for dust, spray and headlights. */
export interface Rover { kind: Service['kind']; x: number; y: number; z: number; ang: number; moving: boolean }

/** One service vehicle: its round, its model, how far right of the road's middle it keeps, and half its wheelbase (for leaning on a ramp). */
interface Driver { d: Service; g: THREE.Group; side: number; half: number; out: Rover }

/** Someone walking to and fro between two spots, in world units. */
interface Walker { g: THREE.Group; ax: number; az: number; bx: number; bz: number; pace: number; phase: number }

/** The most seconds of the mine's clock the site catches up on in one frame, when the mine has run on without being drawn. */
const CATCH_UP = 240;
/** Seconds between one vehicle leaving the park and the next, at the start. */
const STAGGER = 7;

/** Everything that lives on the site, added to the scene once and moved each frame. */
export function makeLife(scene: THREE.Scene): {
  /** Moves it all on to the mine's time now and hands back where the vehicles are. height gives the ground's height at a point of the world. */
  sync(p: Pit, c: GroundCfg, time: number, height: (x: number, z: number) => number): Rover[];
} {
  const driver = (d: Service, g: THREE.Group, side: number, half: number): Driver => {
    scene.add(g);
    return { d, g, side, half, out: { kind: d.kind, x: 0, y: 0, z: 0, ang: Math.PI, moving: false } };
  };
  // parked north of the workshop yard, in a line from south-west to north-east, so none drives
  // through another on its way out to the pits in the west
  const fleet = [driver(newService('cart', 44, 29, 0.9, 3, 4), makeWaterCart(), 0.45, 0.8), driver(newService('grader', 45, 28, 0.55, 3, 6), makeGrader(), 0.45, 0.9),
    driver(newService('ute', 46, 27, 1.5, 3, 14), makeUte(), 1.1, 0.4), driver(newService('ute', 47, 26, 1.5, 3, 20), makeUte(), 1.1, 0.4)];
  const park = (): void => fleet.forEach((v, n) => { Object.assign(v.d, { at: v.d.home, path: [], s: 0, wait: 3 + n * STAGGER, trips: n, lost: 0 }); v.out.ang = Math.PI; delete v.g.userData.y; });

  // people on foot: between the office and the workshop, at the fuel bay, spotting at the crusher, at the load-out
  const beats: [number, number, number, number, boolean][] = [[45.2, 31.8, 47.6, 31.1, false], [47.4, 30.2, 47.4, 31.9, true], [48.6, 34.1, 50.3, 34.1, false], [44.5, 24.5, 44.5, 25.4, true],
    [58.4, 24.6, 58.4, 26.6, false], [45.9, 29.2, 47.3, 28.1, true], [46.5, 32.0, 47.2, 33.3, false], [52.2, 28.3, 55.4, 28.3, true]];
  const walkers: Walker[] = beats.map(([ax, ay, bx, by, lime], n) => {
    const g = makePerson(lime); scene.add(g);
    return { g, ax: wx(ax), az: wz(ay), bx: wx(bx), bz: wz(by), pace: 0.28 + hash(n, 1, 201) * 0.12, phase: hash(n, 2, 201) * 2 };
  });

  // wedge-tailed eagles turning on the warm air over the country west of the plant
  const eagles = Array.from({ length: 4 }, (_, n) => {
    const left = group(box(0.14, 0.02, 0.75, M.dark, 0, 0, 0.375)), right = group(box(0.14, 0.02, 0.75, M.dark, 0, 0, -0.375));
    const g = group(box(0.5, 0.07, 0.1, M.dark, 0, 0, 0), box(0.2, 0.02, 0.24, M.dark, -0.3, 0, 0), left, right);
    g.traverse(o => { o.castShadow = false; }); g.scale.setScalar(1.6); scene.add(g);
    return { g, left, right, cx: wx(12 + hash(n, 3, 202) * 22), cz: wz(8 + hash(n, 4, 202) * 30), r: 14 + hash(n, 5, 202) * 16, h: 24 + hash(n, 6, 202) * 14, w: (0.05 + hash(n, 7, 202) * 0.04) * (n % 2 ? 1 : -1) };
  });

  let lastT = 0, lastPit: Pit | null = null;
  return {
    sync(p, c, time, height) {
      let dt = Math.min(CATCH_UP, p.t - lastT);
      if (p !== lastPit || dt < 0) { dt = 0; lastPit = p; park(); } // a new mine: everyone back to the park
      lastT = p.t;
      for (const v of fleet) {
        const d = v.d, o = v.out;
        for (let left = dt; left > 0; left -= 0.1) stepService(d, p, c, Math.min(0.1, left));
        const x0 = d.at % NX, y0 = (d.at / NX) | 0;
        let fx = x0 + 0.5, fy = y0 + 0.5, want = o.ang;
        o.moving = d.path.length > 0 && d.wait <= 0;
        if (d.path.length) { const b = d.path[0], dx = b % NX - x0, dy = ((b / NX) | 0) - y0; fx += dx * d.s; fy += dy * d.s; want = Math.atan2(dy, dx); }
        o.ang += Math.atan2(Math.sin(want - o.ang), Math.cos(want - o.ang)) * (dt > 1 ? 1 : 0.2);
        const x = wx(fx) - Math.sin(o.ang) * v.side, z = wz(fy) + Math.cos(o.ang) * v.side, ground = height(x, z), was = v.g.userData.y as number | undefined;
        const y = v.g.userData.y = was === undefined || Math.abs(ground - was) > 2 ? ground : was + (ground - was) * 0.5;
        const cos = Math.cos(o.ang), sin = Math.sin(o.ang), lean = Math.max(-0.6, Math.min(0.6, Math.atan2(height(x + cos * v.half, z + sin * v.half) - height(x - cos * v.half, z - sin * v.half), v.half * 2)));
        (v.g.userData.roll as (dist: number) => void)(dt > 0 ? Math.min(1, Math.hypot(x - o.x, z - o.z)) : 0);
        o.x = x; o.y = y; o.z = z;
        v.g.position.set(x, y, z); v.g.rotation.set(0, -o.ang, v.g.rotation.z + (lean - v.g.rotation.z) * 0.3);
        (v.g.userData.beacon as THREE.Mesh).visible = (p.t * 1.6 + d.home * 0.37) % 1 < 0.5;
      }
      for (const w of walkers) {
        const len = Math.hypot(w.bx - w.ax, w.bz - w.az), lap = (p.t * w.pace / len + w.phase) % 2, there = lap < 1, raw = there ? lap : 2 - lap;
        const u = Math.max(0, Math.min(1, (raw - 0.12) / 0.76)), walking = u > 0 && u < 1; // a pause at each end
        w.g.position.set(w.ax + (w.bx - w.ax) * u, walking ? Math.abs(Math.sin(p.t * 9 + w.phase)) * 0.015 : 0, w.az + (w.bz - w.az) * u);
        w.g.rotation.y = -Math.atan2(w.bz - w.az, w.bx - w.ax) + (there ? 0 : Math.PI);
      }
      for (const e of eagles) {
        const a = time * e.w + e.r, flap = Math.sin(time * 0.9 + e.r) * 0.12 + 0.16;
        e.g.position.set(e.cx + Math.cos(a) * e.r, e.h + Math.sin(time * 0.2 + e.r) * 2, e.cz + Math.sin(a) * e.r);
        e.g.rotation.y = -(a + Math.sign(e.w) * Math.PI / 2);
        e.left.rotation.x = -flap; e.right.rotation.x = flap;
      }
      return fleet.map(v => v.out);
    },
  };
}
