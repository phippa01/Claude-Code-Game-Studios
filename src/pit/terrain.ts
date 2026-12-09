// The ground of the open pit: a block model. The map is a grid of cells; each cell's surface
// sits at a bench level (0 is the natural ground, -1 one bench down, +1 one lift of a waste
// dump up). Under the ground every block is waste rock, iron ore or coal. No browser in here.
// Design: design/game-brief.md (3D pit: benches, strip ratio, haul to crusher, mill and dump).

/** The map in cells, and how many benches deep the block model goes. */
export const NX = 64, NY = 48, NC = NX * NY, DEPTH = 6;
/** The four neighbours of a cell: east, south, west, north. */
export const DX4 = [1, 0, -1, 0], DY4 = [0, 1, 0, -1];

/** What a truckload is. */
export type Kind = 'ore' | 'coal' | 'waste';
/** What a block of the model holds: the numbers in Ground.ore. */
export const WASTE = 0, ORE = 1, COAL = 2;

/**
 * The fixed plant on the east side, in cells. Ore runs west to east: trucks tip at the ROM
 * crusher, a conveyor carries crushed ore to the stockyard, and a second one carries it from
 * there to the load-out over the rail line. The steel mill's site is north of that line.
 */
export const PLANT = {
  /** The cell a truck stands on to tip into the ROM crusher. */
  tip: { x: 45, y: 23 },
  crusher: { x: 46, y: 22, w: 2, h: 2 },
  /** The stockyard: crushed ore in piles, between the two conveyors. */
  stockpile: { x: 53, y: 19, w: 3, h: 8 },
  /** The row the conveyors and the load-out sit on. */
  lineY: 23,
  railX: 60,
  /** The steel mill's site, and the cell a truck stands on to tip coal into its bunker. */
  mill: { x: 50, y: 10, w: 6, h: 5 },
  coalTip: { x: 49, y: 12 },
  /** The row the steel leaves the mill on, to its bay by the track. */
  steelY: 17,
  /** Where bought machines arrive, and the workshop beside it. */
  yard: { x: 46, y: 30 },
  workshop: { x: 48, y: 30, w: 4, h: 3 },
  /** Ground kept clear for the plant: no digging or dumping. */
  apron: { x: 43, y: 8, w: 17, h: 27 },
};

/** The values the ground's rules read from data/config.json. */
export interface GroundCfg {
  dump_max_height: number;
  haul_speed: number;
  haul_loaded_factor: number;
  haul_uphill_factor: number;
  haul_downhill_factor: number;
}

/** The ground itself. */
export interface Ground {
  /** Each cell's surface level in benches. */
  h: Int8Array;
  /** The block model: what the block at [cell * DEPTH + depth] holds (WASTE, ORE or COAL). */
  ore: Uint8Array;
  /** How rich each block of the model is, 0 to 255: an ore block's grade lies that far between the poorest and the richest ore. */
  rich: Uint8Array;
  /** Buildings and track: nothing drives, digs or dumps here. */
  solid: Uint8Array;
  /** Ground kept as it is (the plant's apron, the map's edge): driven on, never dug or dumped on. */
  keep: Uint8Array;
}

/** A cell's place in the flat arrays. */
export const cell = (x: number, y: number): number => y * NX + x;
/** True when the cell is on the map. */
export const inGrid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < NX && y < NY;

/** A small seeded generator (mulberry32) for building the orebody. */
export function makeRng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The block model. The iron orebody is a lens that outcrops in a few cells at the surface and
 * widens with depth, so the richest ore is deepest and under the most waste. The coal is a
 * seam: a small outcrop to the north-west, then a wide, thin sheet one and two benches down,
 * so it is shallow ground with little waste over it. A second iron orebody lies in the
 * south-west corner: smaller and richer, and blind (nothing of it shows at the surface), so it is found
 * with the survey and reached by stripping, a long haul from the plant. The same seed gives the same ground.
 */
export function makeOre(seed: number): Uint8Array {
  let rng = makeRng(seed);
  const ore = new Uint8Array(NC * DEPTH);
  const lens = (what: number, d: number, cx: number, cy: number, rx: number, ry: number): void => {
    for (let y = 1; y < NY - 1; y++) for (let x = 1; x < NX - 1; x++) {
      const e = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + (rng() - 0.5) * 0.35;
      if (e < 1 && !ore[cell(x, y) * DEPTH + d]) ore[cell(x, y) * DEPTH + d] = what;
    }
  };
  const cx0 = 20 + Math.floor(rng() * 4), cy0 = 27 + Math.floor(rng() * 4);
  for (let d = 0; d < DEPTH; d++) lens(ORE, d, cx0 + 0.6 * d, cy0 - 0.3 * d, d === 0 ? 1.6 : 2.4 + 1.3 * d, d === 0 ? 1.3 : 1.9 + 1.0 * d);
  const kx = 15 + Math.floor(rng() * 4), ky = 8 + Math.floor(rng() * 2);
  lens(COAL, 0, kx, ky, 2.3, 1.3); lens(COAL, 1, kx + 0.5, ky, 8, 4.4); lens(COAL, 2, kx + 1.5, ky + 0.3, 9.5, 5);
  const b = secondBody(seed);
  rng = makeRng(seed ^ 0x2b0d7); // its own numbers, so the first orebody and the coal stay as they were
  for (let d = SECOND_TOP; d < DEPTH; d++) { const [rx, ry] = secondSize(d); lens(ORE, d, b.x, b.y, rx, ry); }
  return ore;
}

