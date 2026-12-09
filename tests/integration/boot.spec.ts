// Playwright: the single-file build opened from disk, driven through the
// game-state hook (src/hook.ts) and the mouse. npm run smoke runs only the @boot test.
// Design: design/game-brief.md (first minute: dig by hand, place an excavator, belt it to
// the rail dock, fill order 1).
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const config = JSON.parse(readFileSync('data/config.json', 'utf8'));
const build = (query: string): string => `${pathToFileURL(resolve('dist-single/index.html')).href}?${query}`;

// The game draws 1280x720 logical pixels and the map in 32 px tiles. On the opening view
// the camera sits against the map's right and bottom edges, which puts tile (tx, ty)'s
// middle at this logical point.
const LOGICAL_W = 1280, LOGICAL_H = 720, TILE = 32;
const tileAt = (tx: number, ty: number): { x: number; y: number } => ({ x: tx * TILE - 624, y: ty * TILE - 201 });

// The reference replay's opening: an ore tile to dig, an excavator on the ore beside it,
// and a belt from the excavator to the rail dock.
const ORE_TILE = tileAt(46, 19);
const DRILL_TILE = tileAt(45, 17);
const BELT_ROW = 18, BELT_FROM = 47, BELT_TO = 54;
const HAND_DIGS = 4;

interface Summary {
  scene: string; t: number; money: number; order: number; prog: number; hand: number;
  shipped: Record<string, number>; unlocked: string[]; buildings: Record<string, number>;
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

/** Runs n steps of the game without drawing. */
const step = (page: Page, n: number): Promise<void> => page.evaluate(k => window.game!.step(k, false), n);

/** Clicks a logical point of the game, wherever the page has scaled the canvas to. */
async function click(page: Page, p: { x: number; y: number }): Promise<void> {
  const box = (await page.locator('#game').boundingBox())!;
  await page.mouse.click(box.x + p.x * box.width / LOGICAL_W, box.y + p.y * box.height / LOGICAL_H);
  await step(page, 1);
}

/** Taps a key for one step. */
async function key(page: Page, code: string): Promise<void> {
  await page.evaluate(c => { window.game!.press(c); window.game!.step(1, false); }, code);
}

/** What the run is asserted on: the plain numbers of the state. */
function summary(page: Page): Promise<Summary> {
  return page.evaluate(() => {
    const g = window.game!;
    const s = g.state as {
      t: number; money: number; order: number; prog: number; flags: { hand: number };
      shipped: Record<string, number>; unlocked: Set<string>; b: { type: string }[];
    };
    const buildings: Record<string, number> = {};
    for (const o of s.b) buildings[o.type] = (buildings[o.type] ?? 0) + 1;
    return {
      scene: g.scene, t: s.t, money: s.money, order: s.order, prog: s.prog, hand: s.flags.hand,
      shipped: { ...s.shipped }, unlocked: [...s.unlocked].sort(), buildings,
    };
  });
}

test('boots to the title screen with no errors @boot', async ({ page }) => {
  const errors = await open(page, 'manual=1');
  expect(await page.evaluate(() => window.game!.scene)).toBe('title');
  const size = await page.locator('#game').boundingBox();
  expect(size && size.width > 0 && size.height > 0).toBe(true);
  expect(errors).toEqual([]);
});

test('a scripted first minute fills order 1, and the same seed repeats it exactly', async ({ page }) => {
  // ?manual=1 stops the loop, so only step() moves the game: one mechanism, no fake clock.
  async function run(): Promise<{ start: Summary; dug: Summary; built: Summary; end: Summary; errors: string[] }> {
    const errors = await open(page, 'manual=1&seed=7');
    await key(page, 'Enter');
    await step(page, 1); // the first step of a run settles the camera on the opening view
    const start = await summary(page);

    // Dig by hand: one click each time the cooldown has run out, then let the ore reach the dock.
    const cooldownSteps = Math.ceil(config.hand_cooldown.value * 60) + 1;
    for (let i = 0; i < HAND_DIGS; i++) { await click(page, ORE_TILE); await step(page, cooldownSteps); }
    await step(page, 120);
    const dug = await summary(page);

    // An excavator on the ore, and a belt from it to the rail dock.
    await key(page, 'Digit1');
    await click(page, DRILL_TILE);
    await key(page, 'Digit2');
    for (let tx = BELT_FROM; tx <= BELT_TO; tx++) await click(page, tileAt(tx, BELT_ROW));
    await key(page, 'KeyQ');
    const built = await summary(page);

    await step(page, 60 * 60);
    return { start, dug, built, end: await summary(page), errors };
  }

  const first = await run();
  expect(first.errors).toEqual([]);

  expect(first.start.scene).toBe('play');
  expect(first.start.money).toBe(config.start_money.value);
  expect(first.start.unlocked).toEqual(['belt', 'drill']);

  // Hand-dug ore sells at the ore price; nothing costs money yet.
  expect(first.dug.hand).toBe(HAND_DIGS);
  expect(first.dug.shipped.ore).toBe(HAND_DIGS);
  expect(first.dug.money).toBe(config.start_money.value + HAND_DIGS * config.price_ore.value);

  // Building costs its price, and the belt reaches from the excavator to the dock.
  expect(first.built.buildings.drill).toBe(1);
  expect(first.built.buildings.belt).toBe(BELT_TO - BELT_FROM + 1);
  const spent = config.cost_drill.value + (BELT_TO - BELT_FROM + 1) * config.cost_belt.value;
  expect(first.dug.money - first.built.money).toBeGreaterThanOrEqual(spent);
  expect(first.dug.money - first.built.money).toBeLessThan(spent + 1); // plus under a second of upkeep

  // A minute of the excavator fills order 1 and unlocks the truck chain.
  expect(first.end.shipped.ore).toBeGreaterThanOrEqual(config.order1_count.value);
  expect(first.end.order).toBe(1);
  expect(first.end.unlocked).toEqual(['bay', 'belt', 'crusher', 'drill', 'road', 'truck']);

  expect(await run()).toEqual(first);
});
