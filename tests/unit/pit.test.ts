// Vitest: the open pit's ground rules and its simulation, in Node with no browser.
// Every number comes from data/config.json. Design: design/game-brief.md (3D pit).
import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import { buyShovel, buyTruck, markDig, markDump, newPit, starterMine, stepPit, stripRatio, upkeep } from '../../src/pit/sim';
import type { Pit, PitCfg } from '../../src/pit/sim';
import {
  DEPTH, DX4, DY4, NC, NX, PLANT, blockKind, cell, driveField, inGrid, makeGround, makeOre, moveTime, oreBelow, pathFrom,
  whyNotDump, whyNotMine,
} from '../../src/pit/terrain';

const cfg = Object.fromEntries(Object.entries(config).filter(([, v]) => typeof v === 'object').map(([k, v]) => [k, (v as { value: number }).value])) as unknown as PitCfg;
const STEP = 1 / 60;
const run = (p: Pit, seconds: number): void => { for (let i = 0; i < seconds * 60; i++) { stepPit(p, cfg, STEP); p.events.length = 0; } };
/** A cell well inside the map, away from the plant. */
const FIELD = cell(10, 10);

describe('the orebody', () => {
  it('is the same for the same seed', () => {
    expect(makeOre(config.seed)).toEqual(makeOre(config.seed));
  });

  it('outcrops at the surface in a few cells and widens with depth', () => {
    const ore = makeOre(config.seed);
    const at = (d: number): number => { let n = 0; for (let i = 0; i < NC; i++) n += ore[i * DEPTH + d]; return n; };
    expect(at(0)).toBeGreaterThan(0);
    for (let d = 1; d < DEPTH; d++) expect(at(d)).toBeGreaterThan(at(d - 1));
  });

  it('reads the next block and the waste above the ore from the surface down', () => {
    const g = makeGround(config.seed);
    let outcrop = -1, buried = -1;
    for (let i = 0; i < NC; i++) { if (outcrop < 0 && g.ore[i * DEPTH]) outcrop = i; if (buried < 0 && !g.ore[i * DEPTH] && g.ore[i * DEPTH + 1]) buried = i; }
    expect(blockKind(g, outcrop)).toBe('ore');
    expect(oreBelow(g, outcrop)).toBe(0);
    expect(blockKind(g, buried)).toBe('waste');
    expect(oreBelow(g, buried)).toBe(1);
  });
});

describe('the wall rule', () => {
  it('lets flat ground be dug one bench, then not again until the ground beside it is down too', () => {
    const g = makeGround(config.seed);
    expect(whyNotMine(g, FIELD)).toBe('');
    g.h[FIELD]--;
    expect(whyNotMine(g, FIELD)).toContain('steep');
    for (let d = 0; d < 4; d++) g.h[cell(10 + DX4[d], 10 + DY4[d])]--;
    expect(whyNotMine(g, FIELD)).toBe('');
  });

  it('keeps the plant, the map edge and the bottom of the pit', () => {
    const g = makeGround(config.seed);
    expect(whyNotMine(g, cell(PLANT.tip.x, PLANT.tip.y))).not.toBe('');
    expect(whyNotMine(g, cell(0, 5))).not.toBe('');
    g.h[FIELD] = -DEPTH;
    expect(whyNotMine(g, FIELD)).toContain('bottom');
  });

  it('lifts a dump one bench at a time too, up to its full height', () => {
    const g = makeGround(config.seed);
    expect(whyNotDump(g, FIELD, cfg.dump_max_height)).toBe('');
    g.h[FIELD]++;
    expect(whyNotDump(g, FIELD, cfg.dump_max_height)).toContain('steep');
    g.h.fill(cfg.dump_max_height);
    expect(whyNotDump(g, FIELD, cfg.dump_max_height)).toContain('full height');
  });
});

