// The open-pit mine as a simulation: shovels dig marked ground bench by bench and load haul
// trucks; trucks take ore to the ROM crusher and waste rock to the waste dump; crushed ore
// goes to a stockpile and leaves by train, which is when it is paid for. No browser in here:
// the 3D view (src/view3d/) only draws this state. Design: design/game-brief.md.

import {
  DX4, DY4, NC, NX, PLANT, blockKind, canDrive, cell, driveField, inGrid, makeGround, moveTime, pathFrom,
  whyNotDump, whyNotMine,
} from './terrain';
import type { Field, Ground, GroundCfg, Kind } from './terrain';

/** Every value the simulation reads from data/config.json. */
export interface PitCfg extends GroundCfg {
  pit_start_money: number;
  price_ore_t: number;
  truck_payload_t: number;
  cost_shovel: number;
  cost_haul_truck: number;
  sell_back: number;
  upkeep_shovel: number;
  upkeep_haul_truck: number;
  upkeep_plant: number;
  block_loads: number;
  shovel_load_time: number;
  shovel_speed: number;
  haul_dump_time: number;
  haul_reroute_wait: number;
  plant_hopper: number;
  plant_rate: number;
  stockpile_capacity: number;
  train_interval: number;
  train_travel: number;
  train_capacity: number;
  train_load_rate: number;
  train_wait: number;
  contract1_loads: number;
  contract1_reward: number;
  contract2_loads: number;
  contract2_reward: number;
  contract3_loads: number;
  contract3_reward: number;
}

/** A shovel: it stands beside the block it digs and loads the truck beside it. */
export interface Shovel {
  id: number;
  x: number; y: number;
  /** How far it is towards the next cell of its path, 0 to 1. */
  s: number;
  path: number[];
  /** The cell it is digging, and the cell it stands on to dig it; -1 when it has no work. */
  tgt: number; stand: number;
  st: 'idle' | 'moving' | 'waiting' | 'loading';
  /** Seconds into the load in progress, or until it looks for work again. */
  t: number;
  /** The share of the last half minute it spent loading, 0 to 1. */
  util: number;
  /** Trucks at this shovel, the first being loaded. */
  queue: number[];
  note: string;
  ang: number;
}

/** A haul truck: one load at a time, ore to the crusher or waste to the dump. */
export interface Truck {
  id: number;
  x: number; y: number;
  s: number;
  path: number[];
  st: 'idle' | 'toShovel' | 'atShovel' | 'toCrusher' | 'atCrusher' | 'toDump' | 'atDump';
  load: Kind | null;
  /** The shovel's id, or the dump cell, it is heading for; -1 for none. */
  tgt: number;
  t: number;
  /** Seconds it has waited in a queue. */
  wait: number;
  /** How far its tray is raised, 0 to 1. */
  tip: number;
  note: string;
  ang: number;
}

/** The ore train. */
export interface Train {
  st: 'away' | 'in' | 'loading' | 'out';
  t: number;
  load: number;
  acc: number;
  wait: number;
}

/** The whole mine. */
export interface Pit extends Ground {
  seed: number;
  t: number;
  money: number;
  earned: number;
  /** Income in each of the last 60 seconds, for profit per minute. */
  inc: number[];
  sec: number;
  /** Cells marked to dig, and cells marked as waste dump. */
  plan: Uint8Array;
  dump: Uint8Array;
  /** Loads left in the block being dug at a cell (0 means untouched), and loads tipped towards a dump cell's next lift. */
  left: Uint8Array;
  fill: Uint8Array;
  /** How many trucks have driven over each cell, and the steps between benches they have used (low cell * NC + high cell). */
  traffic: Uint16Array;
  ramps: Set<number>;
  /** Goes up whenever the ground or its marks change, so the view knows to rebuild. */
  ver: number;
  shovels: Shovel[];
  trucks: Truck[];
  nextId: number;
  /** The ROM crusher: loads in its hopper, progress on the load being crushed, trucks at the tip. */
  hopper: number;
  crush: number;
  tipQueue: number[];
  /** Loads on the stockpile. */
  stock: number;
  train: Train;
  /** Loads dug so far, and loads of ore shipped. */
  moved: { ore: number; waste: number };
  shipped: number;
  /** The contract being filled (0-2), loads shipped towards it, and whether all are done. */
  order: number;
  prog: number;
  won: boolean;
  banner: { t: number; title: string; sub: string } | null;
  /** What happened this step, for sound: 'load', 'tip', 'cash', 'order'. */
  events: string[];
}

