# Evidence: coal, the steel mill, conveyors, upgrades and better graphics in 3D

Feature: the 3D mine gets a coal seam, a steel mill, conveyors from the ROM crusher to the
train load-out, upgrades for the crusher, the stockyard and the load-out, and a richer look.
Design: `design/game-brief.md` (Features: the lines from "Coal and the steel mill in 3D" down).
Rules: `src/pit/terrain.ts`, `src/pit/sim.ts`, `src/pit/guide.ts`, under test in
`tests/unit/pit.test.ts`, `pit-balance.test.ts` and `pit-guide.test.ts`. The browser run is
`tests/integration/boot.spec.ts`. Drawing: `src/view3d/` (`view.ts` the scene, `plant.ts` the
plant, `models.ts` the machines, `kit.ts` shapes and materials, `space.ts` the map's place in
the world).

Asked for after play: "add coal and the steel mill in 3D. Can you also improve the 3d graphics
further. And also include conveyors that bring the ore from the rom crusher to the train load
out. Also include the ability to upgrade the size of the rom crusher and trainload out and the
stock yards".

## The pictures

Taken from the single-file build (`npm run build:single`) in headless Chromium with software
WebGL, seed 7, the game stepped by hand through its hook (`?manual=1`). `?show=<seconds>` opens
a mine that already has coal marked, the steel mill and one upgrade of each stage, and has run
that long.

| File | What it shows |
|---|---|
| `01-title.jpg` | The title over a working mine, mesas on the horizon |
| `02-first-view.jpg` | A new mine: the outcrop ringed by the guide, the plant, the pegged-out steel mill site |
| `03-survey-iron-ore-pink-coal-teal.jpg` | The survey (G): iron ore under the ground in pink, the coal seam in teal |
| `04-working-mine-with-coal-pit-and-steel-mill.jpg` | 15 minutes in (`?show=900`): the ore pit, the coal pit, two dumps, the plant and the mill |
| `05-conveyors-crusher-to-stockyard-to-load-out.jpg` | Loads riding the belt from the crusher to the stockyard, the reclaim belt to the load-out, the mill's ore feed |
| `06-plant-at-level-3-train-loading-ore-and-steel.jpg` | Every stage at level 3 (second crusher house, surge bin, three load-out bins), a train loading ore, steel slabs on the flat cars |
| `07-steel-mill-running-with-smoke.jpg` | The mill from the west: blast furnace, stoves, stack and smoke, a truck tipping coal |
| `08-plant-panel-upgrades-and-mill.jpg` | The PLANT panel [8]: each stage's level, what it does now and next, the price |
| `09-coal-pit.jpg` | Close on the coal pit: a shovel loading a truck |
| `10-job-4-make-steel-guide.jpg` | The guide's fourth job on the steel contract, pointing at the mill site |

## What was checked by looking

- The furnace light first washed the melt shop's wall out to white; it is now a third as bright
  and sits further from the wall (picture 05).
- Glowing parts (furnace windows, lamps, beacons) skip tone mapping so they stay orange.
- Trees were first too many and too tall, hiding the ore outcrop; fewer and smaller now.
- A grey strip ran along the map's north and south edges (the pad colour leaking); fixed.
- Coal first read as black holes in the pit; it is a dark blue-grey now (picture 09).
- With the mill built, steel took all the ore and an ore contract stalled. Steel railed on an
  ore contract now counts as the ore that went into it (unit test in `pit.test.ts`).

## Known rough edges

- A pit that is one bench per cell wide looks like a cone of steps from a low angle; it is
  the wall rule drawn honestly, and wider boxes give wider benches.
- The pictures come from software rendering; a real graphics card draws the same scene
  with smoother shadows.
- Not opened on a phone; the controls are mouse and keys.
- `production/qa/evidence/pit-3d/` holds the earlier pictures: the map was smaller then and
  the plant closer in.
