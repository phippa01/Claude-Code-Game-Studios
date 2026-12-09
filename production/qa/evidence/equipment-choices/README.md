# Equipment choices: what was looked at

Taken 2026-12-09 from the single-file build (`npm run build:single`), in headless Chromium
with a software renderer, at 1280 x 720.

| Picture | What it shows | How it was made |
|---|---|---|
| `01-fleet-classes.jpg` | The Fleet panel with a row for each class: Shovels, Large shovels, Trucks 200 t, Trucks 400 t, each with its price, running cost, what it does and BUY / SELL. The panel sits clear of the site board. | `?seed=7&show=400`, guide hidden, Fleet opened with 6 |
| `02-large-shovel.jpg` | The large shovel selected: its card reads LARGE SHOVEL 2, and it is drawn bigger than a standard one. | same mine, run on until the large shovel was loading, Tab twice, V |
| `03-large-truck.jpg` | A 400 t truck (selected, loaded) beside a standard truck at the shovel: the size difference, and the card naming its class. | same mine, run on until a large truck left a shovel with two loads on |
| `04-standard-truck.jpg` | A standard haul truck beside the large shovel, for scale. | same mine, first truck selected |
| `05-fleet-with-guide.jpg` | The Fleet panel in a new mine with the guide showing: buttons greyed when there is no cash or nothing to sell. | `?seed=7&demo=60`, Fleet opened with 6 |

## Checked by eye

- Every row's two lines fit between its name and its buttons (the first take cut two off: shortened).
- The panel no longer covers the site board (the first take did: a tall panel now moves left).
- Large machines are clearly bigger than standard ones and still sit on the ground, at the
  shovel and on the road.

## Known and accepted

- With the guide's card at its tallest, the open Fleet panel covers the card's last two lines
  (`05-fleet-with-guide.jpg`). Closing the panel shows them again.
- A large machine is the standard model drawn 1.3 times the size, not a different model.

## Not checked

- Only a software renderer was used.
- The prices and running costs of the large machines are first guesses, tested by simulation
  (a large shovel with large trucks moves over 1.3 times the ground of the standard pair; a
  large shovel with two standard trucks moves no more than a standard one), not by a person playing.
