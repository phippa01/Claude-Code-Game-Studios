// The time of day at the mine. The mine's own clock (seconds since it opened) is turned into
// an hour from 0 to 24. Daylight is stretched and the night squeezed, so most of the play
// is in the light. No browser in here. Design: design/game-brief.md (day and night).

/** The values the clock reads from data/config.json. */
export interface ClockCfg {
  /** Seconds of mine time for one whole day and night. */
  day_seconds: number;
  /** The part of that which is daylight, 06:00 to 18:00. */
  day_share: number;
  /** The hour a new mine starts at. */
  day_start_hour: number;
  /** The hour the mine stays at when day and night are switched off. */
  daylight_hour: number;
}

/** When the sun rises and sets. */
export const DAWN = 6, DUSK = 18;

/** The hour of the day, 0 to 24, at a time of the mine's clock. */
export function hourOf(t: number, c: ClockCfg): number {
  const start = (c.day_start_hour - DAWN) / (DUSK - DAWN) * c.day_share; // where in the cycle a new mine starts
  const u = (((t / c.day_seconds + start) % 1) + 1) % 1;
  const h = u < c.day_share ? DAWN + u / c.day_share * (DUSK - DAWN) : DUSK + (u - c.day_share) / (1 - c.day_share) * (24 - DUSK + DAWN);
  return h % 24;
}

/**
 * The hour to light the mine by: the turning clock, or, with day and night switched off, the
 * same daylight hour all the time. The mine's own clock runs on either way, so days still count.
 */
export function hourShown(t: number, c: ClockCfg, cycle: boolean): number {
  return cycle ? hourOf(t, c) : c.daylight_hour;
}

/** Which day of the mine it is, counting from 1 and turning over at midnight. */
export function dayOf(t: number, c: ClockCfg): number {
  const start = (c.day_start_hour - DAWN) / (DUSK - DAWN) * c.day_share;
  return 1 + Math.floor(t / c.day_seconds + start + (1 - c.day_share) / 2);
}

/** How high the sun stands: 1 overhead at noon, 0 at the horizon, below 0 at night (down to -1 at midnight). */
export function sunHeight(hour: number): number {
  return hour >= DAWN && hour <= DUSK ? Math.sin((hour - DAWN) / (DUSK - DAWN) * Math.PI) : -Math.sin((((hour - DUSK) + 24) % 24) / (24 - DUSK + DAWN) * Math.PI);
}

/** True when it is dark enough for lamps. */
export const isNight = (hour: number): boolean => sunHeight(hour) < 0.08;

/** The hour as a clock reads it: "09:30". */
export function fmtHour(hour: number): string {
  const m = Math.floor(hour * 60) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
