# Evidence: the mine in 3D with a real pit

Feature: the game's main page is now a 3D open-pit mine. Design: `design/game-brief.md`
(Features: the lines from "The mine in 3D" down). Rules: `src/pit/terrain.ts`, `src/pit/sim.ts`
and `src/pit/guide.ts`, under test in `tests/unit/pit.test.ts`, `pit-balance.test.ts` and
`pit-guide.test.ts`. The browser run is `tests/integration/boot.spec.ts`.

Asked for after play: "this doesnt feel very realistic? i want 3d grahics". Chosen: 3D plus a
real pit; least realistic were the look, the mining itself and how things move.

## The pictures

Taken from the single-file build (`npm run build:single`) in headless Chromium with software
WebGL, seed 7, the game stepped by hand through its hook (`?manual=1`).

| File | What it shows |
|---|---|
| `01-title.jpg` | The title over a working mine: `?manual=1&seed=7` |
| `02-start.jpg` | A new mine: the ore outcrop ringed by the guide, the plant and rail on the right |
| `03-working-pit.jpg` | 12.5 minutes in (`?demo=750`): a pit four benches deep, the dump, the haul road worn in |
| `04-pit-close.jpg` | Close on the pit: ore benches (blue-grey), waste walls, ramps, the shovel loading a truck |
| `05-plant-train.jpg` | The ROM crusher, product belt, load-out bin and a train loading (`?demo=268`) |
| `06-survey.jpg` | The survey (G): pink shows where ore lies under the ground, and how deep on hover |
| `07-dragging-a-dig-box.jpg` | Played by mouse: MARK DIG picked, a box being dragged |

A set view for a picture: `?cam=x,y,turn,tilt,distance` (x and y in cells), with `?demo=<seconds>`
for a ready-made mine that has run that long.

## What was checked by looking

- The pit goes down: the first build drew a ground plane over the hole, so the pit looked flat.
  Fixed (the country around the map is four slabs with the map between them) and re-shot.
- Shovels used to strip the whole marked box flat before going down. They now take the waste
  nearest to blocked ore first, which rings the ore with benches (picture 03 and 04).
- A box that misses the ore no longer ticks the guide's first step.
- The waste dump is no longer tinted blue once it has rock on it.

## What does not apply any more

`production/qa/evidence/grow-ironridge-mining-co/` holds the 2D game's same-seed replay. That
replay drove the 2D page, which is now `classic.html`; the main page is a different game, so
the replay is a record of the 2D version and not a check of this one. The 2D rules keep their
unit tests (`tests/unit/rules.test.ts`, `tests/unit/guide.test.ts`), and `classic.html` was
opened from the folder build and reached its title with no errors.

## Known rough edges

- Machines and buildings are simple block models.
- A drag that starts under the guide card does nothing (the card takes the click).
- Coal and the steel mill are not in the 3D mine yet.
