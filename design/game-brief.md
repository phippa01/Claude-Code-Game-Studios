# Game Brief: Wellhead

## In your words
Like factory / optimization style games where you've got to in them. Something along that line. Those clever and competitive. I don't mind it being long, 30 minutes. Yeah, that's fine. For me, for now. What I don't want. So, yeah, let's step off that. I also like simulators, anything mining related or heavy industry related, so gas or something where there's a financial aspect or like something where you learn area. Like a world builder simulator like that. You have to kind of start small and grow your business or your industry. Like the Copper Baron game where you've got to negotiate with counterparties. I prefer games where the graphics are realistic, not overly 2D. I want them a 3D game. Yeah. Come up with some ideas, maybe 5 ideas. Pitch them to me, and I'll select one off them.

Picked concept 2, "Wellhead": drill for gas in a remote basin, build the pipeline network yourself, and sell into a market where the price swings every week.

**Pitch:** Drill for gas in a remote basin, build the pipeline network yourself, and sell into a market where the price swings every week.

**Genre:** 3D industrial tycoon / business sim

**Controls:** Mouse to pan, zoom and rotate the 3D map; click to place wells, pipes and buildings; simple deal screens for contracts. *(guessed)*

**Question:** Is choosing between a safe contract and a risky daily price, while stretching your pipeline network, tense and fun for 30 minutes?

**Hooks:** Every well is a gamble on hidden gas, and every sale is a bet: lock in a negotiated contract or ride a price that swings weekly. *(guessed)*

**Intent:**

## Look and references
- Look: clean, realistic-leaning 3D of a dry outback basin; ochre earth, steel-grey rigs, bright yellow pipes, gas flares glowing at night as the signature detail; every figure modelled, never emoji or plain shapes. *(guessed)*
- References: factory/optimisation games (layout puzzles), the Copper Baron game (negotiating with counterparties).
- View: 3D · Camera: angled top-down, about 50 degrees, with pan, zoom and rotate, like a model railway. *(guessed)*

## First minute
You start with a bank loan and one survey report showing likely gas. You drill your first well, lay a pipe to the sales point, and watch your first gas sale land as cash at the weekly price tick. *(guessed)*

## Challenge
Around minute 5 the price crashes and an early well starts declining, squeezing a company that is over-borrowed and fully exposed to the daily price. A rival producer then starts bidding for the same buyers. Later years bring bigger fields that need compressors and longer pipes. *(guessed)*

## Core loop
- Survey and drill wells
- Connect them with pipes and compressors
- Sell gas on a negotiated contract or at the weekly market price
- Reinvest profit into more wells and capacity

## Goal & fail state
- Win: repay the loan and reach a target company value within about 30 minutes of play (roughly 5 game years). *(guessed)*
- Lose: cash runs out, or the bank calls in the loan. *(guessed)*

## Features
- [ ] 3D basin map with hidden gas pockets, revealed by surveying
- [ ] Drilling wells: cost, chance of a dud, output that declines over time
- [ ] Building pipelines and compressors (longer distance costs more)
- [ ] Weekly moving gas price with a simple chart
- [ ] Negotiated long-term contracts with buyers (price, volume, length)
- [ ] Cash, loan and simple company accounts

## Your systems
- drilling / gas wells · in the slice
- pipelines and compressors · in the slice
- gas market price · in the slice
- negotiation with counterparties · thin stand-in
- business finances (loan, cash) · thin stand-in
- rival producer · later *(guessed)*

## Keep
-

## Avoid
- Flat 2D look ("not overly 2D")

## Out of scope
- One rival producer competing for contracts (later: comes after the first playable, decision 0003)
- Multiplayer *(guessed)*
- Multiple regions or basins *(guessed)*
- Staff, unions and environmental regulation *(guessed)*
- Saving between sessions *(guessed)*

## Build order
1. Drill, pipe and sell loop with a moving weekly price, the loan and cash, and losing by going broke.
2. Negotiated contracts with buyers.
3. The rival producer.
4. Visual polish: realism, night flares, sound.

---
**Kill condition:** If deals still feel like just "click accept" after two rounds of tuning. *(guessed)*

**Who it's for / what they feel:** Aaron, for now; the clever, competitive feeling of growing a small operation into an industrial business.

**Games you love / don't:** Love factory/optimisation games and simulators (clever, start small and grow); love the Copper Baron game (negotiating with counterparties).

---
**Design decisions (2026-12-11):** A design interview settled the open points above. Where this brief differs, the decision records in `design/decisions/` and the terms in `design/GLOSSARY.md` win. In particular: winning is a pass mark plus a score (0004), and the first playable includes contracts (0003).
