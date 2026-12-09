// The longer game: ships after the four contracts, the mine's books, and quarterly results.
// Design: design/game-brief.md (a longer game).

import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import { STEP } from '../../src/game/rules';
import { advice, closeQuarter, costPerLoad, gradeShipped, margin, newBooks, opCost, opProfit, quarterSeconds, revenue, verdict } from '../../src/pit/books';
import type { Results } from '../../src/pit/books';
import { CONTRACTS, contractNow, loadRate, loadValue, newPit, showcaseMine, starterMine, stepPit, upkeep } from '../../src/pit/sim';
import type { Pit, PitCfg } from '../../src/pit/sim';
import { DEPTH, NC, ORE, SECOND_TOP, blockKind, cell, makeGround, secondBody } from '../../src/pit/terrain';

const cfg = Object.fromEntries(Object.entries(config).filter(([, v]) => typeof v === 'object').map(([k, v]) => [k, (v as { value: number }).value])) as unknown as PitCfg;
const LAST = CONTRACTS.length - 1;

function run(p: Pit, seconds: number): string[] {
  const heard: string[] = [];
  for (let t = 0; t < seconds; t += STEP) { stepPit(p, cfg, STEP); heard.push(...p.events); p.events.length = 0; }
  return heard;
}
/** Has the next train take what is waiting at the load-out, and runs until it has. */
function rail(p: Pit, ore: number, steel = 0): string[] {
  p.stock += ore; p.steel += steel; p.train.t = cfg.train_interval;
  return run(p, cfg.train_travel + (ore + steel) / loadRate(p, cfg) + 2);
}
/** A mine one load short of filling its last contract. */
function lastLoad(): Pit {
  const p = newPit(cfg, config.seed);
  p.order = LAST; p.prog = cfg[CONTRACTS[LAST].n] - 1;
  return p;
}
/** A mine whose contracts are done, with its first ship in port. */
function inPort(): Pit {
  const p = lastLoad();
  rail(p, 0, 1);
  return p;
}
/** A quarter's results with nothing in them but what is given. */
const results = (over: Partial<Results>): Results => ({ ...newBooks(), ore: 0, steel: 0, fe: 0, dug: 0, waste: 0, breakdowns: 0, filled: 0, missed: 0, quarter: 1, ...over });

