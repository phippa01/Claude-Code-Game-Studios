// Machine care: wear, planned service, breakdowns and fuel. Design: design/game-brief.md
// (breakdowns, fuel and maintenance).

import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import { STEP } from '../../src/game/rules';
import { breakdownChance, carePerMinute, charge, laidUp, laidUpNow, serviceHere, setServiceAt, work } from '../../src/pit/care';
import { buyDrill, buyTruck, newPit, starterMine, stepPit } from '../../src/pit/sim';
import type { Pit, PitCfg, Truck } from '../../src/pit/sim';

const cfg = Object.fromEntries(Object.entries(config).filter(([, v]) => typeof v === 'object').map(([k, v]) => [k, (v as { value: number }).value])) as unknown as PitCfg;
/** A config in which a worn-out machine is certain to break down in its next second of work. */
const CERTAIN: PitCfg = { ...cfg, breakdown_rate: 1 };
/** The longest any wait in these tests should take, in seconds. */
const PATIENCE = 400;
/** A stretch long enough for the fleet to wear and break down: fifteen minutes. */
const SHIFT = 900;

const mine = (trucks = 3): Pit => { const p = newPit(cfg, config.seed); starterMine(p, cfg, trucks); return p; };
/** Trucks parked at the workshop with no shovel to go to. */
function parked(trucks: number): Pit {
  const p = newPit(cfg, config.seed);
  p.money += trucks * cfg.cost_haul_truck;
  for (let i = 0; i < trucks; i++) buyTruck(p, cfg);
  return p;
}
/** Runs the mine for some seconds and returns what it reported. */
function run(p: Pit, seconds: number, c: PitCfg = cfg): string[] {
  const heard: string[] = [];
  for (let t = 0; t < seconds; t += STEP) { stepPit(p, c, STEP); heard.push(...p.events); p.events.length = 0; }
  return heard;
}
/** Runs the mine until something is true, or patience runs out. True when it happened. */
function until(p: Pit, done: () => boolean, seconds = PATIENCE): boolean {
  for (let t = 0; t < seconds && !done(); t += STEP) { stepPit(p, cfg, STEP); p.events.length = 0; }
  return done();
}
const care = (p: Pit): number => p.spent.fuel + p.spent.service + p.spent.repair;

describe('wear', () => {
  it('a new machine has no wear and no chance of breaking down', () => {
    const p = parked(1);

    expect(p.trucks[0].wear).toBe(0);
    expect(breakdownChance(cfg, p.trucks[0].wear)).toBe(0);
  });

  it('the chance of a breakdown rises with the cube of the wear, up to the rate in the config', () => {
    const half = breakdownChance(cfg, 0.5), worn = breakdownChance(cfg, 1);

    expect(worn).toBe(cfg.breakdown_rate);
    expect(worn / half).toBeCloseTo(8);
    expect(breakdownChance(cfg, 3)).toBe(worn);
  });

  it('a truck that stands still neither wears nor burns fuel', () => {
    const p = parked(1);

    run(p, 30);

    expect(p.trucks[0].wear).toBe(0);
    expect(p.trucks[0].fuel).toBe(1);
  });

  it('a truck that hauls wears and burns fuel', () => {
    const p = mine();

    run(p, 60);

    expect(Math.max(...p.trucks.map(o => o.wear))).toBeGreaterThan(0);
    expect(Math.min(...p.trucks.map(o => o.fuel))).toBeLessThan(1);
  });

  it('heavy work wears a machine faster, by the factor it is given', () => {
    const p = parked(2), [light, heavy] = p.trucks;

    work(p, cfg, light, 'truck', 1);
    work(p, cfg, heavy, 'truck', 1, cfg.wear_loaded_factor);

    expect(light.wear).toBeCloseTo(1 / cfg.wear_life_truck);
    expect(heavy.wear / light.wear).toBeCloseTo(cfg.wear_loaded_factor);
  });
});

