// The open-pit mine as a simulation: shovels dig marked ground bench by bench and load haul
// trucks; trucks take ore to the ROM crusher, coal to the steel mill's bunker and waste rock
// to the waste dump. Crushed ore rides a conveyor to the stockyard and leaves by train, which
// is when it is paid for; the steel mill, once built, turns ore and coal into steel that
// leaves on the same train for far more. The crusher, the stockyard and the load-out can each
// be upgraded. Below the soft top benches the rock is hard: a drill rig drills it and a blast
// breaks it before a shovel can dig it. No browser in here: the 3D view (src/view3d/) only draws this state.
// Design: design/game-brief.md.

import {
  COAL, DEPTH, DX4, DY4, NC, NX, ORE, PLANT, blockKind, canDrive, cell, driveField, inGrid, makeGround, makeRng, moveTime, pathFrom,
  oreBelow, whyNotDump, whyNotMine,
} from './terrain';
import { closeQuarter, newBooks, quarterSeconds, tally } from './books';
import type { Books, Report, Results, Tally } from './books';
import { careFactor, charge, fresh, laidUp, runDry, serviceHere, wantsShop, work } from './care';
import type { Condition } from './care';
import type { Field, Ground, GroundCfg, Kind } from './terrain';

/** Every value the simulation reads from data/config.json. */
export interface PitCfg extends GroundCfg {
  pit_start_money: number;
  price_ore_t: number;
  truck_payload_t: number;
  cost_shovel: number;
  cost_haul_truck: number;
  cost_big_shovel: number;
  ship_loads: number;
  ship_growth: number;
  ship_growth_ships: number;
  ship_time: number;
  ship_bonus_share: number;
  ship_steel_share: number;
  quarter_days: number;
  day_seconds: number;
  report_strong_margin: number;
  report_sound_margin: number;
  cost_big_truck: number;
  upkeep_big_shovel: number;
  upkeep_big_truck: number;
  big_shovel_rate: number;
  big_truck_loads: number;
  big_truck_fuel_factor: number;
  big_care_factor: number;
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
  contract4_loads: number;
  contract4_reward: number;
  dump_lift_wait: number;
  /** Seconds a load rides the conveyor from the crusher to the stockyard. */
  conveyor_time: number;
  cost_crusher_upgrade: number;
  cost_yard_upgrade: number;
  cost_loadout_upgrade: number;
  /** Each level's upgrade costs this many times the one before, and gives this many times the size. */
  upgrade_cost_growth: number;
  upgrade_gain: number;
  upgrade_max_level: number;
  price_steel_t: number;
  cost_steel_mill: number;
  upkeep_steel_mill: number;
  /** Loads of ore and of coal that make one load of steel, and loads of steel made a second. */
  steel_ore_loads: number;
  steel_coal_loads: number;
  steel_rate: number;
  steel_yard_capacity: number;
  coal_bunker: number;
  /** Loads of crushed ore the mill's own feed bin holds, drawn from the stockyard ahead of the train. */
  steel_ore_bin: number;
  /** The poorest and the richest iron ore in the ground, in % iron (Fe). */
  grade_min: number;
  grade_max: number;
  /** The grade the ore price is quoted at, and how much of the price each % above it adds and each % below it takes off. */
  grade_benchmark: number;
  grade_premium: number;
  grade_penalty: number;
  /** Seconds for one main swing of the market, and how far prices swing either side of the usual (0.3 is 30%). */
  market_period: number;
  market_swing: number;
  /** Benches from the surface soft enough to dig as they are; below them the rock has to be drilled and blasted. */
  free_dig_benches: number;
  cost_drill_rig: number;
  upkeep_drill_rig: number;
  /** Seconds a rig takes to drill one block, and the cells a second it moves at. */
  drill_time: number;
  drill_speed: number;
  /** What a blast costs: so much each time one is fired, and so much for every block in it. */
  blast_cost_fixed: number;
  blast_cost_block: number;
  /** Seconds the shovels and rigs stand down after a blast, and how many drilled blocks set off an automatic one. */
  blast_clear_time: number;
  blast_auto_blocks: number;
  /** Seconds of work that wear a machine out, and how much harder a loaded truck wears than an empty one. */
  wear_life_truck: number;
  wear_life_shovel: number;
  wear_life_drill: number;
  wear_loaded_factor: number;
  /** The chance a second that a worn-out machine breaks down, and the wear a field repair leaves it with at most. */
  breakdown_rate: number;
  repair_wear: number;
  /** How worn a machine may get before it is serviced: where the player's setting starts, its limits and its step. */
  service_at: number;
  service_at_min: number;
  service_at_max: number;
  service_at_step: number;
  /** Seconds and dollars for a planned service, and for a repair after a breakdown. */
  service_time_truck: number;
  service_cost_truck: number;
  service_time_shovel: number;
  service_cost_shovel: number;
  service_time_drill: number;
  service_cost_drill: number;
  repair_time_truck: number;
  repair_cost_truck: number;
  repair_time_shovel: number;
  repair_cost_shovel: number;
  repair_time_drill: number;
  repair_cost_drill: number;
  /** Trucks the workshop works on at once. */
  workshop_bays: number;
  /** Seconds of empty driving on a full tank, how much more a loaded truck burns, the level a truck fills up at, what a full tank costs and how long filling takes. */
  fuel_tank_time: number;
  fuel_loaded_factor: number;
  fuel_reserve: number;
  fuel_tank_cost: number;
  refuel_time: number;
  /** A truck that runs dry: seconds it waits for the fuel truck, what the call-out costs, and how full it leaves the tank. */
  fuel_callout_time: number;
  fuel_callout_cost: number;
  fuel_callout_fill: number;
}

/** The parts of the plant that can be upgraded. */
export type Stage = 'crusher' | 'yard' | 'loadout';

/** A shovel: it stands beside the block it digs and loads the truck beside it. */
export interface Shovel extends Condition {
  id: number;
  x: number; y: number;
  /** How far it is towards the next cell of its path, 0 to 1. */
  s: number;
  path: number[];
  /** The cell it is digging, and the cell it stands on to dig it; -1 when it has no work. */
  tgt: number; stand: number;
  /** The last cell it dug: the pit it belongs to, which it stays in while there is work there. -1 before its first. */
  pit: number;
  /** A marked cell of the area the player sent it to, or -1 while it picks its own work. */
  home: number;
  st: 'idle' | 'moving' | 'waiting' | 'loading';
  /** Seconds into the load in progress, or until it looks for work again. */
  t: number;
  /** The share of the last half minute it spent loading, 0 to 1. */
  util: number;
  /** Trucks at this shovel, the first being loaded. */
  queue: number[];
  note: string;
  ang: number;
  /** A large shovel: it loads faster, and costs more to buy, run and mend. */
  big: boolean;
}

