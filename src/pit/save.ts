// Saving a mine as text and reading it back. The ground under the mine (the orebody, the
// plant's footprint) is rebuilt from the seed, so only what the player has changed is kept.
// No browser in here: main3d.ts decides where the text is stored.

import type { Pit, PitCfg } from './sim';
import { newPit } from './sim';

/** The save's layout. A save with another number is not read: the mine starts afresh. */
export const SAVE_VERSION = 1;

/** The parts of a mine that come from its seed alone, and so are not saved. */
const FROM_SEED = ['ore', 'rich', 'solid', 'keep'] as const;
const ARRAYS = { Int8Array, Uint8Array, Uint16Array } as const;

/** Number arrays and sets have no JSON form of their own: they are wrapped with their kind. */
function pack(_key: string, v: unknown): unknown {
  for (const [name, type] of Object.entries(ARRAYS)) if (v instanceof type) return { $a: name, d: Array.from(v as Uint8Array) };
  return v instanceof Set ? { $s: [...v] } : v;
}
function unpack(_key: string, v: unknown): unknown {
  if (v && typeof v === 'object') {
    const o = v as Partial<{ $a: keyof typeof ARRAYS; d: number[]; $s: number[] }>;
    if (o.$a && o.$a in ARRAYS && Array.isArray(o.d)) return new ARRAYS[o.$a](o.d);
    if (Array.isArray(o.$s)) return new Set(o.$s);
  }
  return v;
}

/** The mine as text. */
export function savePit(p: Pit): string {
  const kept: Record<string, unknown> = { ...p, events: [] };
  for (const k of FROM_SEED) delete kept[k];
  return JSON.stringify({ version: SAVE_VERSION, pit: kept }, pack);
}

/** The kind of a value, close enough to tell a save that fits this game from one that does not. */
function kind(v: unknown): string {
  return v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'object' ? (v as object).constructor.name : typeof v;
}

/**
 * A mine read back from text, or null when the text is not a save this game can use: not
 * JSON, another version, or missing something a mine has now (a save from an older game).
 */
export function loadPit(text: string, c: PitCfg): Pit | null {
  let data: { version?: number; pit?: Record<string, unknown> };
  try { data = JSON.parse(text, unpack) as typeof data; } catch { return null; }
  if (!data || data.version !== SAVE_VERSION || !data.pit || typeof data.pit.seed !== 'number') return null;
  const fresh = newPit(c, data.pit.seed) as unknown as Record<string, unknown>, got = data.pit;
  for (const k of Object.keys(fresh)) {
    if ((FROM_SEED as readonly string[]).includes(k)) continue;
    if (!(k in got)) return null;
    // a slot that may be empty (the banner, the last blast, a ship) can hold either; anything else must be the same kind of thing
    const a = kind(fresh[k]), b = kind(got[k]);
    if (a !== b && a !== 'null' && b !== 'null') return null;
    if (ArrayBuffer.isView(fresh[k]) && (got[k] as Uint8Array).length !== (fresh[k] as Uint8Array).length) return null;
    fresh[k] = got[k];
  }
  return fresh as unknown as Pit;
}
