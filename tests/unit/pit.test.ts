// Vitest: the open pit's ground rules and its simulation, in Node with no browser.
// Every number comes from data/config.json. Design: design/game-brief.md (3D pit).
import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import {
  CONTRACTS, areaCells, areaName, buildMill, buyShovel, buyTruck, crusherRate, hopperSize, loadRate, loadValue, markDig, markDump, newPit, showcaseMine, starterMine, stepPit, stripRatio,
  sendTo, trainSize, upgrade, upgradeCost, upkeep, whyNotDig, yardSize,
} from '../../src/pit/sim';
import type { Pit, PitCfg } from '../../src/pit/sim';
import {
  COAL, DEPTH, DX4, DY4, NC, NX, ORE, PLANT, blockKind, cell, driveField, inGrid, makeGround, makeOre, moveTime, oreBelow, pathFrom,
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
    const at = (d: number): number => { let n = 0; for (let i = 0; i < NC; i++) if (ore[i * DEPTH + d] === ORE) n++; return n; };
    expect(at(0)).toBeGreaterThan(0);
    for (let d = 1; d < DEPTH; d++) expect(at(d)).toBeGreaterThan(at(d - 1));
  });

  it('reads the next block and the waste above the ore from the surface down', () => {
    const g = makeGround(config.seed);
    let outcrop = -1, buried = -1;
    for (let i = 0; i < NC; i++) { if (outcrop < 0 && g.ore[i * DEPTH] === ORE) outcrop = i; if (buried < 0 && !g.ore[i * DEPTH] && g.ore[i * DEPTH + 1] === ORE) buried = i; }
    expect(blockKind(g, outcrop)).toBe('ore');
    expect(oreBelow(g, outcrop)).toBe(0);
    expect(blockKind(g, buried)).toBe('waste');
    expect(oreBelow(g, buried)).toBe(1);
  });

  it('has a coal seam too: a small outcrop, then a wide sheet two benches thick and nothing deeper', () => {
    const ore = makeOre(config.seed);
    const at = (d: number): number => { let n = 0; for (let i = 0; i < NC; i++) if (ore[i * DEPTH + d] === COAL) n++; return n; };
    expect(at(0)).toBeGreaterThan(0);
    expect(at(1)).toBeGreaterThan(at(0) * 5);
    expect(at(2)).toBeGreaterThan(at(0) * 5);
    expect(at(3)).toBe(0);
    const g = makeGround(config.seed);
    let seam = -1;
    for (let i = 0; i < NC; i++) if (seam < 0 && !g.ore[i * DEPTH] && g.ore[i * DEPTH + 1] === COAL) seam = i;
    expect(blockKind(g, seam)).toBe('waste');
    expect(oreBelow(g, seam, COAL)).toBe(1);
    expect(oreBelow(g, seam)).toBe(-1);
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
    expect(p.moved.ore).toBe(onTrucks + p.hopper + p.belt.length + p.stock + p.shipped);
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

describe('the conveyor', () => {
  it('carries each crushed load for its travel time before it reaches the stockyard', () => {
    const p = newPit(cfg, config.seed);
    p.hopper = 1;
    run(p, 1 / crusherRate(p, cfg) + 0.1);
    expect([p.hopper, p.belt.length, p.stock]).toEqual([0, 1, 0]);
    run(p, cfg.conveyor_time);
    expect([p.belt.length, p.stock]).toEqual([0, 1]);
  });

  it('stops the crusher when the stockyard and the loads on their way would overfill it', () => {
    const p = newPit(cfg, config.seed);
    p.stock = yardSize(p, cfg) - 1; p.hopper = 3;
    p.train.t = -1e9; // no train comes
    run(p, 60);
    expect(p.stock).toBe(yardSize(p, cfg));
    expect(p.hopper).toBe(2);
  });
});

describe('upgrades', () => {
  it('cost more at each level and stop at the top one', () => {
    const p = newPit(cfg, config.seed);
    p.money = 1e9;
    expect(upgradeCost(p, cfg, 'crusher')).toBe(cfg.cost_crusher_upgrade);
    expect(upgrade(p, cfg, 'crusher')).toBe('');
    expect(upgradeCost(p, cfg, 'crusher')).toBe(cfg.cost_crusher_upgrade * cfg.upgrade_cost_growth);
    for (let l = 2; l < cfg.upgrade_max_level; l++) upgrade(p, cfg, 'crusher');
    expect(upgradeCost(p, cfg, 'crusher')).toBe(Infinity);
    expect(upgrade(p, cfg, 'crusher')).not.toBe('');
  });

  it('are refused without the cash, and take it when bought', () => {
    const p = newPit(cfg, config.seed);
    p.money = cfg.cost_yard_upgrade - 1;
    expect(upgrade(p, cfg, 'yard')).toContain('cash');
    p.money = cfg.cost_yard_upgrade;
    expect(upgrade(p, cfg, 'yard')).toBe('');
    expect(p.money).toBe(0);
  });

  it('make each stage bigger by the gain: crusher rate and hopper, stockyard, train and loading rate', () => {
    const p = newPit(cfg, config.seed);
    p.money = 1e9;
    const before = { rate: crusherRate(p, cfg), hopper: hopperSize(p, cfg), yard: yardSize(p, cfg), train: trainSize(p, cfg), load: loadRate(p, cfg) };
    for (const s of ['crusher', 'yard', 'loadout'] as const) upgrade(p, cfg, s);
    expect(crusherRate(p, cfg)).toBeCloseTo(before.rate * cfg.upgrade_gain, 9);
    expect(hopperSize(p, cfg)).toBe(Math.round(before.hopper * cfg.upgrade_gain));
    expect(yardSize(p, cfg)).toBe(Math.round(before.yard * cfg.upgrade_gain));
    expect(trainSize(p, cfg)).toBe(Math.round(before.train * cfg.upgrade_gain));
    expect(loadRate(p, cfg)).toBeCloseTo(before.load * cfg.upgrade_gain, 9);
  });
});

describe('coal and the steel mill', () => {
  /** A cell of the coal outcrop. */
  const coalCell = (p: Pit): number => { for (let i = 0; i < NC; i++) if (blockKind(p, i) === 'coal') return i; return -1; };

  it('leaves coal in the ground until there is a mill to take it', () => {
    const p = newPit(cfg, config.seed), i = coalCell(p);
    expect(whyNotDig(p, i)).toContain('steel mill');
    p.money = cfg.cost_steel_mill;
    expect(buildMill(p, cfg)).toBe('');
    expect(whyNotDig(p, i)).toBe('');
    expect(buildMill(p, cfg)).not.toBe('');
  });

  it('calls for coal from a bunker half empty until it would be full, so shovels do not bury the mill in it', () => {
    const p = newPit(cfg, config.seed), i = coalCell(p);
    p.money = cfg.cost_steel_mill; buildMill(p, cfg);
    p.coal = cfg.coal_bunker;
    run(p, 0.1);
    expect(whyNotDig(p, i)).toContain('bunker full');
    p.coal = Math.floor(cfg.coal_bunker / 2) + 1;
    run(p, 0.1);
    expect(whyNotDig(p, i)).toContain('bunker full'); // not yet: the call waits for half empty
    p.coal = Math.floor(cfg.coal_bunker / 2);
    run(p, 0.1);
    expect(whyNotDig(p, i)).toBe('');
  });

  it('charges for the mill to build and to run', () => {
    const p = newPit(cfg, config.seed);
    expect(buildMill(p, cfg)).toContain('cash');
    p.money = cfg.cost_steel_mill + 5;
    buildMill(p, cfg);
    expect(p.money).toBe(5);
    expect(upkeep(p, cfg)).toBe(cfg.upkeep_plant + cfg.upkeep_steel_mill);
  });

  it('turns ore and coal into steel at the recipe, and stops when either runs out', () => {
    const p = newPit(cfg, config.seed);
    p.money = cfg.cost_steel_mill; buildMill(p, cfg);
    p.train.t = -1e9; // no train comes
    p.stock = cfg.steel_ore_loads * 3; p.coal = cfg.steel_coal_loads * 2;
    run(p, 3 / cfg.steel_rate + 5);
    expect(p.steel).toBe(2);
    expect(p.stock + p.millOre).toBe(cfg.steel_ore_loads);
    expect(p.coal).toBe(0);
    expect(p.millOn).toBe(false);
  });

  it('puts steel on the train first, at the steel price', () => {
    const p = newPit(cfg, config.seed);
    p.steel = 2; p.stock = 3; p.train.t = cfg.train_interval;
    const cash = p.money;
    run(p, cfg.train_travel + 5 / loadRate(p, cfg) + 2);
    expect([p.steelShipped, p.shipped]).toEqual([2, 3]);
    const costs = p.money - cash - 2 * loadValue(cfg, 'steel') - 3 * loadValue(cfg, 'ore') - cfg.contract1_reward * 0;
    expect(costs).toBeLessThan(0); // only running costs came off
    expect(costs).toBeGreaterThan(-cfg.upkeep_plant * 60);
  });

  it('counts steel on an ore contract as the ore that went into it, so the mill cannot stall the contract', () => {
    const p = newPit(cfg, config.seed);
    p.steel = 2; p.stock = 3; p.train.t = cfg.train_interval;

    run(p, cfg.train_travel + 5 / loadRate(p, cfg) + 2);

    expect(p.prog).toBe(3 + 2 * cfg.steel_ore_loads);
  });

  it('counts only steel on the steel contract', () => {
    const p = newPit(cfg, config.seed);
    p.order = CONTRACTS.length - 1;
    p.steel = 2; p.stock = 3; p.train.t = cfg.train_interval;

    run(p, cfg.train_travel + 5 / loadRate(p, cfg) + 2);

    expect(p.prog).toBe(2);
  });

  it('mines coal and ships steel from a mine with a mill and both pits marked', () => {
    const p = newPit(cfg, config.seed);
    showcaseMine(p, cfg);
    run(p, 600);
    expect(p.moved.coal).toBeGreaterThan(0);
    expect(p.made).toBeGreaterThan(0);
    expect(p.steelShipped).toBeGreaterThan(0);
    const onTrucks = (k: string): number => p.trucks.filter(t => t.load === k).length;
    expect(p.moved.coal).toBe(onTrucks('coal') + p.coal + p.made * cfg.steel_coal_loads);
    expect(p.moved.ore).toBe(onTrucks('ore') + p.hopper + p.belt.length + p.stock + p.millOre + p.shipped + p.made * cfg.steel_ore_loads);
  });
});

describe('sending machines to a mining area', () => {
  /** A second area to dig, well clear of the starter pit, its dump and the plant: waste only. */
  const CUT = { x0: 33, y0: 37, x1: 38, y1: 41 }, IN_CUT = cell(35, 39);
  /** A starter mine with that second area marked. */
  function twoAreas(trucks: number): Pit {
    const p = newPit(cfg, config.seed);
    p.money += cfg.cost_shovel + trucks * cfg.cost_haul_truck;
    starterMine(p, cfg, trucks);
    for (let y = CUT.y0; y <= CUT.y1; y++) for (let x = CUT.x0; x <= CUT.x1; x++) markDig(p, cell(x, y), true);
    return p;
  }
  const inCut = (p: Pit, i: number): boolean => i >= 0 && areaCells(p, IN_CUT).includes(i);

  it('names an area by what lies in it', () => {
    const p = twoAreas(1);
    let ore = -1, coal = -1;
    for (let i = 0; i < NC; i++) { if (ore < 0 && blockKind(p, i) === 'ore') ore = i; if (coal < 0 && blockKind(p, i) === 'coal') coal = i; }
    markDig(p, coal, true);

    expect(areaName(p, areaCells(p, ore))).toBe('iron ore pit');
    expect(areaName(p, areaCells(p, coal))).toBe('coal pit');
    expect(areaName(p, areaCells(p, IN_CUT))).toBe('waste cut');
    expect(areaCells(p, FIELD)).toEqual([]); // not marked: no area
  });

  it('moves a shovel from the pit it chose to the area it is sent to, and keeps it there', () => {
    const p = twoAreas(3), sh = p.shovels[0];
    run(p, 30);
    const chose = sh.tgt;

    const why = sendTo(p, sh.id, IN_CUT);
    run(p, 60);
    const after = sh.tgt;
    run(p, 90);

    expect(why).toBe('');
    expect(inCut(p, chose)).toBe(false); // left alone it went for the ore
    expect(inCut(p, after)).toBe(true);
    expect(inCut(p, sh.tgt)).toBe(true);
    expect(p.h[IN_CUT] < 0 || p.left[IN_CUT] > 0 || areaCells(p, IN_CUT).some(i => p.h[i] < 0)).toBe(true); // and it dug there
  });

  it('has a truck sent to an area loaded only by the shovel working there', () => {
    const p = twoAreas(4);
    buyShovel(p, cfg);
    run(p, 60); // one shovel in each area by now
    const tr = p.trucks[0], seen: boolean[] = [];

    sendTo(p, tr.id, IN_CUT);
    for (let n = 0; n < 240 * 60; n++) {
      stepPit(p, cfg, STEP); p.events.length = 0;
      if (tr.st === 'toShovel' || tr.st === 'atShovel') seen.push(inCut(p, p.shovels.find(o => o.id === tr.tgt)!.tgt));
    }

    expect(p.shovels.some(o => inCut(p, o.tgt))).toBe(true);
    expect(seen.length).toBeGreaterThan(60);
    expect(seen.every(Boolean)).toBe(true);
  });

  it('lets a sent machine work elsewhere when its area is cleared, and drops the mark', () => {
    const p = twoAreas(3), sh = p.shovels[0], tr = p.trucks[0];
    sendTo(p, sh.id, IN_CUT); sendTo(p, tr.id, IN_CUT);
    run(p, 40);

    for (let y = CUT.y0; y <= CUT.y1; y++) for (let x = CUT.x0; x <= CUT.x1; x++) markDig(p, cell(x, y), false);
    const ore = p.moved.ore;
    run(p, 120);

    expect([sh.home, tr.home]).toEqual([-1, -1]);
    expect(sh.tgt).toBeGreaterThanOrEqual(0);
    expect(p.moved.ore + p.moved.waste).toBeGreaterThan(ore);
  });

  it('hands a machine back to automatic with -1, and refuses unmarked ground or a machine that is gone', () => {
    const p = twoAreas(2), sh = p.shovels[0];
    sendTo(p, sh.id, IN_CUT);

    const back = sendTo(p, sh.id, -1), unmarked = sendTo(p, sh.id, FIELD), gone = sendTo(p, 9999, IN_CUT);

    expect(back).toBe('');
    expect(sh.home).toBe(-1);
    expect(unmarked).toBe('Send it to ground marked to dig');
    expect(gone).toBe('That machine has been sold');
  });
});
