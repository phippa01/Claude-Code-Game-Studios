// Playwright: the single-file build opened from disk, driven through the game-state hook
// (src/hook.ts), the keys and the mouse. npm run smoke runs only the @boot test.
// Design: design/game-brief.md (the 3D pit: mark the ore, mark a dump, buy a shovel and two
// trucks, ship contract 1; upgrade the plant, build the steel mill, make steel; select a
// machine and send it to a marked area; buy a drill rig and fire a blast to break hard rock).
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const config = JSON.parse(readFileSync('data/config.json', 'utf8'));
const build = (query: string): string => `${pathToFileURL(resolve('dist-single/index.html')).href}?${query}`;

// The game draws 1280x720 logical pixels. With the camera straight above a cell at this
// distance, that cell sits in the middle of the screen and its neighbours about 50 px apart.
const LOGICAL_W = 1280, LOGICAL_H = 720, MID = { x: 640, y: 360 };
const TOP_DOWN = { turn: 0, tilt: 1.45, distance: 60 };
/** Half the dig box, in pixels: two cells each side of the ore, and clear of the guide card. */
const DIG_HALF = 105;
/** The dump box, in pixels from the middle of the screen: a strip south of the dig box. */
const DUMP = { x0: -150, y0: 180, x1: 150, y1: 250 };
const SEED = 7, STEPS_PER_SECOND = 60;
/** Long enough for one shovel and two trucks to ship contract 1 from the outcrop. */
const FIRST_SHIFT_SECONDS = 300;
const REPLAY_STEPS = 3000;
/** The map's width in cells (NX in src/pit/terrain.ts) and the block value of iron ore (ORE). */
const MAP_WIDTH = 64, IRON_ORE = 1;
/** Seconds of a mine with coal, the steel mill and upgrades already bought: long enough to rail steel. */
const SHOWCASE_SECONDS = 600;

interface Summary {
  scene: string; t: number; money: number; order: number; shipped: number;
  ore: number; waste: number; shovels: number; trucks: number; deepest: number; dumpMarks: number; digMarks: number;
  fleet: number[][];
}

/** Opens the build and collects every page error and console error. */
async function open(page: Page, query: string): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(build(query));
  // Until the game installs its hook, window.game is the canvas (an element's id is a window
  // property), so wait for the hook itself: a library may start after the page has loaded.
  await expect.poll(() => page.evaluate(() => typeof window.game?.step)).toBe('function');
  return errors;
}

/** Runs n steps of the game; draws the last one only when asked. */
const step = (page: Page, n: number, draw = false): Promise<void> => page.evaluate(([k, d]) => window.game!.step(k as number, d as boolean), [n, draw]);

/** Taps a key for one step. */
async function key(page: Page, code: string): Promise<void> {
  await page.evaluate(c => { window.game!.press(c); window.game!.step(1, true); }, code);
}

/** A logical point of the game as a point of the page, wherever the canvas has been scaled to. */
async function onPage(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const box = (await page.locator('#game').boundingBox())!;
  return { x: box.x + x * box.width / LOGICAL_W, y: box.y + y * box.height / LOGICAL_H };
}

/** Drags the mouse from one logical point to another, a step of the game between each move. */
async function drag(page: Page, x0: number, y0: number, x1: number, y1: number): Promise<void> {
  const a = await onPage(page, x0, y0), b = await onPage(page, x1, y1);
  await page.mouse.move(a.x, a.y); await step(page, 1, true);
  await page.mouse.down(); await step(page, 1, true);
  await page.mouse.move(b.x, b.y); await step(page, 1, true);
  await page.mouse.up(); await step(page, 1, true);
}

/** What a run is asserted on: the plain numbers of the mine. */
function summary(page: Page): Promise<Summary> {
  return page.evaluate(() => {
    const g = window.game!;
    const p = g.state as {
      t: number; money: number; order: number; shipped: number; moved: { ore: number; waste: number };
      h: Int8Array; plan: Uint8Array; dump: Uint8Array;
      shovels: { x: number; y: number }[]; trucks: { x: number; y: number; s: number }[];
    };
    return {
      scene: g.scene, t: p.t, money: p.money, order: p.order, shipped: p.shipped, ore: p.moved.ore, waste: p.moved.waste,
      shovels: p.shovels.length, trucks: p.trucks.length, deepest: -Math.min(...p.h),
      digMarks: p.plan.reduce((n, v) => n + v, 0), dumpMarks: p.dump.reduce((n, v) => n + v, 0),
      fleet: [...p.shovels, ...p.trucks].map(o => [o.x, o.y]),
    };
  });
}

