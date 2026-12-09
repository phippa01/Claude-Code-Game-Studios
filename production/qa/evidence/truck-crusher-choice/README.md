# Evidence: haul trucks choose the crusher with the shortest wait

Feature: trucks no longer pile up at one crusher. Design: `design/game-brief.md` (Features).
Rule: `tipWait` and `pickTip` in `src/game/rules.ts`, under test in `tests/unit/rules.test.ts`.

Reported from play: "a lot of them got stuck trying to unload at one specific crusher".

## Cause

A loaded truck drove to the nearest crusher whose hopper had room, joined its queue, and never
looked again. Only the first truck in a queue tips, so when that crusher's output had nowhere
to go, every truck queued there stayed for good.

## Change

- A loaded truck picks the crusher with the shortest expected wait: the drive, the trucks
  ahead of it, and the time the hopper needs to make room.
- A loaded truck that has waited `truck_reroute_wait` seconds without tipping looks again and
  leaves for a crusher with a shorter wait.
- A crusher whose output has been stuck for `crusher_jam_time` seconds counts as jammed.
- Hovering a blocked crusher says why and what to do; hovering a waiting truck says why.

## One-off scenario runs (old build against new, same seed, 240 simulated seconds)

One loading bay kept full, one haul road, two ROM crushers, trucks placed by the same clicks.

| Scenario | Old build | New build |
|---|---|---|
| Near crusher has no output belt (jammed), far one belted to the dock, 6 trucks | 5 of 6 trucks stuck loaded at the jammed crusher | 0 stuck; 5 working the far crusher, 1 at the bay |
| Both crushers belted to the dock, 8 trucks | 7 trucks at the near crusher, 1 at the far | 4 at the near, 3 at the far, 1 at the bay |

Crushed ore sold was about the same in both builds (218 against 221, and 438 against 441):
in these layouts the crushers were the limit, not the trucks. The change is that trucks no
longer stand loaded at a crusher that cannot take ore.

- `jammed-crusher-before.png`, `jammed-crusher-after.png`: the first scenario at 4:00.
- `two-crushers-after.png`: the second scenario at 4:00.

## Not checked

- Loading bays: trucks still pick the nearest bay with stock (unchanged).
- Three or more crushers, and roads that split: covered by the rule's unit tests only.
