# Game-forge pass: what was looked at

Taken 2026-12-09 with the game-forge skill's playtest (`playtest.mjs`) and the project's own
screenshot script, in headless Chromium with a software renderer.

## Playtest checks (playtest.mjs)

| Check | Before | After |
|---|---|---|
| Failed downloads | 1 (no tab icon: 404) | none |
| Fonts | whatever the machine had ("Trebuchet MS", else a default) | Barlow and Barlow Condensed, bundled |
| Phone held upright (390 x 844) | the game as a strip 220 px high, text about 8 px | a notice: built for a computer, turn the phone or use a computer |
| Tablet held upright (820 x 1180) | the same strip, text about 8 px | the same notice |
| Test hook `window.__game` | none | ready, a snapshot of the mine, keys by name |
| Frame rate | 1 to 2 fps headless | the same: a software renderer, not a real measure |

## Pictures

| Picture | What it shows |
|---|---|
| `01-before-phone.jpg` | Before: the title on a phone held upright, too small to read. |
| `02-title-new-type.jpg` | The title in the new type: Barlow Condensed for the name and the call to start. |
| `03-purchase-floats.jpg` | A shovel bought: the cash counts down and "−$600k" floats up beside it in orange. |
| `04-sale-floats.jpg` | A load sold: "+$10k" floats up in green. |
| `05-refusal-red.jpg` | A refusal (Blast with nothing drilled): a red message that shakes. |
| `06-news-calm.jpg` | News (day and night switched off): a calm message in the panel colours, not error red as before. |
| `07-panel-easing-in.jpg` | The PLANT panel caught part-way through easing in. |
| `08-phone-notice.jpg`, `09-tablet-notice.jpg` | The notice on a phone and a tablet held upright. |

## Visual scorecard

Scored from the screenshots, 0 (absent), 1 (weak) or 2 (good).

| # | Check | Before | After | Why |
|---|---|---|---|---|
| 1 | Palette | 2 | 2 | Red earth, umber panels, haul-truck yellow used for the one thing to look at |
| 2 | Typography | 1 | 2 | Two bundled faces with a clear display and body split; before, the machine's font |
| 3 | Lighting and depth | 2 | 2 | Shadows, ambient occlusion, haze, a turning sun |
| 4 | Focal point | 1 | 1 | The play screen has four boxes of equal weight (guide, site board, top bar, toolbar) |
| 5 | Interface craft | 1 | 2 | Hover and press on the toolbar; news and refusals told apart |
| 6 | Readability on a phone | 0 | 1 | The notice reads well; the game itself is still not playable on a phone |
| 7 | World detail | 2 | 2 | Trees, rocks, vehicles, plant, rail |
| 8 | Motion | 1 | 2 | Cash counts, gains and costs float, panels ease in; the world was already alive |
| 9 | Consistency | 2 | 2 | Large machines are the standard model scaled up |
| 10 | First impression | 1 | 1 | The title looks made by a studio; the play screen is busy |
| | **Total** | **13 / 20, one zero** | **17 / 20, no zeros** | Target: 16 with no zeros |

Weakest lines left: the play screen's focal point, and phones.

## Balance simulator (balance-sim.mjs over tools/balance/forge-sim.ts)

24 games per bot, seeds 1 to 24, one hour of mine time each, starting from the guide's first
fleet (one shovel, two trucks, the ore and a dump marked). Score is the mine's worth in
$ millions: cash plus half of what its machines and plant cost.

| Bot | Won | Worth, median (p10 to p90) | Contract 1 | Contract 2 | Contract 3 |
|---|---|---|---|---|---|
| Random | 0% | 0.45 (0.29 to 0.58) | 42% of games, minute 3 | never | never |
| Greedy | 0% | 1.28 (1.13 to 1.38) | all, minute 2 | all, minute 12 | never |
| Passive (keeps the first fleet) | 0% | 1.91 (1.70 to 2.02) | all, minute 2 | all, minute 24 | never |

What it says:

- **No bot reaches contract 3 (40,000 t) in an hour.** Getting there needs the pit widened and
  hard rock drilled and blasted, which pays only after minutes. The greedy bot looks one step
  ahead and never buys a drill rig or a plant upgrade ("dead options"). This is the planning
  the game asks for, not proof it is too hard, but it is unproven: nobody has played from a
  normal start to contract 3. The showcase mine (with extra cash) does fill all four.
- **Doing nothing is not punished.** The passive mine ends worth more than the greedy one,
  partly because the greedy bot buys trucks and sells them back at half price, but also
  because there is no way to lose: cash can go overdrawn without limit.
- Random play is punished hard (worth falls to a third), so choices matter.
- "Waits 95% of the time" is how the bots take turns (a decision, then the mine runs), not a
  finding about the game.

## Known and accepted

- The phone and tablet notice is a stopgap: the game needs a mouse, a keyboard and a wide screen.
- The simulator's bots cannot mark ground to dig, which is the game's main skill; they can only
  open the coal pit and the south-west orebody. Their results are a floor, not a verdict.

## Not checked

- Frame rate on a real computer or phone.
- A person playing a whole game after these changes.
