// Drill and blast: the soft top benches dig as they are, the rock below has to be drilled by
// a rig and broken by a blast first. Design: design/game-brief.md.

import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import { STEP } from '../../src/game/rules';
import {
  blast, blastCost, buyDrill, buyShovel, buyTruck, markDig, markDump, needsDrill, newPit, sellDrill, sendTo, showcaseMine, starterMine, stepPit, upkeep, whyNotDig,
} from '../../src/pit/sim';
import type { Pit, PitCfg } from '../../src/pit/sim';
import { NC, NX, blockKind, cell } from '../../src/pit/terrain';

const cfg = Object.fromEntries(Object.entries(config).filter(([, v]) => typeof v === 'object').map(([k, v]) => [k, (v as { value: number }).value])) as unknown as PitCfg;
const run = (p: Pit, seconds: number): string[] => {
  const heard: string[] = [];
  for (let i = 0; i < seconds * 60; i++) { stepPit(p, cfg, STEP); heard.push(...p.events); p.events.length = 0; }
  return heard;
};
const HALF = 2; // the hand-made pit's floor is 5 by 5 cells

/** The middle of the ore that shows at the surface: clear ground, away from the plant. */
function outcrop(p: Pit): { x: number; y: number } {
  let sx = 0, sy = 0, n = 0;
  for (let i = 0; i < NC; i++) if (blockKind(p, i) === 'ore') { sx += i % NX; sy += (i / NX) | 0; n++; }
  return { x: Math.round(sx / n), y: Math.round(sy / n) };
}
/**
 * A pit as the shovels would leave it at the bottom of the soft ground: a floor two benches
 * down, marked to dig and hard, with a bench round it to drive down by. Returns the floor's cells.
 */
function hardFloor(p: Pit, at = outcrop(p)): number[] {
  const floor: number[] = [];
  for (let dy = -HALF - 1; dy <= HALF + 1; dy++) for (let dx = -HALF - 1; dx <= HALF + 1; dx++) {
    const i = cell(at.x + dx, at.y + dy), inner = Math.abs(dx) <= HALF && Math.abs(dy) <= HALF;
    p.h[i] = inner ? -cfg.free_dig_benches : -1;
    if (inner) { p.loose[i] = 0; markDig(p, i, true); floor.push(i); }
  }
  return floor;
}
const mine = (): Pit => newPit(cfg, config.seed);

describe('hard rock', () => {
  it('starts with every block loose, so the top benches dig without a drill', () => {
    const p = mine();

    expect(p.loose.every(v => v === 1)).toBe(true);
    expect(needsDrill(p, cell(outcrop(p).x, outcrop(p).y))).toBe(false);
  });

  it('stops a starter mine at the bottom of the soft ground, and its shovel says to buy a rig', () => {
    const p = mine(), at = outcrop(p);
    for (let dy = -HALF; dy <= HALF; dy++) for (let dx = -HALF; dx <= HALF; dx++) markDig(p, cell(at.x + dx, at.y + dy), true);
    for (let dy = 8; dy <= 12; dy++) for (let dx = -3; dx <= 4; dx++) markDump(p, cell(at.x + dx, at.y + dy), true);
    buyShovel(p, cfg); buyTruck(p, cfg); buyTruck(p, cfg); buyTruck(p, cfg);

    run(p, 900);

    const deepest = Math.min(...p.h);
    expect(deepest).toBe(-cfg.free_dig_benches);
    expect(p.shovels[0].note).toBe('Hard rock: buy a DRILL RIG in FLEET [6]');
    expect(whyNotDig(p, cell(at.x, at.y))).toBe('Hard rock: buy a DRILL RIG in FLEET [6]');
  });

  it('says a marked block of hard rock is waiting for the rig once there is one', () => {
    const p = mine(), floor = hardFloor(p);
    buyDrill(p, cfg);

    expect(whyNotDig(p, floor[12])).toBe('Hard rock: waiting for the drill rig');
  });
});

describe('a drill rig', () => {
  it('costs its price to buy, returns part of it when sold, and adds its running cost', () => {
    const p = mine(), before = p.money, base = upkeep(p, cfg);

    expect(buyDrill(p, cfg)).toBe('');
    expect(p.money).toBe(before - cfg.cost_drill_rig);
    expect(upkeep(p, cfg)).toBe(base + cfg.upkeep_drill_rig);
    expect(sellDrill(p, cfg)).toBe('');
    expect(p.money).toBe(before - cfg.cost_drill_rig * (1 - cfg.sell_back));
    expect(sellDrill(p, cfg)).toBe('No drill rig to sell');
  });

  it('is refused without the cash', () => {
    const p = mine();
    p.money = cfg.cost_drill_rig - 1;

    expect(buyDrill(p, cfg)).toBe('Not enough cash for a drill rig');
    expect(p.drills.length).toBe(0);
  });

  it('drives to marked hard rock and drills it block by block, one every drill_time once it is there', () => {
    const p = mine(), floor = hardFloor(p);
    buyDrill(p, cfg);

    const heard = run(p, 60).filter(e => e === 'drill').length;
    const first = p.holeN;
    run(p, cfg.drill_time * 3 + 3); // three more blocks, with a cell's drive between each

    expect(heard).toBe(first);
    expect(first).toBeGreaterThan(0);
    expect(p.holeN).toBeGreaterThanOrEqual(first + 2);
    expect(p.holeN).toBeLessThanOrEqual(first + 3);
    expect(floor.filter(i => p.holes[i]).length).toBe(p.holeN);
  });

  it('leaves ground alone that is not marked to dig', () => {
    const p = mine(), floor = hardFloor(p);
    for (const i of floor) markDig(p, i, false);
    buyDrill(p, cfg);

    run(p, 60);

    expect(p.holeN).toBe(0);
    expect(p.drills[0].note).toBe('No hard rock marked to dig');
  });

  it('drills the area it is sent to before any other', () => {
    const p = mine(), at = outcrop(p), near = hardFloor(p), far = hardFloor(p, { x: at.x - 12, y: at.y + 2 });
    buyDrill(p, cfg);

    expect(sendTo(p, p.drills[0].id, far[0])).toBe('');
    run(p, 60);

    expect(far.filter(i => p.holes[i]).length).toBeGreaterThan(0);
    expect(near.filter(i => p.holes[i]).length).toBe(0);
  });
});

