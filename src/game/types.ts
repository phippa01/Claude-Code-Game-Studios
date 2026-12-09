// The game's types. No browser in this folder: Vitest runs it in Node.

/**
 * Objects the game builds field by field, kind by kind: buildings (belt, splitter, road,
 * drill, bay, crusher, mill, dock, rail), trucks, drag and pan gestures, and the effect
 * lists (fly, fx, pops). Typing each kind is still to do.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Loose = any;

/** What rides a belt, fills a truck and sells at the dock. */
export type Kind = 'ore' | 'coal' | 'crushed' | 'steel';

/** A mouse event, recorded by the handlers and applied on the step. */
export interface Action {
  t: 'down' | 'up' | 'move' | 'wheel';
  x: number;
  y: number;
  /** The mouse button, on down and up. */
  b?: number;
  /** The wheel's direction, on wheel. */
  d?: number;
}

/** The banner shown when an order is filled. */
export interface Banner {
  t: number;
  title: string;
  sub: string;
}

/** Everything a run holds; reset() builds it. */
export interface State {
  t: number;
  score: number;
  gained: string;
  money: number;
  /** One byte per tile: 0 dirt, 1 iron ore, 2 coal. */
  res: Uint8Array;
  /** What is built on each tile, or null. */
  occ: Loose[];
  b: Loose[];
  trucks: Loose[];
  byId: Map<number, Loose>;
  nextId: number;
  order: number;
  prog: number;
  unlocked: Set<string>;
  shipped: Record<Kind, number>;
  earned: number;
  spentRun: number;
  broke: boolean;
  /** Income per second of the last minute, a ring of 60 buckets. */
  inc: number[];
  sec: number;
  flags: { hand: number; beltSold: boolean; crushedSold: boolean; steelSold: boolean };
  fly: Loose[];
  fx: Loose[];
  pops: Loose[];
  popAcc: number;
  popT: number;
  banner: Banner | null;
  won: boolean;
  handT: number;
}
