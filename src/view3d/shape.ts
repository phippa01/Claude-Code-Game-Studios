// The shape of the ground, as plain arithmetic (no three.js in here, so it can be tested).
// The rules keep the mine as a grid of flat cells at bench levels; this turns that into the
// land you see: a sloped wall (a batter) lies on the lower cell at every step, a low safety
// berm of loose rock runs along every crest, tipped waste rests at a gentler angle, and a
// haul road climbs a graded ramp. Design: design/game-brief.md (smooth terrain).

import type { Pit } from '../pit/sim';
import { NC, NX, NY } from '../pit/terrain';
import { BENCH, CELL } from './space';

/**
 * Where the ground's mesh has its lines inside one cell, in world units from the cell's west
 * (or north) edge. They sit where the shape bends: the berm's peak, the wall's foot, the middle.
 */
export const SUB = [0, 0.3, 0.75, 1.5, 2.25, 2.7];
/** How far a pit wall leans out over the lower cell for one bench, and how far tipped waste does. */
export const BATTER_RUN = 0.75, FILL_RUN = 1.5;
/** The safety berm along a crest: how far in its peak is, where it ends, and how high it stands. */
export const BERM_PEAK = 0.3, BERM_END = 0.75, BERM_HIGH = 0.26;
/** A ramp between benches: how far back from the cell's middle it starts, and the half width of its running surface. */
export const RAMP_BACK = 0.75, RAMP_HALF = 1.2;

const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];

/** Which part of the land a point is on. */
export const TOP = 0, BATTER = 1, BERM = 2, RAMP = 3;

/** What the haul roads have done to each cell's edges. Bit d is the edge toward neighbour d (east, south, west, north). */
export interface Roads {
  /** A ramp worth drawing climbs from this cell to that neighbour. */
  up: Uint8Array;
  /** Trucks have crossed this edge, so no berm stands on it. */
  open: Uint8Array;
}

/** Roads with nothing driven yet. */
export const newRoads = (): Roads => ({ up: new Uint8Array(NC), open: new Uint8Array(NC) });

/**
 * Works out the roads from where trucks have driven. Every step between benches a truck has
 * crossed opens the berm there; only the busy ones (a real haul road, not a one-off) get a ramp.
 */
export function readRoads(p: Pit, r: Roads): void {
  r.up.fill(0); r.open.fill(0);
  const use = (key: number): number => { const lo = Math.floor(key / NC), hi = key % NC; return p.h[hi] - p.h[lo] === 1 ? Math.min(p.traffic[lo], p.traffic[hi]) : 0; };
  let busiest = 0;
  for (const key of p.ramps) busiest = Math.max(busiest, use(key));
  for (const key of p.ramps) {
    const lo = Math.floor(key / NC), hi = key % NC, dx = hi % NX - lo % NX, dy = ((hi / NX) | 0) - ((lo / NX) | 0);
    const d = DX.findIndex((v, k) => v === dx && DY[k] === dy);
    if (d < 0) continue;
    r.open[lo] |= 1 << d; r.open[hi] |= 1 << ((d + 2) % 4);
    if (use(key) >= Math.max(3, busiest * 0.14)) r.up[lo] |= 1 << d;
  }
}

/** How far a ramp lifts the ground at a point of its cell (x, z from the cell's middle), toward neighbour d. */
function rampLift(x: number, z: number, d: number): number {
  const along = x * DX[d] + z * DY[d], side = Math.abs(z * DX[d] - x * DY[d]);
  if (along <= -RAMP_BACK || side >= CELL / 2) return 0;
  return Math.min(1, (along + RAMP_BACK) / (RAMP_BACK + CELL / 2)) * Math.min(1, (CELL / 2 - side) / (CELL / 2 - RAMP_HALF)) * BENCH;
}

/** The cell a point of the world is in (clamped to the map), as [x, y]. */
const cx = (X: number): number => Math.max(0, Math.min(NX - 1, Math.floor(X / CELL + NX / 2)));
const cy = (Z: number): number => Math.max(0, Math.min(NY - 1, Math.floor(Z / CELL + NY / 2)));

/** True when a point of the world is on the map. */
export const onMap = (X: number, Z: number): boolean => Math.abs(X) <= NX * CELL / 2 && Math.abs(Z) <= NY * CELL / 2;

/**
 * The height a machine stands at: its cell's bench, or the ramp on it. Machines keep to benches
 * and ramps, so walls and berms are left out.
 */
