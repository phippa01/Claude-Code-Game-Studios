// The service fleet's rounds: a water cart, a grader and light vehicles that drive between
// the park by the workshop, the working faces, the tips and the waste dump. They are there
// to make the site look lived in. They read the mine and never change it: no cost, no
// income, and nothing waits for them. They find their way with the haul trucks' own routing.

import type { Pit } from './sim';
import { PLANT, canDrive, cell, driveField, moveTime, pathFrom } from './terrain';
import type { GroundCfg } from './terrain';

/** What a service vehicle is: the water cart, the grader, or a light vehicle. */
export type ServiceKind = 'cart' | 'grader' | 'ute';

/** One service vehicle and the round it is on. */
export interface Service {
  kind: ServiceKind;
  /** The cell it parks on, and the cell it is on now. */
  home: number;
  at: number;
  /** The cells left to drive through, and how far it is toward the first of them (0 to 1). */
  path: number[];
  s: number;
  /** Seconds left to wait where it is. */
  wait: number;
  /** How many legs it has set out on: which stop comes next. */
  trips: number;
  /** Routes that could not be found in a row. */
  lost: number;
  /** Its speed against an empty haul truck's. */
  pace: number;
  /** How many cells short of a stop it pulls up, to keep clear of the machine working there. */
  short: number;
  /** Seconds it stays at each stop. */
  rest: number;
}

/** How many routes may fail in a row before a vehicle is put back on its park. */
export const LOST_MAX = 6;
/** Seconds a vehicle waits before it looks for a route again. */
const RETRY = 2;

/** A service vehicle parked on a cell, ready to set out after a wait. */
export function newService(kind: ServiceKind, x: number, y: number, pace: number, short: number, rest: number, wait = 0): Service {
  return { kind, home: cell(x, y), at: cell(x, y), path: [], s: 0, wait, trips: 0, lost: 0, pace, short, rest };
}

/**
 * The cells a vehicle visits in turn. The water cart goes by the crusher's tip, each shovel
 * and drill rig, the waste dump and the mill's coal tip, then home; the grader does the same
 * round the other way; a light vehicle calls on each machine and comes home between calls,
 * and goes to machines that are out of action before any other.
 */
export function serviceStops(d: Service, p: Pit): number[] {
  const faces = [...p.shovels, ...p.drills].map(o => cell(o.x, o.y)), tip = cell(PLANT.tip.x - 1, PLANT.tip.y + 2), dump = p.dump.findIndex(v => v > 0);
  if (d.kind === 'ute') {
    const calls = [...p.shovels, ...p.drills, ...p.trucks].filter(o => o.down > 0).map(o => cell(o.x, o.y)), round = calls.length ? calls : faces;
    return round.length ? round.flatMap(c => [c, d.home]) : [tip, d.home];
  }
  const all = [tip, ...faces];
  if (dump >= 0) all.push(dump);
  if (p.mill) all.push(cell(PLANT.coalTip.x - 1, PLANT.coalTip.y + 2));
  all.push(d.home);
  return d.kind === 'grader' ? all.reverse() : all;
}

/** Moves a service vehicle along its round by dt seconds. The mine is read, never changed. */
export function stepService(d: Service, p: Pit, c: GroundCfg, dt: number): void {
  if (d.wait > 0) { d.wait -= dt; return; }
  if (!d.path.length) { // pick the next stop and find the way there
    const stops = serviceStops(d, p), to = stops[d.trips++ % stops.length];
    const path = to === d.at ? null : pathFrom(driveField(p, d.at, false, c), to);
    d.path = path ? path.slice(0, Math.max(0, path.length - (to === d.home ? 0 : d.short))) : [];
    d.s = 0;
    if (d.path.length) { d.lost = 0; return; }
    d.wait = RETRY;
    if (to !== d.at && !path && ++d.lost >= LOST_MAX) { d.at = d.home; d.lost = 0; } // cut off (dug round, say): back to the park
    return;
  }
  if (!canDrive(p, d.at, d.path[0])) { d.path = []; d.s = 0; return; } // the ground has changed under the route
  d.s += dt * d.pace / moveTime(p, d.at, d.path[0], false, c);
  if (d.s >= 1) {
    d.at = d.path.shift()!;
    if (d.path.length) d.s = Math.min(1, d.s - 1); else { d.s = 0; d.wait = d.rest; }
  }
}