describe('hauling', () => {
  it('takes longer loaded, and longer still uphill', () => {
    const g = makeGround(config.seed), a = FIELD, b = FIELD + 1;
    const flat = moveTime(g, a, b, false, cfg);
    expect(flat).toBeCloseTo(1 / cfg.haul_speed, 9);
    expect(moveTime(g, a, b, true, cfg)).toBeCloseTo(flat * cfg.haul_loaded_factor, 9);
    g.h[b] = 1;
    expect(moveTime(g, a, b, true, cfg)).toBeCloseTo(flat * cfg.haul_loaded_factor * cfg.haul_uphill_factor, 9);
    expect(moveTime(g, b, a, false, cfg)).toBeCloseTo(flat * cfg.haul_downhill_factor, 9);
  });

  it('drives straight over flat ground, round buildings, and never up a two-bench wall', () => {
    const g = makeGround(config.seed);
    const f = driveField(g, cell(5, 5), false, cfg);
    expect(pathFrom(f, cell(9, 5))!.length).toBe(4);
    expect(pathFrom(f, cell(5, 5))).toEqual([]);
    expect(pathFrom(f, cell(PLANT.crusher.x, PLANT.crusher.y))).toBeNull();
    g.h[FIELD] = -2; // a hole with sheer walls
    expect(pathFrom(driveField(g, cell(5, 5), false, cfg), FIELD)).toBeNull();
  });
});

describe('marking ground', () => {
  it('refuses the plant, and will not mix pit and dump on one cell', () => {
    const p = newPit(cfg, config.seed);
    expect(markDig(p, cell(PLANT.tip.x, PLANT.tip.y), true)).not.toBe('');
    expect(markDig(p, FIELD, true)).toBe('');
    expect(markDump(p, FIELD, true)).not.toBe('');
    expect(markDump(p, FIELD + 5, true)).toBe('');
    expect(markDig(p, FIELD + 5, true)).not.toBe('');
  });
});

describe('the mine running', () => {
  it('charges for the plant and every machine, working or not', () => {
    const p = newPit(cfg, config.seed);
    expect(upkeep(p, cfg)).toBe(cfg.upkeep_plant);
    buyShovel(p, cfg); buyTruck(p, cfg); buyTruck(p, cfg);
    expect(upkeep(p, cfg)).toBe(cfg.upkeep_plant + cfg.upkeep_shovel + 2 * cfg.upkeep_haul_truck);
    expect(p.money).toBe(cfg.pit_start_money - cfg.cost_shovel - 2 * cfg.cost_haul_truck);
  });

  it('digs, hauls, crushes and ships ore by train from a starter mine', () => {
    const p = newPit(cfg, config.seed);
    starterMine(p, cfg);
    run(p, 240);
    expect(p.moved.ore).toBeGreaterThan(0);
    expect(p.moved.waste).toBeGreaterThan(0);
    expect(p.shipped).toBeGreaterThan(0);
    expect(stripRatio(p)).toBeGreaterThan(0);
    expect(Math.min(...p.h)).toBeLessThan(0);
    expect(Math.max(...p.h)).toBeGreaterThan(0); // the waste dump has risen
  });

  it('never leaves a wall or a dump face more than one bench high', () => {
    const p = newPit(cfg, config.seed);
    starterMine(p, cfg, 5);
    run(p, 400);
    for (let i = 0; i < NC; i++) {
      const x = i % NX, y = (i / NX) | 0;
      for (let d = 0; d < 2; d++) if (inGrid(x + DX4[d], y + DY4[d])) expect(Math.abs(p.h[i] - p.h[cell(x + DX4[d], y + DY4[d])])).toBeLessThanOrEqual(1);
    }
  });

  it('loses no ore between the pit and the train', () => {
    const p = newPit(cfg, config.seed);
    starterMine(p, cfg, 4);
    run(p, 300);
    const onTrucks = p.trucks.filter(t => t.load === 'ore').length;
    expect(p.moved.ore).toBe(onTrucks + p.hopper + p.stock + p.shipped);
  });

  it('fills the first contract within ten minutes with one shovel and three trucks', () => {
    const p = newPit(cfg, config.seed);
    starterMine(p, cfg);
    run(p, 600);
    expect(p.order).toBeGreaterThanOrEqual(1);
  });

  it('plays out the same from the same seed', () => {
    const play = (): unknown => {
      const p = newPit(cfg, config.seed);
      starterMine(p, cfg);
      run(p, 120);
      return { money: p.money, moved: p.moved, shipped: p.shipped, h: Array.from(p.h), trucks: p.trucks.map(t => [t.x, t.y, t.s, t.st, t.load]) };
    };
    expect(play()).toEqual(play());
  });
});
