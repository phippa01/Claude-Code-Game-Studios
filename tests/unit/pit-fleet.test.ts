// Equipment choices: standard and large haul trucks, standard and large shovels.
// Design: design/game-brief.md (equipment choices).

import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import { STEP } from '../../src/game/rules';
import { work } from '../../src/pit/care';
import { buyShovel, buyTruck, loadTime, newPit, sellShovel, sellTruck, shovelCost, shovelUpkeep, showcaseMine, starterMine, stepPit, truckCost, truckLoads, truckUpkeep, upkeep } from '../../src/pit/sim';
import type { Pit, PitCfg } from '../../src/pit/sim';

const cfg = Object.fromEntries(Object.entries(config).filter(([, v]) => typeof v === 'object').map(([k, v]) => [k, (v as { value: number }).value])) as unknown as PitCfg;
/** A config in which a worn-out machine is certain to break down in its next second of work. */
const CERTAIN: PitCfg = { ...cfg, breakdown_rate: 1 };
/** Cash enough that no purchase in these tests is refused. */
const RICH = 20_000_000;
/** Five minutes: long enough for every truck to make several trips. */
const RUN = 300;

/** A mine with nothing bought and plenty of cash. */
const bare = (): Pit => { const p = newPit(cfg, config.seed); p.money = RICH; return p; };
/** The starter mine's marked ground with one shovel and some trucks of the classes asked for. */
function mine(bigShovel: boolean, trucks: number, bigTrucks: boolean): Pit {
  const p = newPit(cfg, config.seed);
  starterMine(p, cfg, 0);
  p.money = RICH; p.shovels[0].big = bigShovel;
  for (let i = 0; i < trucks; i++) buyTruck(p, cfg, bigTrucks);
  return p;
}
function run(p: Pit, seconds: number, each?: () => void): void {
  for (let t = 0; t < seconds; t += STEP) { stepPit(p, cfg, STEP); p.events.length = 0; each?.(); }
}
const moved = (p: Pit): number => p.moved.ore + p.moved.waste + p.moved.coal;

describe('the classes of machine', () => {
  it('a large truck costs more to buy and to run, carries more, and is cheaper for each load it carries', () => {
    expect(truckCost(cfg, true)).toBeGreaterThan(truckCost(cfg, false));
    expect(truckUpkeep(cfg, true)).toBeGreaterThan(truckUpkeep(cfg, false));
    expect(truckLoads(cfg, false)).toBe(1);
    expect(truckLoads(cfg, true)).toBe(cfg.big_truck_loads);
    expect(truckCost(cfg, true) / truckLoads(cfg, true)).toBeLessThan(truckCost(cfg, false));
    expect(truckUpkeep(cfg, true) / truckLoads(cfg, true)).toBeLessThan(truckUpkeep(cfg, false));
  });

  it('a large shovel costs more to buy and to run, and loads faster by its rate', () => {
    expect(shovelCost(cfg, true)).toBeGreaterThan(shovelCost(cfg, false));
    expect(shovelUpkeep(cfg, true)).toBeGreaterThan(shovelUpkeep(cfg, false));
    expect(loadTime(cfg, false)).toBe(cfg.shovel_load_time);
    expect(loadTime(cfg, true)).toBeCloseTo(cfg.shovel_load_time / cfg.big_shovel_rate);
  });
});

describe('buying and selling by class', () => {
  it('buying a large truck takes its price and delivers an empty truck of that class', () => {
    const p = bare();

    const why = buyTruck(p, cfg, true);

    expect(why).toBe('');
    expect(p.money).toBe(RICH - cfg.cost_big_truck);
    expect([p.trucks[0].big, p.trucks[0].n, p.trucks[0].load]).toEqual([true, 0, null]);
  });

  it('buying with no class named delivers standard machines', () => {
    const p = bare();

    buyTruck(p, cfg); buyShovel(p, cfg);

    expect([p.trucks[0].big, p.shovels[0].big]).toEqual([false, false]);
    expect(p.money).toBe(RICH - cfg.cost_haul_truck - cfg.cost_shovel);
  });

  it('refuses a large shovel the mine cannot pay for, and says so', () => {
    const p = bare();
    p.money = cfg.cost_big_shovel - 1;

    const why = buyShovel(p, cfg, true);

    expect(why).toBe('Not enough cash for a large shovel');
    expect(p.shovels).toHaveLength(0);
  });

  it('selling a class sells a truck of that class for part of its price, and refuses when there is none', () => {
    const p = bare();
    buyTruck(p, cfg); buyTruck(p, cfg, true);
    const before = p.money;

    const sold = sellTruck(p, cfg, true), again = sellTruck(p, cfg, true);

    expect(sold).toBe('');
    expect(p.money).toBe(before + cfg.cost_big_truck * cfg.sell_back);
    expect(p.trucks.map(o => o.big)).toEqual([false]);
    expect(again).toBe('No large haul truck to sell');
  });

  it('selling a class of shovel leaves the other class alone', () => {
    const p = bare();
    buyShovel(p, cfg, true); buyShovel(p, cfg);
    const before = p.money;

    sellShovel(p, cfg, true);

    expect(p.shovels.map(o => o.big)).toEqual([false]);
    expect(p.money).toBe(before + cfg.cost_big_shovel * cfg.sell_back);
  });

  it('counts each machine at its own class in the running costs', () => {
    const p = bare(), base = upkeep(p, cfg);

    buyTruck(p, cfg); buyTruck(p, cfg, true); buyShovel(p, cfg, true);

    expect(upkeep(p, cfg)).toBe(base + cfg.upkeep_haul_truck + cfg.upkeep_big_truck + cfg.upkeep_big_shovel);
  });
});

