// The mine's books: what it has sold and spent, counted so that every quarter can be reported
// the way a mine reports to its owners: revenue, operating cost, margin, cost per tonne. No
// browser in here. Design: design/game-brief.md (a longer game).

import type { Pit, PitCfg } from './sim';

/** Dollars in and out since the mine opened, by what they were for. */
export interface Books {
  /** Ore and steel sold. */
  sales: number;
  /** Bonuses for contracts filled and ships loaded. */
  bonuses: number;
  /** The flat cost of running the plant and every machine. */
  running: number;
  /** Fuel, services and repairs. */
  care: number;
  blasting: number;
  /** Machines, upgrades and the mill bought, less what was got back for machines sold. */
  capital: number;
}

/** The books together with the counts a report needs, as they stand at one moment. */
export interface Tally extends Books {
  /** Loads of ore and of steel shipped, and the iron units in the ore (loads times % Fe). */
  ore: number;
  steel: number;
  fe: number;
  /** Loads of ore and coal dug, and loads of waste moved. */
  dug: number;
  waste: number;
  breakdowns: number;
  /** Ships loaded in time, and ships that sailed short. */
  filled: number;
  missed: number;
}

/** One quarter's results: every figure is what happened in that quarter alone. */
export interface Results extends Tally {
  quarter: number;
}

/** A report waiting to be read: the quarter just closed, and the one before it to compare with. */
export interface Report {
  now: Results;
  prev: Results | null;
}

/** Empty books. */
export const newBooks = (): Books => ({ sales: 0, bonuses: 0, running: 0, care: 0, blasting: 0, capital: 0 });

/** The books and the counts as they stand now. */
export function tally(p: Pit): Tally {
  return {
    ...p.books, ore: p.shipped, steel: p.steelShipped, fe: p.shippedFe, dug: p.moved.ore + p.moved.coal, waste: p.moved.waste,
    breakdowns: p.breakdowns, filled: p.shipsFilled, missed: p.shipsMissed,
  };
}

/** The seconds a quarter lasts. */
export const quarterSeconds = (c: PitCfg): number => c.quarter_days * c.day_seconds;

/**
 * Closes the quarter: works out what happened since the last one closed, leaves the report to
 * be read, and starts counting the next quarter from here.
 */
export function closeQuarter(p: Pit): void {
  const now = tally(p), res = { quarter: p.quarter } as Results;
  for (const k of Object.keys(now) as (keyof Tally)[]) res[k] = now[k] - p.mark[k];
  p.report = { now: res, prev: p.lastQuarter };
  p.lastQuarter = res; p.mark = now; p.quarter++;
  p.events.push('report');
}

/** Money earned in a quarter: sales and bonuses. */
export const revenue = (r: Results): number => r.sales + r.bonuses;
/** What it cost to run the mine for a quarter: running costs, care and blasting. Buying machines is capital, not this. */
export const opCost = (r: Results): number => r.running + r.care + r.blasting;
/** Revenue less operating cost. */
export const opProfit = (r: Results): number => revenue(r) - opCost(r);
/** Operating profit as a share of revenue; 0 when nothing was sold. */
export const margin = (r: Results): number => (revenue(r) > 0 ? opProfit(r) / revenue(r) : 0);
/** Operating cost for each load shipped (a load of steel counts as the ore that went into it); 0 when nothing was shipped. */
export function costPerLoad(r: Results, c: PitCfg): number {
  const loads = r.ore + r.steel * c.steel_ore_loads;
  return loads > 0 ? opCost(r) / loads : 0;
}
/** The average grade of the ore shipped in a quarter, in % Fe; 0 when none was. */
export const gradeShipped = (r: Results): number => (r.ore > 0 ? r.fe / r.ore : 0);

/** A quarter in a few words, from its margin. */
export function verdict(r: Results, c: PitCfg): string {
  if (revenue(r) <= 0) return 'Nothing sold this quarter';
  const m = margin(r);
  return m >= c.report_strong_margin ? 'A strong quarter' : m >= c.report_sound_margin ? 'A sound quarter' : m >= 0 ? 'Barely paying its way' : 'Running at a loss';
}

/** The largest operating cost of a quarter, and what to do about it. */
export function advice(r: Results): string {
  if (r.missed > 0 && r.missed >= r.filled) return 'Ships are sailing short: more trucks, or a bigger load-out in PLANT';
  if (r.care >= r.running && r.care >= r.blasting) return 'Care is the biggest cost: move the service point in FLEET';
  if (r.blasting >= r.running) return 'Blasting is the biggest cost: fire fewer, bigger blasts';
  return 'Running costs are the biggest: sell machines that stand idle';
}