/** The contracts, by their config keys. */
export const CONTRACTS: { n: keyof PitCfg; r: keyof PitCfg }[] = [
  { n: 'contract1_loads', r: 'contract1_reward' },
  { n: 'contract2_loads', r: 'contract2_reward' },
  { n: 'contract3_loads', r: 'contract3_reward' },
];

const TIP = cell(PLANT.tip.x, PLANT.tip.y), YARD = cell(PLANT.yard.x, PLANT.yard.y);

/** A new mine: untouched ground, no machines, the plant waiting. */
export function newPit(c: PitCfg, seed: number): Pit {
  return {
    ...makeGround(seed), seed, t: 0, money: c.pit_start_money, earned: 0, inc: new Array(60).fill(0), sec: 0,
    plan: new Uint8Array(NC), dump: new Uint8Array(NC), left: new Uint8Array(NC), fill: new Uint8Array(NC),
    traffic: new Uint16Array(NC), ramps: new Set(), ver: 1, shovels: [], trucks: [], nextId: 1,
    hopper: 0, crush: 0, tipQueue: [], stock: 0, train: { st: 'away', t: 0, load: 0, acc: 0, wait: 0 },
    moved: { ore: 0, waste: 0 }, shipped: 0, order: 0, prog: 0, won: false, banner: null, events: [],
  };
}

// ---- What the player does ------------------------------------------------------------------

/** Marks a cell to dig, or clears the mark. Returns why not, or ''. */
export function markDig(p: Pit, i: number, on: boolean): string {
  if (!on) { if (p.plan[i]) { p.plan[i] = 0; p.ver++; } return ''; }
  if (p.solid[i] || p.keep[i]) return 'This ground is kept for the plant';
  if (p.dump[i] || p.h[i] > 0) return 'This is waste dump: clear the dump mark first';
  if (!p.plan[i]) { p.plan[i] = 1; p.ver++; }
  return '';
}

/** Marks a cell as waste dump, or clears the mark. Returns why not, or ''. */
export function markDump(p: Pit, i: number, on: boolean): string {
  if (!on) { if (p.dump[i]) { p.dump[i] = 0; p.ver++; } return ''; }
  if (p.solid[i] || p.keep[i]) return 'This ground is kept for the plant';
  if (p.plan[i] || p.h[i] < 0) return 'This is pit: waste goes on ground you will not mine';
  if (!p.dump[i]) { p.dump[i] = 1; p.ver++; }
  return '';
}

/** Buys a shovel, delivered to the yard. Returns why not, or ''. */
export function buyShovel(p: Pit, c: PitCfg): string {
  if (p.money < c.cost_shovel) return 'Not enough cash for a shovel';
  p.money -= c.cost_shovel;
  p.shovels.push({ id: p.nextId++, x: PLANT.yard.x, y: PLANT.yard.y, s: 0, path: [], tgt: -1, stand: -1, st: 'idle', t: 0, util: 0, queue: [], note: '', ang: Math.PI });
  return '';
}

/** Buys a haul truck, delivered to the yard. Returns why not, or ''. */
export function buyTruck(p: Pit, c: PitCfg): string {
  if (p.money < c.cost_haul_truck) return 'Not enough cash for a haul truck';
  p.money -= c.cost_haul_truck;
  p.trucks.push({ id: p.nextId++, x: PLANT.yard.x, y: PLANT.yard.y, s: 0, path: [], st: 'idle', load: null, tgt: -1, t: 0, wait: 0, tip: 0, note: '', ang: Math.PI });
  return '';
}

function leaveQueues(p: Pit, id: number): void {
  for (const sh of p.shovels) { const k = sh.queue.indexOf(id); if (k >= 0) sh.queue.splice(k, 1); }
  const k = p.tipQueue.indexOf(id); if (k >= 0) p.tipQueue.splice(k, 1);
}

/** Sells a haul truck for part of its price: an empty one if there is one. Returns why not, or ''. */
export function sellTruck(p: Pit, c: PitCfg): string {
  if (!p.trucks.length) return 'No haul truck to sell';
  let k = -1;
  for (let i = p.trucks.length - 1; i >= 0; i--) if (!p.trucks[i].load) { k = i; break; }
  if (k < 0) k = p.trucks.length - 1;
  leaveQueues(p, p.trucks[k].id);
  p.trucks.splice(k, 1);
  p.money += c.cost_haul_truck * c.sell_back;
  return '';
}