describe('a blast', () => {
  it('is refused while nothing is drilled, and says what is missing', () => {
    const p = mine();

    expect(blast(p, cfg)).toBe('Nothing to blast: buy a DRILL RIG in FLEET [6]');
    buyDrill(p, cfg);
    expect(blast(p, cfg)).toBe('Nothing drilled yet: the drill rig is still at work');
    expect(blastCost(p, cfg)).toBe(0);
  });

  it('breaks every drilled block, charges the blast and each block, and stands the pit down', () => {
    const p = mine(), floor = hardFloor(p);
    buyDrill(p, cfg);
    run(p, 90);
    const n = p.holeN, before = p.money, drilled = floor.filter(i => p.holes[i]);

    expect(whyNotDig(p, drilled[0])).toBe('Drilled: fire the BLAST [9] to break it');
    expect(blast(p, cfg)).toBe('');

    expect(n).toBeGreaterThan(2);
    expect(p.money).toBe(before - cfg.blast_cost_fixed - n * cfg.blast_cost_block);
    expect(p.holeN).toBe(0);
    expect(drilled.every(i => p.loose[i] === 2 && p.holes[i] === 0)).toBe(true); // 2: broken by a blast
    expect(p.shot?.cells.slice().sort()).toEqual(drilled.slice().sort());
    expect(p.clear).toBe(cfg.blast_clear_time);
    expect(p.events).toContain('blast');
  });

  it('costs less a block the bigger it is', () => {
    const p = mine();

    p.holeN = 1; const one = blastCost(p, cfg);
    p.holeN = 10; const ten = blastCost(p, cfg);

    expect(ten).toBeLessThan(one * 10);
    expect(ten - one).toBe(9 * cfg.blast_cost_block);
  });

  it('keeps the shovels and the rigs still until the pit is clear again', () => {
    const p = mine();
    hardFloor(p);
    buyDrill(p, cfg); buyShovel(p, cfg);
    run(p, 90);
    blast(p, cfg);
    const holes = p.holeN;

    run(p, cfg.blast_clear_time - 1);

    expect(p.shovels[0].note).toBe('Stood down for the blast');
    expect(p.drills[0].note).toBe('Stood down for the blast');
    expect(p.holeN).toBe(holes);
    run(p, 2);
    expect(p.clear).toBe(0);
  });

  it('lets a shovel dig the broken rock, and leaves hard rock again under it', () => {
    const p = mine(), at = outcrop(p), floor = hardFloor(p);
    for (let dy = 8; dy <= 12; dy++) for (let dx = -3; dx <= 4; dx++) markDump(p, cell(at.x + dx, at.y + dy), true);
    p.money += cfg.cost_drill_rig;
    buyDrill(p, cfg); buyShovel(p, cfg); buyTruck(p, cfg); buyTruck(p, cfg);
    run(p, 200); // the whole floor drilled
    blast(p, cfg);

    run(p, 240);

    const dug = floor.filter(i => p.h[i] === -cfg.free_dig_benches - 1);
    expect(dug.length).toBeGreaterThan(0);
    expect(dug.every(i => p.loose[i] === 0)).toBe(true);
  });

  it('fires by itself on automatic once enough blocks are drilled', () => {
    const p = mine();
    hardFloor(p);
    buyDrill(p, cfg);
    p.autoBlast = true;

    const heard = run(p, 60 + cfg.blast_auto_blocks * (cfg.drill_time + 2));

    expect(heard).toContain('blast');
    expect(p.blasts).toBeGreaterThan(0);
    expect(p.shot!.cells.length).toBe(cfg.blast_auto_blocks);
  });

  it('fires what is drilled on automatic when the rigs run out of rock to drill', () => {
    const p = mine(), floor = hardFloor(p);
    for (const i of floor.slice(3)) markDig(p, i, false); // only three blocks to drill: fewer than an automatic blast waits for
    buyDrill(p, cfg);
    p.autoBlast = true;

    run(p, 120);

    expect(p.blasts).toBe(1);
    expect(p.shot!.cells.length).toBe(3);
  });
});

describe('a mine with a rig and blasts on automatic', () => {
  it('goes below the soft ground and keeps shipping', () => {
    const p = mine();
    showcaseMine(p, cfg);

    run(p, 1200);

    expect(Math.min(...p.h)).toBeLessThan(-cfg.free_dig_benches);
    expect(p.blasts).toBeGreaterThan(0);
    expect(p.shipped).toBeGreaterThan(0);
  });

  it('plays out the same from the same seed', () => {
    const play = (): string => {
      const p = mine();
      showcaseMine(p, cfg);
      run(p, 600);
      return JSON.stringify([p.money, p.blasts, p.holeN, Array.from(p.h), Array.from(p.loose), p.drills.map(d => [d.x, d.y, d.tgt])]);
    };

    expect(play()).toBe(play());
  });

  it('leaves a starter mine, which has no rig, to dig the soft benches as before', () => {
    const p = mine();
    starterMine(p, cfg);

    run(p, 300);

    expect(p.moved.ore + p.moved.waste).toBeGreaterThan(0);
    expect(p.drills.length).toBe(0);
  });
});
