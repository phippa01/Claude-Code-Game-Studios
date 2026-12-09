// Playwright: the single-file build opened from disk, driven through the game-state hook
// (src/hook.ts), the keys and the mouse. npm run smoke runs only the @boot test.
// Design: design/game-brief.md (the 3D pit: mark the ore, mark a dump, buy a shovel and two
// trucks, ship contract 1).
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
  return page.evaluate(() => {
    const p = window.game!.state as { ore: Uint8Array; h: Int8Array };
    const cells = p.h.length, depth = p.ore.length / cells, width = 48;
    let sx = 0, sy = 0, n = 0;
    for (let i = 0; i < cells; i++) if (p.ore[i * depth]) { sx += i % width; sy += Math.floor(i / width); n++; }
    return { x: Math.round(sx / n) + 0.5, y: Math.round(sy / n) + 0.5 };
  });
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
