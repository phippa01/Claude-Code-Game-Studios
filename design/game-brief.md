# Game Brief: Neon Courier

## In your words
"Can we make something more interesting and engaging, perhaps a a car racing game in a cyber punk style city enviroment. Lets brain storm"

Picked the concept **Neon Courier** (race delivery runs against the clock through a rain-soaked neon megacity; the city is the track). Chose: camera behind the car; a shift until time runs out; city traffic. Skipped reference games for now.

**Pitch:** Thread a glowing courier car through a rain-slicked neon megacity, racing the clock and finding your own shortcuts to deliver before time runs out. *(guessed)*

**Genre:** Arcade racing: timed delivery runs through an open city. *(guessed)*

**Controls:** WASD / arrow keys to steer and accelerate, Space to drift, Shift to boost. Mobile: on-screen steering, auto-accelerate, tap to drift. *(guessed)*

**Question:** Is finding your own fastest route through a dense neon city, against the clock and through traffic, exciting for ten minutes? *(guessed)*

**Hooks:** The city is the track: no fixed course, and shortcuts (alleys, ramps, elevated roads) reward learning the city. Near-misses with traffic give a burst of boost. *(guessed)*

**Intent:**

## Look and references
- Look: Night-time cyberpunk city; wet streets mirror pink and cyan neon, amber marks deliveries, holographic billboards overhead. Signature detail: the car leaves a glowing light trail. *(guessed)*
- References: none yet (skipped).
- View: 3D · Camera: low chase camera behind the car.

## First minute
You start in a neon-lit garage. A package glows and a holographic arrow points to a drop-off 45 seconds away. You drive down a main street, spot a glowing alley that cuts the corner, take it, and deliver with seconds to spare. Time is added to your clock and the next job is already waiting. *(guessed)*

## Challenge
From about the third delivery: shorter timers, farther drop-offs and more traffic. A crash costs seconds. When the clock hits zero, the shift is over. *(guessed)*

## Core loop
- Get a delivery and its time limit
- Choose a route: main road or a risky shortcut
- Drive, drift and weave through traffic to save seconds
- Deliver to earn time back, then take a harder job

## Goal & fail state
- Make as many deliveries as possible in one shift; score = deliveries made.
- The shift ends when the clock runs out.

## Features
- [ ] Arcade car handling with drift and boost
- [ ] One city district with main roads, alleys, ramps and an elevated road
- [ ] Delivery jobs with countdown timer and waypoint arrow
- [ ] City traffic to weave through (near-miss boost)
- [ ] Neon night look: wet reflective streets, glow, car light trail
- [ ] On-screen timer and score, plus a "shift over" screen with restart
- [ ] Touch controls for mobile

## Your systems
- city traffic · in the slice

## Keep
-

## Avoid
-

## Out of scope
- Police drones, rival couriers, multiplayer, car upgrades or shop, story, more than one district, music. *(guessed)*

## Build order
1. Car handling on one street plus one timed delivery you can fail (does driving feel good?)
2. The district layout with shortcuts
3. Traffic and near-miss boost
4. The neon look
5. On-screen timer, score and shift-over screen
6. Touch controls

---
**Kill condition:** If driving still feels floaty after two tuning rounds, or one route is always obviously best. *(guessed)*

**Who it's for / what they feel:** Players who like quick 5–10 minute arcade sessions and want to feel fast and clever. *(guessed)*

**Games you love / don't:** (skipped)
