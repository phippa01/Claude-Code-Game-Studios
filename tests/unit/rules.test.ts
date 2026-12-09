// Vitest: the rules in src/game/, run in Node with no browser. Every gameplay number is read
// from data/config.json, so retuning the game does not break these tests.
// Design: design/game-brief.md (core loop: dig, move, process, sell, pay running costs).
import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import { rng, setSeed } from '../../src/game/random';
import {
  STEP, TOOLS, advanceBelt, chargeUpkeep, drillProgress, fmtMoney, fmtTime, footprint,
  incomePerMinute, millNeeds, outTile, pickTip, tipWait, unlockOrder, upkeepPerSecond,
} from '../../src/game/rules';
import type { TipOption } from '../../src/game/rules';

const value = (key: string): number => (config as unknown as Record<string, { value: number }>)[key].value;
const upkeepOf = (type: string): number => (('upkeep_' + type) in config ? value('upkeep_' + type) : 0);
const STEPS_PER_SECOND = Math.round(1 / STEP);

describe('rng', () => {
  it('repeats the same numbers for the same seed', () => {
    setSeed(config.seed);
    const first = [rng(), rng(), rng()];
    setSeed(config.seed);
    expect([rng(), rng(), rng()]).toEqual(first);
    expect(first.every(n => n >= 0 && n < 1)).toBe(true);
  });
});

describe('drillProgress', () => {
  it('digs its rate for every ore tile under it, per second', () => {
    const rate = value('drill_rate_per_tile');
    let dug = 0;
    for (let i = 0; i < STEPS_PER_SECOND; i++) dug += drillProgress(rate, 4, STEP);
    expect(dug).toBeCloseTo(rate * 4, 6);
  });

  it('digs nothing with no ore under it', () => {
    expect(drillProgress(value('drill_rate_per_tile'), 0, STEP)).toBe(0);
  });
});

describe('advanceBelt', () => {
  const gap = value('belt_spacing');
  const sp = value('belt_speed') * STEP;

  it('stops the front item at the end of the belt', () => {
    const items = [{ p: 1 - sp / 2 }];
    advanceBelt(items, sp, gap);
    expect(items[0].p).toBe(1);
  });

  it('holds each item a gap behind the one ahead, and never moves one backwards', () => {
    const items = [{ p: 1 }, { p: 1 - gap }, { p: 1 - gap - gap / 2 }];
    advanceBelt(items, sp, gap);
    expect(items[0].p).toBe(1);
    expect(items[1].p).toBeCloseTo(1 - gap, 9);
    expect(items[2].p).toBeCloseTo(1 - gap - gap / 2, 9);
  });

  it('moves a free item by the belt speed', () => {
    const items = [{ p: 0 }];
    advanceBelt(items, sp, gap);
    expect(items[0].p).toBeCloseTo(sp, 9);
  });
});

describe('millNeeds', () => {
  const iron = value('mill_iron'), coal = value('mill_coal');

  it('needs nothing once it holds a plate\'s worth of both', () => {
    expect(millNeeds(iron, coal, iron, coal)).toEqual([]);
  });

  it('names what it is one short of', () => {
    expect(millNeeds(iron - 1, coal, iron, coal)).toEqual(['crushed']);
    expect(millNeeds(iron, coal - 1, iron, coal)).toEqual(['coal']);
    expect(millNeeds(0, 0, iron, coal)).toEqual(['crushed', 'coal']);
  });
});

describe('running costs', () => {
  it('adds every building\'s upkeep and every truck\'s', () => {
    const cost = upkeepPerSecond(['drill', 'drill', 'crusher', 'belt'], 3, upkeepOf);
    expect(cost).toBeCloseTo(2 * value('upkeep_drill') + value('upkeep_crusher') + 3 * value('upkeep_truck'), 9);
  });

  it('costs nothing for a mine with only belts and roads', () => {
    expect(upkeepPerSecond(['belt', 'road', 'splitter'], 0, upkeepOf)).toBe(0);
  });

  it('takes a second of upkeep from the cash in a second', () => {
    const upkeep = value('upkeep_mill');
    let money = value('start_money');
    for (let i = 0; i < STEPS_PER_SECOND; i++) money = chargeUpkeep(money, upkeep, STEP).money;
    expect(money).toBeCloseTo(value('start_money') - upkeep, 6);
  });

  it('goes broke at $0, never below, and only while something costs money', () => {
    const upkeep = value('upkeep_crusher');
    expect(chargeUpkeep(upkeep * STEP / 2, upkeep, STEP)).toEqual({ money: 0, broke: true });
    expect(chargeUpkeep(0, upkeep, STEP)).toEqual({ money: 0, broke: true });
    expect(chargeUpkeep(0, 0, STEP)).toEqual({ money: 0, broke: false });
  });
});