export function benchAt(h: Int8Array, r: Roads, X: number, Z: number): number {
  if (!onMap(X, Z)) return 0;
  const x = cx(X), y = cy(Z), i = y * NX + x, lx = X - (x - NX / 2 + 0.5) * CELL, lz = Z - (y - NY / 2 + 0.5) * CELL;
  let lift = 0;
  if (r.up[i]) for (let d = 0; d < 4; d++) if (r.up[i] & (1 << d)) lift = Math.max(lift, rampLift(lx, lz, d));
  return h[i] * BENCH + lift;
}

/** What surfaceAt found besides the height: the cell the point belongs to (a wall belongs to the higher cell) and the part of the land it is. */
export const found = { owner: -1, part: TOP };

/** The height of the land at a point of the world. It also fills in `found`. Off the map the country is level. */
export function surfaceAt(h: Int8Array, r: Roads, X: number, Z: number): number {
  if (!onMap(X, Z)) { found.owner = -1; found.part = TOP; return 0; }
  const x = cx(X), y = cy(Z), i = y * NX + x, top = h[i] * BENCH;
  let best = top, owner = i, part = TOP;
  // a higher cell nearby leans its wall out over this one
  for (let ny = y - 1; ny <= y + 1; ny++) for (let nx = x - 1; nx <= x + 1; nx++) {
    if (nx < 0 || ny < 0 || nx >= NX || ny >= NY) continue;
    const n = ny * NX + nx;
    if (h[n] <= h[i]) continue;
    const x0 = (nx - NX / 2) * CELL, z0 = (ny - NY / 2) * CELL;
    const ox = Math.max(x0 - X, 0, X - x0 - CELL), oz = Math.max(z0 - Z, 0, Z - z0 - CELL), off = Math.hypot(ox, oz);
    const v = h[n] * BENCH - off * BENCH / (h[n] > 0 ? FILL_RUN : BATTER_RUN);
    if (v > best) { best = v; owner = n; part = off > 0 ? BATTER : TOP; }
  }
  const lx = X - (x - NX / 2 + 0.5) * CELL, lz = Z - (y - NY / 2 + 0.5) * CELL;
  if (r.up[i]) for (let d = 0; d < 4; d++) if (r.up[i] & (1 << d)) {
    const v = top + rampLift(lx, lz, d);
    if (v > top + 1e-6 && v >= best - 1e-6) { best = Math.max(best, v); part = RAMP; }
  }
  if (owner === i && part === TOP && h[i] >= 0) { // a berm along each crest of the pit's rim and the dumps that no truck has crossed; benches in the pit are too narrow for one
    let edge = Infinity;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], ny = y + DY[d];
      if (nx < 0 || ny < 0 || nx >= NX || ny >= NY || h[ny * NX + nx] >= h[i] || (r.open[i] & (1 << d))) continue;
      edge = Math.min(edge, CELL / 2 - (lx * DX[d] + lz * DY[d]));
    }
    if (edge < BERM_END) {
      best = top + BERM_HIGH * (edge < BERM_PEAK ? edge / BERM_PEAK : (BERM_END - edge) / (BERM_END - BERM_PEAK));
      if (edge > 0.02) part = BERM;
    }
  }
  found.owner = owner; found.part = part;
  return best;
}

/**
 * The first cell a ray from the camera lands on, or -1 when it misses the map. The ray is
 * walked in short steps until it goes under the land, then the crossing is narrowed down.
 */
export function castRay(h: Int8Array, r: Roads, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, high: number, low: number): number {
  if (dy >= 0) return -1;
  const STEP = 0.35, t0 = Math.max(0, (high + 0.5 - oy) / dy), t1 = (low - 0.5 - oy) / dy;
  let was = t0;
  for (let t = t0; t <= t1 + STEP; t += STEP) {
    const X = ox + dx * t, Y = oy + dy * t, Z = oz + dz * t;
    if (onMap(X, Z) ? Y <= surfaceAt(h, r, X, Z) : Y <= 0) {
      let a = was, b = t;
      for (let k = 0; k < 8; k++) { const m = (a + b) / 2, mx = ox + dx * m, mz = oz + dz * m; if (oy + dy * m <= (onMap(mx, mz) ? surfaceAt(h, r, mx, mz) : 0)) b = m; else a = m; }
      const hx = ox + dx * b, hz = oz + dz * b;
      if (!onMap(hx, hz)) return -1;
      surfaceAt(h, r, hx, hz);
      return found.owner;
    }
    was = t;
  }
  return -1;
}
