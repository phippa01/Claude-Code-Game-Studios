# Grow record: ironridge-mining-co

The one-shot at `prototypes/ironridge-mining-co/` grown into a Web project (Vite + TypeScript)
at the repo root. The one-shot's folder was not edited. Design: `design/game-brief.md`.

## The five steps

| Step | What it did | Result | Commit |
|---|---|---|---|
| 1. Reference | Recorded a same-seed run of the one-shot, twice | `exact yes` (198 rows, the two runs identical) | c65ab96 |
| 2. Copy | Moved the game into the web project, still JavaScript | `match yes`, 0 errors | b08fe76 |
| 3. TypeScript | Split by what the code does, typed, `strict` on | `tsc --noEmit` clean; `match yes`, 0 errors | efa4495 |
| 4. Tests | Rules under Vitest, boot and scripted run under Playwright | 20 unit + 2 browser tests pass; a rule broken on purpose (`millNeeds`) failed 2 tests, then restored | ff8da07 |
| 5. Record | Engine written to `project.yaml` and `CLAUDE.md`; final checks | `npm run build` ok · `test-run.sh web` `rule web:pass` (22 passed) · `npm run smoke` 1 passed | this commit |

## Seen in

- `typescript.png` beside `reference.png`: the same frame. Cash $523, profit/min +$49, order 2
  of 4 showing, the excavator and its belt with items in the same places, the same toolbar.
- `demo-chain.png`: the grown game's showcase mine (`?demo=1&seed=1`) after 210 simulated
  seconds, with trucks, the ROM crusher and the steel mill running.

## Beyond the replay

The recorded replay is the first minute only (hand digging, one excavator, a belt to the dock),
so it never reaches trucks, the crusher, the mill or splitters. As a one-off check, the one-shot
and the grown build were each stepped through the showcase mine (`?demo=1&manual=1&seed=1`, 210
simulated seconds) and their states compared field by field: money, orders, shipped counts,
every truck's position, state and load, every building's status, stock and belt items.
Result: identical, 0 errors in either. This check is not a retained test.

## NOT ASSESSED

- Splitters: neither the replay nor the showcase mine places one.
- Going broke (machines stalling at $0) in the running game: covered by the `chargeUpkeep`
  unit tests only.
- Sound: not checked by any run.
- The dev-only tweak panel (`src/dev/tune.ts`) on `npm run dev`.

## Still `Loose` (typing still to do)

`type Loose = any` in `src/game/types.ts` is used for objects the code builds field by field:

- buildings of each kind (excavator, belt, splitter, loading bay, haul road, ROM crusher,
  steel mill, rail dock) and the map's occupancy entries that point at them
- haul trucks
- the mouse gestures in progress (belt/road drag, right-drag removal, middle-drag pan)
- the short-lived effects (`fly` items flying to the dock, `fx` chips and smoke, `pops` money pop-ups)

## Known, carried over unchanged (stories after the grow)

- Haul trucks all pick the nearest crusher with room and never re-choose once queued, so
  they pile up at one crusher (reported from play).
- A click on the very first step of a run maps to the wrong tile, because the camera settles
  on that step. Not reachable by hand; the browser test waits one step.
- Money digits are not tabular in the HUD font (from the one-shot's check).
