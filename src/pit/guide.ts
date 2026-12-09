// The pit's guide: the job the player is on, its steps ticked off from what the mine has, and
// why it matters commercially. No browser in here. Design: design/game-brief.md.

import type { Guide, GuideStep } from '../game/guide';

/** A place the pit's guide points at. main3d.ts turns it into a position. */
export type PitMark = 'outcrop' | 'dumpSite' | 'pit' | 'plant' | 'coal' | 'mill';

/** What the guide needs to know about the mine. */
export interface PitFacts {
  order: number;
  won: boolean;
  /** Tonnes to ship for the contract (ore, or steel on the last one), as text. */
  need: string;
  /** Ore that shows at the surface is inside the ground marked to dig, or ore has been dug. */
  digMarked: boolean;
  dumpMarked: boolean;
  shovels: number;
  trucks: number;
  surveySeen: boolean;
  /** Benches down the deepest part of the pit is. */
  depth: number;
  /** The share of the last half minute the busiest shovel spent loading, 0 to 1. */
  shovelBusy: number;
  /** Waste moved for each load of ore, as text. */
  strip: string;
  /** Levels bought across the crusher, the stockyard and the load-out. */
  upgrades: number;
  /** The steel mill is built. */
  mill: boolean;
  /** Coal is inside the ground marked to dig, or coal has been dug. */
  coalMarked: boolean;
  /** How many times an ore load's price a steel load sells for, as text. */
  steelWorth: string;
  /** Drill rigs owned, and blasts fired so far. */
  drills: number;
  blasts: number;
  /** The bench the hard rock starts at: the first one a shovel cannot dig without a blast. */
  hardBench: number;
  /** Marked ground a shovel could dig now if its hard rock were broken. */
  hardWaiting: boolean;
  /** Machines that have broken down so far, and whether the player has looked at Maintenance since the first. */
  breakdowns: number;
  careSeen: boolean;
}

/** How many jobs the pit's guide has. */
export const PIT_JOBS = 4;

/** A guide card whose marks are places in the pit. */
export type PitGuide = Omit<Guide, 'marks' | 'steps'> & { marks: PitMark[]; steps: (Omit<GuideStep, 'marks'> & { marks: PitMark[] })[] };

const step = (text: string, done: boolean, tool: string | null, marks: PitMark[] = []): PitGuide['steps'][number] => ({ text, done, tool, marks });

/** The guide card for the mine as it stands. */
export function pitGuide(f: PitFacts): PitGuide {
  let job: { job: number; title: string; steps: PitGuide['steps']; then: string; thenTool: string | null; why: string[] };
  if (f.hardWaiting && f.blasts === 0) {
    // whatever the contract, the first hard rock stops the shovels: this card stays until the first blast
    job = {
      job: f.won ? PIT_JOBS : Math.min(PIT_JOBS, f.order + 1), title: 'HARD ROCK',
      steps: [
        step(`Bench ${f.hardBench} down is too hard to dig: buy a DRILL RIG in FLEET [6]`, f.drills > 0, 'fleet'),
        step('When the rig has drilled a pattern of blocks, fire the BLAST [9]', false, 'blast', ['pit']),
      ],
      then: '', thenTool: null,
      why: ['A rig drills the rock and a blast breaks it for the shovels. Every', 'blast stops the pit: a few big ones cost less than many small.'],
    };
  } else if (f.breakdowns > 0 && !f.careSeen) {
    // the first breakdown: where the player sets how the fleet is looked after
    job = {
      job: f.won ? PIT_JOBS : Math.min(PIT_JOBS, f.order + 1), title: 'A BREAKDOWN',
      steps: [step('A machine has broken down. Open FLEET [6] and look at Maintenance', false, 'fleet')],
      then: '', thenTool: null,
      why: ['Machines wear as they work. Service them early and they stand in the', 'workshop more; leave it late and they break down, which costs far more.'],
    };
  } else if (f.won) {
    job = {
      job: PIT_JOBS, title: 'LOAD THE SHIPS', steps: [], then: `The ship in port wants ${f.need} before it sails: load it for the bonus.`, thenTool: null,
      why: ['Press G: a second, richer orebody lies buried in the south-west.', 'It is a long haul from the plant, where a 400 t truck earns its price.'],
    };
  } else if (f.order <= 0) {
    job = {
      job: 1, title: 'OPEN THE PIT',
      steps: [
        step('Pick MARK DIG [1] and drag a box over the dark ore at the surface', f.digMarked, 'dig', ['outcrop']),
        step('Pick WASTE DUMP [2] and drag a box on ground clear of the ore', f.dumpMarked, 'dump', ['dumpSite']),
        step('Buy a SHOVEL [4] to dig and load', f.shovels > 0, 'shovel'),
        step('Buy two HAUL TRUCKS [5] to carry it away', f.trucks >= 2, 'truck'),
      ],
      then: `Ship ${f.need} of ore by train. F speeds up time.`, thenTool: null,
      why: ['Ore earns nothing until it is on the train. Waste rock goes', 'to the dump: it costs the same to move and earns nothing.'],
    };
  } else if (f.order === 1) {
    job = {
      job: 2, title: 'GO DEEPER',
      steps: [
        step('Press G to see the orebody under the ground', f.surveySeen, null),
        step('Widen the dig area over it: MARK DIG [1] a bigger box', f.depth >= 2, 'dig', ['pit']),
        step('Take the pit down to bench 3', f.depth >= 3, 'dig', ['pit']),
      ],
      then: `Ship ${f.need} of ore.`, thenTool: null,
      why: ['A wall can only step down one bench at a time, so a deeper pit', `must be a wider one. Your strip ratio (waste per ore) is ${f.strip}.`],
    };
  } else if (f.order === 2) {
    job = {
      job: 3, title: 'MATCH THE FLEET',
      steps: [
        step('Run a second SHOVEL [4]', f.shovels >= 2, 'shovel'),
        step('Add HAUL TRUCKS [5] until a shovel is busy 3/4 of the time', f.shovelBusy >= 0.75, 'truck'),
        step('Open PLANT [8] and upgrade the stage that holds the mine back', f.upgrades > 0, 'plant', ['plant']),
      ],
      then: `Ship ${f.need} of ore. Sell trucks in FLEET [6] if they queue.`, thenTool: null,
      why: ['A mine moves only as fast as its slowest stage: the shovels,', 'the trucks, the crusher, the stockyard or the train.'],
    };
  } else {
    job = {
      job: 4, title: 'MAKE STEEL',
      steps: [
        step('Open PLANT [8] and build the STEEL MILL', f.mill, 'plant', ['mill']),
        step('Press G: teal is coal. MARK DIG [1] a box over the coal seam', f.coalMarked, 'dig', ['coal']),
      ],
      then: `Ship ${f.need} of steel. The mill takes its ore from the stockyard.`, thenTool: null,
      why: [`Two loads of ore and one of coal make a load of steel worth ${f.steelWorth}`, 'a load of ore: the money is in what you make from the ore.'],
    };
  }
  const current = job.steps.findIndex(s => !s.done);
  const now = current >= 0 ? job.steps[current] : null;
  return { job: job.job, jobs: PIT_JOBS, title: job.title, steps: job.steps, current, then: job.then, why: job.why, tool: now ? now.tool : job.thenTool, marks: now ? now.marks : [] };
}
