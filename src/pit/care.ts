// Machine care: wear, planned service, breakdowns and fuel. Every machine wears as it works.
// The more worn it is, the likelier it breaks down where it stands, which costs far more in
// money and lost time than a planned service. The player chooses how worn a machine may get
// before it is serviced (Pit.serviceAt): service too early and machines are always in the
// workshop, too late and they break. Haul trucks also burn fuel as they drive and fill up at
// the workshop. Nothing here is random at play time: breakdowns are rolled from the mine's
// seed, so the same seed and the same choices give the same game.

import type { Drill, Pit, PitCfg, Shovel, Truck } from './sim';

/** The kinds of machine that wear. */
export type Machine = 'truck' | 'shovel' | 'drill';
/** Why a machine is out of action: broken down, in for a planned service, out of fuel, or '' when it is fit to work. */
export type Why = '' | 'repair' | 'service' | 'fuel';

/** What every machine carries about its condition. */
export interface Condition {
  /** Wear since its last service, from 0 (fresh) to 1 (worn out). */
  wear: number;
  /** Seconds until it works again, or 0 when it is fit to work. */
  down: number;
  why: Why;
  /** Seconds it has worked in all: the clock its breakdowns are rolled on. */
  hours: number;
}

type Cared = Truck | Shovel | Drill;

/** How many times a standard machine's service and repair bills a machine's are: more for a large truck or shovel. */
export const careFactor = (c: PitCfg, m: Cared): number => ('big' in m && m.big ? c.big_care_factor : 1);

/** A new machine's condition. */
export const fresh = (): Condition => ({ wear: 0, down: 0, why: '', hours: 0 });

/** A repeatable number in 0..1 from the mine's seed, a machine's id and a second of its working life. */
function roll(seed: number, id: number, n: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(id + 1, 0xc2b2ae35) ^ Math.imul(n + 1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/**
 * The chance that a machine breaks down in a second of work, from its wear: nothing when it
 * is fresh, breakdown_rate when it is worn out, and rising with the cube of the wear between,
 * so the last stretch before worn out is by far the riskiest.
 */
export function breakdownChance(c: PitCfg, wear: number): number {
  return c.breakdown_rate * Math.min(1, Math.max(0, wear)) ** 3;
}

/** Pays for care (fuel, a service or a repair) and records it, so it shows in the running costs. */
export function charge(p: Pit, amount: number, what: keyof Pit['spent']): void {
  p.money -= amount; p.spent[what] += amount; p.books.care += amount; p.out[p.sec % 60] += amount;
}

/**
 * Wears a machine for dt seconds of work (hard is above 1 for heavy work, such as hauling a
 * load), and rolls once for each whole second it has worked to see whether it breaks down.
 * A breakdown stops it where it is for the repair time and is paid for on the spot.
 */
export function work(p: Pit, c: PitCfg, m: Cared, kind: Machine, dt: number, hard = 1): void {
  if (m.down > 0) return;
  const was = Math.floor(m.hours);
  m.hours += dt;
  m.wear = Math.min(1, m.wear + dt * hard / c[`wear_life_${kind}`]);
  const now = Math.floor(m.hours);
  if (now === was || roll(p.seed, m.id, now) >= breakdownChance(c, m.wear)) return;
  m.down = c[`repair_time_${kind}`]; m.why = 'repair'; m.note = 'Broken down: the repair crew is on its way';
  charge(p, c[`repair_cost_${kind}`] * careFactor(c, m), 'repair');
  p.breakdowns++; p.events.push('breakdown');
}

/**
 * Counts down a machine that is out of action. True while it is, including the step it comes
 * back on. A repaired machine comes back patched up (its wear no higher than repair_wear), a
 * serviced one as new, and a truck that ran dry with part of a tank.
 */
export function laidUp(c: PitCfg, m: Cared, dt: number): boolean {
  if (m.down <= 0) return false;
  m.down -= dt;
  if (m.down > 0) return true;
  m.down = 0;
  if (m.why === 'repair') m.wear = Math.min(m.wear, c.repair_wear);
  else if (m.why === 'service') m.wear = 0;
  else if (m.why === 'fuel' && 'fuel' in m) m.fuel = c.fuel_callout_fill;
  m.why = ''; m.note = '';
  return true;
}

/**
 * Starts a planned service on a shovel or a drill rig where it stands (the service crew
 * drives out to them) once its wear has reached the service point. True when one starts.
 */
export function serviceHere(p: Pit, c: PitCfg, m: Shovel | Drill, kind: 'shovel' | 'drill'): boolean {
  if (m.down > 0 || m.wear < p.serviceAt) return false;
  m.down = c[`service_time_${kind}`]; m.why = 'service'; m.note = 'Planned service';
  charge(p, c[`service_cost_${kind}`] * careFactor(c, m), 'service'); p.services++;
  return true;
}

/** True when an empty truck should call at the workshop before its next load: low on fuel, or due for service. */
export function wantsShop(p: Pit, c: PitCfg, tr: Truck): boolean {
  return tr.fuel <= c.fuel_reserve || tr.wear >= p.serviceAt;
}

/** Stops a truck whose tank is empty: it waits where it is for the fuel truck, and the call-out is paid for. */
export function runDry(p: Pit, c: PitCfg, tr: Truck): void {
  tr.down = c.fuel_callout_time; tr.why = 'fuel'; tr.note = 'Out of fuel: waiting for the fuel truck';
  charge(p, c.fuel_callout_cost, 'fuel');
}

/** Sets how worn a machine may get before it is serviced, kept to the steps and limits in the config. */
export function setServiceAt(p: Pit, c: PitCfg, wear: number): void {
  const steps = Math.round((Math.min(c.service_at_max, Math.max(c.service_at_min, wear)) - c.service_at_min) / c.service_at_step);
  p.serviceAt = Math.round((c.service_at_min + steps * c.service_at_step) * 1000) / 1000;
}

/** What care (fuel, services, repairs) has cost over the last minute, in $; early in a run, scaled up from what has passed. */
export function carePerMinute(p: Pit): number {
  return p.out.reduce((a, b) => a + b, 0) * 60 / Math.max(10, Math.min(60, p.t));
}

/** Every machine that is out of action now. */
export function laidUpNow(p: Pit): Cared[] {
  return [...p.shovels, ...p.trucks, ...p.drills].filter(m => m.down > 0);
}
