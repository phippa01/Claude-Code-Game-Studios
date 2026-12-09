# Game Brief: Ironridge Mining Co.

## In your words
i want a fun factorio style iron ore mine builing and operating simulator
1. Stakes: business with money
2. What you build: you pick
3–7. rest usual (feel: busy and growing · look: gritty industrial from above · challenge: gentle start, first juggling act around minute 3–5, nothing to lose · goal: a big steelworks order with smaller orders along the way · a slice from start to finish)
Change: Lets add haul trucks from the mine to the ROM crusher as well.  Lets also add in coal mining which then in combination with the iron ore mine is brought to a steel mill to be turned into steel plats
After play: So the game was fun to play. I liked it. It was similar to Factorio. I think where we want to take it is to make it more lifelike, more realistic, more of a simulation, and also where it feels like you're learning, like you really are learning how to operate an iron ore mine, and how you're building on like the different elements. So from mining iron ore and mining coal, and then bringing that stuff together to the coal, to the steel mill, and managing that. So let's really build out how that can feel realistic, where at the start it's simple, and then the building blocks on how to make it feel like really realistic. So let's brainstorm that and think that through.
After play: So the questions for me, what was the best moment you played and the most annoying? The best moment, I think, like what was fun was like trying to build things out and maximize the the dollar per minute or the value per minute or whatever it was. So trying to build out lots of stuff and see how far you can take that. So optimizing the value per minute. Most annoying, like some the haul trucks. Didn't seem to work properly. They got stuck. They're trying to unload all of them, a lot of them got stuck trying to unload at one specific crusher. That was a bit annoying. Also, it wasn't really clear how things what was required. Like the learning piece was a bit the tutorial piece of the example piece was a little bit clunky. There wasn't anything at all. So having more of clarity, to learn it, step by step, without overdoing it, but so that's a little bit clear. Would be good. Who is the learning for? I think we should do commercial people in mining. Maybe not new to mining, but commercial people. They can see the operation works.
After play: whats next for the development?  this doesnt feel very realistic? i want 3d grahics
Chosen: 3D plus a real pit (ground that gets deeper in benches as you dig, ramps for trucks, waste rock to move). Least realistic today: the look, the mining itself, how things move.
After play: add coal and the steel mill in 3D. Can you also improve the 3d graphics further. And also include conveyors that bring the ore from the rom crusher to the train load out. Also include the ability to upgrade the size of the rom crusher and trainload out and the stock yards
After play: Can there be a an ability to select the excavotr and trucks to redirect them to different mining areas
After a review of ten suggested improvements (ore grade and blending; a moving market; drill and blast; breakdowns, fuel and maintenance; equipment choices; a longer game with saving; smooth terrain; real machine models; cinematic lighting; life and atmosphere): do them all but in the order you believe is appropriate

**Pitch:** Strike iron and coal on a rusty ridge, dig the first ore by hand, then run haul trucks, a crusher and a steel mill that turn rock into steel plates and cash on their own. *(inferred (strong))*

**Genre:** factory automation, run as a business

**Controls:** mouse: click ore or coal to hand-mine; pick a building from the bottom bar and click to place; drag to lay belts and haul roads; R rotates; right-click picks a building up for a full refund; WASD or middle-drag pans, wheel zooms; Space pauses. *(guessed)*

**Question:** is running a two-ingredient mine (trucks → crusher → belts → steel mill), finding its bottleneck and fixing it for profit, fun for 15–20 minutes? *(guessed)*

**Hooks:** every truckload, ore chunk and coal lump is visible moving; the steel mill needs **both** crushed iron and coal, so the short ingredient shows instantly; running costs tick every second, so idle machines and trucks queuing at the crusher visibly bleed money. *(guessed)*

**Intent:** soft or no failure *(you said: nothing you can lose)*

## Look and references
- Look: gritty working mine at dusk, busy, dusty, satisfying. Blocky riveted machines each with its own outline: excavator drills with a turning bit; big yellow haul trucks whose tray visibly fills with rust-red ore; the ROM crusher a hopper with jaws; the steel mill a large furnace with two input chutes and a tall stack; belts with moving chevrons; iron patches jagged rust-red rock, coal seams black and glossy. Palette: dark warm-brown dirt (ground), steel blue-grey (machines), rust-red/orange iron ore, black coal with blue-grey sheen, glowing amber (mill fire), silver (steel plates), safety yellow (trucks, belt edges, warnings), money green; shadows cool, light warm. Signature: the steel mill glows amber and puffs smoke while working; a starved machine goes dark with a yellow warning sign showing the missing ingredient. Every figure drawn, no emoji, no plain circles.
- References: Factorio (the gritty industrial top-down feel and visible items; a guide only, none of its art or interface copied).
- View: 3D (three.js) · Camera: orbiting above the mine; drag to move, right-drag to turn, wheel to zoom *(you said: 3d graphics)*. The first, flat 2D version stays playable as `classic.html`.

