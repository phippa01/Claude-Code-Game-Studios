# Ore grade, blending and a moving market — evidence

Captured 2026-12-09 from the single-file build (`npm run build:single`), headless
Chromium with software WebGL, 1280×720, `?demo=` showcase mine.

| File | What it shows |
|---|---|
| `01-market-panel.jpg` | MARKET panel [7]: ore and steel prices with a trend arrow and a price history line, the grade rule, the HOLD SALES button and the cut-off grade setting. |
| `02-market-sales-held-cutoff-raised.jpg` | The same panel after pressing T (hold sales) and `]` three times (cut-off raised): the toolbar reads SALES HELD. (Retaken 2026-12-09: the first capture missed the key presses; see drill-and-blast/README.md.) |
| `03-fleet-panel.jpg` | FLEET panel [6]: shovels and trucks owned, running cost, buy and sell buttons, and the reason a shovel is waiting. |
| `04-pit-grade-tooltip.jpg` | The pit from above with the pointer on an ore block: the tooltip reads the grade ("IRON ORE at 60.4% Fe"); richer ore is drawn a stronger purple. |

## What was checked

- The page console is clean in all four shots.
- 122 unit tests pass (`npm run test:unit`), 18 of them in `tests/unit/pit-market.test.ts`:
  grade follows the ground, the cut-off sends poor ore to the dump, the stockyard
  blends, the price pays a premium above 62% Fe and a steeper penalty below, the
  market is the same for the same seed, and held sales leave the ore in the yard.
- 6 browser tests pass (`npm run test:e2e`).

## Not checked

- No full game was played by hand with the market; balance of the price swing is a first guess.
- Rendering was checked in software WebGL only, not on a real graphics card.
