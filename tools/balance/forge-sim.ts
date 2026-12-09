// The mine's real rules (src/pit/sim.ts) as turns, so the game-forge balance simulator can play
// them with bots: random, greedy and passive. A turn is one decision a player makes in the
// FLEET and PLANT panels, or waiting WAIT_SECONDS while the mine runs. After a decision the
// mine must run on before the next one: one decision per wait, as a player at the screen.
//
//   npx tsx <game-forge>/scripts/balance-sim.mjs --sim tools/balance/forge-sim.ts --games 24
//
// Every game starts as a player's does after the guide's first job: the ore at the surface
// marked to dig, a dump marked beside it, one shovel and two haul trucks bought, blasting on
// automatic. The service dial is left at its default: it is a tuning knob, and its trade-off is
// tested on its own (tests/unit/pit-care.test.ts). The game ends when
// the four contracts are filled (a win) or after HORIZON_DAYS. Design: design/game-brief.md.

import config from '../../data/config.json';
import { buildMill, buyDrill, buyShovel, buyTruck, contractNow, crusherRate, loadTime, loadValue, markDig, markDump, newPit, sellTruck, shovelCost, stepPit, trainSize, truckCost, truckLoads, upgrade, upgradeCost, upkeep } from '../../src/pit/sim';
import type { Pit, PitCfg } from '../../src/pit/sim';
import { NC, NX, blockKind, cell, inGrid, secondBody } from '../../src/pit/terrain';

const cfg = Object.fromEntries(Object.entries(config).filter(([, v]) => typeof v === 'object').map(([k, v]) => [k, (v as { value: number }).value])) as unknown as PitCfg;
/** Seconds of mine time a wait turn runs. */
const WAIT_SECONDS = 15;
/** The step the game runs at: 60 a second. */
const STEP = 1 / 60;
/** How long a game may last: three quarters. */
const HORIZON_DAYS = 6;
const HORIZON = HORIZON_DAYS * cfg.day_seconds;

/** One decision. */
export type Action =
  | 'wait' | 'buy shovel' | 'buy large shovel' | 'buy truck' | 'buy 400 t truck' | 'buy drill rig'
  | 'upgrade crusher' | 'upgrade yard' | 'upgrade load-out' | 'build steel mill'
  | 'open coal pit' | 'open south-west orebody' | 'sell truck';

/** Marks a box of cells to dig around the middle of the cells of one kind, or around a point. */
function markAround(p: Pit, cx: number, cy: number, rx: number, ry: number): void {
  for (let y = cy - ry; y <= cy + ry; y++) for (let x = cx - rx; x <= cx + rx; x++) if (inGrid(x, y)) markDig(p, cell(x, y), true);
}
function middleOf(p: Pit, kind: 'ore' | 'coal'): { x: number; y: number } {
  let sx = 0, sy = 0, n = 0;
  for (let i = 0; i < NC; i++) if (blockKind(p, i) === kind) { sx += i % NX; sy += (i / NX) | 0; n++; }
  return { x: Math.round(sx / Math.max(1, n)), y: Math.round(sy / Math.max(1, n)) };
}

/** A mine with the minute each milestone was first reached, kept on it so a copy keeps them too. */
type Played = Pit & { reached: Record<string, number | null>; decided: boolean };
const MILESTONES = ['contract 1 (min)', 'contract 2 (min)', 'contract 3 (min)', 'all four, won (min)'];

/** A new mine as the guide's first job leaves it: marked, with a shovel and two trucks. */
export function createGame(seed: number): Played {
  const p = newPit(cfg, seed) as Played;
  p.reached = Object.fromEntries(MILESTONES.map(m => [m, null])); p.decided = false;
  const o = middleOf(p, 'ore');
  markAround(p, o.x, o.y, 5, 4);
  for (let y = o.y + 8; y <= o.y + 13; y++) for (let x = o.x - 3; x <= o.x + 5; x++) if (inGrid(x, y)) markDump(p, cell(x, y), true);
  buyShovel(p, cfg); buyTruck(p, cfg); buyTruck(p, cfg);
  p.autoBlast = true;
  return p;
}

const opened = (p: Pit, x: number, y: number): boolean => inGrid(x, y) && p.plan[cell(x, y)] === 1;

