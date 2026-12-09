// The guide: the job the player is on, its steps ticked off from what the mine has, and one
// line of why it matters commercially. No browser in here; main.ts gathers the facts and
// draws the card. Design: design/game-brief.md (Features: the step-by-step guide).

/** What the guide needs to know about the mine. Gathered each frame by main.ts. */
export interface GuideFacts {
  /** The order being filled, 0-3, and whether all are done. */
  order: number;
  won: boolean;
  /** How many of the order's goods to ship. */
  need: number;
  handDug: boolean;
  oreDrill: boolean;
  beltSold: boolean;
  hasCrusher: boolean;
  crusherBelted: boolean;
  hasBay: boolean;
  bayFed: boolean;
  roadLinked: boolean;
  trucks: number;
  coalDrill: boolean;
  mills: number;
  steelSold: boolean;
  hasSplitter: boolean;
  /** Prices and costs quoted in the text, already in whole dollars. */
  priceOre: number;
  priceCrushed: number;
  priceSteel: number;
  crusherCostMin: number;
  truckCostMin: number;
  millIron: number;
  millCoal: number;
}

/** A place on the map a step points at. main.ts turns it into a position. */
export type Mark = 'ore' | 'pit' | 'coal' | 'dock' | 'drillOut' | 'crusherOut' | 'bay' | 'crusher' | 'road' | 'mill';

/** One step of a job. */
export interface GuideStep {
  text: string;
  done: boolean;
  /** The toolbar building this step uses, to make it glow. */
  tool: string | null;
  marks: Mark[];
}

/** The card: which job of how many, its steps, and what to do once they are ticked. */
export interface Guide {
  job: number;
  jobs: number;
  title: string;
  steps: GuideStep[];
  /** The first step not yet done; -1 when all are. */
  current: number;
  /** What is left once every step is ticked: fill the order. */
  then: string;
  /** Why this job matters, in one or two short lines. */
  why: string[];
  /** The toolbar building to glow now, and the places to mark now. */
  tool: string | null;
  marks: Mark[];
}

/** How many jobs the guide has. */
export const GUIDE_JOBS = 5;

interface Job { job: number; title: string; steps: GuideStep[]; then: string; thenTool: string | null; why: string[] }

const step = (text: string, done: boolean, tool: string | null, marks: Mark[] = []): GuideStep => ({ text, done, tool, marks });

function jobFor(f: GuideFacts): Job {
  const bottleneck = ['Profit per minute is set by your slowest step.', 'More machines anywhere else only add running cost.'];
  if (f.won) {
    return { job: GUIDE_JOBS, title: 'ALL CONTRACTS FILLED', steps: [], then: 'Keep growing the mine: every plate still sells.', thenTool: null, why: bottleneck };
  }
  if (f.order <= 0) {
    return {
      job: 1, title: 'FIRST ORE TO THE RAIL',
      steps: [
        step('Click the rust-red iron ore to dig it by hand', f.handDug || f.oreDrill, null, ['ore']),
        step('Pick EXCAVATOR [1] and place it on the ore', f.oreDrill, 'drill', ['ore']),
        step('Drag BELT [2] from its yellow outlet to the RAIL DOCK', f.beltSold, 'belt', ['drillOut', 'dock']),
      ],
      then: `Ship ${f.need} iron ore. More excavators ship it faster.`, thenTool: 'drill',
      why: ['You are paid for ore on the train, not ore in the ground.', 'Everything between the pit and the rail is cost.'],
    };
  }
  if (f.order === 1 && !(f.hasCrusher && f.crusherBelted)) {
    return {
      job: 2, title: 'CRUSH IT',
      steps: [
        step('Build a ROM CRUSHER [6] near the rail dock', f.hasCrusher, 'crusher'),
        step('Drag BELT [2] from its yellow outlet to the RAIL DOCK', f.hasCrusher && f.crusherBelted, 'belt', ['crusherOut', 'dock']),
      ],
      then: '', thenTool: null,
      why: [`ROM is run-of-mine: ore straight from the pit. Crushed, it sells for $${f.priceCrushed}`, `against $${f.priceOre} raw, but the crusher costs $${f.crusherCostMin} a minute to run.`],
    };
  }
  if (f.order === 1) {
    return {
      job: 3, title: 'LOAD AND HAUL',
      steps: [
        step('Build a LOADING BAY [3] in the big pit to the west', f.hasBay, 'bay', ['pit']),
        step('Point an EXCAVATOR [1] into the bay (R rotates it)', f.hasBay && f.bayFed, 'drill', ['bay']),
        step('Drag HAUL ROAD [4] from beside the bay to beside the crusher', f.roadLinked, 'road', ['bay', 'crusher']),
        step('Buy a HAUL TRUCK [5] and click it onto the road', f.trucks > 0, 'truck', ['road']),
      ],
      then: `Ship ${f.need} crushed ore. Add a truck only if the crusher sits idle.`, thenTool: 'truck',
      why: [`A truck costs $${f.truckCostMin} a minute, loaded or empty.`, 'Too few and the pit backs up. Too many and they queue.'],
    };
  }
  if (f.order === 2) {
    return {
      job: 4, title: 'MAKE STEEL',
      steps: [
        step('Place an EXCAVATOR [1] on the black coal seam', f.coalDrill, 'drill', ['coal']),
        step('Build a STEEL MILL [7]', f.mills > 0, 'mill'),
        step('Belt crushed ore and coal into the mill, and its steel to the dock', f.steelSold, 'belt', ['mill', 'dock']),
      ],
      then: `Ship ${f.need} steel plates. The sign on a mill shows what it is missing.`, thenTool: null,
      why: [`A steel plate sells for $${f.priceSteel}. Each takes ${f.millIron} crushed ore and ${f.millCoal} coal,`, 'so the mill only earns when both arrive.'],
    };
  }
  return {
    job: 5, title: 'THE STEELWORKS CONTRACT',
    steps: [
      step('Build a second STEEL MILL [7]', f.mills >= 2, 'mill'),
      step('Share one belt between mills with a SPLITTER [8]', f.hasSplitter, 'splitter'),
    ],
    then: `Ship ${f.need} steel plates. A warning sign marks your bottleneck.`, thenTool: null,
    why: bottleneck,
  };
}

/** The guide card for the mine as it stands. */
export function guideFor(f: GuideFacts): Guide {
  const j = jobFor(f);
  const current = j.steps.findIndex(s => !s.done);
  const now = current >= 0 ? j.steps[current] : null;
  return {
    job: j.job, jobs: GUIDE_JOBS, title: j.title, steps: j.steps, current, then: j.then, why: j.why,
    tool: now ? now.tool : j.thenTool, marks: now ? now.marks : [],
  };
}