/** The middle of the ore that shows at the surface, in cells. */
function outcrop(page: Page): Promise<{ x: number; y: number }> {
  return page.evaluate(([width, iron]) => {
    const p = window.game!.state as { ore: Uint8Array; h: Int8Array };
    const cells = p.h.length, depth = p.ore.length / cells;
    let sx = 0, sy = 0, n = 0;
    for (let i = 0; i < cells; i++) if (p.ore[i * depth] === iron) { sx += i % width; sy += Math.floor(i / width); n++; }
    return { x: Math.round(sx / n) + 0.5, y: Math.round(sy / n) + 0.5 };
  }, [MAP_WIDTH, IRON_ORE]);
}

test('boots to the title with the mine drawn in 3D and no errors @boot', async ({ page }) => {
  const errors = await open(page, 'manual=1');

  expect(await page.evaluate(() => window.game!.scene)).toBe('title');
  const size = await page.locator('#game').boundingBox();
  expect(size && size.width > 0 && size.height > 0).toBe(true);
  // The 3D view has a picture in it: a canvas nothing drew on is one flat colour.
  const drawn = await page.evaluate(() => {
    window.game!.step(0, true); // draw now: a WebGL canvas forgets its picture once the page has shown it
    const view = document.getElementById('view') as HTMLCanvasElement, probe = document.createElement('canvas');
    probe.width = 64; probe.height = 36;
    const c = probe.getContext('2d')!;
    c.drawImage(view, 0, 0, probe.width, probe.height);
    return new Set(Array.from(c.getImageData(0, 0, probe.width, probe.height).data)).size;
  });
  expect(drawn).toBeGreaterThan(16);
  expect(errors).toEqual([]);
});

test('a first shift by mouse and keys ships contract 1', async ({ page }) => {
  // Find the ore, then open the mine with the camera straight above it.
  await open(page, `manual=1&seed=${SEED}&scene=play`);
  const ore = await outcrop(page);
  const errors = await open(page, `manual=1&seed=${SEED}&scene=play&cam=${ore.x},${ore.y},${TOP_DOWN.turn},${TOP_DOWN.tilt},${TOP_DOWN.distance}`);
  const start = await summary(page);

  // Mark the ore to dig and a strip of ground for the waste, then buy the fleet.
  await key(page, 'Digit1');
  await drag(page, MID.x - DIG_HALF, MID.y - DIG_HALF, MID.x + DIG_HALF, MID.y + DIG_HALF);
  await key(page, 'Digit2');
  await drag(page, MID.x + DUMP.x0, MID.y + DUMP.y0, MID.x + DUMP.x1, MID.y + DUMP.y1);
  await key(page, 'Escape');
  await key(page, 'Digit4');
  await key(page, 'Digit5');
  await key(page, 'Digit5');
  const set = await summary(page);

  await step(page, FIRST_SHIFT_SECONDS * STEPS_PER_SECOND, true);
  const end = await summary(page);

  expect(start.scene).toBe('play');
  expect(start.money).toBe(config.pit_start_money.value);
  expect(set.digMarks).toBeGreaterThanOrEqual(12);
  expect(set.dumpMarks).toBeGreaterThanOrEqual(4);
  expect([set.shovels, set.trucks]).toEqual([1, 2]);
  const spent = config.cost_shovel.value + 2 * config.cost_haul_truck.value;
  expect(start.money - set.money).toBeGreaterThanOrEqual(spent);
  expect(start.money - set.money).toBeLessThan(spent + 2 * config.upkeep_plant.value + config.upkeep_shovel.value); // plus a moment's running costs
  expect(end.ore).toBeGreaterThanOrEqual(config.contract1_loads.value);
  expect(end.shipped).toBeGreaterThanOrEqual(config.contract1_loads.value);
  expect(end.order).toBeGreaterThanOrEqual(1);
  expect(end.deepest).toBeGreaterThanOrEqual(1);
  expect(errors).toEqual([]);
});

