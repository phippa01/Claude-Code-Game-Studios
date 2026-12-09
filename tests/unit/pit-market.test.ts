// Vitest: ore grade, blending, the cut-off grade and the market, in Node with no browser.
// Every number comes from data/config.json. Design: design/game-brief.md (grade and market).
import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import { digKind, gradeAt, gradeFactor, marketFactor, newPit, priceNow, setCutoff, starterMine, stepPit, yardGrade } from '../../src/pit/sim';
import type { Pit, PitCfg } from '../../src/pit/sim';
import { DEPTH, NC, ORE, makeRich } from '../../src/pit/terrain';

const cfg = Object.fromEntries(Object.entries(config).filter(([, v]) => typeof v === 'object').map(([k, v]) => [k, (v as { value: number }).value])) as unknown as PitCfg;
const STEP = 1 / 60;
const run = (p: Pit, seconds: number): void => { for (let i = 0; i < seconds * 60; i++) { stepPit(p, cfg, STEP); p.events.length = 0; } };
/** The first cell whose next block is iron ore. */
const oreCell = (p: Pit): number => { for (let i = 0; i < NC; i++) if (p.ore[i * DEPTH] === ORE) return i; return -1; };
/** A rich and a poor grade, the same distance either side of the benchmark. */
const GAP = 5, RICH = cfg.grade_benchmark + GAP, POOR = cfg.grade_benchmark - GAP;

describe('ore grade', () => {
  it('is the same for the same seed', () => {
    expect(makeRich(config.seed)).toEqual(makeRich(config.seed));
  });

  it('gives an ore block a grade between the poorest and the richest', () => {
    const p = newPit(cfg, config.seed), i = oreCell(p), fe = gradeAt(p, cfg, i);
    expect(fe).toBeGreaterThanOrEqual(cfg.grade_min);
    expect(fe).toBeLessThanOrEqual(cfg.grade_max);
  });

  it('gives waste rock no grade', () => {
    const p = newPit(cfg, config.seed);
    let waste = -1;
    for (let i = 0; i < NC && waste < 0; i++) if (!p.ore[i * DEPTH] && !p.keep[i]) waste = i;
    expect(gradeAt(p, cfg, waste)).toBe(0);
  });

  it('gets richer with depth on average', () => {
    const rich = makeRich(config.seed);
    const mean = (d: number): number => { let s = 0; for (let i = 0; i < NC; i++) s += rich[i * DEPTH + d]; return s / NC; };
    for (let d = 1; d < DEPTH; d++) expect(mean(d)).toBeGreaterThan(mean(d - 1));
  });
});

describe('what a grade is worth', () => {
  it('pays the quoted price at the benchmark, more above it and less below', () => {
    expect(gradeFactor(cfg, cfg.grade_benchmark)).toBe(1);
    expect(gradeFactor(cfg, RICH)).toBeGreaterThan(1);
    expect(gradeFactor(cfg, POOR)).toBeLessThan(1);
  });

  it('takes off more for each % short than it adds for each % over', () => {
    expect(1 - gradeFactor(cfg, POOR)).toBeGreaterThan(gradeFactor(cfg, RICH) - 1);
  });

  it('makes blending pay: rich and poor ore mixed earn more than the two sold apart', () => {
    const apart = gradeFactor(cfg, RICH) + gradeFactor(cfg, POOR), blended = 2 * gradeFactor(cfg, (RICH + POOR) / 2);
    expect(blended).toBeGreaterThan(apart);
  });
});