/** Sells the newest shovel for part of its price. Returns why not, or ''. */
export function sellShovel(p: Pit, c: PitCfg): string {
  const sh = p.shovels.pop();
  if (!sh) return 'No shovel to sell';
  p.money += c.cost_shovel * c.sell_back;
  return '';
}

// ---- Reading the mine ----------------------------------------------------------------------

/** Running costs in $ a second: the plant, every shovel and every truck, working or not. */
export function upkeep(p: Pit, c: PitCfg): number {
  return c.upkeep_plant + p.shovels.length * c.upkeep_shovel + p.trucks.length * c.upkeep_haul_truck;
}

/** Waste loads moved for each load of ore: the strip ratio so far. */
export function stripRatio(p: Pit): number {
  return p.moved.ore > 0 ? p.moved.waste / p.moved.ore : 0;
}

/** Dollars for one truckload of ore on the train. */
export const loadValue = (c: PitCfg): number => c.truck_payload_t * c.price_ore_t;

// ---- Moving ---------------------------------------------------------------------------------

/** Drives a machine along its path for dt seconds. True when it has no path left. */
function advance(p: Pit, v: { x: number; y: number; s: number; path: number[]; ang: number }, dt: number, timeFor: (from: number, to: number) => number, truck: boolean): boolean {
  while (v.path.length) {
    const from = cell(v.x, v.y), to = v.path[0];
    if (!canDrive(p, from, to)) { v.path = []; v.s = 0; return true; }
    const T = timeFor(from, to);
    v.ang = Math.atan2(((to / NX) | 0) - v.y, to % NX - v.x);
    v.s += dt / T;
    if (v.s < 1) return false;
    dt = (v.s - 1) * T; v.s = 0;
    v.x = to % NX; v.y = (to / NX) | 0; v.path.shift();
    if (truck) {
      if (p.traffic[to] < 65535) p.traffic[to]++;
      if (p.h[from] !== p.h[to]) { const lo = p.h[from] < p.h[to] ? from : to, hi = lo === from ? to : from; p.ramps.add(lo * NC + hi); }
    }
  }
  return true;
}

// ---- Shovels --------------------------------------------------------------------------------

/**
 * The best block for a shovel to dig next. Exposed ore comes first (ore pays, waste only
 * costs). Among waste, the block nearest to marked ore that a wall still blocks: that is the
 * waste that uncovers ore soonest, and digging it rings the ore with benches. Then the
 * highest bench, then the nearest.
 */
function pickWork(p: Pit, sh: Shovel, f: Field): { tgt: number; stand: number } | null {
  const blocked: number[] = [];
  for (let i = 0; i < NC; i++) if (p.plan[i] && blockKind(p, i) === 'ore' && whyNotMine(p, i)) blocked.push(i);
  let best: { tgt: number; stand: number } | null = null, bo = 0, bd = Infinity, bh = -99, bt = Infinity;
  const here = cell(sh.x, sh.y);
  for (let i = 0; i < NC; i++) {
    if (!p.plan[i] || whyNotMine(p, i)) continue;
    if (p.shovels.some(o => o !== sh && (o.tgt === i || o.stand === i))) continue;
    const x = i % NX, y = (i / NX) | 0, ore = blockKind(p, i) === 'ore' ? 1 : 0, h = p.h[i];
    let dist = 0;
    if (!ore && blocked.length) { dist = Infinity; for (const b of blocked) dist = Math.min(dist, Math.abs(b % NX - x) + Math.abs(((b / NX) | 0) - y)); }
    if (ore < bo || (ore === bo && (dist > bd || (dist === bd && h < bh)))) continue;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX4[d], ny = y + DY4[d];
      if (!inGrid(nx, ny)) continue;
      const n = cell(nx, ny);
      if (p.solid[n] || f.time[n] === Infinity || p.shovels.some(o => o !== sh && (o.stand === n || o.tgt === n))) continue;
      const t = f.time[n] + (n === here ? 0 : 0.01);
      if (ore > bo || dist < bd || h > bh || t < bt) { bo = ore; bd = dist; bh = h; bt = t; best = { tgt: i, stand: n }; }
    }
  }
  return best;
}