test('the same seed runs the same mine, and another seed lays the ore somewhere else', async ({ page }) => {
  async function run(seed: number): Promise<{ end: Summary; ore: { x: number; y: number } }> {
    await open(page, `manual=1&seed=${seed}&demo=1`);
    await step(page, REPLAY_STEPS);
    return { end: await summary(page), ore: await outcrop(page) };
  }

  const first = await run(SEED), again = await run(SEED), other = await run(SEED + 1);

  expect(again).toEqual(first);
  expect(first.end.shipped).toBeGreaterThan(0);
  expect(other.ore).not.toEqual(first.ore);
});

/** The plant's numbers: levels, the mill, and what has been made and railed. */
function plant(page: Page): Promise<{ money: number; crusher: number; yard: number; loadout: number; mill: boolean; coal: number; made: number; steelShipped: number; belt: number }> {
  return page.evaluate(() => {
    const p = window.game!.state as { money: number; lvl: { crusher: number; yard: number; loadout: number }; mill: boolean; moved: { coal: number }; made: number; steelShipped: number; belt: number[] };
    return { money: p.money, crusher: p.lvl.crusher, yard: p.lvl.yard, loadout: p.lvl.loadout, mill: p.mill, coal: p.moved.coal, made: p.made, steelShipped: p.steelShipped, belt: p.belt.length };
  });
}

test('the plant panel upgrades each stage and builds the steel mill by keys', async ({ page }) => {
  const errors = await open(page, `manual=1&seed=${SEED}&scene=play`);
  const price = config.cost_crusher_upgrade.value + config.cost_yard_upgrade.value + config.cost_loadout_upgrade.value + config.cost_steel_mill.value;
  await page.evaluate(cash => { (window.game!.state as { money: number }).money = cash; }, price + 1000);
  const before = await plant(page);

  // The letters do nothing until the panel is open.
  await key(page, 'KeyC');
  const shut = await plant(page);
  await key(page, 'Digit8');
  for (const k of ['KeyC', 'KeyY', 'KeyL', 'KeyB']) await key(page, k);
  const after = await plant(page);

  expect([before.crusher, before.yard, before.loadout, before.mill]).toEqual([1, 1, 1, false]);
  expect(shut.crusher).toBe(1);
  expect([after.crusher, after.yard, after.loadout, after.mill]).toEqual([2, 2, 2, true]);
  expect(before.money - after.money).toBeGreaterThanOrEqual(price);
  expect(before.money - after.money).toBeLessThan(price + 1000); // plus a moment's running costs
  expect(errors).toEqual([]);
});

