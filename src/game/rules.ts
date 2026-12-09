// The game's rules with no browser in them: the map's constants, what each building is,
// the orders, and the small sums the core loop runs on. Vitest runs this file in Node.

import type { Kind } from './types';

/** The simulation step in seconds: motion is per second, never per frame. */
export const STEP = 1 / 60;

/** A tile's size in world pixels, and the map's size in tiles. */
export const TILE = 32, MW = 60, MH = 36;

/** The four directions a building can face: right, down, left, up. */
export const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];

/** What a tile holds in the ground. */
export const RES_NONE = 0, RES_IRON = 1, RES_COAL = 2;

/** The player-facing name of each thing sold. */
export const NAMES: Record<Kind, string> = { ore: 'iron ore', coal: 'coal', crushed: 'crushed ore', steel: 'steel plates' };

/** A kind of building: its name, its footprint in tiles, and how it is placed. */
export interface BuildType {
  name: string;
  w: number;
  h: number;
  /** It has an output side, turned with R. */
  dir?: boolean;
  /** It is laid by dragging. */
  drag?: boolean;
  desc?: string;
}

export const TYPES: Record<string, BuildType> = {
  drill:    { name: 'Excavator',   w: 2, h: 2, dir: true,  desc: 'Digs the iron ore or coal under it' },
  belt:     { name: 'Belt',        w: 1, h: 1, dir: true,  drag: true, desc: 'Drag to lay. Carries anything' },
  bay:      { name: 'Loading Bay', w: 2, h: 2,             desc: 'Stores raw iron ore for trucks' },
  road:     { name: 'Haul Road',   w: 1, h: 1,             drag: true, desc: 'Drag to lay. Trucks drive on it' },
  truck:    { name: 'Haul Truck',  w: 1, h: 1,             desc: 'Click onto a road: bay to crusher' },
  crusher:  { name: 'ROM Crusher', w: 3, h: 3, dir: true,  desc: 'Trucks tip raw ore in; crushed ore out' },
  mill:     { name: 'Steel Mill',  w: 3, h: 3, dir: true,  desc: 'Crushed ore + coal make steel plates' },
  splitter: { name: 'Splitter',    w: 1, h: 1, dir: true,  desc: 'Shares a belt: forward, left and right' },
  dock:     { name: 'Rail Dock',   w: 3, h: 6 },
};

/** The buildings on the toolbar, in key order 1-8. */
export const TOOLS = ['drill', 'belt', 'bay', 'road', 'truck', 'crusher', 'mill', 'splitter'];

/** An order: what to ship, how many (a config key), the reward (a config key), what it unlocks. */
export interface Order {
  kind: Kind;
  n: 'order1_count' | 'order2_count' | 'order3_count' | 'order4_count';
  r: 'order1_reward' | 'order2_reward' | 'order3_reward' | 'order4_reward';
  unlock: string[];
  final?: boolean;
}

export const ORDERS: Order[] = [
  { kind: 'ore',     n: 'order1_count', r: 'order1_reward', unlock: ['bay', 'road', 'truck', 'crusher'] },
  { kind: 'crushed', n: 'order2_count', r: 'order2_reward', unlock: ['mill'] },
  { kind: 'steel',   n: 'order3_count', r: 'order3_reward', unlock: ['splitter'] },
  { kind: 'steel',   n: 'order4_count', r: 'order4_reward', unlock: [], final: true },
];

/** Where the rail dock stands, and the first column of the rail line. */
export const DOCK = { x: 55, y: 15 };
export const RAIL_X = 58;

/** A tile's place in the map's flat arrays. */
export function idx(x: number, y: number): number {
  return y * MW + x;
}

/** True when the tile is on the map. */
export function inMap(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < MW && y < MH;
}

/** The footprint of a building of this type, centred on the hovered tile. */
export function footprint(type: string, tx: number, ty: number): { x: number; y: number; w: number; h: number } {
  const T = TYPES[type];
  return { x: tx - Math.floor((T.w - 1) / 2), y: ty - Math.floor((T.h - 1) / 2), w: T.w, h: T.h };
}

/** The tile a building puts its output on: beside the middle of the side it faces. */
export function outTile(o: { x: number; y: number; w: number; h: number; dir: number }): number[] {
  const d = o.dir;
  if (d === 0) return [o.x + o.w, o.y + Math.floor(o.h / 2)];
  if (d === 1) return [o.x + Math.floor(o.w / 2), o.y + o.h];
  if (d === 2) return [o.x - 1, o.y + Math.floor(o.h / 2)];
  return [o.x + Math.floor(o.w / 2), o.y - 1];
}