function stepShovel(p: Pit, c: PitCfg, sh: Shovel, dt: number): void {
  let loading = false;
  const valid = sh.tgt >= 0 && p.plan[sh.tgt] && !whyNotMine(p, sh.tgt);
  if (!valid) {
    sh.tgt = -1; sh.stand = -1; sh.st = 'idle';
    for (const id of sh.queue) { const tr = p.trucks.find(o => o.id === id); if (tr) { tr.st = 'idle'; tr.t = 0; tr.tgt = -1; } }
    sh.queue = [];
    sh.t -= dt;
    if (sh.t <= 0) {
      sh.t = 0.5;
      const f = driveField(p, cell(sh.x, sh.y), false, c);
      const w = pickWork(p, sh, f);
      if (w) { sh.tgt = w.tgt; sh.stand = w.stand; sh.path = pathFrom(f, w.stand) ?? []; sh.s = 0; sh.t = 0; sh.note = ''; }
      else {
        let marked = false;
        for (let i = 0; i < NC; i++) if (p.plan[i]) { marked = true; break; }
        sh.note = marked ? 'Boxed in: widen the dig area to go deeper' : 'No ground marked to dig';
      }
    }
  }
  if (sh.tgt >= 0) {
    const at = cell(sh.x, sh.y) === sh.stand && sh.s === 0;
    if (!at) {
      if (!sh.path.length) { const f = driveField(p, cell(sh.x, sh.y), false, c); sh.path = pathFrom(f, sh.stand) ?? []; if (!sh.path.length) { sh.tgt = -1; sh.stand = -1; } }
      sh.st = 'moving';
      advance(p, sh, dt, () => 1 / c.shovel_speed, false);
    } else {
      const tx = sh.tgt % NX, ty = (sh.tgt / NX) | 0;
      sh.ang = Math.atan2(ty - sh.y, tx - sh.x);
      const head = sh.queue.length ? p.trucks.find(o => o.id === sh.queue[0]) : undefined;
      if (head) {
        sh.st = 'loading'; loading = true;
        sh.t += dt;
        if (sh.t >= c.shovel_load_time) {
          sh.t = 0;
          const kind = blockKind(p, sh.tgt);
          head.load = kind; p.moved[kind]++;
          const left = (p.left[sh.tgt] || c.block_loads) - 1;
          p.left[sh.tgt] = left;
          if (left <= 0) { p.h[sh.tgt]--; p.ver++; if (whyNotMine(p, sh.tgt) === 'This is the bottom of the pit') p.plan[sh.tgt] = 0; }
          sh.queue.shift();
          head.st = 'idle'; head.t = 0; head.tgt = -1; head.wait = 0;
          p.events.push('load');
        }
      } else { sh.st = 'waiting'; sh.t = 0; }
    }
  }
  sh.util += ((loading ? 1 : 0) - sh.util) * Math.min(1, dt / 30);
}

// ---- Trucks ---------------------------------------------------------------------------------

/** Sends an empty truck to the shovel where it will be loaded soonest: the drive, then the trucks ahead. */
function seekShovel(p: Pit, c: PitCfg, tr: Truck, f: Field, not?: Shovel): boolean {
  let best: Shovel | null = null, bw = Infinity;
  for (const sh of p.shovels) {
    if (sh === not || sh.tgt < 0 || f.time[sh.stand] === Infinity) continue;
    let ahead = sh.queue.length;
    for (const o of p.trucks) if (o !== tr && o.st === 'toShovel' && o.tgt === sh.id) ahead++;
    const w = f.time[sh.stand] + ahead * c.shovel_load_time;
    if (w < bw) { bw = w; best = sh; }
  }
  if (!best) return false;
  tr.st = 'toShovel'; tr.tgt = best.id; tr.path = pathFrom(f, best.stand) ?? []; tr.s = 0; tr.note = ''; tr.wait = 0;
  return true;
}

/** Sends a loaded truck to the dump cell to tip on: the lowest part of the dump, then the nearest. */
function seekDump(p: Pit, c: PitCfg, tr: Truck, f: Field): boolean {
  let best = -1, bh = 99, bt = Infinity;
  for (let i = 0; i < NC; i++) {
    if (!p.dump[i] || p.h[i] > bh || f.time[i] === Infinity || whyNotDump(p, i, c.dump_max_height)) continue;
    if (p.h[i] < bh || f.time[i] < bt) { bh = p.h[i]; bt = f.time[i]; best = i; }
  }
  if (best < 0) return false;
  tr.st = 'toDump'; tr.tgt = best; tr.path = pathFrom(f, best) ?? []; tr.s = 0; tr.note = '';
  return true;
}