describe('ships, once the four contracts are filled', () => {
  it('the first ship calls the moment the last contract is filled, wanting ore by a deadline', () => {
    const p = lastLoad();

    rail(p, 0, 1);

    expect(p.won).toBe(true);
    expect(p.ship).toMatchObject({ n: 1, kind: 'ore', need: cfg.ship_loads });
    expect(p.ship!.due).toBeGreaterThan(p.t);
    expect(p.ship!.due).toBeLessThanOrEqual(p.t + cfg.ship_time);
    expect(p.prog).toBe(0);
  });

  it('shows the contract until then, and the ship after', () => {
    const before = newPit(cfg, config.seed), after = inPort();

    expect(contractNow(before, cfg)).toMatchObject({ title: `CONTRACT 1 OF ${CONTRACTS.length}`, need: cfg.contract1_loads, due: null });
    expect(contractNow(after, cfg).title).toBe(`SHIP 1 · ${after.ship!.name}`);
    expect(contractNow(after, cfg).due).toBe(after.ship!.due);
  });

  it('pays the bonus when a ship is loaded in time, and the next ship wants more', () => {
    const p = inPort(), first = p.ship!;
    p.prog = first.need - 1;
    const before = p.money;
    p.stock += 1; p.train.t = cfg.train_interval;

    for (let i = 0; i < 60 / STEP && !p.shipsFilled; i++) stepPit(p, cfg, STEP);

    expect(p.shipsFilled).toBe(1);
    expect(p.money - before).toBeGreaterThan(first.reward); // the bonus, and the load itself
    expect(p.books.bonuses).toBe(cfg[CONTRACTS[LAST].r] + first.reward);
    expect(p.ship!.n).toBe(2);
    expect(p.ship!.need).toBeGreaterThan(first.need);
    expect(p.banner!.title).toBe(`${first.name.toUpperCase()} LOADED`);
  });

  it('pays a bonus that is the set share of what the cargo sells for', () => {
    const ship = inPort().ship!;

    expect(ship.reward).toBeCloseTo(ship.need * loadValue(cfg, 'ore') * cfg.ship_bonus_share, -3);
  });

  it('lets a ship sail short when its time is up: no bonus, and the next one comes', () => {
    const p = inPort(), first = p.ship!, bonuses = p.books.bonuses;
    p.prog = 5;

    const heard = run(p, cfg.ship_time + 1);

    expect(heard.filter(e => e === 'missed')).toHaveLength(1);
    expect(p.shipsMissed).toBe(1);
    expect(p.books.bonuses).toBe(bonuses);
    expect(p.prog).toBe(0);
    expect(p.ship!.n).toBe(2);
    expect(p.banner!.title).toBe(`${first.name.toUpperCase()} SAILED SHORT`);
  });

  it('sends a steel ship every third call once there is a mill, wanting fewer loads', () => {
    const p = inPort(), ore = p.ship!.need;
    p.mill = true;

    run(p, 2 * cfg.ship_time + 1);

    expect(p.ship).toMatchObject({ n: 3, kind: 'steel' });
    expect(p.ship!.need).toBeLessThan(ore);
  });

  it('stops growing the cargo after the set number of ships', () => {
    const p = inPort();
    p.shipsMissed = cfg.ship_growth_ships + 5;
    p.ship!.due = p.t;
    run(p, STEP);
    const one = p.ship!.need;
    p.ship!.due = p.t;

    run(p, STEP);

    expect(p.ship!.need).toBe(one);
    expect(one).toBe(Math.round(cfg.ship_loads * cfg.ship_growth ** cfg.ship_growth_ships / 5) * 5);
  });
});

describe('the books', () => {
  it('account for every dollar: cash is what it began with, plus sales and bonuses, less every cost', () => {
    const p = newPit(cfg, config.seed);
    showcaseMine(p, cfg);
    const began = p.money + p.books.capital; // the showcase's grant, before its machines were bought

    run(p, 600);

    const b = p.books;
    expect(b.sales).toBeGreaterThan(0);
    expect(b.care).toBeGreaterThan(0);
    expect(Math.abs(p.money - (began + b.sales + b.bonuses - b.running - b.care - b.blasting - b.capital))).toBeLessThan(1);
  });

  it('count the flat running cost second by second', () => {
    const p = newPit(cfg, config.seed), seconds = 30;

    run(p, seconds);

    expect(Math.abs(p.books.running - upkeep(p, cfg) * seconds)).toBeLessThan(upkeep(p, cfg) * 2 * STEP); // within a step or two
  });
});

describe('a quarter', () => {
  it('closes after its days are up, once, and leaves a report to be read', () => {
    const p = newPit(cfg, config.seed), length = quarterSeconds(cfg);

    const heard = run(p, length + 1);

    expect(length).toBe(cfg.quarter_days * cfg.day_seconds);
    expect(heard.filter(e => e === 'report')).toHaveLength(1);
    expect(p.quarter).toBe(2);
    expect(p.report!.now.quarter).toBe(1);
    expect(p.report!.prev).toBeNull();
    expect(p.report!.now.running).toBeCloseTo(upkeep(p, cfg) * length, -2);
  });

  it('reports only what happened in it, and sets the quarter before beside it', () => {
    const p = newPit(cfg, config.seed);
    starterMine(p, cfg);
    run(p, 200);
    closeQuarter(p);
    const first = p.report!.now;
    run(p, 200);

    closeQuarter(p);

    const second = p.report!.now;
    expect(second.quarter).toBe(2);
    expect(p.report!.prev).toBe(first);
    expect(first.running + second.running).toBeCloseTo(p.books.running, 3);
    expect(first.dug + second.dug).toBe(p.moved.ore + p.moved.coal);
    expect(first.capital).toBe(p.books.capital); // the fleet was bought in the first quarter
    expect(second.capital).toBe(0);
  });
});

