# Wellhead

The shared language of Wellhead, a 3D gas drilling and pipeline tycoon set in a remote outback basin. Use these words in design docs, code and UI text.

## The run

**Run**:
One full game of Wellhead: five game years, about 30 minutes of real time.
_Avoid_: Session, campaign, level

**Game week**:
The basic tick of time; cash, gas sales and price changes all settle once per game week (about 6 seconds at normal speed).
_Avoid_: Turn, tick, day

**Pass**:
Finishing the run with the loan fully repaid.
_Avoid_: Win, victory

**Company value**:
The score at the end of a run: cash plus the value of wells and pipelines, minus any debt.
_Avoid_: Net worth, points, high score

**Bust**:
Losing the run early because cash runs out or the bank calls in the loan.
_Avoid_: Game over, bankruptcy

## Finding gas

**Survey**:
A paid scan of part of the basin that reveals a heat map of the chance of gas, never a certainty.
_Avoid_: Scan, exploration

**Gas chance**:
The probability, shown by a survey, that a well drilled at a spot will find gas.
_Avoid_: Odds, likelihood, gas map

**Lease block**:
A square of the basin that must be owned before you can survey it or drill in it; the rival buys them too.
_Avoid_: Plot, tile, claim, permit

**Decline**:
The steady fall in a well's output over about two to three game years after its first gas.
_Avoid_: Depletion, drying up

**Dud**:
A well that finds no gas worth producing; its drilling cost is lost.
_Avoid_: Dry hole, failed well

**Shut in**:
To pause a producing well so it sends no gas, usually because the price is too low.
_Avoid_: Turn off, idle, close

## Selling gas

**Market price**:
The single price per unit of gas that moves once every game week; any gas not covered by a contract is sold at it automatically.
_Avoid_: Spot price, daily price, weekly price

It can fall below what gas costs you to produce, but never to zero.

**Headline**:
A news item that hints at a market price move a week or two ahead; it is usually, but not always, right.
_Avoid_: Forecast, tip, event

**Contract**:
An agreement to deliver a fixed amount of gas each game week to one buyer, at a fixed price, for a fixed length of 6 to 24 months.
_Avoid_: Deal, offtake, supply agreement

**Weekly volume**:
The amount of gas a contract commits you to deliver every game week.
_Avoid_: Quota, allocation

**Shortfall**:
Gas you owed under a contract but did not deliver in a game week; you pay for it at the market price.
_Avoid_: Penalty, missed delivery, deficit

## Buyers and negotiation

**Buyer**:
A named customer who signs contracts and takes gas at its own delivery point. The three buyers are the power station, the fertiliser plant and the town gas utility.
_Avoid_: Customer, counterparty, client

**Delivery point**:
The spot on the map where a buyer takes gas; a pipe must reach it before any contract with that buyer can be filled.
_Avoid_: Sales point, hub, terminal

**Buyer need**:
The total weekly volume a buyer will contract for; once its contracts add up to it, the buyer signs nothing new until one ends.
_Avoid_: Demand, capacity, slot

**Trust**:
A buyer's opinion of you, lowered by shortfalls; lower trust makes haggling with that buyer harder.
_Avoid_: Reputation, relationship, goodwill

**Haggle**:
The back-and-forth of offers and counter-offers on price, weekly volume and length that produces a contract.
_Avoid_: Negotiation round, bidding

**Walk-away price**:
A buyer's hidden limit; an offer past it is refused.
_Avoid_: Reserve price, max price, limit

**Patience**:
How many more offers a buyer will hear before walking away from the haggle for a while.
_Avoid_: Mood, tolerance, temper

## Competition

**Rival**:
The single computer-run gas company that buys lease blocks, drills on the same map and haggles for the same buyer need.
_Avoid_: Competitor, AI, opponent

## Pipes

**Pipe capacity**:
The most gas a pipe can carry per game week; larger pipes carry more and cost more.
_Avoid_: Throughput, flow limit, bandwidth

**Compressor**:
A station on a pipeline that restores pressure lost over a long run, letting the pipe reach its full capacity.
_Avoid_: Booster, pump

## Money

**Loan**:
Money borrowed from the bank, charged interest every game week. You start with one and may take one more, at a higher rate.
_Avoid_: Debt, credit, financing

**Accounts panel**:
The screen showing cash, loan balance, this week's income and costs, and a chart of cash and market price over time.
_Avoid_: Ledger, finances screen, dashboard

**Call in**:
The bank demanding its loan back after cash stays below zero for four game weeks in a row, which busts the run.
_Avoid_: Foreclose, default
