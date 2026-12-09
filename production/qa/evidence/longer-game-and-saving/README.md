# A longer game with saving: what was looked at

Taken 2026-12-09 from the single-file build (`npm run build:single`), in headless Chromium
with a software renderer, at 1280 x 720.

| Picture | What it shows | How it was made |
|---|---|---|
| `01-ship-in-port.jpg` | After the four contracts, the top bar names the ship in port, its cargo, the time until it sails and its bonus; the guide's last card reads LOAD THE SHIPS and points at the second orebody. | `?seed=7&show=300`, the last contract set one load short, run on until it was filled |
| `02-ship-sailed-short.jpg` | A ship whose time ran out: an orange banner (bad news is not shown in green), no bonus, and the next, bigger ship already named in the top bar. | same mine, the ship's time set to run out |
| `03-first-quarter-results.jpg` | The results screen at the end of the first quarter (two days): revenue, the three operating costs, operating profit and margin, spending on machines, tonnes and grade shipped, cost per tonne, strip ratio, breakdowns, ships; a verdict and one line of advice. | same mine, run on to the end of day 2 |
| `04-second-quarter-results.jpg` | The second quarter set beside the first, with an arrow on each row that got better (green) or worse (orange). The mine was left alone, so its steel stopped and it ran at a loss. | same mine, Enter, run on to the end of day 4 |
| `05-second-orebody.jpg` | The survey view (G) over the south-west corner: the pink patch is the second orebody, which does not show at the surface. | `?seed=7&show=60&cam=12,38,0.3,0.85,60`, guide hidden, G |
| `06-pause-saved.jpg` | The pause screen says the mine is saved in this browser. | `?seed=7&scene=play`, a shovel and two trucks bought, Space |
| `07-title-carry-on.jpg` | The same page opened again: the title offers to carry on with the saved mine (its day and cash shown) or start a new one with N. | the page opened again after picture 06, in the same browser |

## Checked by eye

- The ship's line fits the top bar, and the bar still shows cargo, progress and bonus.
- Every row of the results screen fits its column; the screen fits between the top bar and the
  toolbar with the ship row added.
- The first take showed the missed ship's banner in green, the colour of a filled contract: it
  is now orange.
- The first take ran the site board's WORKSHOP line into its label when a machine was down:
  the line was shortened.

## Checked by test, not by eye

- A saved mine reads back as the same mine and plays on identically (`tests/unit/pit-save.test.ts`).
- A mine paused in the browser is offered on the title when the page is opened again, Enter
  carries on with the same cash and machines, and N starts a new mine
  (`tests/integration/boot.spec.ts`).
- The books add up to the cash in the bank to the dollar (`tests/unit/pit-books.test.ts`).

## Known and accepted

- There is one save, kept by the browser on this device: it does not follow the player to
  another device, and clearing the browser's site data removes it.
- A save from an earlier version of the game is refused and a new mine starts.
- There is no port or ship to look at: a ship is a name, a cargo and a deadline in the top bar.
- The published copy runs inside a viewer that may not let a page keep data. The game then
  says "This viewer cannot save" on the pause and results screens. This was not tried in the
  viewer itself.

## Not checked

- Only a software renderer was used.
- The size of the ships, their time in port and their bonus are first guesses. The only check
  was the showcase mine left alone for four days: it missed the first ship (16,000 t in a day),
  loaded the second and missed the third. Nobody has played through to a ship.
- The second orebody has not been mined in a played game; a test confirms it is buried, richer
  than the first, and the same for the same seed.