describe('reading a quarter', () => {
  const good = results({ sales: 900, bonuses: 100, running: 300, care: 100, blasting: 100, capital: 5000, ore: 8, steel: 1, fe: 8 * 61 });

  it('revenue is sales and bonuses; operating cost leaves out what was spent on machines', () => {
    expect(revenue(good)).toBe(1000);
    expect(opCost(good)).toBe(500);
    expect(opProfit(good)).toBe(500);
    expect(margin(good)).toBe(0.5);
  });

  it('cost per load counts a load of steel as the ore that went into it', () => {
    expect(costPerLoad(good, cfg)).toBeCloseTo(500 / (8 + cfg.steel_ore_loads));
    expect(costPerLoad(results({ running: 50 }), cfg)).toBe(0);
  });

  it('the grade shipped is the iron units over the loads', () => {
    expect(gradeShipped(good)).toBe(61);
    expect(gradeShipped(results({}))).toBe(0);
  });

  it('calls a quarter by its margin', () => {
    const at = (m: number): Results => results({ sales: 1000, running: 1000 * (1 - m) });

    expect(verdict(at(cfg.report_strong_margin + 0.01), cfg)).toBe('A strong quarter');
    expect(verdict(at(cfg.report_sound_margin + 0.01), cfg)).toBe('A sound quarter');
    expect(verdict(at(0.01), cfg)).toBe('Barely paying its way');
    expect(verdict(at(-0.2), cfg)).toBe('Running at a loss');
    expect(verdict(results({ running: 10 }), cfg)).toBe('Nothing sold this quarter');
  });

  it('points at the biggest cost, and at ships that sailed short before anything else', () => {
    expect(advice(results({ running: 10, care: 30, blasting: 5 }))).toContain('service point');
    expect(advice(results({ running: 10, care: 5, blasting: 30 }))).toContain('bigger blasts');
    expect(advice(results({ running: 30, care: 5, blasting: 5 }))).toContain('idle');
    expect(advice(results({ running: 30, missed: 1 }))).toContain('Ships');
  });
});

describe('the second orebody', () => {
  it('is blind: nothing of it shows at the surface, and it starts under waste', () => {
    const g = makeGround(config.seed), b = secondBody(config.seed), mid = cell(b.x, b.y);

    expect(blockKind(g, mid)).toBe('waste');
    for (let d = 0; d < SECOND_TOP; d++) expect(g.ore[mid * DEPTH + d]).not.toBe(ORE);
    expect(g.ore[mid * DEPTH + SECOND_TOP]).toBe(ORE);
    expect(g.ore[mid * DEPTH + DEPTH - 1]).toBe(ORE);
  });

  it('is richer than the first orebody at the same depth', () => {
    const g = makeGround(config.seed), b = secondBody(config.seed);
    const mean = (near: boolean, d: number): number => {
      let sum = 0, n = 0;
      for (let i = 0; i < NC; i++) if (g.ore[i * DEPTH + d] === ORE && (Math.hypot(i % 64 - b.x, ((i / 64) | 0) - b.y) < 6) === near) { sum += g.rich[i * DEPTH + d]; n++; }
      return n ? sum / n : 0;
    };

    for (let d = SECOND_TOP; d < DEPTH; d++) expect(mean(true, d)).toBeGreaterThan(mean(false, d));
  });

  it('is the same for the same seed, and moves with another', () => {
    expect(secondBody(config.seed)).toEqual(secondBody(config.seed));
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(s => JSON.stringify(secondBody(s))).some(v => v !== JSON.stringify(secondBody(config.seed)))).toBe(true);
  });
});
