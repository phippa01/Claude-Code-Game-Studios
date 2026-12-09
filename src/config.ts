// Every tuning value, from data/config.json: each with value, min, max and step.
// The game reads them live through tune.<name>. The tweak panel is on the dev
// server only: no build has it.
import data from '../data/config.json';

interface Entry {
  value: number;
  min: number;
  max: number;
  step: number;
}

/** A tuning value's name: every key of data/config.json but the seed. */
export type Key = Exclude<keyof typeof data, 'seed'>;

/** The data file, as loaded. The tweak panel writes to the same object. */
export const CONFIG = data;

const entries = CONFIG as unknown as Record<string, Entry>;

/** Live reads: tune.belt_speed is CONFIG.belt_speed.value. */
export const tune = new Proxy({} as Record<Key, number>, { get: (_, k) => entries[k as string].value });

/** A live read by a name built at run time ('cost_' + type). */
export function tuneOf(name: string): number {
  return entries[name].value;
}

/** True when the data file has this value. */
export function hasTune(name: string): boolean {
  return !!entries[name];
}

if (import.meta.env.DEV) await import('./dev/tune');