## First minute
A dark ridge with a rust-red iron patch, a black coal seam, a rail loading dock on the right edge, and $250. A prompt: "Click the ore." Each click knocks a chunk loose that flies to the dock and sells. First order: "Ship 20 iron ore." You place an excavator drill on the ore; it digs by itself. You drag a belt to the dock: ore rolls along it, cash ticks up while your hands are free. That's the hook. The next order unlocks the ROM crusher and haul trucks: lay a haul road from the pit to the crusher, buy a truck, and watch it fill, drive, tip and return.

## Challenge
Minutes 0–3 easy (hand mining, drills). Minutes 3–6 the crusher and trucks arrive: too few trucks and ore piles at the pit, too many and they queue at the crusher. Then coal and the steel mill unlock: steel sells for far more than raw ore, but the mill needs crushed iron and coal in the right ratio, so one side always runs short at first. Machines and trucks cost running money each second, so a bad layout bleeds cash. No permanent bankruptcy: at $0 machines stall, and hand mining always works to climb back. Later orders ask for more steel at a higher rate.

## Core loop
- Build drills, haul roads, trucks, crusher, belts and steel mills (costs money).
- Iron → trucks → crusher → belt → mill; coal → belt → mill; steel → dock → sold (earns money).
- Spot the short ingredient, the truck queue or the jam; fix it; watch profit/min climb.
- Fill the order, unlock the next machine, take a bigger order.

## Goal & fail state
- Win: ship 300 steel plates to the steelworks (the final order), after smaller orders. *(you said: usual; size guessed)*
- No hard fail: going broke stalls machines until you hand-mine back. *(you said)*