describe('the stockyard as a blend', () => {
  it('holds ore at the average grade of what was tipped', () => {
    const p = newPit(cfg, config.seed);
    p.hopper = 2; p.hopperFe = RICH + POOR;
    run(p, 2 / cfg.plant_rate + cfg.conveyor_time + 2);
    expect(p.stock).toBe(2);
    expect(yardGrade(p, cfg)).toBeCloseTo((RICH + POOR) / 2, 5);
  });

  it('pays for a load by the yard grade and the price of the day', () => {
    const p = newPit(cfg, config.seed);
    p.stock = 1; p.stockFe = POOR; p.train.st = 'loading';
    const before = p.money;
    stepPit(p, cfg, 1 / cfg.train_load_rate + STEP);
    const paid = p.money - before, quoted = cfg.truck_payload_t * priceNow(p, cfg, 'ore');
    expect(p.shipped).toBe(1);
    expect(paid).toBeGreaterThan(quoted * gradeFactor(cfg, POOR) * 0.98 - 1000);
    expect(paid).toBeLessThan(quoted * gradeFactor(cfg, POOR) * 1.02);
    expect(paid).toBeLessThan(quoted * 0.95);
  });
});

describe('the cut-off grade', () => {
  it('starts at the poorest grade, so no ore is thrown away until the player says so', () => {
    const p = newPit(cfg, config.seed), i = oreCell(p);
    expect(p.cutoff).toBe(cfg.grade_min);
    expect(digKind(p, cfg, i)).toBe('ore');
  });

  it('hauls ore poorer than the cut-off as waste', () => {
    const p = newPit(cfg, config.seed), i = oreCell(p);
    setCutoff(p, cfg, cfg.grade_max);
    p.rich[i * DEPTH] = 0; // the poorest ore there is
    expect(digKind(p, cfg, i)).toBe('waste');
  });

  it('keeps the cut-off between the poorest and the richest ore', () => {
    const p = newPit(cfg, config.seed);
    setCutoff(p, cfg, 5); expect(p.cutoff).toBe(cfg.grade_min);
    setCutoff(p, cfg, 500); expect(p.cutoff).toBe(cfg.grade_max);
  });

  it('sends no ore to the crusher when everything is below the cut-off', () => {
    const p = newPit(cfg, config.seed);
    for (let k = 0; k < p.rich.length; k++) p.rich[k] = 0;
    setCutoff(p, cfg, cfg.grade_min + 1);
    starterMine(p, cfg);
    run(p, 120);
    expect(p.moved.ore).toBe(0);
    expect(p.moved.waste).toBeGreaterThan(0);
  });
});

describe('the market', () => {
  const PERIODS = 4, EVERY = 5;

  it('starts a new mine at the usual price', () => {
    expect(marketFactor(config.seed, 0, cfg, 'ore')).toBe(1);
    expect(marketFactor(config.seed, 0, cfg, 'steel')).toBe(1);
  });

  it('is the same for the same seed and different for another', () => {
    const t = cfg.market_period * 1.7;
    expect(marketFactor(3, t, cfg, 'ore')).toBe(marketFactor(3, t, cfg, 'ore'));
    expect(marketFactor(3, t, cfg, 'ore')).not.toBe(marketFactor(4, t, cfg, 'ore'));
  });

  it('moves, but never further from the usual price than the swing', () => {
    let lo = Infinity, hi = -Infinity;
    for (let t = 0; t < cfg.market_period * PERIODS; t += EVERY) { const f = marketFactor(config.seed, t, cfg, 'ore'); lo = Math.min(lo, f); hi = Math.max(hi, f); }
    expect(lo).toBeGreaterThanOrEqual(1 - cfg.market_swing - 1e-9);
    expect(hi).toBeLessThanOrEqual(1 + cfg.market_swing + 1e-9);
    expect(hi - lo).toBeGreaterThan(cfg.market_swing * 0.8);
  });

  it('holds ore in the yard while sales are held, and still rails steel', () => {
    const p = newPit(cfg, config.seed);
    p.stock = 3; p.stockFe = 3 * cfg.grade_benchmark; p.steel = 2; p.hold = true; p.train.st = 'loading';
    run(p, 10);
    expect(p.stock).toBe(3);
    expect(p.steelShipped).toBe(2);
    expect(p.shipped).toBe(0);
  });

  it('sells the held ore once sales are opened again', () => {
    const p = newPit(cfg, config.seed);
    p.stock = 3; p.stockFe = 3 * cfg.grade_benchmark; p.hold = true; p.train.st = 'loading';
    run(p, 2);
    p.hold = false;
    run(p, 10);
    expect(p.shipped).toBe(3);
  });
});
