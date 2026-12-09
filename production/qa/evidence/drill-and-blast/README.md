# Drill and blast — evidence

Captured 2026-12-09 from the single-file build (`npm run build:single`), headless
Chromium with software WebGL, 1280×720. Shots 1–5 use the `?show=900` showcase mine
(a drill rig, blasts on automatic); shot 6 uses the `?demo=200` starter mine.

| File | What it shows |
|---|---|
| `01-drill-rig-drilling.jpg` | The drill rig with its mast stood up, drilling a block on the pit floor; pale piles of cuttings mark the holes already drilled. The Blast button [9] glows: "6 drilled, fire: -$32k". |
| `02-blast-firing.jpg` | A 12-block blast going off: the blocks flash one after another. The strip reads "BLAST FIRED · 12 blocks broken · shovels back in 5 s". |
| `03-blast-dust.jpg` | The same blast a second later: dust plumes rising and thinning over the broken rock. |
| `04-fleet-panel-drill-rigs.jpg` | FLEET panel [6] with the new Drill rigs row (buy, sell) and the Blasting row (automatic or by hand, what a blast costs). |
| `05-blast-ready-broken-rock-tooltip.jpg` | Blasting by hand: 8 blocks drilled, the Blast button lit. The tooltip over blasted ground reads "broken by a blast: ready to dig". |
| `06-guide-hard-rock-card.jpg` | A starter mine that has reached hard rock with no rig: the guide switches to the HARD ROCK card and the Fleet button glows. |

## What was checked

- The page console is clean in every shot.
- 142 unit tests pass (`npm run test:unit`); 18 are new in `tests/unit/pit-blast.test.ts`
  (soft top benches, hard rock below, the rig drills block by block, a blast breaks every
  drilled block and charges the fixed cost plus each block, the pit stands down after it,
  bigger blasts cost less a block, automatic firing, same seed plays the same).
- 8 browser tests pass (`npm run test:e2e`); 2 are new: buying a rig in the Fleet panel,
  drilling and firing with key 9; and a panel key working the moment its panel opens.

## A fault found and fixed here

Panel shortcut keys (T, [ and ] in Market; C, Y, L, B in Plant) were registered while the
panel was being drawn, so a key pressed before the panel's first frame was lost. They are
now set up front (`PANEL_KEYS` in `src/main3d.ts`). The new browser test was run against the
old code first and failed there. Because of that fault, the earlier picture
`grade-and-market/02-market-sales-held-cutoff-raised.jpg` did not show sales held; it has
been retaken and now does (SELL AGAIN [T], cut-off 53%, toolbar "SALES HELD").

## Not checked

- No full game was played by hand; the cost and timing of drilling and blasting are first guesses.
- The blast's sound was not listened to (the test browser has no speakers).
- Rendering was checked in software WebGL only, not on a real graphics card.