## Features
- [x] Grid map with iron and coal patches, a rail dock that buys goods, and hand mining by click
- [x] Excavator drills on ore or coal; belts (drag to lay, items visible)
- [x] Haul trucks on drawn haul roads: load at the pit, drive to the ROM crusher, tip, return; buy more trucks
- [x] ROM crusher: raw ore in, crushed ore out
- [x] Steel mill: crushed iron ore + coal in, steel plates out
- [x] Money: build costs, running cost per machine and truck, sale prices (ore < coal < steel), a live profit/min readout
- [x] Order chain: 20 iron ore → 60 crushed ore → 20 steel → 300 steel, each unlocking a machine *(guessed)*
- [x] Different rates (drill, truck, crusher, mill) shown on hover; jam and "missing ingredient" signs
- [x] Haul trucks pick the crusher with the shortest wait and leave one that is jammed; a blocked crusher and a waiting truck say why on hover
- [x] A step-by-step guide: a job card with two to four ticked steps and a one-line why, a marker on the map for the current step, hidden with H
- [x] The mine in 3D: red country, a pit that steps down in benches with ramps, a waste dump that rises in lifts, haze, sun and shadows
- [x] A real pit: an orebody under the ground (survey with G), ground marked to dig by dragging a box, and the wall rule: a block comes out only when no block beside it stands higher, so a deeper pit must be a wider one
- [x] Waste and ore: every block is ore or waste; waste costs the same to move and goes to a dump the player marks; the strip ratio is on the site board
- [x] Shovels and haul trucks as machines you buy: a shovel loads one truck at a time, trucks drive the benches and ramps (slower loaded and uphill), queue, tip, and raise dust
- [x] Pit to rail: ROM crusher, stockpile and train load-out; ore is paid for when the train loads it; three contracts in tonnes
- [x] A three-job guide for the pit: open the pit, go deeper, match the fleet
- [x] Coal and the steel mill in 3D: a coal seam to mine with the same shovels and trucks (teal in the survey); a steel mill you build that turns 2 loads of crushed ore and 1 of coal into 1 load of steel, railed first and sold at five times the ore price; a fourth contract in steel *(you said: add coal and the steel mill in 3D)*
- [x] Conveyors from the ROM crusher to the train load-out: crushed ore rides a belt to the stockyard (it takes time, and you see each load on it), and a second belt feeds the load-out bin over the track *(you said: conveyors that bring the ore from the rom crusher to the train load out)*
- [x] Upgrades in a PLANT panel [8]: the ROM crusher (faster, bigger hopper), the stockyard (holds more) and the train load-out (longer train, loaded faster), three levels each, and each visibly grows *(you said: upgrade the size of the rom crusher and trainload out and the stock yards)*
- [x] Better 3D: detailed trucks, shovels and train, mesas, gum trees, rocks and clouds, mill smoke and furnace glow, flashing beacons, dust at the face and the tip *(you said: improve the 3d graphics further)*
- [x] A four-job guide: the third job adds a plant upgrade, the fourth is MAKE STEEL
- [x] Select a shovel or a haul truck (click it, or Tab) and click a marked dig area to send it there; X hands it back to automatic. A sent shovel digs there while there is anything to dig; a sent truck is loaded by the shovels there; with nothing to do there, either works elsewhere until there is *(you said: select the excavator and trucks to redirect them to different mining areas)*
- [x] Smooth terrain: pit walls slope, a berm runs along the rim and the dumps, tipped waste rests at a gentler angle, haul roads climb graded ramps, and roads and ore fade into the ground *(you said: do them all — improvement 7, smooth terrain)*
- [x] Cinematic lighting, day and night: a clock (Day 2 · 14:30) with the sun rising, crossing and setting; sky, haze and light follow the hour; moonlight, flood lamps and headlight pools at night; physically based surfaces, darkened corners and glow; 0 switches to fast graphics *(you said: do them all — improvement 9, cinematic lighting)*
- [x] Ore grade and blending, and a moving market: every ore block has a grade (50–68% Fe), the stockyard blends, trains are paid the market price with a premium or penalty for grade, prices rise and fall, and you can hold sales or set a cut-off grade. New MARKET [7] and FLEET [6] panels *(you said: do them all — improvements 1 and 2)*
- [x] Drill and blast: the top two benches dig as they are, the rock below is hard. A DRILL RIG (FLEET [6]) drills it and BLAST [9] breaks it, with a flash, dust and a shake; a few big blasts cost less than many small ones, and blasting can be set to automatic *(you said: do them all — improvement 3)*
- [x] Detailed machines and life on site: haul trucks, shovels, drill rigs and the train have turning wheels, stairs, handrails, hydraulic rams and a working bucket; a water cart, a grader and light vehicles drive the haul roads, workers walk the plant, engines hum and the train sounds its horn
- [x] Breakdowns, fuel and maintenance: machines wear as they work and can break down; a breakdown costs about five times a planned service. You set the wear at which machines are serviced in FLEET [6] (Maintenance). Haul trucks burn fuel and fill up at the workshop, two at a time *(you said: do them all — improvement 4)*
- [x] Equipment choices: two classes of shovel and of haul truck, bought and sold in FLEET [6]. A 400 t truck carries two loads a trip; a large shovel loads twice as fast. Each costs more to buy, run and mend, and pays only when the other is there to match it *(you said: do them all — improvement 5)*
- [x] A longer game with saving: once the four contracts are filled, ships call at port one after another, each wanting a bigger cargo by a deadline and paying a bonus if it sails full. A second, richer orebody lies buried in the south-west, a long haul from the plant. Every two days a results screen sets the quarter's revenue, costs, margin and cost per tonne beside the quarter before. The mine is saved in the browser as you play, and the title offers to carry on with it *(you said: do them all — improvement 6)*
- [x] Day and night can be switched off: L, or a click on the clock, holds the mine in mid-morning light; the days, ships and quarters run on as before, and the choice is remembered in this browser *(you asked for it after the ten improvements)*
- [x] A polish pass with the game-forge skill: an art bible (design/art/art-bible.md); the game's own bundled typefaces, Barlow and Barlow Condensed; cash that counts up and down with gains and costs floating beside it; panels that ease in; toolbar buttons that answer hover and a press; refusals in red and news in calm colours; a notice on phones and tablets held upright; and a balance simulator that plays the real rules with bots (tools/balance/forge-sim.ts) *(you asked: use the game forge skill)*

## Your systems
- money, costs and sales (business) · in the slice
- iron ore mine building (drills, belts) · in the slice
- haul trucks from the mine to the ROM crusher · in the slice
- coal mining · in the slice
- steel mill turning iron ore and coal into steel plates · in the slice

## Keep
- trying to build things out and maximize the dollar per minute, and see how far you can take that: optimizing the value per minute *(you said)*

## Avoid
- Factorio's name, art, characters and interface

## Out of scope
- Power, fluids and a second network to feed: add it as a feature
- Research that unlocks machines: grow it
- Longer chains past steel (beams, gears): grow it
- Copying a built line as a blueprint: change it after play
- Trains, drones and robots that carry goods: add it as a feature

## Build order
0. Now: the 3D pit from first cut to the train (`src/pit/`, `src/view3d/`, `src/main3d.ts`). Coal, the steel mill, conveyors and plant upgrades are in. Next: play it and tune the steel balance.
1. The first slice (2D, `classic.html`): hand mine → drill → belt → dock → money → haul road, trucks, crusher → coal + steel mill → order chain to 300 steel (soft failure at $0).
2. Ore patches that run out, a splitter, jam-sign polish.

---
**Kill condition:** if balancing trucks, coal and iron against the mill still feels like busywork after two tuning rounds. *(guessed)*

**Who it's for / what they feel:** commercial people in mining, maybe not new to mining, so they can see how the operation works *(you said)*; they feel like a proud mine owner watching trucks roll and steel ship out. *(guessed)*

**Games you love / don't:** Factorio (the style you named)
