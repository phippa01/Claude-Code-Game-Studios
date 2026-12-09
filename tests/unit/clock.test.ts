// Vitest: the time of day at the mine, in Node with no browser.
// Design: design/game-brief.md (day and night).
import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import { DAWN, DUSK, dayOf, fmtHour, hourOf, hourShown, isNight, sunHeight } from '../../src/pit/clock';
import type { ClockCfg } from '../../src/pit/clock';

const cfg: ClockCfg = { day_seconds: config.day_seconds.value, day_share: config.day_share.value, day_start_hour: config.day_start_hour.value, daylight_hour: config.daylight_hour.value };
const NOON = 12, MIDNIGHT = 0;

describe('the time of day', () => {
  it('starts a new mine at the hour the config sets', () => {
    expect(hourOf(0, cfg)).toBeCloseTo(cfg.day_start_hour);
  });

  it('comes back to the same hour after one whole day', () => {
    expect(hourOf(cfg.day_seconds, cfg)).toBeCloseTo(hourOf(0, cfg));
  });

  it('spends more of the day in the light than in the dark', () => {
    let light = 0, dark = 0;
    for (let t = 0; t < cfg.day_seconds; t++) { const h = hourOf(t, cfg); if (h >= DAWN && h < DUSK) light++; else dark++; }
    expect(light / (light + dark)).toBeCloseTo(cfg.day_share, 2);
    expect(light).toBeGreaterThan(dark);
  });

  it('always moves forward, and never leaves 0 to 24', () => {
    let was = hourOf(0, cfg);
    for (let t = 1; t < cfg.day_seconds * 2; t++) {
      const h = hourOf(t, cfg);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(24);
      expect(h > was || was - h > 12).toBe(true); // forward, or round midnight
      was = h;
    }
  });
});

describe('the day count', () => {
  it('starts at day 1 and turns over at midnight', () => {
    expect(dayOf(0, cfg)).toBe(1);
    let turned = -1;
    for (let t = 1; t < cfg.day_seconds && turned < 0; t++) if (dayOf(t, cfg) === 2) turned = t;
    expect(hourOf(turned - 1, cfg)).toBeGreaterThan(23);
    expect(hourOf(turned, cfg)).toBeLessThan(1);
    expect(dayOf(turned + cfg.day_seconds, cfg)).toBe(3);
  });
});

describe('the sun', () => {
  it('is overhead at noon, on the horizon at dawn and dusk, and furthest down at midnight', () => {
    expect(sunHeight(NOON)).toBeCloseTo(1);
    expect(sunHeight(DAWN)).toBeCloseTo(0);
    expect(sunHeight(DUSK)).toBeCloseTo(0);
    expect(sunHeight(MIDNIGHT)).toBeCloseTo(-1);
  });

  it('calls it night only when the sun is down or nearly down', () => {
    expect(isNight(NOON)).toBe(false);
    expect(isNight(MIDNIGHT)).toBe(true);
    expect(isNight(DUSK + 1)).toBe(true);
    expect(isNight(DAWN + 2)).toBe(false);
  });
});

describe('the clock on screen', () => {
  it('writes the hour as hours and minutes', () => {
    expect(fmtHour(9.5)).toBe('09:30');
    expect(fmtHour(0)).toBe('00:00');
    expect(fmtHour(23.99)).toBe('23:59');
  });
});

describe('day and night switched off', () => {
  /** Every minute of two whole days of the mine. */
  const twoDays = Array.from({ length: 2 * cfg.day_seconds / 60 }, (_, n) => n * 60);

  it('holds the hour at the daylight hour the config sets, through what would be the night', () => {
    const night = twoDays.find(t => isNight(hourOf(t, cfg)))!;

    expect(isNight(hourOf(night, cfg))).toBe(true);
    for (const t of twoDays) expect(hourShown(t, cfg, false)).toBe(cfg.daylight_hour);
    expect(isNight(cfg.daylight_hour)).toBe(false);
  });

  it('follows the turning clock when it is on', () => {
    for (const t of twoDays) expect(hourShown(t, cfg, true)).toBe(hourOf(t, cfg));
  });

  it('still counts the days, which ships and quarters run on', () => {
    expect(dayOf(3 * cfg.day_seconds, cfg)).toBe(dayOf(0, cfg) + 3);
  });
});
