// Where the mine's cells sit in the 3D world.

import { NX, NY } from '../pit/terrain';
import type { GroundCfg } from '../pit/terrain';

/** A cell's width and a bench's height, in world units. */
export const CELL = 3, BENCH = 1.4;
/** World x of a cell column's west edge, and world z of a row's north edge. Fractions of a cell work too. */
export const wx = (x: number): number => (x - NX / 2) * CELL, wz = (y: number): number => (y - NY / 2) * CELL;

/** What the view needs each frame besides the mine itself: the time, what the player is pointing at, and the sizes the config sets. */
export interface ViewFrame {
  /** Seconds, for animation. */
  time: number;
  /** The hour of the day, 0 to 24: where the sun is, and whether the lamps are lit. */
  hour: number;
  /** Show the orebody and the coal seam under the ground. */
  survey: boolean;
  /** The cell under the mouse, or -1. */
  hover: number;
  /** A box being dragged, in cells, and what it will do. */
  box: { x0: number; y0: number; x1: number; y1: number; kind: 'dig' | 'dump' | 'erase' } | null;
  /** The id of the shovel or truck the player has selected, or -1. */
  select: number;
  /** Marked areas to light up while a machine is selected: the one it is sent to, and the one the mouse is over. */
  areas: { home: number[]; aim: number[] };
  /** How hard the camera shakes, 0 to 1: a blast has just gone off. */
  shake: number;
  /** How fast machines drive over the ground: the service fleet finds its way with the haul trucks' own rules. */
  ground: GroundCfg;
  /** Seconds a rig takes to drill a block, for its drill string. */
  drillTime: number;
  /** Seconds a standard shovel takes to put a load on a truck, and how many times as fast a large one is: for the swing of the bucket. */
  loadTime: number;
  bigRate: number;
  hopperSize: number;
  yardSize: number;
  trainSize: number;
  trainTravel: number;
  conveyorTime: number;
  coalBunker: number;
  steelYard: number;
}
