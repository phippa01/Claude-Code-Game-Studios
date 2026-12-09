// Vitest: the pit guide's jobs and steps from facts about the mine, and how the pit's numbers
// are written. No browser. Design: design/game-brief.md (Features: the 3D pit).
import { describe, expect, it } from 'vitest';
import { fmtCash, fmtRatio, fmtTonnes } from '../../src/pit/format';
import { PIT_JOBS, pitGuide } from '../../src/pit/guide';
import type { PitFacts } from '../../src/pit/guide';

const NEED = '2,000 t', STRIP = '1.5 : 1';

/** A mine with nothing marked and nothing bought, on the first contract. */
function fresh(over: Partial<PitFacts> = {}): PitFacts {
  return {
    order: 0, won: false, need: NEED, digMarked: false, dumpMarked: false, shovels: 0, trucks: 0,
    surveySeen: false, depth: 0, shovelBusy: 0, strip: STRIP, upgrades: 0, mill: false, coalMarked: false, steelWorth: '5 times', drills: 0, blasts: 0, hardBench: 3, hardWaiting: false, breakdowns: 0, careSeen: false, ...over,
  };
}

describe('the pit guide', () => {
  it('starts on job 1 at marking the ore, pointing at the outcrop', () => {
    const g = pitGuide(fresh());

    expect(g.job).toBe(1);
    expect(g.jobs).toBe(PIT_JOBS);
    expect(g.current).toBe(0);
    expect(g.tool).toBe('dig');
    expect(g.marks).toEqual(['outcrop']);
  });

  it('ticks steps off in order and glows the tool for the next one', () => {
    const dump = pitGuide(fresh({ digMarked: true }));
    const shovel = pitGuide(fresh({ digMarked: true, dumpMarked: true }));
    const trucks = pitGuide(fresh({ digMarked: true, dumpMarked: true, shovels: 1, trucks: 1 }));

    expect([dump.current, dump.tool]).toEqual([1, 'dump']);
    expect(dump.marks).toEqual(['dumpSite']);
    expect([shovel.current, shovel.tool]).toEqual([2, 'shovel']);
    expect([trucks.current, trucks.tool]).toEqual([3, 'truck']); // one truck is not two
  });

  it('keeps marking the ore open while the marked ground holds no ore', () => {
    const g = pitGuide(fresh({ digMarked: false, dumpMarked: true, shovels: 1, trucks: 2 }));

    expect(g.current).toBe(0);
    expect(g.steps.map(s => s.done)).toEqual([false, true, true, true]);
  });

  it('says what to ship once every step of job 1 is done', () => {
    const g = pitGuide(fresh({ digMarked: true, dumpMarked: true, shovels: 1, trucks: 2 }));

    expect(g.current).toBe(-1);
    expect(g.then).toContain(NEED);
    expect(g.marks).toEqual([]);
  });

  it('moves to going deeper on contract 2 and quotes the strip ratio', () => {
    const g = pitGuide(fresh({ order: 1, shovels: 1, trucks: 2 }));
    const surveyed = pitGuide(fresh({ order: 1, surveySeen: true, depth: 2 }));

    expect(g.job).toBe(2);
    expect(g.current).toBe(0);
    expect(g.why.join(' ')).toContain(STRIP);
    expect(surveyed.current).toBe(2); // bench 2 reached, bench 3 still to go
    expect(surveyed.marks).toEqual(['pit']);
  });

  it('puts the hard rock first on any contract, from the rig to the first blast, then goes back to the job', () => {
    const stuck = { order: 2, shovels: 2, hardWaiting: true };
    const noRig = pitGuide(fresh(stuck));
    const rig = pitGuide(fresh({ ...stuck, drills: 1 }));
    const fired = pitGuide(fresh({ ...stuck, drills: 1, blasts: 1 }));

    expect([noRig.title, noRig.job, noRig.current, noRig.tool]).toEqual(['HARD ROCK', 3, 0, 'fleet']);
    expect(noRig.steps[0].text).toContain('Bench 3');
    expect([rig.current, rig.tool]).toEqual([1, 'blast']);
    expect(rig.marks).toEqual(['pit']);
    expect(fired.title).toBe('MATCH THE FLEET');
  });

  it('points at Maintenance after the first breakdown, until the player has looked at it', () => {
    const broke = pitGuide(fresh({ order: 1, breakdowns: 1 }));
    const looked = pitGuide(fresh({ order: 1, breakdowns: 3, careSeen: true }));

    expect([broke.title, broke.job, broke.tool]).toEqual(['A BREAKDOWN', 2, 'fleet']);
    expect(looked.title).toBe('GO DEEPER');
  });

  it('leaves the job card alone while no hard rock is holding a shovel up', () => {
    const g = pitGuide(fresh({ order: 1, hardWaiting: false }));

    expect(g.title).toBe('GO DEEPER');
  });

  it('asks for a matched fleet on contract 3, until a shovel is busy three quarters of the time', () => {
    const short = pitGuide(fresh({ order: 2, shovels: 2, trucks: 3, shovelBusy: 0.5 }));
    const matched = pitGuide(fresh({ order: 2, shovels: 2, trucks: 6, shovelBusy: 0.75 }));

    expect(short.job).toBe(3);
    expect([short.current, short.tool]).toEqual([1, 'truck']);
    expect([matched.current, matched.tool]).toEqual([2, 'plant']); // the fleet is matched: now the plant
  });

  it('asks for a plant upgrade on contract 3, pointing at the plant', () => {
    const before = pitGuide(fresh({ order: 2, shovels: 2, trucks: 6, shovelBusy: 0.75 }));
    const after = pitGuide(fresh({ order: 2, shovels: 2, trucks: 6, shovelBusy: 0.75, upgrades: 1 }));

    expect(before.marks).toEqual(['plant']);
    expect(after.current).toBe(-1);
  });

  it('asks for the steel mill and then the coal on the last contract', () => {
    const none = pitGuide(fresh({ order: 3 }));
    const built = pitGuide(fresh({ order: 3, mill: true }));
    const mining = pitGuide(fresh({ order: 3, mill: true, coalMarked: true }));

    expect(none.job).toBe(PIT_JOBS);
    expect([none.current, none.tool, none.marks]).toEqual([0, 'plant', ['mill']]);
    expect([built.current, built.tool, built.marks]).toEqual([1, 'dig', ['coal']]);
    expect(mining.current).toBe(-1);
    expect(mining.then).toContain('steel');
    expect(mining.why.join(' ')).toContain('5 times');
  });

  it('ends on the last job with no steps left when every contract is filled, and turns to the ships', () => {
    const g = pitGuide(fresh({ order: 2, won: true }));

    expect(g.title).toBe('LOAD THE SHIPS');
    expect(g.then).toContain(NEED);
    expect(g.job).toBe(PIT_JOBS);
    expect(g.steps).toEqual([]);
    expect(g.tool).toBeNull();
  });
});

describe('how the pit writes its numbers', () => {
  it('writes cash short, with the sign in front', () => {
    expect(fmtCash(420)).toBe('$420');
    expect(fmtCash(85000)).toBe('$85k');
    expect(fmtCash(1420000)).toBe('$1.42M');
    expect(fmtCash(-23400)).toBe('-$23k');
    expect(fmtCash(999600)).toBe('$1.00M'); // never "$1000k"
  });

  it('writes loads as whole tonnes with separators', () => {
    expect(fmtTonnes(10, 200)).toBe('2,000 t');
    expect(fmtTonnes(0, 200)).toBe('0 t');
  });

  it('writes a ratio to one place, or a dash when no ore has been mined', () => {
    expect(fmtRatio(2.44, true)).toBe('2.4 : 1');
    expect(fmtRatio(0, false)).toBe('–');
  });
});