/** What can be done now: the wait, and every purchase there is cash for. */
export function getActions(p: Played): Action[] {
  if (p.decided) return ['wait'];
  const can = (cost: number): boolean => p.money >= cost;
  const out: Action[] = ['wait'];
  if (can(shovelCost(cfg, false))) out.push('buy shovel');
  if (can(shovelCost(cfg, true))) out.push('buy large shovel');
  if (can(truckCost(cfg, false))) out.push('buy truck');
  if (can(truckCost(cfg, true))) out.push('buy 400 t truck');
  if (can(cfg.cost_drill_rig) && p.drills.length < 3) out.push('buy drill rig');
  if (p.lvl.crusher < cfg.upgrade_max_level && can(upgradeCost(p, cfg, 'crusher'))) out.push('upgrade crusher');
  if (p.lvl.yard < cfg.upgrade_max_level && can(upgradeCost(p, cfg, 'yard'))) out.push('upgrade yard');
  if (p.lvl.loadout < cfg.upgrade_max_level && can(upgradeCost(p, cfg, 'loadout'))) out.push('upgrade load-out');
  if (!p.mill && can(cfg.cost_steel_mill)) out.push('build steel mill');
  const coal = middleOf(p, 'coal'), sw = secondBody(p.seed);
  if (!opened(p, coal.x, coal.y)) out.push('open coal pit');
  if (!opened(p, sw.x, sw.y)) out.push('open south-west orebody');
  if (p.trucks.length > 0) out.push('sell truck');
  return out;
}

/** Takes the decision; a wait runs the mine on. */
export function applyAction(p: Played, a: Action): Played {
  p.decided = a !== 'wait';
  switch (a) {
    case 'wait': {
      for (let t = 0; t < WAIT_SECONDS && p.t < HORIZON && !p.won; t += STEP) { stepPit(p, cfg, STEP); p.events.length = 0; }
      const q = p as Played, done = p.won ? 4 : p.order;
      MILESTONES.forEach((m, n) => { if (done > n && q.reached[m] === null) q.reached[m] = Math.round(p.t / 60); });
      break;
    }
    case 'buy shovel': buyShovel(p, cfg); break;
    case 'buy large shovel': buyShovel(p, cfg, true); break;
    case 'buy truck': buyTruck(p, cfg); break;
    case 'buy 400 t truck': buyTruck(p, cfg, true); break;
    case 'buy drill rig': buyDrill(p, cfg); break;
    case 'upgrade crusher': upgrade(p, cfg, 'crusher'); break;
    case 'upgrade yard': upgrade(p, cfg, 'yard'); break;
    case 'upgrade load-out': upgrade(p, cfg, 'loadout'); break;
    case 'build steel mill': buildMill(p, cfg); break;
    case 'open coal pit': { const c = middleOf(p, 'coal'); markAround(p, c.x, c.y, 5, 3); break; }
    case 'open south-west orebody': { const b = secondBody(p.seed); markAround(p, b.x, b.y, 3, 3); break; }
    case 'sell truck': sellTruck(p, cfg); break;
  }
  return p;
}

/** The game ends with the four contracts filled, or when time is up. */
export const isOver = (p: Pit): boolean => p.won || p.t >= HORIZON;

/**
 * What the mine is worth: cash, plus what the machines and plant would fetch if sold
 * (capital spent, less refunds, at the sell-back share). Overdrawn cash counts against it.
 */
export function worth(p: Pit): number {
  return p.money + p.books.capital * cfg.sell_back;
}

/** Won if the four contracts were filled in time; scored in $ millions of worth. */
export const result = (p: Pit): { won: boolean; score: number } => ({ won: p.won, score: Math.round(worth(p) / 1e4) / 100 });

/**
 * Seconds a haul truck takes for a round trip from the first pit to the crusher, loading and
 * tipping included: measured in the rules (one shovel and three trucks fill 70 loads in 16
 * minutes, the trucks being the bottleneck). Only the greedy bot's judgement uses it.
 */
const HAUL_CYCLE = 42;
/** How much of what the mine could earn in the time left the greedy bot believes in. */
const FORESIGHT = 0.5;

/** Loads a minute the mine can move, set by its weakest stage: digging, hauling, crushing or railing. */
export function capacity(p: Pit): number {
  const dig = p.shovels.reduce((n, sh) => n + 60 / loadTime(cfg, sh.big), 0);
  const haul = p.trucks.reduce((n, tr) => n + truckLoads(cfg, tr.big) * 60 / HAUL_CYCLE, 0);
  const crush = crusherRate(p, cfg) * 60, rail = trainSize(p, cfg) / cfg.train_interval * 60;
  return Math.min(dig, haul, crush, rail);
}

/**
 * The greedy bot's measure, as a manager would judge a purchase: worth now, plus what the
 * bottleneck could earn net of running costs in the time left (believed at FORESIGHT), plus
 * the share of the contract's reward already earned.
 */
export function heuristic(p: Pit): number {
  const minutesLeft = Math.max(0, HORIZON - p.t) / 60, job = contractNow(p, cfg);
  const future = (capacity(p) * loadValue(cfg, 'ore') - upkeep(p, cfg) * 60) * minutesLeft * FORESIGHT;
  return worth(p) + future + job.reward * Math.min(1, p.prog / job.need);
}

/** The minute of mine time each contract was filled, or null. */
export const milestones = (p: Played): Record<string, number | null> => p.reached;

export const describe = (a: Action): string => a;
