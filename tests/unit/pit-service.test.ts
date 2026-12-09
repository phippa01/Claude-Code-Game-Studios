// The service fleet (water cart, grader, light vehicles) and the train's arrival: life on
// site that reads the mine and never changes it. Design: design/game-brief.md.

import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import { STEP } from '../../src/game/rules';
import { LOST_MAX, newService, serviceStops, stepService } from '../../src/pit/service';
import type { Service } from '../../src/pit/service';
import { newPit, starterMine, stepPit } from '../../src/pit/sim';
import type { Pit, PitCfg } from '../../src/pit/sim';
import { DX4, DY4, NX, PLANT, canDrive, cell, inGrid } from '../../src/pit/terrain';

const cfg = Object.fromEntries(Object.entries(config).filter(([, v]) => typeof v === 'object').map(([k, v]) => [k, (v as { value: number }).value])) as unknown as PitCfg;
/** The park the game gives the water cart, and how it drives: an empty truck's speed, stopping three cells short, four seconds a stop. */
const PARK = { x: 44, y: 29 }, PACE = 1, SHORT = 3, REST = 4;
/** A step small enough that a vehicle never crosses more than one cell in it. */
const TICK = 0.1;
const mine = (): Pit => { const p = newPit(cfg, config.seed); starterMine(p, cfg); return p; };
const cart = (kind: Service['kind'] = 'cart'): Service => newService(kind, PARK.x, PARK.y, PACE, SHORT, REST);
/** Grid steps between two cells. */
const apart = (a: number, b: number): number => Math.abs(a % NX - b % NX) + Math.abs(((a / NX) | 0) - ((b / NX) | 0));
/** Drives a vehicle for some seconds over a mine that stands still, and returns every cell it was on. */
function drive(d: Service, p: Pit, seconds: number): number[] {
  const seen = [d.at];
  for (let t = 0; t < seconds; t += TICK) { stepService(d, p, cfg, TICK); if (seen[seen.length - 1] !== d.at) seen.push(d.at); }
  return seen;
}

describe('the service fleet', () => {
  it('a water cart leaves its park and pulls up short of the crusher tip, its first stop', () => {
    const p = mine(), d = cart(), tip = serviceStops(d, p)[0];

    const seen = drive(d, p, 60);

    expect(seen.length).toBeGreaterThan(1);
    expect(seen.some(i => apart(i, tip) === SHORT)).toBe(true);
  });

  it('drives only from a cell to a neighbour it can drive onto, and never onto a building or the track', () => {
    const p = mine(), d = cart();

    const seen = drive(d, p, 400);

    for (let k = 1; k < seen.length; k++) {
      expect(apart(seen[k - 1], seen[k])).toBe(1);
      expect(canDrive(p, seen[k - 1], seen[k])).toBe(true);
      expect(p.solid[seen[k]]).toBe(0);
    }
  });

  it('comes home at the end of every round', () => {
    const p = mine(), d = cart();

    const seen = drive(d, p, 900);

    expect(seen.slice(1)).toContain(d.home);
    expect(serviceStops(d, p).at(-1)).toBe(d.home);
  });

  it('a grader does the water cart\'s round the other way', () => {
    const p = mine();

    const wet = serviceStops(cart('cart'), p), graded = serviceStops(cart('grader'), p);

    expect(graded).toEqual([...wet].reverse());
  });

  it('a light vehicle calls on each machine and comes home between calls', () => {
    const p = mine(), d = cart('ute');

    const stops = serviceStops(d, p);

    expect(stops).toHaveLength((p.shovels.length + p.drills.length) * 2);
    expect(stops.filter((_, k) => k % 2 === 1).every(i => i === d.home)).toBe(true);
    expect(stops[0]).toBe(cell(p.shovels[0].x, p.shovels[0].y));
  });

  it('with no machines bought, a light vehicle runs between the crusher tip and its park', () => {
    const p = newPit(cfg, config.seed), d = cart('ute');

    const stops = serviceStops(d, p);

    expect(stops).toEqual([cell(PLANT.tip.x - 1, PLANT.tip.y + 2), d.home]);
  });

  it('waits where it is while its wait runs down', () => {
    const p = mine(), d = newService('cart', PARK.x, PARK.y, PACE, SHORT, REST, 5);

    const seen = drive(d, p, 4);

    expect(seen).toEqual([d.home]);
  });

  it('cut off from every stop, it is put back on its park after a few tries', () => {
    const p = mine(), d = cart(), island = cell(10, 10);
    for (let k = 0; k < 4; k++) { const x = 10 + DX4[k], y = 10 + DY4[k]; if (inGrid(x, y)) p.solid[cell(x, y)] = 1; } // walled in on all four sides
    d.at = island;

    const seen = drive(d, p, LOST_MAX * 2 + 4);

    expect(seen).toContain(d.home);
    expect(seen.every(i => i === island || i === d.home || apart(i, d.home) < NX)).toBe(true);
  });

  it('stops and looks for a new way when the ground ahead is dug away', () => {
    const p = mine(), d = cart();
    for (let n = 0; n < 2000 && d.path.length < 3; n++) stepService(d, p, cfg, TICK); // until it is out on a long leg
    expect(d.path.length).toBeGreaterThan(2);
    const next = d.path[0];
    p.h[next] = -3; // a hole three benches deep where the road was

    stepService(d, p, cfg, TICK);

    expect(d.path).toEqual([]);
    expect(d.at).not.toBe(next);
  });

  it('a light vehicle goes to a machine that is out of action before any other', () => {
    const p = mine(), ute = cart('ute'), tr = p.trucks[0];
    const usual = serviceStops(ute, p)[0];
    tr.x = PARK.x + 6; tr.y = PARK.y + 6; tr.down = 30; tr.why = 'repair';

    const stops = serviceStops(ute, p);

    expect(usual).toBe(cell(p.shovels[0].x, p.shovels[0].y));
    expect(stops).toEqual([cell(tr.x, tr.y), ute.home]);
  });

  it('changes nothing in the mine: no money, no ground, no machines', () => {
    const p = mine(), before = JSON.stringify({ money: p.money, ver: p.ver, h: [...p.h], plan: [...p.plan], trucks: p.trucks, shovels: p.shovels });

    for (const kind of ['cart', 'grader', 'ute'] as const) drive(cart(kind), p, 300);

    expect(JSON.stringify({ money: p.money, ver: p.ver, h: [...p.h], plan: [...p.plan], trucks: p.trucks, shovels: p.shovels })).toBe(before);
  });
});

describe('the train\'s arrival', () => {
  it('is reported once, the moment the train sets out for the load-out', () => {
    const p = newPit(cfg, config.seed), heard: string[] = [];

    for (let t = 0; t < cfg.train_interval + 1; t += STEP) { stepPit(p, cfg, STEP); heard.push(...p.events); p.events.length = 0; }

    expect(heard.filter(e => e === 'train')).toHaveLength(1);
    expect(p.train.st).toBe('in');
  });
});