describe('choosing a crusher to tip at', () => {
  const cap = value('truck_capacity'), speed = value('truck_speed'), dump = value('truck_dump_time');
  const hopper = value('crusher_hopper'), rate = value('crusher_rate');
  const wait = (o: TipOption): number => tipWait(o, cap, cap, speed, dump);
  const pick = (options: TipOption[]): number | undefined => pickTip(options, cap, cap, speed, dump)?.id;
  const near: TipOption = { id: 1, tiles: 3, ahead: 0, room: hopper, rate };
  const far: TipOption = { id: 2, tiles: 30, ahead: 0, room: hopper, rate };

  it('takes the drive alone to an empty crusher with nobody ahead', () => {
    expect(wait(near)).toBeCloseTo(near.tiles / speed, 9);
  });

  it('adds the tipping time of each truck ahead', () => {
    expect(wait({ ...near, ahead: 2 }) - wait(near)).toBeCloseTo(2 * cap * dump, 9);
  });

  it('adds the time a full hopper takes to make room', () => {
    expect(wait({ ...near, room: 0 }) - wait(near)).toBeCloseTo(cap / rate, 9);
  });

  it('never ends at a full crusher that is not crushing', () => {
    expect(wait({ ...near, room: 0, rate: 0 })).toBe(Infinity);
    expect(wait({ ...near, rate: 0 })).toBeLessThan(Infinity); // still has room for this load
  });

  it('picks the nearest when both are free', () => {
    expect(pick([far, near])).toBe(near.id);
  });

  it('drives past a jammed crusher to one that is working', () => {
    expect(pick([{ ...near, room: 0, rate: 0 }, far])).toBe(far.id);
  });

  it('drives past a long queue when the next crusher is quicker', () => {
    const queueToFill = Math.ceil(hopper / cap) + 3; // enough trucks ahead to fill the hopper and more
    expect(pick([{ ...near, ahead: queueToFill }, far])).toBe(far.id);
  });

  it('still picks the nearest when every crusher is jammed, and none when there is none', () => {
    expect(pick([{ ...far, room: 0, rate: 0 }, { ...near, room: 0, rate: 0 }])).toBe(near.id);
    expect(pick([])).toBeUndefined();
  });
});

describe('incomePerMinute', () => {
  it('is the last minute\'s takings once a minute has passed', () => {
    const buckets = new Array(60).fill(value('price_steel'));
    expect(incomePerMinute(buckets, 120)).toBe(60 * value('price_steel'));
  });

  it('scales up early takings, but never from less than ten seconds', () => {
    const buckets = new Array(60).fill(0);
    buckets[0] = value('price_ore');
    expect(incomePerMinute(buckets, 30)).toBe(value('price_ore') * 2);
    expect(incomePerMinute(buckets, 1)).toBe(value('price_ore') * 6); // boundary: the 10 s floor
  });
});

describe('unlocks', () => {
  it('opens the truck chain after order 1, the mill after 2, the splitter after 3', () => {
    expect(unlockOrder('drill')).toBe(0);
    expect(unlockOrder('belt')).toBe(0);
    for (const t of ['bay', 'road', 'truck', 'crusher']) expect(unlockOrder(t)).toBe(1);
    expect(unlockOrder('mill')).toBe(2);
    expect(unlockOrder('splitter')).toBe(3);
  });

  it('covers every tool on the toolbar', () => {
    expect(TOOLS.every(t => unlockOrder(t) >= 0 && unlockOrder(t) <= 3)).toBe(true);
  });
});

describe('placement', () => {
  it('centres a 3x3 building on the hovered tile and puts a 2x2 one down-right of it', () => {
    expect(footprint('crusher', 10, 10)).toEqual({ x: 9, y: 9, w: 3, h: 3 });
    expect(footprint('drill', 10, 10)).toEqual({ x: 10, y: 10, w: 2, h: 2 });
  });

  it('puts the output beside the middle of the side it faces', () => {
    const b = { x: 9, y: 9, w: 3, h: 3 };
    expect(outTile({ ...b, dir: 0 })).toEqual([12, 10]);
    expect(outTile({ ...b, dir: 1 })).toEqual([10, 12]);
    expect(outTile({ ...b, dir: 2 })).toEqual([8, 10]);
    expect(outTile({ ...b, dir: 3 })).toEqual([10, 8]);
  });
});

describe('labels', () => {
  // Literals on purpose: the exact text and the rounding boundary are the point.
  it('writes money whole, with separators and the sign in front', () => {
    expect(fmtMoney(1234.4)).toBe('$1,234');
    expect(fmtMoney(-49.5)).toBe('-$50');
  });

  it('writes time as m:ss', () => {
    expect(fmtTime(59.9)).toBe('0:59');
    expect(fmtTime(60)).toBe('1:00');
    expect(fmtTime(605)).toBe('10:05');
  });
});