/** The bench the second orebody starts at: under this many benches of waste. */
export const SECOND_TOP = 2;
/** The middle of the second, buried orebody: in the south-west corner, clear of the first pit and a long haul from the plant. */
export function secondBody(seed: number): { x: number; y: number } {
  const rng = makeRng(seed ^ 0x51ed);
  return { x: 9 + Math.floor(rng() * 3), y: 40 + Math.floor(rng() * 2) };
}
/** How far the second orebody reaches east-west and north-south at a depth. */
const secondSize = (d: number): [number, number] => [2.6 + 0.9 * (d - SECOND_TOP), 1.9 + 0.55 * (d - SECOND_TOP)];

/**
 * How rich every block is. Richness drifts across the map in slow patches and climbs with
 * depth, so the best ore is deepest, under the most waste. The same seed gives the same ground.
 */
export function makeRich(seed: number): Uint8Array {
  const rng = makeRng(seed ^ 0x51f15e), rich = new Uint8Array(NC * DEPTH), GRID = 5, gw = Math.ceil(NX / GRID) + 2, gh = Math.ceil(NY / GRID) + 2;
  for (let d = 0; d < DEPTH; d++) {
    const lattice = Array.from({ length: gw * gh }, () => rng());
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
      const fx = x / GRID, fy = y / GRID, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy, at = (a: number, b: number): number => lattice[(iy + b) * gw + ix + a];
      const patch = at(0, 0) * (1 - u) * (1 - v) + at(1, 0) * u * (1 - v) + at(0, 1) * (1 - u) * v + at(1, 1) * u * v;
      rich[cell(x, y) * DEPTH + d] = Math.round(255 * Math.max(0, Math.min(1, 0.08 + 0.11 * d + 0.62 * patch + (rng() - 0.5) * 0.12)));
    }
  }
  // the second orebody is the richest ground on the map, richer still with depth
  const b = secondBody(seed);
  for (let d = SECOND_TOP; d < DEPTH; d++) {
    const [rx, ry] = secondSize(d);
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) if (((x - b.x) / (rx + 1)) ** 2 + ((y - b.y) / (ry + 1)) ** 2 < 1) rich[cell(x, y) * DEPTH + d] = Math.max(rich[cell(x, y) * DEPTH + d], Math.min(255, 205 + 12 * d));
  }
  return rich;
}

/** Fresh ground for a seed: flat, with the plant's footprint and apron marked. */
export function makeGround(seed: number): Ground {
  const g: Ground = { h: new Int8Array(NC), ore: makeOre(seed), rich: makeRich(seed), solid: new Uint8Array(NC), keep: new Uint8Array(NC) };
  const fill = (a: Uint8Array, r: { x: number; y: number; w: number; h: number }): void => {
    for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) if (inGrid(r.x + i, r.y + j)) a[cell(r.x + i, r.y + j)] = 1;
  };
  fill(g.keep, PLANT.apron);
  for (const r of [PLANT.crusher, PLANT.stockpile, PLANT.mill, PLANT.workshop]) fill(g.solid, r);
  for (let y = 0; y < NY; y++) { g.solid[cell(PLANT.railX, y)] = 1; for (let x = PLANT.railX; x < NX; x++) g.keep[cell(x, y)] = 1; }
  for (let x = 0; x < NX; x++) { g.keep[cell(x, 0)] = 1; g.keep[cell(x, NY - 1)] = 1; }
  for (let y = 0; y < NY; y++) { g.keep[cell(0, y)] = 1; g.keep[cell(NX - 1, y)] = 1; }
  // nothing to mine under the plant
  for (let i = 0; i < NC; i++) if (g.keep[i]) for (let d = 0; d < DEPTH; d++) g.ore[i * DEPTH + d] = WASTE;
  return g;
}

/** What the next block dug from this cell would be. Ground lifted by dumping is waste. */
export function blockKind(g: Ground, i: number): Kind {
  const h = g.h[i];
  if (h > 0 || h <= -DEPTH) return 'waste';
  const v = g.ore[i * DEPTH - h];
  return v === ORE ? 'ore' : v === COAL ? 'coal' : 'waste';
}

/**
 * Benches of other ground above the first ore (or, with what = COAL, coal) under this cell:
 * 0 when it is the next block, -1 when there is none.
 */