/** A haul truck: it carries ore to the crusher, coal to the mill or waste to the dump, one load at a time or, for a large one, several. Between trips it calls at the workshop for fuel and service. */
export interface Truck extends Condition {
  id: number;
  x: number; y: number;
  s: number;
  path: number[];
  st: 'idle' | 'toShovel' | 'atShovel' | 'toCrusher' | 'atCrusher' | 'toMill' | 'atMill' | 'toDump' | 'atDump' | 'toShop' | 'atShop';
  /** How full its tank is, 0 to 1. */
  fuel: number;
  load: Kind | null;
  /** Loads on board: 0 when empty, up to what its class carries. */
  n: number;
  /** A large truck: it carries more loads a trip, and costs more to buy, run, fuel and mend. */
  big: boolean;
  /** The grade of the ore it carries, in % Fe; 0 for anything else. */
  fe: number;
  /** A marked cell of the area the player sent it to, or -1 while it goes wherever it is loaded soonest. */
  home: number;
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

/** A drill rig: it stands on a block of hard rock and drills it, ready for the blast. */
export interface Drill extends Condition {
  id: number;
  x: number; y: number;
  s: number;
  path: number[];
  /** The cell it is drilling or driving to, or -1 when it has none. */
  tgt: number;
  /** A marked cell of the area the player sent it to, or -1 while it picks its own work. */
  home: number;
  st: 'idle' | 'moving' | 'drilling';
  /** Seconds into the block being drilled, or until it looks for work again. */
  t: number;
  note: string;
  ang: number;
}

/** The train: it takes steel first, then ore, up to its size. */
export interface Train {
  st: 'away' | 'in' | 'loading' | 'out';
  t: number;
  /** Loads on board, and how many of them are steel. */
  load: number;
  steel: number;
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
  /**
   * Hard rock: loose says whether the block on top can be dug (0 hard rock, 1 soft ground,
   * 2 rock a blast has broken); holes is 1 where a rig has drilled the block and it waits for
   * the blast.
   */
  loose: Uint8Array;
  holes: Uint8Array;
  /** How many blocks are drilled and waiting, how many blasts have been fired, and seconds of stand-down left after the last one. */
  holeN: number;
  blasts: number;
  clear: number;
  /** True while blasts fire by themselves once enough blocks are drilled. */
  autoBlast: boolean;
  /** The last blast, for the view: when it went off and the cells it broke. */
  shot: { t: number; cells: number[] } | null;
  shovels: Shovel[];
  trucks: Truck[];
  drills: Drill[];
  nextId: number;
  /** The ROM crusher: loads in its hopper, progress on the load being crushed, trucks at the tip. */
  hopper: number;
  crush: number;
  tipQueue: number[];
  /** Loads on the conveyor from the crusher to the stockyard: how many seconds each has ridden. */
  belt: number[];
  /** Loads in the stockyard. */
  stock: number;
  /**
   * Grade is carried as iron units (loads times % Fe) wherever ore is mixed: in the hopper, on
   * each load of the conveyor and in the stockyard. A pile's grade is its units over its loads.
   */
  hopperFe: number;
  beltFe: number[];
  stockFe: number;
  /** Iron units shipped as ore, for the average grade sold. */
  shippedFe: number;
  /** The cut-off grade in % Fe: ore poorer than this is hauled to the dump as waste. */
  cutoff: number;
  /** True while the player holds ore back from the train, waiting for a better price. */
  hold: boolean;
  /** The level of each part of the plant that can be upgraded, from 1. */
  lvl: Record<Stage, number>;
  /** The steel mill: built or not, coal in its bunker, trucks at its tip, steel made and waiting, and whether it ran this step. */
  mill: boolean;
  coal: number;
  coalQueue: number[];
  /** True while the mill is calling for coal: from a bunker half empty until the coal dug would fill it. */
  coalCall: boolean;
  /** Loads of crushed ore in the mill's feed bin. */
  millOre: number;
  steel: number;
  made: number;
  millAcc: number;
  millOn: boolean;
  train: Train;
  /** Loads dug so far, and loads of ore and of steel shipped. */
  moved: { ore: number; coal: number; waste: number };
  shipped: number;
  steelShipped: number;
  /** The contract being filled, loads shipped towards it (or towards the ship), and whether the four contracts are done. */
  order: number;
  prog: number;
  won: boolean;
  /** Once the contracts are done, the ship being loaded; and how many were loaded in time and how many sailed short. */
  ship: Ship | null;
  shipsFilled: number;
  shipsMissed: number;
  /** The mine's books since it opened. */
  books: Books;
  /** The quarter being worked (from 1), the books as they stood when it began, the last quarter's results, and a report waiting to be read. */
  quarter: number;
  mark: Tally;
  lastQuarter: Results | null;
  report: Report | null;
  banner: { t: number; title: string; sub: string; bad?: boolean } | null;
  /** What happened this step, for sound: 'load', 'tip', 'cash', 'order', 'blast', 'drill', 'train', 'breakdown'. */
  events: string[];
  /** How worn a machine may get (0 to 1) before it is serviced: the player's setting. */
  serviceAt: number;
  /** Breakdowns and planned services so far. */
  breakdowns: number;
  services: number;
  /** Trucks at the workshop, the first few being worked on. */
  shopQueue: number[];
  /** Dollars spent on care so far, and in each of the last 60 seconds (for the running costs). */
  spent: { fuel: number; service: number; repair: number };
  out: number[];
}

/** A ship at the port: what it wants, the bonus for loading it, and when it sails. */
export interface Ship {
  n: number;
  name: string;
  kind: 'ore' | 'steel';
  /** Loads it wants. */
  need: number;
  reward: number;
  /** The mine time it sails at, loaded or not. */
  due: number;
}

/** The contracts: what to ship, and the config keys for how much and the bonus. */
export const CONTRACTS: { kind: 'ore' | 'steel'; n: keyof PitCfg; r: keyof PitCfg }[] = [
  { kind: 'ore', n: 'contract1_loads', r: 'contract1_reward' },
  { kind: 'ore', n: 'contract2_loads', r: 'contract2_reward' },
  { kind: 'ore', n: 'contract3_loads', r: 'contract3_reward' },
  { kind: 'steel', n: 'contract4_loads', r: 'contract4_reward' },
];

/** The ships that call, in turn. */
const SHIPS = ['MV Iron Wren', 'MV Hematite Bay', 'MV Southern Lode', 'MV Red Range', 'MV Ore Pioneer', 'MV Banded Iron', 'MV Steel Horizon', 'MV Spinifex', 'MV Magnetite Sun', 'MV Ridge Runner', 'MV Long Haul', 'MV Gorge Light'];

/**
 * The next ship to call. Each wants more than the last, up to a limit, in the same time, so
 * the mine has to grow to keep loading them. Every third wants steel, once there is a mill.
 */
function nextShip(p: Pit, c: PitCfg): Ship {
  const n = p.shipsFilled + p.shipsMissed + 1, kind = p.mill && n % 3 === 0 ? 'steel' : 'ore';
  const ore = Math.round(c.ship_loads * c.ship_growth ** Math.min(n - 1, c.ship_growth_ships) / 5) * 5, need = kind === 'steel' ? Math.max(1, Math.round(ore * c.ship_steel_share)) : ore;
  const name = SHIPS[((Math.floor(p.seed) + n) % SHIPS.length + SHIPS.length) % SHIPS.length];
  return { n, name, kind, need, reward: Math.round(need * loadValue(c, kind) * c.ship_bonus_share / 1000) * 1000, due: p.t + c.ship_time };
}

/** What the mine is shipping towards now: one of the four contracts, then ship after ship. */
export function contractNow(p: Pit, c: PitCfg): { title: string; kind: 'ore' | 'steel'; need: number; reward: number; due: number | null } {
  if (p.ship) return { title: `SHIP ${p.ship.n} · ${p.ship.name}`, kind: p.ship.kind, need: p.ship.need, reward: p.ship.reward, due: p.ship.due };
  const ord = CONTRACTS[p.order];
  return { title: `CONTRACT ${p.order + 1} OF ${CONTRACTS.length}`, kind: ord.kind, need: c[ord.n], reward: c[ord.r], due: null };
}

const TIP = cell(PLANT.tip.x, PLANT.tip.y), COAL_TIP = cell(PLANT.coalTip.x, PLANT.coalTip.y), YARD = cell(PLANT.yard.x, PLANT.yard.y);

/** A new mine: untouched ground, no machines, the plant waiting. */
export function newPit(c: PitCfg, seed: number): Pit {
  const p: Pit = {
    ...makeGround(seed), seed, t: 0, money: c.pit_start_money, earned: 0, inc: new Array(60).fill(0), sec: 0,
    plan: new Uint8Array(NC), dump: new Uint8Array(NC), left: new Uint8Array(NC), fill: new Uint8Array(NC),
    traffic: new Uint16Array(NC), ramps: new Set(), ver: 1, shovels: [], trucks: [], drills: [], nextId: 1,
    loose: new Uint8Array(NC).fill(c.free_dig_benches > 0 ? 1 : 0), holes: new Uint8Array(NC), holeN: 0, blasts: 0, clear: 0, autoBlast: false, shot: null,
    hopper: 0, crush: 0, tipQueue: [], belt: [], stock: 0, lvl: { crusher: 1, yard: 1, loadout: 1 },
    hopperFe: 0, beltFe: [], stockFe: 0, shippedFe: 0, cutoff: c.grade_min, hold: false,
    mill: false, coal: 0, coalQueue: [], coalCall: false, millOre: 0, steel: 0, made: 0, millAcc: 0, millOn: false,
    train: { st: 'away', t: 0, load: 0, steel: 0, acc: 0, wait: 0 },
    moved: { ore: 0, coal: 0, waste: 0 }, shipped: 0, steelShipped: 0, order: 0, prog: 0, won: false, banner: null, events: [],
    serviceAt: c.service_at, breakdowns: 0, services: 0, shopQueue: [], spent: { fuel: 0, service: 0, repair: 0 }, out: new Array(60).fill(0),
    ship: null, shipsFilled: 0, shipsMissed: 0, books: newBooks(), quarter: 1, mark: null as unknown as Tally, lastQuarter: null, report: null,
  };
  p.mark = tally(p);
  return p;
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

/** What a shovel of a class costs to buy, in $. */
export const shovelCost = (c: PitCfg, big: boolean): number => (big ? c.cost_big_shovel : c.cost_shovel);
/** What a haul truck of a class costs to buy, in $. */
export const truckCost = (c: PitCfg, big: boolean): number => (big ? c.cost_big_truck : c.cost_haul_truck);
/** What a shovel of a class costs to run, in $ a second. */
export const shovelUpkeep = (c: PitCfg, big: boolean): number => (big ? c.upkeep_big_shovel : c.upkeep_shovel);
/** What a haul truck of a class costs to run, in $ a second. */
export const truckUpkeep = (c: PitCfg, big: boolean): number => (big ? c.upkeep_big_truck : c.upkeep_haul_truck);
/** How many loads a haul truck of a class carries a trip. */
export const truckLoads = (c: PitCfg, big: boolean): number => (big ? c.big_truck_loads : 1);
/** Seconds a shovel of a class takes to put one load on a truck. */
export const loadTime = (c: PitCfg, big: boolean): number => c.shovel_load_time / (big ? c.big_shovel_rate : 1);

/** Buys a shovel, a large one if asked, delivered to the yard. Returns why not, or ''. */
export function buyShovel(p: Pit, c: PitCfg, big = false): string {
  if (p.money < shovelCost(c, big)) return `Not enough cash for a ${big ? 'large ' : ''}shovel`;
  p.money -= shovelCost(c, big); p.books.capital += shovelCost(c, big);
  p.shovels.push({ id: p.nextId++, x: PLANT.yard.x, y: PLANT.yard.y, s: 0, path: [], tgt: -1, stand: -1, pit: -1, home: -1, st: 'idle', t: 0, util: 0, queue: [], note: '', ang: Math.PI, big, ...fresh() });
  return '';
}

/** Buys a haul truck, a large one if asked, delivered to the yard. Returns why not, or ''. */
export function buyTruck(p: Pit, c: PitCfg, big = false): string {
  if (p.money < truckCost(c, big)) return `Not enough cash for a ${big ? 'large ' : ''}haul truck`;
  p.money -= truckCost(c, big); p.books.capital += truckCost(c, big);
  p.trucks.push({ id: p.nextId++, x: PLANT.yard.x, y: PLANT.yard.y, s: 0, path: [], st: 'idle', load: null, n: 0, big, fe: 0, home: -1, tgt: -1, t: 0, wait: 0, tip: 0, note: '', ang: Math.PI, fuel: 1, ...fresh() });
  return '';
}

/** Buys a drill rig, delivered to the yard. Returns why not, or ''. */
export function buyDrill(p: Pit, c: PitCfg): string {
  if (p.money < c.cost_drill_rig) return 'Not enough cash for a drill rig';
  p.money -= c.cost_drill_rig; p.books.capital += c.cost_drill_rig;
  p.drills.push({ id: p.nextId++, x: PLANT.yard.x, y: PLANT.yard.y, s: 0, path: [], tgt: -1, home: -1, st: 'idle', t: 0, note: '', ang: Math.PI, ...fresh() });
  return '';
}

function leaveQueues(p: Pit, id: number): void {
  for (const q of [...p.shovels.map(sh => sh.queue), p.tipQueue, p.coalQueue, p.shopQueue]) { const k = q.indexOf(id); if (k >= 0) q.splice(k, 1); }
}

// ---- The plant's sizes, and paying to make them bigger ------------------------------------

const gain = (c: PitCfg, level: number): number => c.upgrade_gain ** (level - 1);
/** Loads the ROM crusher crushes a second, at its level. */
export const crusherRate = (p: Pit, c: PitCfg): number => c.plant_rate * gain(c, p.lvl.crusher);
/** Loads the crusher's hopper holds, at its level. */
export const hopperSize = (p: Pit, c: PitCfg): number => Math.round(c.plant_hopper * gain(c, p.lvl.crusher));
/** Loads the stockyard holds, at its level (loads on the conveyor count towards it). */
export const yardSize = (p: Pit, c: PitCfg): number => Math.round(c.stockpile_capacity * gain(c, p.lvl.yard));
/** Loads a train takes, at the load-out's level: a bigger load-out fills a longer train. */
export const trainSize = (p: Pit, c: PitCfg): number => Math.round(c.train_capacity * gain(c, p.lvl.loadout));
/** Loads the load-out puts on the train a second, at its level. */
export const loadRate = (p: Pit, c: PitCfg): number => c.train_load_rate * gain(c, p.lvl.loadout);

/** The price of a stage's next level, or Infinity when it is at its top level. */
export function upgradeCost(p: Pit, c: PitCfg, stage: Stage): number {
  if (p.lvl[stage] >= c.upgrade_max_level) return Infinity;
  const base = stage === 'crusher' ? c.cost_crusher_upgrade : stage === 'yard' ? c.cost_yard_upgrade : c.cost_loadout_upgrade;
  return base * c.upgrade_cost_growth ** (p.lvl[stage] - 1);
}

/** Buys a stage's next level. Returns why not, or ''. */
export function upgrade(p: Pit, c: PitCfg, stage: Stage): string {
  const cost = upgradeCost(p, c, stage);
  if (cost === Infinity) return 'Already at its biggest';
  if (p.money < cost) return 'Not enough cash for that upgrade';
  p.money -= cost; p.books.capital += cost; p.lvl[stage]++;
  return '';
}

/** Builds the steel mill on its site. Returns why not, or ''. */
export function buildMill(p: Pit, c: PitCfg): string {
  if (p.mill) return 'The steel mill is already built';
  if (p.money < c.cost_steel_mill) return 'Not enough cash for the steel mill';
  p.money -= c.cost_steel_mill; p.books.capital += c.cost_steel_mill; p.mill = true; p.coalCall = true;
  return '';
}

/** Why this cell cannot be dug right now, or '': the wall rule, coal the mill is not calling for, and hard rock not yet blasted. */
export function whyNotDig(p: Pit, i: number): string {
  const wall = whyNotMine(p, i);
  if (wall) return wall;
  if (blockKind(p, i) === 'coal') { if (!p.mill) return 'Coal: build the steel mill to take it'; if (!p.coalCall) return 'Coal bunker full: the mill needs ore to use it'; }
  if (p.loose[i]) return '';
  return p.holes[i] ? 'Drilled: fire the BLAST [9] to break it' : p.drills.length ? 'Hard rock: waiting for the drill rig' : 'Hard rock: buy a DRILL RIG in FLEET [6]';
}

/** True when the block on top of a cell is hard rock that no rig has drilled yet. */
export function needsDrill(p: Pit, i: number): boolean {
  return !p.loose[i] && !p.holes[i] && !p.solid[i] && !p.keep[i] && p.h[i] <= 0 && p.h[i] > -DEPTH;
}

/** What firing the blocks drilled so far would cost: the blast itself, and each block in it. Nothing when none is drilled. */
export const blastCost = (p: Pit, c: PitCfg): number => (p.holeN > 0 ? c.blast_cost_fixed + p.holeN * c.blast_cost_block : 0);

/**
 * Fires every drilled block: the rock is broken and a shovel can dig it. The shovels and rigs
 * stand down for a while after, so a few big blasts cost less time and money than many small
 * ones. Explosives come on account: a mine short of cash can still fire. Returns why not, or ''.
 */
export function blast(p: Pit, c: PitCfg): string {
  if (!p.holeN) return p.drills.length ? 'Nothing drilled yet: the drill rig is still at work' : 'Nothing to blast: buy a DRILL RIG in FLEET [6]';
  const cost = blastCost(p, c), cells: number[] = [];
  for (let i = 0; i < NC; i++) if (p.holes[i]) { p.holes[i] = 0; p.loose[i] = 2; cells.push(i); }
  p.money -= cost; p.books.blasting += cost; p.holeN = 0; p.blasts++; p.clear = c.blast_clear_time; p.shot = { t: p.t, cells }; p.ver++;
  p.events.push('blast');
  return '';
}

/** Marked ground in joined-up patches: each marked cell's patch number from 1, 0 where nothing is marked. A patch is one pit. */
function patches(p: Pit): Int16Array {
  const reg = new Int16Array(NC), stack: number[] = [];
  let n = 0;
  for (let s = 0; s < NC; s++) {
    if (!p.plan[s] || reg[s]) continue;
    reg[s] = ++n; stack.push(s);
    while (stack.length) {
      const i = stack.pop()!, x = i % NX, y = (i / NX) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX4[d], ny = y + DY4[d];
        if (!inGrid(nx, ny)) continue;
        const j = cell(nx, ny);
        if (p.plan[j] && !reg[j]) { reg[j] = n; stack.push(j); }
      }
    }
  }
  return reg;
}

/** The cells of the marked area a cell is in: one pit. Empty when the cell is not marked to dig. */
export function areaCells(p: Pit, i: number): number[] {
  if (i < 0 || !p.plan[i]) return [];
  const reg = patches(p), out: number[] = [];
  for (let j = 0; j < NC; j++) if (reg[j] === reg[i]) out.push(j);
  return out;
}

/** What a marked area is, from what lies in it: 'iron ore pit', 'coal pit', 'ore and coal pit' or 'waste cut'. */
export function areaName(p: Pit, cells: number[]): string {
  let ore = false, coal = false;
  for (const i of cells) { if (oreBelow(p, i, ORE) >= 0) ore = true; if (oreBelow(p, i, COAL) >= 0) coal = true; }
  return ore && coal ? 'ore and coal pit' : ore ? 'iron ore pit' : coal ? 'coal pit' : 'waste cut';
}

/**
 * Where a machine's sent-to mark stands now: the cell itself while it is still marked to dig,
 * a marked cell beside it when that one has been dug out or cleared, or -1 when the area is gone.
 */
function anchor(p: Pit, i: number): number {
  if (i < 0 || p.plan[i]) return i;
  const x = i % NX, y = (i / NX) | 0;
  for (let r = 1; r <= 2; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (inGrid(x + dx, y + dy) && p.plan[cell(x + dx, y + dy)]) return cell(x + dx, y + dy);
  return -1;
}

/**
 * Sends a shovel, a haul truck or a drill rig (by id) to work the marked area cell i is in, or
 * with i = -1 hands it back to automatic dispatch. A shovel digs there while there is anything
 * to dig; a truck is loaded by the shovels there while one is working there; a rig drills the
 * hard rock there. With nothing to do in the area, each works elsewhere until there is.
 * Returns why not, or ''.
 */
export function sendTo(p: Pit, id: number, i: number): string {
  const sh = p.shovels.find(o => o.id === id), tr = p.trucks.find(o => o.id === id), dr = p.drills.find(o => o.id === id);
  if (!sh && !tr && !dr) return 'That machine has been sold';
  if (i >= 0 && !p.plan[i]) return 'Send it to ground marked to dig';
  const reg = patches(p);
  if (dr) {
    dr.home = i;
    if (i >= 0 && dr.tgt >= 0 && reg[dr.tgt] !== reg[i]) { dr.tgt = -1; dr.t = 0; }
  }
  if (sh) {
    sh.home = i;
    if (i >= 0 && sh.tgt >= 0 && reg[sh.tgt] !== reg[i]) { sh.tgt = -1; sh.stand = -1; sh.t = 0; } // leave the block it is on; stepShovel lets its trucks go
  }
  if (tr) {
    tr.home = i;
    const at = tr.st === 'toShovel' || tr.st === 'atShovel' ? p.shovels.find(o => o.id === tr.tgt) : undefined;
    const elsewhere = i >= 0 && at !== undefined && at.tgt >= 0 && reg[at.tgt] !== reg[i], beingLoaded = at !== undefined && tr.st === 'atShovel' && at.queue[0] === tr.id;
    if (elsewhere && !beingLoaded) { leaveQueues(p, tr.id); tr.st = 'idle'; tr.t = 0; tr.tgt = -1; }
  }
  return '';
}

/** Sells a haul truck for part of its price: of one class if it is given, and an empty one if there is one. Returns why not, or ''. */
export function sellTruck(p: Pit, c: PitCfg, big?: boolean): string {
  const mine = (tr: Truck): boolean => big === undefined || tr.big === big;
  let k = -1, any = -1;
  for (let i = p.trucks.length - 1; i >= 0 && k < 0; i--) if (mine(p.trucks[i])) { if (any < 0) any = i; if (!p.trucks[i].load) k = i; }
  if (k < 0) k = any;
  if (k < 0) return `No ${big ? 'large ' : ''}haul truck to sell`;
  const tr = p.trucks[k];
  leaveQueues(p, tr.id);
  p.trucks.splice(k, 1);
  p.money += truckCost(c, tr.big) * c.sell_back; p.books.capital -= truckCost(c, tr.big) * c.sell_back;
  return '';
}

/** Sells the newest shovel, of one class if it is given, for part of its price. Returns why not, or ''. */
export function sellShovel(p: Pit, c: PitCfg, big?: boolean): string {
  let k = p.shovels.length - 1;
  while (k >= 0 && big !== undefined && p.shovels[k].big !== big) k--;
  if (k < 0) return `No ${big ? 'large ' : ''}shovel to sell`;
  const [sh] = p.shovels.splice(k, 1);
  p.money += shovelCost(c, sh.big) * c.sell_back; p.books.capital -= shovelCost(c, sh.big) * c.sell_back;
  return '';
}

/** Sells the newest drill rig for part of its price. Returns why not, or ''. */
export function sellDrill(p: Pit, c: PitCfg): string {
  const dr = p.drills.pop();
  if (!dr) return 'No drill rig to sell';
  p.money += c.cost_drill_rig * c.sell_back; p.books.capital -= c.cost_drill_rig * c.sell_back;
  return '';
}

// ---- Reading the mine ----------------------------------------------------------------------

/** Running costs in $ a second: the plant, the mill, and every shovel, truck and drill rig, working or not. */
export function upkeep(p: Pit, c: PitCfg): number {
  return c.upkeep_plant + (p.mill ? c.upkeep_steel_mill : 0) + p.shovels.reduce((a, o) => a + shovelUpkeep(c, o.big), 0) + p.trucks.reduce((a, o) => a + truckUpkeep(c, o.big), 0) + p.drills.length * c.upkeep_drill_rig;
}

/** Waste loads moved for each load of ore: the strip ratio so far. */
export function stripRatio(p: Pit): number {
  return p.moved.ore > 0 ? p.moved.waste / p.moved.ore : 0;
}

/** Dollars for one load of ore (at the benchmark grade) or of steel on the train, at the usual price. */
export const loadValue = (c: PitCfg, kind: 'ore' | 'steel' = 'ore'): number => c.truck_payload_t * (kind === 'steel' ? c.price_steel_t : c.price_ore_t);

// ---- Grade, and what the market pays --------------------------------------------------------

/** The grade of the next block to come out of a cell, in % Fe; 0 when it is not iron ore. */
export function gradeAt(p: Pit, c: PitCfg, i: number): number {
  if (blockKind(p, i) !== 'ore') return 0;
  return Math.round((c.grade_min + p.rich[i * DEPTH - p.h[i]] / 255 * (c.grade_max - c.grade_min)) * 10) / 10;
}

/** What the next block from a cell is hauled as: ore poorer than the cut-off goes to the dump as waste. */
export function digKind(p: Pit, c: PitCfg, i: number): Kind {
  const k = blockKind(p, i);
  return k === 'ore' && gradeAt(p, c, i) < p.cutoff ? 'waste' : k;
}

/**
 * How a grade changes the price of ore: 1 at the benchmark, more above it and less below. Each
 * % short costs more than each % over earns, which is why blending poor ore with rich pays.
 */
export function gradeFactor(c: PitCfg, fe: number): number {
  const d = fe - c.grade_benchmark;
  return Math.max(0.2, 1 + d * (d >= 0 ? c.grade_premium : c.grade_penalty));
}

/**
 * Where the market stands at a time: 1 is the usual price. Three waves of different lengths,
 * set off by the seed, so the same mine sees the same market; the swing grows in over the
 * first half period, so a new mine starts at the usual price.
 */
export function marketFactor(seed: number, t: number, c: PitCfg, kind: 'ore' | 'steel'): number {
  const r = makeRng(seed * 7 + (kind === 'ore' ? 11 : 23)), a = r(), b = r(), d = r(), P = c.market_period * (kind === 'ore' ? 1 : 1.3), TAU = Math.PI * 2;
  const wave = 0.6 * Math.sin(TAU * (t / P + a)) + 0.28 * Math.sin(TAU * (t / (P * 0.41) + b)) + 0.12 * Math.sin(TAU * (t / (P * 0.13) + d));
  return Math.max(0.3, 1 + c.market_swing * Math.min(1, Math.max(0, t) / (P / 2)) * wave);
}

/** Today's price in $ a tonne: ore at the benchmark grade, or steel. */
export const priceNow = (p: Pit, c: PitCfg, kind: 'ore' | 'steel'): number => (kind === 'steel' ? c.price_steel_t : c.price_ore_t) * marketFactor(p.seed, p.t, c, kind);

/** The grade of the ore in the stockyard, in % Fe (the benchmark when it is empty). */
export const yardGrade = (p: Pit, c: PitCfg): number => (p.stock > 0 && p.stockFe > 0 ? p.stockFe / p.stock : c.grade_benchmark);

/** Sets the cut-off grade, kept between the poorest and the richest ore. */
export function setCutoff(p: Pit, c: PitCfg, fe: number): void {
  p.cutoff = Math.max(c.grade_min, Math.min(c.grade_max, Math.round(fe)));
}

/** Takes one load out of the stockyard and returns its grade: the pile is blended, so every load leaves at the pile's grade. */
function takeStock(p: Pit, c: PitCfg): number {
  const fe = yardGrade(p, c);
  p.stock--; p.stockFe = p.stock > 0 ? Math.max(0, p.stockFe - fe) : 0;
  return fe;
}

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
 * The best block for a shovel to dig next. A shovel stays in its own pit while there is work
 * there, and a shovel with no pit takes one no other shovel is in before it joins one. An area
 * the player sent the shovel to comes before all of that, while it has anything to dig. Within
 * the pit, exposed ore or coal comes first (it pays, waste only costs). Among waste, the
 * block nearest to marked ore or coal that a wall still blocks: that is the waste that
 * uncovers it soonest, and digging it rings it with benches. Then the highest bench, then the
 * nearest.
 */
function pickWork(p: Pit, c: PitCfg, sh: Shovel, f: Field): { tgt: number; stand: number } | null {
  sh.home = anchor(p, sh.home);
  const reg = patches(p), sent = sh.home >= 0 ? reg[sh.home] : 0, home = sh.pit >= 0 ? reg[sh.pit] : 0, taken = new Set<number>();
  for (const o of p.shovels) if (o !== sh && o.pit >= 0 && reg[o.pit]) taken.add(reg[o.pit]);
  const pays = (i: number): boolean => { const k = digKind(p, c, i); return k === 'ore' || (k === 'coal' && p.mill); };
  const blocked: number[] = [];
  for (let i = 0; i < NC; i++) if (p.plan[i] && pays(i) && whyNotMine(p, i)) blocked.push(i);
  const here = cell(sh.x, sh.y);
  const bestIn = (ok: (patch: number) => boolean): { tgt: number; stand: number } | null => {
    let best: { tgt: number; stand: number } | null = null, bo = 0, bd = Infinity, bh = -99, bt = Infinity;
    for (let i = 0; i < NC; i++) {
      if (!p.plan[i] || !ok(reg[i]) || whyNotDig(p, i)) continue;
      if (p.shovels.some(o => o !== sh && (o.tgt === i || o.stand === i))) continue;
      const x = i % NX, y = (i / NX) | 0, ore = pays(i) ? 1 : 0, h = p.h[i];
      let dist = 0;
      if (!ore && blocked.length) { dist = Infinity; for (const b of blocked) if (reg[b] === reg[i]) dist = Math.min(dist, Math.abs(b % NX - x) + Math.abs(((b / NX) | 0) - y)); }
      if (ore < bo || (ore === bo && (dist > bd || (dist === bd && h < bh)))) continue;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX4[d], ny = y + DY4[d];
        if (!inGrid(nx, ny)) continue;
        const n = cell(nx, ny);
        if (p.solid[n] || f.time[n] === Infinity || p.shovels.some(o => o !== sh && (o.stand === n || o.tgt === n)) || p.drills.some(o => o.tgt === n)) continue;
        const t = f.time[n] + (n === here ? 0 : 0.01);
        if (ore > bo || dist < bd || h > bh || t < bt) { bo = ore; bd = dist; bh = h; bt = t; best = { tgt: i, stand: n }; }
      }
    }
    return best;
  };
  return (sent ? bestIn(r => r === sent) : null) ?? (home ? bestIn(r => r === home) : null) ?? bestIn(r => !taken.has(r)) ?? bestIn(() => true);
}

function stepShovel(p: Pit, c: PitCfg, sh: Shovel, dt: number): void {
  let loading = false;
  // broken down or being serviced: nothing moves; between loads, a shovel that is due is serviced where it stands
  if (laidUp(c, sh, dt) || ((sh.st !== 'loading' || sh.t === 0) && serviceHere(p, c, sh, 'shovel'))) {
    if (sh.st === 'loading') sh.st = 'waiting';
    sh.util -= sh.util * Math.min(1, dt / 30);
    return;
  }
  if (p.clear > 0) { // the pit is cleared for the blast: nothing digs until the dust settles
    sh.st = 'idle'; sh.note = 'Stood down for the blast';
    sh.util -= sh.util * Math.min(1, dt / 30);
    return;
  }
  const valid = sh.tgt >= 0 && p.plan[sh.tgt] && !whyNotDig(p, sh.tgt);
  if (!valid) {
    sh.tgt = -1; sh.stand = -1; sh.st = 'idle';
    for (const id of sh.queue) { const tr = p.trucks.find(o => o.id === id); if (tr) { tr.st = 'idle'; tr.t = 0; tr.tgt = -1; } }
    sh.queue = [];
    sh.t -= dt;
    if (sh.t <= 0) {
      sh.t = 0.5;
      const f = driveField(p, cell(sh.x, sh.y), false, c);
      const w = pickWork(p, c, sh, f);
      if (w) { sh.tgt = w.tgt; sh.stand = w.stand; sh.pit = w.tgt; sh.path = pathFrom(f, w.stand) ?? []; sh.s = 0; sh.t = 0; sh.note = ''; }
      else {
        let marked = false, coal = false, hard = '';
        for (let i = 0; i < NC; i++) if (p.plan[i]) {
          marked = true;
          if (whyNotMine(p, i)) continue;
          const why = whyNotDig(p, i);
          if (why.startsWith('Coal')) coal = true; else if (why && (!hard || why.startsWith('Drilled'))) hard = why;
        }
        sh.note = hard || (coal ? (p.mill ? 'Coal bunker full: the mill needs ore to use it' : 'Coal here: build the steel mill to take it') : marked ? 'Boxed in: widen the dig area to go deeper' : 'No ground marked to dig');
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
        sh.t += dt; work(p, c, sh, 'shovel', dt);
        if (sh.t >= loadTime(c, sh.big)) {
          sh.t = 0;
          const kind = digKind(p, c, sh.tgt);
          head.fe = kind === 'ore' ? (head.fe * head.n + gradeAt(p, c, sh.tgt)) / (head.n + 1) : 0; // loads of different grades blend in the tray
          head.load = kind; head.n++; p.moved[kind]++;
          const left = (p.left[sh.tgt] || c.block_loads) - 1;
          p.left[sh.tgt] = left;
          if (left <= 0) { // the block is gone: the one under it may be hard rock
            p.h[sh.tgt]--; p.ver++;
            p.loose[sh.tgt] = -p.h[sh.tgt] < c.free_dig_benches ? 1 : 0; p.holes[sh.tgt] = 0;
            if (whyNotMine(p, sh.tgt) === 'This is the bottom of the pit') p.plan[sh.tgt] = 0;
          }
          // a large truck stays for another load of the same kind while the shovel has one to give
          const more = head.n < truckLoads(c, head.big) && !!p.plan[sh.tgt] && !whyNotDig(p, sh.tgt) && digKind(p, c, sh.tgt) === kind;
          if (!more) { sh.queue.shift(); head.st = 'idle'; head.t = 0; head.tgt = -1; head.wait = 0; }
          p.events.push('load');
        }
      } else { sh.st = 'waiting'; sh.t = 0; }
    }
  }
  sh.util += ((loading ? 1 : 0) - sh.util) * Math.min(1, dt / 30);
}

// ---- Drill rigs -----------------------------------------------------------------------------

/**
 * The next block for a rig to drill: hard rock in ground marked to dig that it can drive to.
 * An area the player sent it to comes first, then rock a shovel could dig as soon as it is
 * broken (no wall in the way), then the nearest, so a rig works a pattern block by block.
 */
function pickDrill(p: Pit, dr: Drill, f: Field): number {
  dr.home = anchor(p, dr.home);
  const reg = dr.home >= 0 ? patches(p) : null, sent = reg ? reg[dr.home] : 0;
  let best = -1, bs = -1, bt = Infinity;
  for (let i = 0; i < NC; i++) {
    if (!p.plan[i] || !needsDrill(p, i) || f.time[i] === Infinity) continue;
    if (p.drills.some(o => o !== dr && o.tgt === i) || p.shovels.some(o => o.stand === i)) continue;
    const score = (sent && reg![i] === sent ? 2 : 0) + (whyNotMine(p, i) ? 0 : 1);
    if (score > bs || (score === bs && f.time[i] < bt)) { best = i; bs = score; bt = f.time[i]; }
  }
  return best;
}

function stepDrill(p: Pit, c: PitCfg, dr: Drill, dt: number): void {
  if (laidUp(c, dr, dt) || ((dr.st !== 'drilling' || dr.t === 0) && serviceHere(p, c, dr, 'drill'))) { if (dr.st === 'drilling') dr.st = 'idle'; return; }
  if (p.clear > 0) { dr.st = 'idle'; dr.note = 'Stood down for the blast'; return; }
  if (dr.tgt >= 0 && !(p.plan[dr.tgt] && needsDrill(p, dr.tgt))) { dr.tgt = -1; dr.t = 0; }
  if (dr.tgt < 0) {
    dr.st = 'idle';
    dr.t -= dt;
    if (dr.t > 0) return;
    const f = driveField(p, cell(dr.x, dr.y), false, c), i = pickDrill(p, dr, f);
    if (i < 0) {
      dr.t = 1; // look again in a second
      let hard = false;
      for (let k = 0; k < NC && !hard; k++) if (p.plan[k] && needsDrill(p, k)) hard = true;
      dr.note = hard ? 'No way to the hard rock yet' : p.holeN ? 'Pattern drilled: fire the BLAST [9]' : 'No hard rock marked to dig';
      return;
    }
    dr.tgt = i; dr.path = pathFrom(f, i) ?? []; dr.s = 0; dr.t = 0; dr.note = '';
  }
  if (cell(dr.x, dr.y) !== dr.tgt || dr.s !== 0) {
    if (!dr.path.length) { dr.path = pathFrom(driveField(p, cell(dr.x, dr.y), false, c), dr.tgt) ?? []; if (!dr.path.length) { dr.tgt = -1; dr.t = 1; return; } }
    dr.st = 'moving';
    advance(p, dr, dt, () => 1 / c.drill_speed, false);
  } else {
    dr.st = 'drilling';
    dr.t += dt; work(p, c, dr, 'drill', dt);
    if (dr.t >= c.drill_time) { p.holes[dr.tgt] = 1; p.holeN++; p.ver++; dr.tgt = -1; dr.t = 0; p.events.push('drill'); }
  }
}

// ---- Trucks ---------------------------------------------------------------------------------

/**
 * Sends an empty truck to the shovel where it will be loaded soonest: the drive, then the trucks
 * ahead. A truck the player sent to an area takes only the shovels working there, while any is.
 */
/**
 * Seconds a shovel has to spend on the trucks ahead of one: the loads still to go into those
 * in its queue and, unless only the queue is asked for, into those on their way to it.
 */
function queueTime(p: Pit, c: PitCfg, sh: Shovel, tr: Truck, queueOnly = false): number {
  const place = sh.queue.indexOf(tr.id);
  let loads = 0;
  for (const o of p.trucks) {
    if (o === tr || o.tgt !== sh.id) continue;
    const k = sh.queue.indexOf(o.id);
    if (k >= 0 ? place < 0 || k < place : o.st === 'toShovel' && !queueOnly) loads += truckLoads(c, o.big) - o.n;
  }
  return loads * loadTime(c, sh.big);
}

function seekShovel(p: Pit, c: PitCfg, tr: Truck, f: Field, not?: Shovel): boolean {
  tr.home = anchor(p, tr.home);
  const reg = tr.home >= 0 ? patches(p) : null, sent = reg ? reg[tr.home] : 0;
  let best: Shovel | null = null, bw = Infinity;
  for (const only of sent ? [true, false] : [false]) {
    for (const sh of p.shovels) {
      if (sh === not || sh.tgt < 0 || f.time[sh.stand] === Infinity || (only && reg![sh.tgt] !== sent)) continue;
      // the drive, the trucks ahead, and its own loading: a large truck is filled sooner by a large shovel
      const w = f.time[sh.stand] + queueTime(p, c, sh, tr) + truckLoads(c, tr.big) * loadTime(c, sh.big) + sh.down; // a shovel that is laid up is that much further away
      if (w < bw) { bw = w; best = sh; }
    }
    if (best) break;
  }
  if (!best) return false;
  tr.st = 'toShovel'; tr.tgt = best.id; tr.path = pathFrom(f, best.stand) ?? []; tr.s = 0; tr.note = ''; tr.wait = 0;
  return true;
}

/**
 * Sends a loaded truck to the dump cell to tip on: the quickest to reach, counting each lift
 * the cell already stands above the ground as extra driving, so a dump fills level but a truck
 * does not cross the mine for it.
 */
function seekDump(p: Pit, c: PitCfg, tr: Truck, f: Field): boolean {
  let best = -1, bw = Infinity;
  for (let i = 0; i < NC; i++) {
    if (!p.dump[i] || f.time[i] === Infinity) continue;
    const w = f.time[i] + p.h[i] * c.dump_lift_wait;
    if (w < bw && !whyNotDump(p, i, c.dump_max_height)) { bw = w; best = i; }
  }
  if (best < 0) return false;
  tr.st = 'toDump'; tr.tgt = best; tr.path = pathFrom(f, best) ?? []; tr.s = 0; tr.note = '';
  return true;
}

function stepTruck(p: Pit, c: PitCfg, tr: Truck, dt: number): void {
  const here = cell(tr.x, tr.y);
  if (laidUp(c, tr, dt)) return;
  if (tr.fuel <= 0 && tr.st !== 'atShop') { runDry(p, c, tr); return; }
  /** Drives on along its path: that burns fuel and wears it, more with a load on. True when it has arrived. */
  const drive = (): boolean => {
    if (tr.path.length) {
      tr.fuel = Math.max(0, tr.fuel - dt / c.fuel_tank_time * (tr.load ? c.fuel_loaded_factor : 1));
      work(p, c, tr, 'truck', dt, tr.load ? c.wear_loaded_factor : 1);
    }
    return advance(p, tr, dt, (a, b) => moveTime(p, a, b, tr.load !== null, c), true);
  };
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
      } else if (tr.load === 'coal') {
        const path = p.mill ? pathFrom(f, COAL_TIP) : null;
        if (path) { tr.st = 'toMill'; tr.path = path; tr.s = 0; tr.note = ''; } else tr.note = p.mill ? 'No way to the steel mill' : 'No steel mill to take coal';
      } else if (tr.load === 'waste') {
        if (!seekDump(p, c, tr, f)) tr.note = 'No waste dump with room: mark more WASTE DUMP';
      } else if (wantsShop(p, c, tr) && pathFrom(f, YARD)) { // empty and due: fuel and service come before the next load
        tr.st = 'toShop'; tr.path = pathFrom(f, YARD) ?? []; tr.s = 0; tr.tgt = -1; tr.note = tr.wear >= p.serviceAt ? 'Going in for service' : 'Going in for fuel';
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
          const reg = tr.home >= 0 ? patches(p) : null, stay = reg !== null && reg[tr.home] > 0 && reg[sh.tgt] === reg[tr.home]; // sent here: only another shovel of this area will do
          for (const o of p.shovels) if (o !== sh && o.tgt >= 0 && !(stay && reg![o.tgt] !== reg![tr.home])) other = Math.min(other, f.time[o.stand] + queueTime(p, c, o, tr));
          if (other < queueTime(p, c, sh, tr, true)) { leaveQueues(p, tr.id); seekShovel(p, c, tr, f, sh); }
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
      if (p.hopper + tr.n <= Math.max(hopperSize(p, c), tr.n)) {
        tipping = true; tr.t += dt;
        if (tr.t >= c.haul_dump_time) { p.hopper += tr.n; p.hopperFe += (tr.fe || c.grade_benchmark) * tr.n; tr.load = null; tr.n = 0; tr.fe = 0; p.tipQueue.shift(); tr.st = 'idle'; tr.t = 0; p.events.push('tip'); }
      } else tr.wait += dt;
      break;
    case 'toMill':
      if (!tr.path.length && !(here === COAL_TIP && tr.s === 0)) { tr.st = 'idle'; tr.t = 0; break; }
      if (drive() && cell(tr.x, tr.y) === COAL_TIP) { tr.st = 'atMill'; tr.t = 0; tr.wait = 0; if (!p.coalQueue.includes(tr.id)) p.coalQueue.push(tr.id); }
      break;
    case 'atMill':
      if (p.coalQueue[0] !== tr.id) { tr.wait += dt; break; }
      tr.ang = Math.PI; // back up to the bunker, which is east of the tip
      if (p.coal + tr.n <= Math.max(c.coal_bunker, tr.n)) {
        tipping = true; tr.t += dt;
        if (tr.t >= c.haul_dump_time) { p.coal += tr.n; tr.load = null; tr.n = 0; p.coalQueue.shift(); tr.st = 'idle'; tr.t = 0; p.events.push('tip'); }
      } else tr.wait += dt;
      break;
    case 'toDump':
      if (whyNotDump(p, tr.tgt, c.dump_max_height) || !p.dump[tr.tgt]) { tr.st = 'idle'; tr.t = 0; tr.path = []; tr.s = 0; break; }
      if (!tr.path.length && !(here === tr.tgt && tr.s === 0)) { tr.st = 'idle'; tr.t = 0; break; }
      if (drive() && cell(tr.x, tr.y) === tr.tgt) { tr.st = 'atDump'; tr.t = 0; }
      break;
    case 'toShop':
      if (!tr.path.length && !(here === YARD && tr.s === 0)) { tr.st = 'idle'; tr.t = 0; break; }
      if (drive() && cell(tr.x, tr.y) === YARD) { tr.st = 'atShop'; tr.t = 0; tr.wait = 0; if (!p.shopQueue.includes(tr.id)) p.shopQueue.push(tr.id); }
      break;
    case 'atShop': {
      if (p.shopQueue.indexOf(tr.id) >= c.workshop_bays) { tr.wait += dt; tr.note = 'Waiting for a workshop bay'; break; }
      const service = tr.wear >= p.serviceAt;
      tr.note = service ? 'In the workshop: service and fuel' : 'Filling up';
      tr.t += dt;
      if (tr.t >= c.refuel_time + (service ? c.service_time_truck : 0)) {
        charge(p, (1 - tr.fuel) * c.fuel_tank_cost * (tr.big ? c.big_truck_fuel_factor : 1), 'fuel'); tr.fuel = 1;
        if (service) { charge(p, c.service_cost_truck * careFactor(c, tr), 'service'); tr.wear = 0; p.services++; }
        leaveQueues(p, tr.id); tr.st = 'idle'; tr.t = 0; tr.note = '';
      }
      break;
    }
    case 'atDump':
      tipping = true; tr.t += dt;
      if (tr.t >= c.haul_dump_time) {
        p.fill[here] += tr.n; tr.load = null; tr.n = 0;
        if (p.fill[here] >= c.block_loads && !whyNotDump(p, here, c.dump_max_height)) { p.fill[here] -= c.block_loads; p.h[here]++; p.ver++; }
        tr.st = 'idle'; tr.t = 0; p.events.push('tip');
      }
      break;
  }
  tr.tip = tipping ? Math.min(1, tr.tip + dt * 2) : Math.max(0, tr.tip - dt * 2.5);
}