/** The order (1-4) that unlocks this building; 0 when it is there from the start. */
export function unlockOrder(t: string): number {
  const i = ORDERS.findIndex(o => o.unlock.includes(t));
  return i + 1;
}

/** How much of one item an excavator digs in a step: its rate for each ore tile under it. */
export function drillProgress(ratePerTile: number, tiles: number, dt: number): number {
  return ratePerTile * tiles * dt;
}

/**
 * Moves a belt's items forward by sp, front item first. An item stops at the end of the belt
 * (1) or a gap behind the item ahead, and never moves backwards.
 */
export function advanceBelt(items: { p: number }[], sp: number, gap: number): void {
  for (let i = 0; i < items.length; i++) {
    const lim = i === 0 ? 1 : items[i - 1].p - gap;
    items[i].p = Math.min(items[i].p + sp, Math.max(lim, items[i].p));
  }
}

/** What a steel mill is short of for its next plate. */
export function millNeeds(crushed: number, coal: number, ironPer: number, coalPer: number): Kind[] {
  const need: Kind[] = [];
  if (crushed < ironPer) need.push('crushed');
  if (coal < coalPer) need.push('coal');
  return need;
}

/** A crusher a loaded truck could drive to, as that truck sees it. */
export interface TipOption {
  id: number;
  /** Road tiles to drive to it. */
  tiles: number;
  /** Trucks that will tip there before this one. */
  ahead: number;
  /** Free space in its hopper. */
  room: number;
  /** Ore it crushes a second; 0 while it is jammed or stalled. */
  rate: number;
}

/**
 * Seconds until a truck would start tipping at this crusher: the drive, the trucks ahead of it
 * tipping, and the hopper making room for all of them. Infinity when the hopper is short of
 * room and the crusher is not crushing, because that room never comes.
 */
export function tipWait(o: TipOption, load: number, capacity: number, speed: number, dumpTime: number): number {
  const before = o.ahead * capacity;
  const short = Math.max(0, before + load - o.room);
  const room = short === 0 ? 0 : o.rate > 0 ? short / o.rate : Infinity;
  return o.tiles / speed + before * dumpTime + room;
}

/**
 * The crusher a loaded truck should drive to: the shortest wait, then the shortest drive, then
 * the first listed. Null when there is none to reach.
 */
export function pickTip(options: TipOption[], load: number, capacity: number, speed: number, dumpTime: number): TipOption | null {
  let best: TipOption | null = null, bestWait = Infinity;
  for (const o of options) {
    const w = tipWait(o, load, capacity, speed, dumpTime);
    if (!best || w < bestWait || (w === bestWait && o.tiles < best.tiles)) { best = o; bestWait = w; }
  }
  return best;
}

/** Running costs in $ per second: every building's upkeep, then every truck's. */
export function upkeepPerSecond(buildingTypes: string[], trucks: number, upkeepOf: (type: string) => number): number {
  let u = 0;
  for (const t of buildingTypes) u += upkeepOf(t);
  return u + trucks * upkeepOf('truck');
}

/** Income in $ per minute from the last minute's buckets; early in a run, scaled up from what has passed. */
export function incomePerMinute(buckets: number[], t: number): number {
  const span = Math.max(10, Math.min(60, t));
  return buckets.reduce((a, b) => a + b, 0) * 60 / span;
}

/**
 * Charges a step's running costs. The soft failure: at $0 the mine is broke while anything
 * still costs money, and stays so until money comes in.
 */
export function chargeUpkeep(money: number, upkeep: number, dt: number): { money: number; broke: boolean } {
  if (money > 0) {
    money -= upkeep * dt;
    if (money <= 0) return { money: 0, broke: upkeep > 0 };
    return { money, broke: false };
  }
  return { money, broke: upkeep > 0 };
}

/** A whole number with thousands separators. */
export function fmtNum(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

/** Dollars, whole, with the sign in front. */
export function fmtMoney(n: number): string {
  return (n < 0 ? '-$' : '$') + fmtNum(Math.abs(n));
}

/** Seconds as m:ss. */
export function fmtTime(s: number): string {
  const m = Math.floor(s / 60), x = Math.floor(s % 60);
  return `${m}:${String(x).padStart(2, '0')}`;
}
