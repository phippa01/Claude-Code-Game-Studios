// Saving a mine as text and reading it back. Design: design/game-brief.md (a longer game).

import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import { STEP } from '../../src/game/rules';
import { closeQuarter } from '../../src/pit/books';
import { SAVE_VERSION, loadPit, savePit } from '../../src/pit/save';
import { newPit, showcaseMine, stepPit } from '../../src/pit/sim';
import type { Pit, PitCfg } from '../../src/pit/sim';

const cfg = Object.fromEntries(Object.entries(config).filter(([, v]) => typeof v === 'object').map(([k, v]) => [k, (v as { value: number }).value])) as unknown as PitCfg;
/** Long enough for trucks to be on the road, loads on the belt and a blast to have fired. */
const PLAYED = 240;

function run(p: Pit, seconds: number): void {
  for (let t = 0; t < seconds; t += STEP) { stepPit(p, cfg, STEP); p.events.length = 0; }
}
/** A busy mine: both pits, the mill, a rig, machines of both classes, part-way through its work. */
function busy(): Pit {
  const p = newPit(cfg, config.seed);
  showcaseMine(p, cfg);
  run(p, PLAYED);
  return p;
}

describe('a saved mine', () => {
  it('reads back as the same mine', () => {
    const p = busy();

    const text = savePit(p), back = loadPit(text, cfg);

    expect(back).not.toBeNull();
    expect(savePit(back!)).toBe(text);
    expect(back!.h).toBeInstanceOf(Int8Array);
    expect(back!.traffic).toBeInstanceOf(Uint16Array);
    expect(back!.ramps).toBeInstanceOf(Set);
    expect([back!.money, back!.t, back!.trucks.length, back!.shovels.length]).toEqual([p.money, p.t, p.trucks.length, p.shovels.length]);
  });

  it('plays on exactly as the mine it was saved from', () => {
    const p = busy(), back = loadPit(savePit(p), cfg)!;

    run(p, PLAYED); run(back, PLAYED);

    expect(back.money).toBe(p.money);
    expect(savePit(back)).toBe(savePit(p));
  });

  it('leaves out the ground that the seed gives back, and gets it back on reading', () => {
    const p = busy(), text = savePit(p);

    const kept = Object.keys((JSON.parse(text) as { pit: object }).pit), back = loadPit(text, cfg)!;

    expect(kept).not.toContain('ore');
    expect(kept).not.toContain('rich');
    expect(kept).toContain('h');
    expect(Array.from(back.ore)).toEqual(Array.from(p.ore));
    expect(Array.from(back.rich)).toEqual(Array.from(p.rich));
    expect(Array.from(back.keep)).toEqual(Array.from(p.keep));
  });

  it('keeps a ship in port and a report waiting to be read', () => {
    const p = busy();
    p.won = true; p.ship = { n: 4, name: 'MV Test', kind: 'steel', need: 30, reward: 250000, due: p.t + 100 };
    closeQuarter(p); p.events.length = 0;

    const back = loadPit(savePit(p), cfg)!;

    expect(back.ship).toEqual(p.ship);
    expect(back.report).toEqual(p.report);
    expect(back.quarter).toBe(2);
  });
});

describe('text that is not a save this game can use', () => {
  it('is refused when it is not JSON at all', () => {
    expect(loadPit('not a save', cfg)).toBeNull();
    expect(loadPit('', cfg)).toBeNull();
  });

  it('is refused when it is a save of another version', () => {
    const other = savePit(busy()).replace(`"version":${SAVE_VERSION}`, `"version":${SAVE_VERSION + 1}`);

    expect(loadPit(other, cfg)).toBeNull();
  });

  it('is refused when it lacks something a mine has now, as a save from an older game would', () => {
    const data = JSON.parse(savePit(busy())) as { pit: Record<string, unknown> };
    delete data.pit.books;

    expect(loadPit(JSON.stringify(data), cfg)).toBeNull();
  });

  it('is refused when a part of it is the wrong kind of thing', () => {
    const data = JSON.parse(savePit(busy())) as { pit: Record<string, unknown> };
    data.pit.trucks = 'eight';

    expect(loadPit(JSON.stringify(data), cfg)).toBeNull();
  });

  it('is refused when its map is not the size of this game\'s', () => {
    const data = JSON.parse(savePit(busy())) as { pit: { h: { d: number[] } } };
    data.pit.h.d.pop();

    expect(loadPit(JSON.stringify(data), cfg)).toBeNull();
  });
});