// ---- The plant, the train, the money --------------------------------------------------------

function sellLoad(p: Pit, c: PitCfg, kind: 'ore' | 'steel', fe = 0): void {
  const v = c.truck_payload_t * priceNow(p, c, kind) * (kind === 'ore' ? gradeFactor(c, fe) : 1);
  p.money += v; p.earned += v; p.books.sales += v; p.inc[p.sec % 60] += v;
  if (kind === 'steel') p.steelShipped++; else { p.shipped++; p.shippedFe += fe; }
  p.events.push('cash');
  const job = contractNow(p, c);
  // on an ore contract, steel counts as the ore that went into it: the mill must not stall the contract
  const counts = job.kind === kind ? 1 : kind === 'steel' ? c.steel_ore_loads : 0;
  if (!counts) return;
  p.prog += counts;
  if (p.prog < job.need) return;
  p.money += job.reward; p.earned += job.reward; p.books.bonuses += job.reward;
  const paid = `Bonus paid: $${Math.round(job.reward).toLocaleString('en-US')}`;
  if (p.ship) { p.banner = { t: 6, title: `${p.ship.name.toUpperCase()} LOADED`, sub: paid }; p.shipsFilled++; }
  else { p.banner = { t: 6, title: `CONTRACT ${p.order + 1} FILLED`, sub: paid }; if (p.order >= CONTRACTS.length - 1) p.won = true; else p.order++; }
  p.prog = 0;
  if (p.won) p.ship = nextShip(p, c); // the contracts are done: from here it is ship after ship
  p.events.push('order');
}