describe('hauling with large machines', () => {
  it('a large truck leaves the shovel with as many loads as its class carries, a standard one with one', () => {
    const large = mine(false, 2, true), standard = mine(false, 2, false);
    let most = 0, one = 0;

    run(large, RUN, () => { for (const o of large.trucks) most = Math.max(most, o.n); });
    run(standard, RUN, () => { for (const o of standard.trucks) one = Math.max(one, o.n); });

    expect(most).toBe(cfg.big_truck_loads);
    expect(one).toBe(1);
  });

  it('never carries two kinds of ground in one tray', () => {
    const p = mine(true, 3, true), seen = new Map<number, string>();
    let mixed = 0;

    run(p, RUN, () => {
      for (const o of p.trucks) {
        if (!o.load) { seen.delete(o.id); continue; }
        if (seen.has(o.id) && seen.get(o.id) !== o.load) mixed++;
        seen.set(o.id, o.load);
      }
    });

    expect(mixed).toBe(0);
    expect(moved(p)).toBeGreaterThan(0);
  });

  it('loses no ore between the shovel and the stockyard, whatever the truck carries', () => {
    const p = mine(true, 4, true);
    p.hold = true; // nothing leaves by train, so every load dug is still on site

    run(p, RUN);

    const onTrucks = p.trucks.reduce((a, o) => a + (o.load === 'ore' ? o.n : 0), 0);
    expect(p.moved.ore).toBeGreaterThan(0);
    expect(onTrucks + p.hopper + p.belt.length + p.stock).toBe(p.moved.ore);
  });

  it('an empty truck is empty: no loads left on board after it tips', () => {
    const p = mine(false, 3, true);

    run(p, RUN);

    expect(p.trucks.filter(o => o.load === null).every(o => o.n === 0)).toBe(true);
    expect(p.trucks.filter(o => o.load !== null).every(o => o.n >= 1 && o.n <= cfg.big_truck_loads)).toBe(true);
  });

  it('a large shovel with large trucks moves more ground than the standard pair, truck for truck', () => {
    const standard = mine(false, 3, false), large = mine(true, 3, true);

    run(standard, RUN); run(large, RUN);

    expect(moved(large)).toBeGreaterThan(moved(standard) * 1.3);
  });

  it('a large shovel is wasted on too few standard trucks: it moves no more than a standard one', () => {
    const standard = mine(false, 2, false), large = mine(true, 2, false);
    let busyStandard = 0, busyLarge = 0; // steps each shovel spent loading

    run(standard, RUN, () => { if (standard.shovels[0].st === 'loading') busyStandard++; });
    run(large, RUN, () => { if (large.shovels[0].st === 'loading') busyLarge++; });

    expect(moved(large)).toBeLessThan(moved(standard) * 1.25);
    expect(busyLarge).toBeLessThan(busyStandard);
  });
});

describe('looking after large machines', () => {
  it('a large truck\'s repair costs more than a standard truck\'s, by the care factor', () => {
    const p = bare();
    buyTruck(p, cfg); buyTruck(p, cfg, true);
    const [small, big] = p.trucks;
    small.wear = 1; big.wear = 1;

    work(p, CERTAIN, small, 'truck', 1);
    const first = p.spent.repair;
    work(p, CERTAIN, big, 'truck', 1);

    expect(first).toBe(cfg.repair_cost_truck);
    expect(p.spent.repair - first).toBe(cfg.repair_cost_truck * cfg.big_care_factor);
  });
});

describe('the showcase mine', () => {
  it('runs one shovel of each class and two large trucks among its fleet', () => {
    const p = newPit(cfg, config.seed), trucks = 8;

    showcaseMine(p, cfg, trucks);

    expect(p.shovels.map(o => o.big)).toEqual([false, true]);
    expect(p.trucks).toHaveLength(trucks);
    expect(p.trucks.filter(o => o.big)).toHaveLength(2);
  });
});
