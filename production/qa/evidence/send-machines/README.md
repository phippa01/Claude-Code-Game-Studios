# Evidence: selecting a shovel or a truck and sending it to a mining area

Feature: click a shovel or a haul truck to select it, then click ground marked to dig to send
it to that area. Design: `design/game-brief.md` (Features: "Select a shovel or a haul truck").
Rules: `sendTo`, `areaCells` and `areaName` in `src/pit/sim.ts`, under test in
`tests/unit/pit.test.ts` ("sending machines to a mining area"). The controls and the card are in
`src/main3d.ts`; the ring and the lit-up area in `src/view3d/view.ts`. The browser run is the
last test of `tests/integration/boot.spec.ts`.

Asked for after play: "Can there be a an ability to select the excavotr and trucks to redirect
them to different mining areas".

## The pictures

From the single-file build in headless Chromium with software WebGL, seed 7, `?show=300`, the
camera above both pits, played by keys and mouse through the game's hook.

| File | What it shows |
|---|---|
| `01-shovel-selected-ring-and-card.jpg` | Tab picks Shovel 1: a green ring round it, and its card bottom left |
| `02-hover-an-area-lights-it-up.jpg` | With it selected, the mouse over the coal pit lights the whole area |
| `03-shovel-sent-and-digging-in-the-coal-pit.jpg` | 40 seconds after the click: the shovel has moved and is digging there |
| `04-truck-sent-to-the-ore-pit-automatic-button.jpg` | A truck sent to the ore pit: the card says so, says it is working elsewhere while no shovel is there, and offers AUTOMATIC [X] |
| `05-machine-picked-by-clicking-it.jpg` | A shovel picked by clicking it; the tooltip over the ore pit says what a click will do |

## What was checked by looking

- A click on a machine selects it; the first try missed because the probe aimed 25 pixels off,
  not because of the game. A machine's click reach was widened a little all the same.
- The ground tooltip used to cover the area being aimed at; with a machine selected it now says
  "Click: send Shovel 2 here" and the area's name.

## Known rough edges

- One machine at a time: there is no way yet to select several trucks and send them together.
- A truck is sent to an area, not to one shovel: with two shovels in an area it takes whichever
  loads it soonest.
- A shovel that is sent away leaves its old pit with no shovel if it was the only one there;
  the trucks sent there then work elsewhere, and the card says so.