function stepPlant(p: Pit, c: PitCfg, dt: number): void {
  // the ROM crusher feeds the conveyor while the stockyard has room for what is on its way
  if (p.hopper > 0 && p.stock + p.belt.length < yardSize(p, c)) {
    p.crush += crusherRate(p, c) * dt;
    if (p.crush >= 1) { // the hopper mixes what is tipped into it
      const fe = p.hopperFe > 0 ? p.hopperFe / p.hopper : c.grade_benchmark;
      p.crush -= 1; p.hopper--; p.hopperFe = p.hopper > 0 ? Math.max(0, p.hopperFe - fe) : 0; p.belt.push(0); p.beltFe.push(fe);
    }
  }
  for (let k = 0; k < p.belt.length; k++) p.belt[k] += dt;
  while (p.belt.length && p.belt[0] >= c.conveyor_time) { p.belt.shift(); p.stockFe += p.beltFe.shift() ?? c.grade_benchmark; p.stock++; }
  // the mill calls for coal when its bunker is half empty, until the coal dug and on its way would fill it
  let coalAbout = p.coal;
  for (const tr of p.trucks) if (tr.load === 'coal') coalAbout += tr.n;
  if (coalAbout >= c.coal_bunker) p.coalCall = false; else if (p.mill && coalAbout <= c.coal_bunker / 2) p.coalCall = true;
  // the mill's feed belt keeps its ore bin full from the stockyard, ahead of the train
  while (p.mill && p.stock > 0 && p.millOre < c.steel_ore_bin) { takeStock(p, c); p.millOre++; }
  p.millOn = p.mill && p.millOre >= c.steel_ore_loads && p.coal >= c.steel_coal_loads && p.steel < c.steel_yard_capacity;
  if (p.millOn) {
    p.millAcc += c.steel_rate * dt;
    if (p.millAcc >= 1) { p.millAcc -= 1; p.millOre -= c.steel_ore_loads; p.coal -= c.steel_coal_loads; p.steel++; p.made++; }
  }
  const tn = p.train, size = trainSize(p, c);
  tn.t += dt;
  if (tn.st === 'away' && tn.t >= c.train_interval) { tn.st = 'in'; tn.t = 0; p.events.push('train'); }
  else if (tn.st === 'in' && tn.t >= c.train_travel) { tn.st = 'loading'; tn.t = 0; tn.load = 0; tn.steel = 0; tn.acc = 0; tn.wait = 0; }
  else if (tn.st === 'loading') {
    const ore = (): boolean => p.stock > 0 && !p.hold; // ore held back stays in the yard
    if ((ore() || p.steel > 0) && tn.load < size) {
      tn.wait = 0; tn.acc += loadRate(p, c) * dt;
      while (tn.acc >= 1 && (ore() || p.steel > 0) && tn.load < size) {
        tn.acc -= 1; tn.load++;
        if (p.steel > 0) { p.steel--; tn.steel++; sellLoad(p, c, 'steel'); } else sellLoad(p, c, 'ore', takeStock(p, c));
      }
    } else tn.wait += dt;
    if (tn.load >= size || tn.wait >= c.train_wait) { tn.st = 'out'; tn.t = 0; }
  } else if (tn.st === 'out' && tn.t >= c.train_travel) { tn.st = 'away'; tn.t = 0; tn.load = 0; tn.steel = 0; }
}

