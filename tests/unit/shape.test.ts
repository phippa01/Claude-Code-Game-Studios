// Vitest: the shape of the land the 3D view draws (sloped walls, berms, ramps), in Node with
// no browser. Design: design/game-brief.md (smooth terrain).
import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import { newPit } from '../../src/pit/sim';
import type { Pit, PitCfg } from '../../src/pit/sim';
import { NC, cell } from '../../src/pit/terrain';
import { BATTER, BATTER_RUN, BERM, BERM_HIGH, BERM_PEAK, RAMP, TOP, benchAt, castRay, found, newRoads, readRoads, surfaceAt } from '../../src/view3d/shape';
import { BENCH, CELL, wx, wz } from '../../src/view3d/space';

/** A cell well inside the map, away from the plant, and the one east of it. */
const X = 10, Y = 10, HERE = cell(X, Y), EAST = cell(X + 1, Y);
/** The world x of the edge between the two cells, and the z through their middles. */
const EDGE = wx(X + 1), MID_Z = wz(Y) + CELL / 2;
/** Enough truck passes over a step for it to count as a haul road. */
const BUSY = 10;
const cfg = Object.fromEntries(Object.entries(config).filter(([, v]) => typeof v === 'object').map(([k, v]) => [k, (v as { value: number }).value])) as unknown as PitCfg;
const pit = (): Pit => newPit(cfg, config.seed);

describe('the shape of the land', () => {
  it('is level where nothing has been dug', () => {
    const p = pit(), r = newRoads();
    expect(surfaceAt(p.h, r, wx(X) + 1, MID_Z)).toBe(0);
    expect(found.owner).toBe(HERE);
    expect(found.part).toBe(TOP);
  });

  it('leans a wall out over the lower cell, from the crest down to the floor', () => {
    const p = pit(), r = newRoads();
    p.h[HERE] = -1;
    expect(surfaceAt(p.h, r, EDGE, MID_Z)).toBe(0); // the crest
    expect(surfaceAt(p.h, r, EDGE - BATTER_RUN / 2, MID_Z)).toBeCloseTo(-BENCH / 2); // half way down the wall
    expect(found.part).toBe(BATTER);
    expect(found.owner).toBe(EAST); // a wall belongs to the higher cell
    expect(surfaceAt(p.h, r, EDGE - BATTER_RUN, MID_Z)).toBeCloseTo(-BENCH); // its foot
    expect(surfaceAt(p.h, r, wx(X) + CELL / 2, MID_Z)).toBe(-BENCH); // the floor
    expect(found.owner).toBe(HERE);
  });

  it('never jumps: one small step sideways moves the height only a little', () => {
    const p = pit(), r = newRoads();
    p.h[HERE] = -1; p.h[cell(X, Y + 1)] = 1; p.h[cell(X - 1, Y - 1)] = 2;
    const STEP = 0.01, STEEPEST = BENCH / BATTER_RUN;
    for (let z = wz(Y - 2); z < wz(Y + 3); z += 0.37) {
      let was = surfaceAt(p.h, r, wx(X - 2), z);
      for (let x = wx(X - 2) + STEP; x < wx(X + 3); x += STEP) {
        const now = surfaceAt(p.h, r, x, z);
        expect(Math.abs(now - was)).toBeLessThan(STEEPEST * STEP * 1.5);
        was = now;
      }
    }
  });

  it('stands a berm along the rim of a pit, on the higher cell', () => {
    const p = pit(), r = newRoads();
    p.h[HERE] = -1;
    expect(surfaceAt(p.h, r, EDGE + BERM_PEAK, MID_Z)).toBeCloseTo(BERM_HIGH);
    expect(found.part).toBe(BERM);
    expect(found.owner).toBe(EAST);
  });

  it('lets tipped waste rest at a gentler slope than a cut wall', () => {
    const p = pit(), r = newRoads();
    p.h[EAST] = 1;
    const off = 0.3, fill = BENCH - surfaceAt(p.h, r, EDGE - off, MID_Z);
    p.h[EAST] = 0; p.h[HERE] = -1;
    const cut = 0 - surfaceAt(p.h, r, EDGE - off, MID_Z);
    expect(fill).toBeLessThan(cut);
  });
});

describe('haul roads on the land', () => {
  /** A pit one bench deep with a road trucks have driven out of it to the east. */
  const withRoad = (passes: number): Pit => {
    const p = pit();
    p.h[HERE] = -1; p.traffic[HERE] = passes; p.traffic[EAST] = passes; p.ramps.add(HERE * NC + EAST);
    return p;
  };

  it('grades a ramp up a busy step, and takes the berm off the crest there', () => {
    const p = withRoad(BUSY), r = newRoads();
    readRoads(p, r);
    const half = surfaceAt(p.h, r, EDGE - BATTER_RUN - 0.4, MID_Z); // past the foot of the wall, on the road
    expect(found.part).toBe(RAMP);
    expect(half).toBeGreaterThan(-BENCH);
    expect(half).toBeLessThan(0);
    expect(surfaceAt(p.h, r, EDGE + BERM_PEAK, MID_Z)).toBe(0); // no berm where the road crosses
  });

  it('leaves a step trucks crossed once or twice as a wall', () => {
    const p = withRoad(1), r = newRoads();
    readRoads(p, r);
    expect(surfaceAt(p.h, r, wx(X) + CELL / 2, MID_Z)).toBe(-BENCH);
    expect(benchAt(p.h, r, wx(X) + CELL / 2, MID_Z)).toBe(-BENCH);
  });

  it('stands a machine on the bench or the ramp, not on the wall or the berm', () => {
    const p = withRoad(BUSY), r = newRoads();
    readRoads(p, r);
    expect(benchAt(p.h, r, EDGE - 0.01, MID_Z)).toBeCloseTo(0, 1); // the top of the ramp meets the upper bench
    expect(benchAt(p.h, r, wx(X) + 0.2, MID_Z)).toBe(-BENCH); // the floor behind the ramp
    p.h[cell(X + 2, Y)] = -1; // a second pit east of the upper cell gives it a berm
    expect(benchAt(p.h, r, wx(X + 2) - BERM_PEAK, MID_Z)).toBe(0);
  });
});

describe('pointing at the land', () => {
  it('finds the cell straight under a ray', () => {
    const p = pit(), r = newRoads();
    expect(castRay(p.h, r, wx(X) + 1, 50, MID_Z, 0, -1, 0, 0, 0)).toBe(HERE);
  });

  it('gives a wall to the higher cell, and the floor to the pit', () => {
    const p = pit(), r = newRoads();
    p.h[HERE] = -1;
    expect(castRay(p.h, r, EDGE - 0.3, 50, MID_Z, 0, -1, 0, 0, -BENCH)).toBe(EAST);
    expect(castRay(p.h, r, wx(X) + CELL / 2, 50, MID_Z, 0, -1, 0, 0, -BENCH)).toBe(HERE);
  });

  it('misses when the ray leaves the map or points at the sky', () => {
    const p = pit(), r = newRoads();
    expect(castRay(p.h, r, 5000, 50, 0, 0, -1, 0, 0, 0)).toBe(-1);
    expect(castRay(p.h, r, 0, 50, 0, 0, 1, 0, 0, 0)).toBe(-1);
  });
});