describe('the workshop', () => {
  it('a truck that is due goes in empty and comes out as new with a full tank, and the service is paid for', () => {
    const p = mine(), tr = p.trucks[0];
    tr.wear = p.serviceAt; tr.fuel = 0.5;

    const serviced = until(p, () => p.services > 0);

    expect(serviced).toBe(true);
    expect(tr.wear).toBe(0);
    expect(tr.fuel).toBe(1);
    expect(tr.load).toBeNull();
    expect(p.spent.service).toBe(cfg.service_cost_truck);
    expect(p.spent.fuel).toBeGreaterThan(0);
  });

  it('a truck that is only low on fuel fills up and keeps its wear', () => {
    const p = mine(), tr = p.trucks[0], wear = 0.1;
    tr.wear = wear; tr.fuel = cfg.fuel_reserve;

    const filled = until(p, () => tr.st === 'atShop') && until(p, () => tr.st !== 'atShop');

    expect(filled).toBe(true);
    expect(tr.fuel).toBe(1);
    expect(tr.wear).toBeGreaterThanOrEqual(wear);
    expect(p.services).toBe(0);
    expect(p.spent.service).toBe(0);
  });

  it('a fill costs the share of the tank that was empty', () => {
    const p = parked(1), tr = p.trucks[0];
    tr.fuel = cfg.fuel_reserve;

    until(p, () => tr.fuel === 1);

    expect(p.spent.fuel).toBeCloseTo((1 - cfg.fuel_reserve) * cfg.fuel_tank_cost);
  });

  it('works on only as many trucks as it has bays: the rest wait for one', () => {
    const extra = 2, p = parked(cfg.workshop_bays + extra);
    for (const tr of p.trucks) tr.fuel = cfg.fuel_reserve;

    until(p, () => p.shopQueue.length === p.trucks.length, 5);
    run(p, 1);

    expect(p.shopQueue).toHaveLength(p.trucks.length);
    expect(p.trucks.filter(o => o.note === 'Waiting for a workshop bay')).toHaveLength(extra);
    expect(until(p, () => p.shopQueue.length === 0)).toBe(true);
    expect(p.trucks.every(o => o.fuel === 1)).toBe(true);
  });

  it('a shovel that is due is serviced where it stands, and comes back as new', () => {
    const p = mine(), sh = p.shovels[0];
    sh.wear = p.serviceAt;

    const started = until(p, () => sh.down > 0);
    const why = sh.why, paid = p.spent.service;
    run(p, cfg.service_time_shovel + 1);

    expect(started).toBe(true);
    expect(why).toBe('service');
    expect(paid).toBe(cfg.service_cost_shovel);
    expect(sh.down).toBe(0);
    expect(sh.wear).toBeLessThan(0.05);
  });

  it('a drill rig is serviced once its wear reaches the service point, not before', () => {
    const p = parked(0);
    p.money += cfg.cost_drill_rig; buyDrill(p, cfg);
    const dr = p.drills[0];
    dr.wear = p.serviceAt - 0.01;

    const early = serviceHere(p, cfg, dr, 'drill');
    dr.wear = p.serviceAt;
    const due = serviceHere(p, cfg, dr, 'drill');

    expect(early).toBe(false);
    expect(due).toBe(true);
    expect(dr.down).toBe(cfg.service_time_drill);
    expect(p.spent.service).toBe(cfg.service_cost_drill);
  });

  it('keeps the service point inside its limits and on its steps', () => {
    const p = parked(0);

    setServiceAt(p, cfg, 0); const low = p.serviceAt;
    setServiceAt(p, cfg, 5); const high = p.serviceAt;
    setServiceAt(p, cfg, cfg.service_at_min + cfg.service_at_step * 1.4); const between = p.serviceAt;

    expect(low).toBe(cfg.service_at_min);
    expect(high).toBe(cfg.service_at_max);
    expect(between).toBeCloseTo(cfg.service_at_min + cfg.service_at_step);
  });
});

