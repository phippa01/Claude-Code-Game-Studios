// The run's state and the questions the rest of the game asks of the map.

import { idx, inMap } from './rules';
import type { Loose, State } from './types';

/** The current run. reset() replaces it through setState. */
export let state: State;

/** Replaces the run's state. */
export function setState(s: State): void {
  state = s;
}

/** What is built on this tile, or null. */
export function occAt(x: number, y: number): Loose {
  return inMap(x, y) ? state.occ[idx(x, y)] : null;
}

/** What is in the ground here: 0 dirt, 1 iron ore, 2 coal. */
export function resAt(x: number, y: number): number {
  return inMap(x, y) ? state.res[idx(x, y)] : 0;
}

/** True when a haul road is on this tile. */
export function isRoad(x: number, y: number): boolean {
  const o = occAt(x, y);
  return !!o && o.type === 'road';
}

/** The building or truck with this id. */
export function byId(id: number): Loose {
  return state.byId.get(id);
}