test('a mine with coal and the steel mill makes steel and rails it', async ({ page }) => {
  const errors = await open(page, `manual=1&seed=${SEED}&show=${SHOWCASE_SECONDS}`);

  await step(page, STEPS_PER_SECOND, true);
  const end = await plant(page);

  expect(end.mill).toBe(true);
  expect(end.coal).toBeGreaterThan(0);
  expect(end.made).toBeGreaterThan(0);
  expect(end.steelShipped).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('a shovel picked with Tab is sent to the marked area that is clicked, and X hands it back', async ({ page }) => {
  // The camera straight above the ore, so the dig box and the click land in the middle of the screen.
  await open(page, `manual=1&seed=${SEED}&scene=play`);
  const ore = await outcrop(page);
  const errors = await open(page, `manual=1&seed=${SEED}&scene=play&cam=${ore.x},${ore.y},${TOP_DOWN.turn},${TOP_DOWN.tilt},${TOP_DOWN.distance}`);
  /** Where the first shovel has been sent (-1: automatic), and whether that cell is marked to dig. */
  const sent = (): Promise<{ home: number; marked: boolean }> => page.evaluate(() => {
    const p = window.game!.state as { shovels: { home: number }[]; plan: Uint8Array };
    const home = p.shovels[0].home;
    return { home, marked: home >= 0 && p.plan[home] === 1 };
  });
  await key(page, 'Digit1');
  await drag(page, MID.x - DIG_HALF, MID.y - DIG_HALF, MID.x + DIG_HALF, MID.y + DIG_HALF);
  await key(page, 'Escape'); // put the tool down: a click now selects and sends
  await key(page, 'Digit4');
  const bought = await sent();

  await key(page, 'Tab');
  await drag(page, MID.x, MID.y, MID.x, MID.y); // a click: down and up on the same spot
  const afterClick = await sent();
  await key(page, 'KeyX');
  const afterX = await sent();

  expect(bought.home).toBe(-1);
  expect(afterClick.home).toBeGreaterThanOrEqual(0);
  expect(afterClick.marked).toBe(true);
  expect(afterX.home).toBe(-1);
  expect(errors).toEqual([]);
});

test('a panel key works the moment its panel opens, before the panel has been drawn', async ({ page }) => {
  const errors = await open(page, `manual=1&seed=${SEED}&scene=play`);
  const held = (): Promise<boolean> => page.evaluate(() => (window.game!.state as { hold: boolean }).hold);

  // Open the market and press T with no picture drawn in between.
  await page.evaluate(() => { const g = window.game!; g.press('Digit7'); g.step(1, false); g.press('KeyT'); g.step(1, false); });

  expect(await held()).toBe(true);
  expect(errors).toEqual([]);
});

test('a drill rig bought in the fleet panel drills the hard rock, and Blast breaks it', async ({ page }) => {
  // The fleet panel's BUY button for drill rigs, in logical pixels (third row of the panel).
  const BUY_RIG = { x: 801, y: 453 }, ENOUGH_HOLES = 3, WAIT_STEPS = 400 * STEPS_PER_SECOND, CASH = 5_000_000;
  const errors = await open(page, `manual=1&seed=${SEED}&demo=200`);
  const rock = (): Promise<{ rigs: number; holes: number; blasts: number; clear: number; money: number; hard: number; broken: number }> => page.evaluate(() => {
    const p = window.game!.state as { drills: unknown[]; holeN: number; blasts: number; clear: number; money: number; plan: Uint8Array; loose: Uint8Array; h: Int8Array };
    let hard = 0, broken = 0;
    for (let i = 0; i < p.plan.length; i++) { if (p.plan[i] && !p.loose[i] && p.h[i] < 0) hard++; if (p.loose[i] === 2) broken++; }
    return { rigs: p.drills.length, holes: p.holeN, blasts: p.blasts, clear: p.clear, money: p.money, hard, broken };
  });
  /** Steps the mine until a count read off it reaches a number, or the wait runs out. */
  const until = (what: 'hard' | 'holes', n: number): Promise<void> => page.evaluate(([w, need, max]) => {
    const g = window.game!, p = g.state as { holeN: number; plan: Uint8Array; loose: Uint8Array; h: Int8Array };
    const count = (): number => { if (w === 'holes') return p.holeN; let k = 0; for (let i = 0; i < p.plan.length; i++) if (p.plan[i] && !p.loose[i] && p.h[i] < 0) k++; return k; };
    for (let s = 0; s < (max as number) && count() < (need as number); s++) g.step(1, false);
  }, [what, n, WAIT_STEPS]);

  // The starter mine digs down through the soft benches until hard rock shows.
  await until('hard', ENOUGH_HOLES);
  const stuck = await rock();
  await key(page, 'Digit9'); // nothing is drilled: the blast is refused
  const refused = await rock();

  await page.evaluate(cash => { (window.game!.state as { money: number }).money = cash; }, CASH);
  await key(page, 'Digit6');
  await drag(page, BUY_RIG.x, BUY_RIG.y, BUY_RIG.x, BUY_RIG.y);
  await key(page, 'Digit6');
  const bought = await rock();
  await until('holes', ENOUGH_HOLES);
  const drilled = await rock();
  await key(page, 'Digit9');
  const fired = await rock();

  expect(stuck.hard).toBeGreaterThanOrEqual(ENOUGH_HOLES);
  expect([refused.blasts, refused.rigs]).toEqual([0, 0]);
  expect(bought.rigs).toBe(1);
  expect(drilled.holes).toBeGreaterThanOrEqual(ENOUGH_HOLES);
  expect(fired.blasts).toBe(1);
  expect(fired.holes).toBe(0);
  expect(fired.broken).toBe(drilled.holes);
  expect(fired.clear).toBeGreaterThan(0);
  expect(drilled.money - fired.money).toBeGreaterThanOrEqual(config.blast_cost_fixed.value + drilled.holes * config.blast_cost_block.value);
  expect(errors).toEqual([]);
});

/** What the browser keeps of the mine: the cash, the time and the shovels of the game on screen. */
const kept = (page: Page): Promise<{ scene: string; money: number; t: number; shovels: number }> => page.evaluate(() => {
  const g = window.game!, p = g.state as { money: number; t: number; shovels: unknown[] };
  return { scene: g.scene, money: p.money, t: p.t, shovels: p.shovels.length };
});

/** This test loads the page three times, and each load builds the 3D site in a software renderer. */
const REOPEN_TIMEOUT_MS = 90_000;

test('a mine that was paused is offered on the title when the page is opened again, and N starts a new one', async ({ page }) => {
  const PLAYED_STEPS = 600;
  test.setTimeout(REOPEN_TIMEOUT_MS);
  await open(page, `manual=1&seed=${SEED}&scene=play`);
  await key(page, 'Digit4'); // a shovel: the saved mine is not the one a new game starts with
  await step(page, PLAYED_STEPS);
  await key(page, 'Space'); // pausing saves
  const left = await kept(page);

  const errors = await open(page, 'manual=1');
  const title = await page.evaluate(() => window.game!.scene);
  await key(page, 'Enter');
  const back = await kept(page);
  await open(page, 'manual=1');
  await key(page, 'KeyN');
  const fresh = await kept(page);

  expect(left).toMatchObject({ scene: 'pause', shovels: 1 });
  expect(title).toBe('title');
  expect(back.scene).toBe('play');
  expect(back.shovels).toBe(1);
  expect(back.money).toBeCloseTo(left.money - waitingCost(back.t - left.t), 0);
  expect(fresh).toMatchObject({ scene: 'play', shovels: 0 });
  expect(errors).toEqual([]);
});

/** What a waiting mine with one shovel costs to run for the given seconds: the plant and the shovel. */
function waitingCost(seconds: number): number {
  return seconds * (config.upkeep_plant.value + config.upkeep_shovel.value);
}

/** How bright the 3D view is, from 0 (black) to 255 (white), averaged over a small copy of it. */
function brightness(page: Page): Promise<number> {
  return page.evaluate(() => {
    window.game!.step(0, true); // draw now: a WebGL canvas forgets its picture once the page has shown it
    const view = document.getElementById('view') as HTMLCanvasElement, probe = document.createElement('canvas');
    probe.width = 64; probe.height = 36;
    const c = probe.getContext('2d')!;
    c.drawImage(view, 0, 0, probe.width, probe.height);
    const d = c.getImageData(0, 0, probe.width, probe.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
    return sum / (d.length / 4);
  });
}

test('L switches day and night off at night, the mine turns to daylight, and the choice is kept', async ({ page }) => {
  // From the starting hour to midnight: the rest of the daylight, then half the night.
  const c = { len: config.day_seconds.value, share: config.day_share.value, start: config.day_start_hour.value };
  const DAWN = 6, DUSK = 18;
  const toMidnight = c.len * (c.share * (DUSK - c.start) / (DUSK - DAWN) + (1 - c.share) / 2);
  test.setTimeout(REOPEN_TIMEOUT_MS);
  const errors = await open(page, `manual=1&seed=${SEED}&scene=play`);
  await step(page, Math.round(toMidnight * STEPS_PER_SECOND));
  const night = await brightness(page);

  await key(page, 'KeyL');
  const held = await brightness(page);
  await step(page, 30 * STEPS_PER_SECOND);
  const later = await brightness(page);
  await open(page, `manual=1&seed=${SEED}&scene=play`);
  await step(page, Math.round(toMidnight * STEPS_PER_SECOND));
  const reopened = await brightness(page);
  await key(page, 'KeyL'); // back on, so the next test opens on the usual day
  await step(page, 1, true);
  const backOn = await brightness(page);

  expect(held).toBeGreaterThan(night * 1.5);
  expect(Math.abs(later - held)).toBeLessThan(held * 0.1);
  expect(Math.abs(reopened - held)).toBeLessThan(held * 0.1);
  expect(backOn).toBeLessThan(held / 1.5);
  expect(errors).toEqual([]);
});