function stepTruck(p: Pit, c: PitCfg, tr: Truck, dt: number): void {
  const here = cell(tr.x, tr.y);
  const drive = (): boolean => advance(p, tr, dt, (a, b) => moveTime(p, a, b, tr.load !== null, c), true);
  let tipping = false;
  switch (tr.st) {
    case 'idle': {
      tr.t -= dt;
      if (tr.t > 0) break;
      tr.t = 1;
      const f = driveField(p, here, tr.load !== null, c);
      if (tr.load === 'ore') {
        const path = pathFrom(f, TIP);
        if (path) { tr.st = 'toCrusher'; tr.path = path; tr.s = 0; tr.note = ''; } else tr.note = 'No way to the crusher';
      } else if (tr.load === 'waste') {
        if (!seekDump(p, c, tr, f)) tr.note = 'No waste dump with room: mark more WASTE DUMP';
      } else if (!seekShovel(p, c, tr, f)) {
        tr.note = p.shovels.length ? 'No shovel has ground to dig' : 'No shovel to load it';
        if (here !== YARD && !tr.path.length) { tr.path = pathFrom(f, YARD) ?? []; tr.s = 0; }
      }
      if (tr.st === 'idle' && tr.path.length) drive();
      break;
    }
    case 'toShovel': {
      const sh = p.shovels.find(o => o.id === tr.tgt);
      if (!sh || sh.tgt < 0) { tr.st = 'idle'; tr.t = 0; tr.tgt = -1; break; }
      if (here === sh.stand && tr.s === 0) { tr.path = []; tr.st = 'atShovel'; tr.wait = 0; if (!sh.queue.includes(tr.id)) sh.queue.push(tr.id); break; }
      if (!tr.path.length || tr.path[tr.path.length - 1] !== sh.stand) {
        const path = pathFrom(driveField(p, here, false, c), sh.stand);
        if (!path) { tr.st = 'idle'; tr.t = 1; tr.tgt = -1; break; }
        tr.path = path;
      }
      drive();
      break;
    }
    case 'atShovel': {
      const sh = p.shovels.find(o => o.id === tr.tgt);
      if (!sh || sh.stand !== here) { leaveQueues(p, tr.id); tr.st = 'idle'; tr.t = 0; tr.tgt = -1; break; }
      const place = sh.queue.indexOf(tr.id);
      if (place > 0) {
        tr.wait += dt;
        if (tr.wait >= c.haul_reroute_wait) { // queued too long: is another shovel quicker?
          tr.wait = 0;
          const f = driveField(p, here, false, c);
          let other = Infinity;
          for (const o of p.shovels) if (o !== sh && o.tgt >= 0) { let ahead = o.queue.length; for (const q of p.trucks) if (q.st === 'toShovel' && q.tgt === o.id) ahead++; other = Math.min(other, f.time[o.stand] + ahead * c.shovel_load_time); }
          if (other < place * c.shovel_load_time) { leaveQueues(p, tr.id); seekShovel(p, c, tr, f, sh); }
        }
      }
      break;
    }
    case 'toCrusher':
      if (!tr.path.length && !(here === TIP && tr.s === 0)) { tr.st = 'idle'; tr.t = 0; break; }
      if (drive() && cell(tr.x, tr.y) === TIP) { tr.st = 'atCrusher'; tr.t = 0; tr.wait = 0; if (!p.tipQueue.includes(tr.id)) p.tipQueue.push(tr.id); }
      break;
    case 'atCrusher':
      if (p.tipQueue[0] !== tr.id) { tr.wait += dt; break; }
      tr.ang = Math.atan2(PLANT.crusher.y + 1 - tr.y - 0.5, PLANT.crusher.x - tr.x) + Math.PI; // back up to the hopper
      if (p.hopper < c.plant_hopper) {
        tipping = true; tr.t += dt;
        if (tr.t >= c.haul_dump_time) { p.hopper++; tr.load = null; p.tipQueue.shift(); tr.st = 'idle'; tr.t = 0; p.events.push('tip'); }
      } else tr.wait += dt;
      break;
    case 'toDump':
      if (whyNotDump(p, tr.tgt, c.dump_max_height) || !p.dump[tr.tgt]) { tr.st = 'idle'; tr.t = 0; tr.path = []; tr.s = 0; break; }
      if (!tr.path.length && !(here === tr.tgt && tr.s === 0)) { tr.st = 'idle'; tr.t = 0; break; }
      if (drive() && cell(tr.x, tr.y) === tr.tgt) { tr.st = 'atDump'; tr.t = 0; }
      break;
    case 'atDump':
      tipping = true; tr.t += dt;
      if (tr.t >= c.haul_dump_time) {
        tr.load = null;
        if (++p.fill[here] >= c.block_loads && !whyNotDump(p, here, c.dump_max_height)) { p.fill[here] = 0; p.h[here]++; p.ver++; }
        tr.st = 'idle'; tr.t = 0; p.events.push('tip');
      }
      break;
  }
  tr.tip = tipping ? Math.min(1, tr.tip + dt * 2) : Math.max(0, tr.tip - dt * 2.5);
}

