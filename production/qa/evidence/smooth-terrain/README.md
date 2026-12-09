# Evidence: smooth terrain

Feature: the ground is no longer square steps. Pit walls slope, a safety berm runs along the
pit's rim and the edges of dumps, tipped waste rests at a gentler angle than cut rock, haul
roads climb graded ramps, and roads and ore fade into the ground instead of ending in squares.
Design: `design/game-brief.md` (Features: "Smooth terrain"). The shape is plain arithmetic in
`src/view3d/shape.ts`, under test in `tests/unit/shape.test.ts`; the mesh is
`src/view3d/land.ts`. The mine's rules are unchanged: it is still a grid of cells at bench
levels, and this is only how that grid is drawn and clicked on.

Asked for after a review: "do them all" (improvement 7 of 10, smooth terrain).

## The pictures

From the single-file build in headless Chromium with software WebGL, seed 7, `?show=900`.
Pictures 1 and 2 use a large pit set by hand in the probe, to show five benches at once.

| File | What it shows |
|---|---|
| `01-benched-pit-sloped-walls.jpg` | A five-bench pit from above: sloped walls banded by bench, ore in purple, flat benches between |
| `02-benched-pit-from-inside.jpg` | The same pit from low down: the walls lean, shadows fall across the benches |
| `03-whole-mine-roads-fade-in.jpg` | The whole showcase mine: haul roads and the plant pad fade into the country |
| `04-working-pit-with-rim-berm.jpg` | The working ore pit: a berm along the rim, a shovel on the floor |

## What was checked by looking

- A click still lands on the right cell (the six browser tests mark ground by mouse and pass).
- A dig updates the ground in well under one frame; a whole-map redraw (the survey key) takes
  about 60 ms in software rendering.

## Known rough edges

- The working pit in the showcase is a narrow cone, so its inside reads as broken ground
  rather than clean benches; a pit dug wide (pictures 1 and 2) shows the benches.
- Berms stand only on the rim and on dumps: benches inside the pit are one cell wide, too
  narrow for one.
- Machines stand on benches and ramps; a truck's wheels can touch the foot of a wall.
