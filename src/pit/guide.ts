// The pit's guide: the job the player is on, its steps ticked off from what the mine has, and
// why it matters commercially. No browser in here. Design: design/game-brief.md.

import type { Guide, GuideStep } from '../game/guide';

/** A place the pit's guide points at. main3d.ts turns it into a position. */
export type PitMark = 'outcrop' | 'dumpSite' | 'pit' | 'plant';

/** What the guide needs to know about the mine. */
export interface PitFacts {
  order: number;
  won: boolean;
  /** Tonnes of ore to ship for the contract, as text. */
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
}

/** How many jobs the pit's guide has. */
export const PIT_JOBS = 3;

/** A guide card whose marks are places in the pit. */
export type PitGuide = Omit<Guide, 'marks' | 'steps'> & { marks: PitMark[]; steps: (Omit<GuideStep, 'marks'> & { marks: PitMark[] })[] };

const step = (text: string, done: boolean, tool: string | null, marks: PitMark[] = []): PitGuide['steps'][number] => ({ text, done, tool, marks });

/** The guide card for the mine as it stands. */
export function pitGuide(f: PitFacts): PitGuide {
  let job: { job: number; title: string; steps: PitGuide['steps']; then: string; thenTool: string | null; why: string[] };
  const match = ['A shovel waiting for trucks, or trucks queuing at a shovel,', 'is money standing still. Hover a machine to see how busy it is.'];
  if (f.won) {
    job = { job: PIT_JOBS, title: 'ALL CONTRACTS FILLED', steps: [], then: 'Keep mining: every train still pays.', thenTool: null, why: match };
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
  } else {
    job = {
      job: 3, title: 'MATCH THE FLEET',
      steps: [
        step('Run a second SHOVEL [4]', f.shovels >= 2, 'shovel'),
        step('Add HAUL TRUCKS [5] until a shovel is busy 3/4 of the time', f.shovelBusy >= 0.75, 'truck'),
      ],
      then: `Ship ${f.need} of ore. Sell trucks [6] if they queue.`, thenTool: null,
      why: match,
    };
  }
  const current = job.steps.findIndex(s => !s.done);
  const now = current >= 0 ? job.steps[current] : null;
  return { job: job.job, jobs: PIT_JOBS, title: job.title, steps: job.steps, current, then: job.then, why: job.why, tool: now ? now.tool : job.thenTool, marks: now ? now.marks : [] };
}