/** One step of the mine. */
export function stepPit(p: Pit, c: PitCfg, dt: number): void {
  p.t += dt;
  const sec = Math.floor(p.t);
  if (sec !== p.sec) { p.sec = sec; p.inc[sec % 60] = 0; p.out[sec % 60] = 0; }
  const run = upkeep(p, c) * dt;
  p.money -= run; p.books.running += run;
  for (const sh of p.shovels) stepShovel(p, c, sh, dt);
  for (const dr of p.drills) stepDrill(p, c, dr, dt);
  if (p.clear > 0) p.clear = Math.max(0, p.clear - dt);
  // on automatic, a blast fires when enough blocks are drilled; a smaller one fires when the rigs have
  // nothing left to drill and a shovel is standing idle for want of broken rock (or there is no shovel)
  if (p.autoBlast && p.holeN > 0 && p.clear <= 0) {
    const drilledOut = p.drills.every(d => d.tgt < 0 && d.t > 0), starved = !p.shovels.length || p.shovels.some(o => o.tgt < 0 && o.note.startsWith('Drilled'));
    if (p.holeN >= c.blast_auto_blocks || (drilledOut && starved)) blast(p, c);
  }
  for (const tr of p.trucks) stepTruck(p, c, tr, dt);
  stepPlant(p, c, dt);
  if (p.banner) { p.banner.t -= dt; if (p.banner.t <= 0) p.banner = null; }
  if (p.ship && p.t >= p.ship.due) { // the ship sails with what it has: no bonus, and the next one is due
    const short = (p.ship.need - p.prog) * c.truck_payload_t;
    p.banner = { t: 6, title: `${p.ship.name.toUpperCase()} SAILED SHORT`, sub: `${short.toLocaleString('en-US')} t short: no bonus`, bad: true };
    p.shipsMissed++; p.prog = 0; p.ship = nextShip(p, c); p.events.push('missed');
  }
  if (p.t >= p.quarter * quarterSeconds(c)) closeQuarter(p);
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

/**
 * A mine well under way, for the title and for pictures: the starter mine plus a second
 * shovel, more trucks, a drill rig with blasts on automatic, the coal seam marked, the steel
 * mill and one upgrade of each stage, paid for with cash the player would not have this early.
 */
export function showcaseMine(p: Pit, c: PitCfg, trucks = 8): void {
  const large = Math.min(2, trucks);
  p.money += (trucks - large) * c.cost_haul_truck + large * c.cost_big_truck + c.cost_big_shovel + c.cost_drill_rig + c.cost_steel_mill + c.cost_crusher_upgrade + c.cost_yard_upgrade + c.cost_loadout_upgrade;
  starterMine(p, c, trucks - large);
  for (let i = 0; i < large; i++) buyTruck(p, c, true);
  buyShovel(p, c, true); buyDrill(p, c); p.autoBlast = true; buildMill(p, c);
  for (const s of ['crusher', 'yard', 'loadout'] as const) upgrade(p, c, s);
  let kx = 0, ky = 0, n = 0;
  for (let i = 0; i < NC; i++) if (blockKind(p, i) === 'coal') { kx += i % NX; ky += (i / NX) | 0; n++; }
  const cx = Math.round(kx / Math.max(1, n)), cy = Math.round(ky / Math.max(1, n));
  for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 5; x <= cx + 6; x++) if (inGrid(x, y)) markDig(p, cell(x, y), true);
  for (let y = cy - 2; y <= cy + 4; y++) for (let x = cx + 10; x <= cx + 15; x++) if (inGrid(x, y)) markDump(p, cell(x, y), true);
}
