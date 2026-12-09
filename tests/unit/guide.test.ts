// Vitest: the guide's jobs and steps, from facts about the mine. No browser.
// Design: design/game-brief.md (Features: the step-by-step guide).
import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import { GUIDE_JOBS, guideFor } from '../../src/game/guide';
import type { GuideFacts } from '../../src/game/guide';

/** A mine with nothing built, on the first order. */
function fresh(over: Partial<GuideFacts> = {}): GuideFacts {
  return {
    order: 0, won: false, need: config.order1_count.value,
    handDug: false, oreDrill: false, beltSold: false,
    hasCrusher: false, crusherBelted: false, hasBay: false, bayFed: false, roadLinked: false, trucks: 0,
    coalDrill: false, mills: 0, steelSold: false, hasSplitter: false,
    priceOre: config.price_ore.value, priceCrushed: config.price_crushed.value, priceSteel: config.price_steel.value,
    crusherCostMin: config.upkeep_crusher.value * 60, truckCostMin: config.upkeep_truck.value * 60,
    millIron: config.mill_iron.value, millCoal: config.mill_coal.value,
    ...over,
  };
}

describe('the guide', () => {
  it('starts on job 1 at its first step, pointing at the ore', () => {
    const g = guideFor(fresh());
    expect(g.job).toBe(1);
    expect(g.jobs).toBe(GUIDE_JOBS);
    expect(g.current).toBe(0);
    expect(g.marks).toEqual(['ore']);
    expect(g.tool).toBeNull();
  });

  it('ticks steps off as the mine gains them, and glows the next tool', () => {
    expect(guideFor(fresh({ handDug: true })).current).toBe(1);
    expect(guideFor(fresh({ handDug: true })).tool).toBe('drill');
    const belt = guideFor(fresh({ handDug: true, oreDrill: true }));
    expect(belt.current).toBe(2);
    expect(belt.tool).toBe('belt');
    expect(belt.marks).toEqual(['drillOut', 'dock']);
  });

  it('skips the hand digging for a player who goes straight to an excavator', () => {
    expect(guideFor(fresh({ oreDrill: true })).steps[0].done).toBe(true);
  });

  it('un-ticks a step when the player sells what it was for', () => {
    expect(guideFor(fresh({ handDug: true, oreDrill: false, beltSold: true })).current).toBe(1);
  });

  it('says what is left once every step is ticked: fill the order', () => {
    const g = guideFor(fresh({ handDug: true, oreDrill: true, beltSold: true }));
    expect(g.current).toBe(-1);
    expect(g.marks).toEqual([]);
    expect(g.then).toContain(String(config.order1_count.value));
  });

  it('moves through crushing, hauling, steel and the last contract with the orders', () => {
    const order2 = { order: 1, need: config.order2_count.value };
    expect(guideFor(fresh(order2)).job).toBe(2);
    expect(guideFor(fresh({ ...order2, hasCrusher: true })).job).toBe(2);
    expect(guideFor(fresh({ ...order2, hasCrusher: true, crusherBelted: true })).job).toBe(3);
    expect(guideFor(fresh({ order: 2 })).job).toBe(4);
    expect(guideFor(fresh({ order: 3 })).job).toBe(5);
    expect(guideFor(fresh({ order: 3, won: true })).steps).toEqual([]);
  });

  it('keeps every job to four steps or fewer and two lines of why', () => {
    const mines = [fresh(), fresh({ order: 1 }), fresh({ order: 1, hasCrusher: true, crusherBelted: true }), fresh({ order: 2 }), fresh({ order: 3 }), fresh({ order: 3, won: true })];
    for (const m of mines) {
      const g = guideFor(m);
      expect(g.steps.length).toBeLessThanOrEqual(4);
      expect(g.why.length).toBeLessThanOrEqual(2);
      expect(g.why.length).toBeGreaterThan(0);
    }
  });

  it('quotes prices and costs from the config, not from the text', () => {
    const crush = guideFor(fresh({ order: 1 })).why.join(' ');
    expect(crush).toContain(`$${config.price_crushed.value}`);
    expect(crush).toContain(`$${config.price_ore.value}`);
    const steel = guideFor(fresh({ order: 2 })).why.join(' ');
    expect(steel).toContain(`$${config.price_steel.value}`);
    expect(steel).toContain(`${config.mill_iron.value} crushed ore`);
  });

  it('needs an excavator feeding the bay, a linked road and a truck before the haul is done', () => {
    const haul = fresh({ order: 1, hasCrusher: true, crusherBelted: true });
    expect(guideFor(haul).marks).toEqual(['pit']);
    expect(guideFor({ ...haul, hasBay: true }).current).toBe(1);
    expect(guideFor({ ...haul, hasBay: true, bayFed: true }).current).toBe(2);
    expect(guideFor({ ...haul, hasBay: true, bayFed: true, roadLinked: true }).current).toBe(3);
    expect(guideFor({ ...haul, hasBay: true, bayFed: true, roadLinked: true, trucks: 1 }).current).toBe(-1);
  });
});
