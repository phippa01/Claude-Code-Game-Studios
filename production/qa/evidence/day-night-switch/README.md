# Day and night switch: what was looked at

Taken 2026-12-09 from the single-file build (`npm run build:single`), in headless Chromium
with a software renderer, at 1280 x 720.

| Picture | What it shows | How it was made |
|---|---|---|
| `01-night-cycle-on.jpg` | The mine at midnight with day and night on: dark ground, headlights and floodlights; the clock reads `Day 2 · 00:00 [L]`. | `?seed=7&show=300`, guide hidden, run on to midnight |
| `02-night-switched-off.jpg` | The same moment after pressing L: full daylight, the clock reads `always day [L]` in yellow, and a message says how to turn it back on. | as above, then L |
| `03-title-help.jpg` | The title's help line names `L: day and night` and still fits the screen. | the title, no save |

## Checked by eye

- The daylight after L is the same mid-morning light as a new mine (10:30), not a dusk or dawn.
- The clock's text fits the top bar beside the contract and its bonus.

## Checked by test, not by eye

- With day and night off, the hour stays at the daylight hour through every minute of two
  days, and the days still count (`tests/unit/clock.test.ts`).
- At midnight in the browser, L makes the view more than half as bright again; it stays that
  way 30 seconds on and after the page is opened again; L again brings the night back
  (`tests/integration/boot.spec.ts`).

## Known and accepted

- The choice is kept in this browser, apart from the saved mine, so a new mine keeps it. A
  viewer that refuses storage forgets it when the page closes.
- The in-game help line along the bottom does not name L: it is already full. The clock shows
  `[L]` instead, the same way the speed shows `[F]`.

## Not checked

- Only a software renderer was used.
