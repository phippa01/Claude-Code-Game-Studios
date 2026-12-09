# Breakdowns, fuel and maintenance: what was looked at

Taken 2026-12-09 from the single-file build (`npm run build:single`), in headless Chromium
with a software renderer, at 1280 x 720. Each picture is the showcase mine (`?show=`), seed in
the name of the run below.

| Picture | What it shows | How it was made |
|---|---|---|
| `01-fleet-maintenance.jpg` | The Fleet panel's new Maintenance row: the service point (60% wear), services and breakdowns so far, the − and + buttons. Tags over the two machines out of action (a shovel finishing a service, a truck under repair). The site board's new WORKSHOP line. | `?seed=7&show=600`, guide hidden, Fleet opened with 6 |
| `02-breakdown.jpg` | A haul truck broken down at the shovel: the REPAIR tag counting down, the truck's card with its state, wear and fuel, and the running costs in the top bar jumping with the repair bill. | `?seed=7&show=300`, service point pushed to 90% with = in Fleet, run on until a truck broke down, selected with Tab and centred with V |
| `03-workshop.jpg` | Two trucks nose-in at the workshop doors, being fuelled and serviced. | `?seed=7&show=300`, run on until two trucks were at the workshop |
| `04-guide-breakdown.jpg` | The guide's card after the first breakdown, pointing at Maintenance in Fleet, the message naming the truck, and its tag in the view. | `?seed=3&show=300`, service point at 90%, run on to the next breakdown |

## Checked by eye

- The Maintenance row fits its panel; its buttons do not cover its text (the first take did: the
  second line was shortened).
- The WORKSHOP line fits the site board (the first take overflowed into its label: shortened).
- The message at the bottom no longer sits under the selected machine's card (moved above it).
- Tags sit over the right machines and count down.
- Trucks at the workshop park two abreast at the doors and do not sit inside the building.

## Not checked

- The breakdown alarm sound has not been listened to.
- Only a software renderer was used: frame rate and the look on a real graphics card are not known.
- The smoke from a broken-down machine is faint in `02-breakdown.jpg`; it was not tuned further.
- The balance (how often machines break, what care costs) was checked by a fifteen-minute
  simulation at seven service points and three seeds, not by a person playing.