// ---- The plant, the train, the money --------------------------------------------------------

function sellLoad(p: Pit, c: PitCfg): void {
  const v = loadValue(c);
  p.money += v; p.earned += v; p.inc[p.sec % 60] += v; p.shipped++;
  if (p.won) return;
  p.prog++;
  const ord = CONTRACTS[p.order];
  if (p.prog >= c[ord.n]) {
    p.money += c[ord.r]; p.earned += c[ord.r];
    p.banner = { t: 6, title: `CONTRACT ${p.order + 1} FILLED`, sub: `Bonus paid: $${Math.round(c[ord.r]).toLocaleString('en-US')}` };
    p.events.push('order');
    if (p.order >= CONTRACTS.length - 1) p.won = true; else { p.order++; p.prog = 0; }
  }
}

function stepPlant(p: Pit, c: PitCfg, dt: number): void {
  if (p.hopper > 0 && p.stock < c.stockpile_capacity) {
    p.crush += c.plant_rate * dt;
    if (p.crush >= 1) { p.crush -= 1; p.hopper--; p.stock++; }
  }
  const tn = p.train;
  tn.t += dt;
  if (tn.st === 'away' && tn.t >= c.train_interval) { tn.st = 'in'; tn.t = 0; }
  else if (tn.st === 'in' && tn.t >= c.train_travel) { tn.st = 'loading'; tn.t = 0; tn.load = 0; tn.acc = 0; tn.wait = 0; }
  else if (tn.st === 'loading') {
    if (p.stock > 0 && tn.load < c.train_capacity) {
      tn.wait = 0; tn.acc += c.train_load_rate * dt;
      while (tn.acc >= 1 && p.stock > 0 && tn.load < c.train_capacity) { tn.acc -= 1; p.stock--; tn.load++; sellLoad(p, c); p.events.push('cash'); }
    } else tn.wait += dt;
    if (tn.load >= c.train_capacity || tn.wait >= c.train_wait) { tn.st = 'out'; tn.t = 0; }
  } else if (tn.st === 'out' && tn.t >= c.train_travel) { tn.st = 'away'; tn.t = 0; tn.load = 0; }
}

/** One step of the mine. */
export function stepPit(p: Pit, c: PitCfg, dt: number): void {
  p.t += dt;
  const sec = Math.floor(p.t);
  if (sec !== p.sec) { p.sec = sec; p.inc[sec % 60] = 0; }
  p.money -= upkeep(p, c) * dt;
  for (const sh of p.shovels) stepShovel(p, c, sh, dt);
  for (const tr of p.trucks) stepTruck(p, c, tr, dt);
  stepPlant(p, c, dt);
  if (p.banner) { p.banner.t -= dt; if (p.banner.t <= 0) p.banner = null; }
}

/** A starter mine for checks and the showcase: a pit marked over the outcrop, a dump, a shovel and trucks. */
export function starterMine(p: Pit, c: PitCfg, trucks = 3): void {
  let ox = 0, oy = 0, n = 0;
  for (let i = 0; i < NC; i++) if (blockKind(p, i) === 'ore') { ox += i % NX; oy += (i / NX) | 0; n++; }
  const cx = Math.round(ox / Math.max(1, n)), cy = Math.round(oy / Math.max(1, n));
  for (let y = cy - 4; y <= cy + 4; y++) for (let x = cx - 5; x <= cx + 5; x++) if (inGrid(x, y)) markDig(p, cell(x, y), true);
  for (let y = cy + 8; y <= cy + 13; y++) for (let x = cx - 3; x <= cx + 5; x++) if (inGrid(x, y)) markDump(p, cell(x, y), true);
  buyShovel(p, c);
  for (let i = 0; i < trucks; i++) buyTruck(p, c);
}
