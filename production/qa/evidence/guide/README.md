# Evidence: the step-by-step guide

Feature: a job card with ticked steps, a one-line why, and markers on the map.
Design: `design/game-brief.md` (Features). Rule: `guideFor` in `src/game/guide.ts`, under test
in `tests/unit/guide.test.ts`.

Reported from play: "it wasn't really clear what was required", the tutorial "a little bit
clunky"; wanted "to learn it, step by step, without overdoing it".

## What changed

- The one-sentence hint banner is replaced by a job card, top left: `JOB n OF 5`, two to four
  steps ticked off from what the mine actually has, the current step in bold, and what is left
  once they are all ticked ("Ship 20 iron ore").
- Each job has a WHY in two short lines, in commercial terms, with prices and costs read from
  `data/config.json`.
- A pulsing ring on the map shows where the current step happens. When that place is off the
  screen, an arrow at the screen's edge points to it, labelled ("the big pit").
- The toolbar building the step needs glows, as before.
- H, or the card's `hide [H]`, hides the guide down to a small `GUIDE [H]` chip; H brings it back.
- The out-of-cash warning stays as its own red banner.

## The five jobs

1. First ore to the rail: dig by hand, place an excavator, belt it to the dock.
2. Crush it: build a ROM crusher, belt its outlet to the dock.
3. Load and haul: loading bay in the big pit, an excavator into it, a haul road, a truck.
4. Make steel: an excavator on coal, a steel mill, belts in and out.
5. The steelworks contract: a second mill, a splitter, find the bottleneck.

## Screenshots (seed 1, the grown build)

- `guide-1-dig.png`: job 1, step 1, the ring on the ore nearest the dock.
- `guide-3-belt.png`: job 1, step 3, two steps ticked, rings on the excavator's outlet and the dock.
- `guide-5-crusher.png`: job 2 after order 1, the ROM explanation with live prices.
- `guide-7-haul.png`: job 3, the edge arrow to the big pit.
- `guide-8-hidden.png`: the guide hidden with H.

## The replay

`one-shot-grow.sh replay --as story`: 0 errors; every state row matches the reference; the 120
frame rows differ because the card replaced the hint banner. Accepted as the new baseline
(`accepted.tsv`, `accepted.png`).

## Not checked

- Jobs 4 and 5 on screen (steel, the last contract): their steps are covered by the unit
  tests, not by a screenshot.
- The card over a small or zoomed view: it can cover the top-left of the map; H hides it.
- Whether the wording teaches a commercial reader: that needs a person to play it.