export function oreBelow(g: Ground, i: number, what: number = ORE): number {
  const top = Math.max(0, -g.h[i]);
  if (g.h[i] > 0) return -1;
  for (let d = top; d < DEPTH; d++) if (g.ore[i * DEPTH + d] === what) return d - top;
  return -1;
}

/**
 * Why this cell cannot be dug one bench down, or '' when it can. The wall rule is the heart
 * of an open pit: a wall may only step down one bench at a time, so no neighbour may stand
 * higher than the cell being dug. To go deeper the pit has to get wider.
 */
export function whyNotMine(g: Ground, i: number): string {
  if (g.solid[i] || g.keep[i]) return 'This ground is kept for the plant';
  if (g.h[i] <= -DEPTH) return 'This is the bottom of the pit';
  const x = i % NX, y = (i / NX) | 0;
  for (let d = 0; d < 4; d++) {
    const nx = x + DX4[d], ny = y + DY4[d];
    if (inGrid(nx, ny) && g.h[cell(nx, ny)] > g.h[i]) return 'Wall too steep: dig the higher ground beside it first';
  }
  return '';
}

/** Why waste cannot be tipped on this cell to lift it, or '' when it can: the mirror of the wall rule. */
export function whyNotDump(g: Ground, i: number, maxHeight: number): string {
  if (g.solid[i] || g.keep[i]) return 'This ground is kept for the plant';
  if (g.h[i] < 0) return 'Not in the pit';
  if (g.h[i] >= maxHeight) return 'This part of the dump is at full height';
  const x = i % NX, y = (i / NX) | 0;
  for (let d = 0; d < 4; d++) {
    const nx = x + DX4[d], ny = y + DY4[d];
    if (inGrid(nx, ny) && g.h[cell(nx, ny)] < g.h[i]) return 'Too steep: the ground beside it is lower';
  }
  return '';
}

/** Seconds for a truck to drive from one cell to the next: slower loaded, slower still uphill. */
export function moveTime(g: Ground, from: number, to: number, loaded: boolean, c: GroundCfg): number {
  const dh = g.h[to] - g.h[from];
  let f = dh > 0 ? c.haul_uphill_factor : dh < 0 ? c.haul_downhill_factor : 1;
  if (loaded) f *= c.haul_loaded_factor;
  return f / c.haul_speed;
}

/** True when a machine can drive from one cell to its neighbour: no building, and at most one bench of step. */
export function canDrive(g: Ground, from: number, to: number): boolean {
  return !g.solid[to] && Math.abs(g.h[to] - g.h[from]) <= 1;
}

/** Driving time from one cell to every cell it can reach, and the way back along the quickest route. */
export interface Field { time: Float64Array; prev: Int32Array }

/** The quickest driving time from a cell to everywhere (Dijkstra over the grid). */
export function driveField(g: Ground, from: number, loaded: boolean, c: GroundCfg): Field {
  const time = new Float64Array(NC).fill(Infinity), prev = new Int32Array(NC).fill(-1);
  const heapT: number[] = [], heapI: number[] = [];
  const push = (t: number, i: number): void => {
    let k = heapT.length; heapT.push(t); heapI.push(i);
    while (k > 0) { const p = (k - 1) >> 1; if (heapT[p] <= t) break; heapT[k] = heapT[p]; heapI[k] = heapI[p]; k = p; }
    heapT[k] = t; heapI[k] = i;
  };
  const pop = (): number => {
    const top = heapI[0], t = heapT.pop()!, i = heapI.pop()!;
    if (heapT.length) {
      let k = 0; const n = heapT.length;
      for (;;) { let ch = 2 * k + 1; if (ch >= n) break; if (ch + 1 < n && heapT[ch + 1] < heapT[ch]) ch++; if (heapT[ch] >= t) break; heapT[k] = heapT[ch]; heapI[k] = heapI[ch]; k = ch; }
      heapT[k] = t; heapI[k] = i;
    }
    return top;
  };
  time[from] = 0; push(0, from);
  while (heapT.length) {
    const t0 = heapT[0], i = pop();
    if (t0 > time[i]) continue;
    const x = i % NX, y = (i / NX) | 0;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX4[d], ny = y + DY4[d];
      if (!inGrid(nx, ny)) continue;
      const j = cell(nx, ny);
      if (!canDrive(g, i, j)) continue;
      const t = t0 + moveTime(g, i, j, loaded, c);
      if (t < time[j]) { time[j] = t; prev[j] = i; push(t, j); }
    }
  }
  return { time, prev };
}

/** The cells to drive through to reach a cell, from a field: empty when already there, null when it cannot be reached. */
export function pathFrom(f: Field, to: number): number[] | null {
  if (f.time[to] === Infinity) return null;
  const path: number[] = [];
  for (let k = to; f.prev[k] >= 0; k = f.prev[k]) path.unshift(k);
  return path;
}