describe('a breakdown', () => {
  /** A worn-out truck made to break down, and what the mine had before it did. */
  function broken(): { p: Pit; tr: Truck; money: number } {
    const p = parked(1), tr = p.trucks[0], money = p.money;
    tr.wear = 1;
    work(p, CERTAIN, tr, 'truck', 1);
    return { p, tr, money };
  }

  it('stops the machine for the repair time, is paid for on the spot and is reported', () => {
    const { p, tr, money } = broken();

    expect(tr.down).toBe(cfg.repair_time_truck);
    expect(tr.why).toBe('repair');
    expect(p.money).toBe(money - cfg.repair_cost_truck);
    expect(p.spent.repair).toBe(cfg.repair_cost_truck);
    expect(p.breakdowns).toBe(1);
    expect(p.events).toContain('breakdown');
    expect(laidUpNow(p)).toEqual([tr]);
  });

  it('ends with the machine patched up, not as new', () => {
    const { tr } = broken();

    const still = laidUp(cfg, tr, cfg.repair_time_truck);

    expect(still).toBe(true); // the step it comes back on is still lost
    expect(tr.down).toBe(0);
    expect(tr.why).toBe('');
    expect(tr.wear).toBe(cfg.repair_wear);
  });

  it('costs more and takes longer than the service that would have prevented it', () => {
    for (const kind of ['truck', 'shovel', 'drill'] as const) {
      expect(cfg[`repair_cost_${kind}`]).toBeGreaterThan(cfg[`service_cost_${kind}`]);
      expect(cfg[`repair_time_${kind}`]).toBeGreaterThan(cfg[`service_time_${kind}`]);
    }
  });

  it('holds a truck where it is on the road until the repair is done', () => {
    const p = mine();
    until(p, () => p.trucks[0].path.length > 0 && p.trucks[0].s > 0);
    const tr = p.trucks[0], wait = 10;
    tr.down = wait; tr.why = 'repair';
    const at = { x: tr.x, y: tr.y, s: tr.s };

    run(p, wait / 2);
    const held = { x: tr.x, y: tr.y, s: tr.s };
    run(p, wait);

    expect(held).toEqual(at);
    expect(tr.down).toBe(0);
    expect({ x: tr.x, y: tr.y, s: tr.s }).not.toEqual(at);
  });

  it('falls on the same machines at the same times for the same seed', () => {
    const a = mine(), b = mine();
    setServiceAt(a, cfg, cfg.service_at_max); setServiceAt(b, cfg, cfg.service_at_max);

    run(a, SHIFT); run(b, SHIFT);

    expect(a.breakdowns).toBeGreaterThan(0);
    expect(b.breakdowns).toBe(a.breakdowns);
    expect(b.money).toBe(a.money);
  });

  it('makes running machines to failure dearer than servicing them in time', () => {
    const early = mine(), late = mine();
    setServiceAt(early, cfg, 0.4); setServiceAt(late, cfg, cfg.service_at_max);

    run(early, SHIFT); run(late, SHIFT);

    expect(late.breakdowns).toBeGreaterThan(early.breakdowns);
    expect(care(late)).toBeGreaterThan(care(early));
  });
});

describe('fuel', () => {
  it('a truck that runs dry waits for the fuel truck, pays the call-out, and gets part of a tank', () => {
    const p = mine();
    until(p, () => p.trucks[0].path.length > 0);
    const tr = p.trucks[0];
    tr.fuel = 0;

    run(p, STEP);
    const down = tr.down, why = tr.why, paid = p.spent.fuel;
    run(p, cfg.fuel_callout_time);

    expect(down).toBeCloseTo(cfg.fuel_callout_time);
    expect(why).toBe('fuel');
    expect(paid).toBe(cfg.fuel_callout_cost);
    expect(tr.down).toBe(0);
    expect(tr.fuel).toBeGreaterThan(0);
    expect(tr.fuel).toBeLessThanOrEqual(cfg.fuel_callout_fill);
  });

  it('a call-out costs more than a whole tank at the workshop', () => {
    expect(cfg.fuel_callout_cost).toBeGreaterThan(cfg.fuel_tank_cost);
  });

  it('a hauling fleet left to itself never runs dry in a shift', () => {
    const p = mine(), heard: string[] = [];

    for (let t = 0; t < SHIFT; t += STEP) { stepPit(p, cfg, STEP); for (const o of p.trucks) if (o.why === 'fuel') heard.push('dry'); p.events.length = 0; }

    expect(heard).toHaveLength(0);
    expect(p.spent.fuel).toBeGreaterThan(0);
  });
});

describe('what care costs', () => {
  it('shows in the running costs for a minute, then drops out', () => {
    const p = parked(0), bill = 6000;
    run(p, 100);

    charge(p, bill, 'service');
    const now = carePerMinute(p);
    run(p, 61);

    expect(now).toBe(bill);
    expect(carePerMinute(p)).toBe(0);
  });

  it('is taken from the cash and counted under what it was for', () => {
    const p = parked(0), money = p.money, bill = 2500;

    charge(p, bill, 'fuel');

    expect(p.money).toBe(money - bill);
    expect(p.spent).toEqual({ fuel: bill, service: 0, repair: 0 });
  });
});
