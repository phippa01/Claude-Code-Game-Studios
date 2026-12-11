<!-- PROTOTYPE - NOT FOR PRODUCTION -->
# Game Brief: Clockwork Heist

## In your words
Clockwork Heist: plan a robbery on a cutaway model building by placing crew and setting timings, then watch it play out with no control. Rewind, adjust and try again.

Earlier in this conversation: "give me ten amazing ideas for apps using blender and claude code - i want ambitous games that are awesome" · "think outside of the box"

1–7. All questions: "Use usual answers"

**Pitch:** Plan a bank job on a cutaway model: place your crew, set their timings, then watch the heist run like clockwork with no control. Rewind, adjust and try again.

**Genre:** heist planning puzzle (stealth) *(inferred (strong))*

**Controls:** Mouse only. Click a crew member, then click spots on the model to lay their route; add "wait" blocks on a timeline; Play, pause and scrub time; drag to rotate, wheel to zoom. *(guessed)*

**Question:** Is laying routes and timings, then watching them play out hands-off, satisfying enough that you want one more rewind? *(guessed)*

**Hooks:** The plan is your only input: once you press Play you can only watch. You scrub time back and forth over a model building like a film editor. *(guessed)*

**Intent:**

## Look and references
- Look: a hand-built architect's model of a small city bank at night, on a planner's desk under a lamp. Walls are cut away at waist height so every room is open from above. Crew and guards are painted wooden figurines, each with its own outline: a lean lockpick with a satchel, a technician with a headset and case, a broad carrier with a duffel, and capped guards holding torches. Palette: walnut and cream card for the building, brass for things you can use, crew in teal, mustard and coral, guards in navy, alarm red only when someone is spotted; shadows cool blue, lamp light warm. Signature: each guard's sight is a cone of torchlight sweeping the floor, and the timeline looks like a brass clock mechanism. Every figure modelled, never emoji or plain shapes. *(provisional)*
- Models: made with Blender scripts if Blender installs on the build machine; built in code otherwise, and the handover says which.
- References: none named; the planning-table scene of a heist film is the mood. *(guessed)*
- View: 3D · Camera: angled dollhouse view, about 50 degrees, with rotate and zoom. *(provisional)*

## First minute
The bank model sits lit on the desk, guards already walking their loops. A prompt points at the lockpick: click her, then the side door, the corridor and the vault door, and a dotted route appears. Press Play. She walks it, a guard's torch cone sweeps over her at the corner, and the run freezes with a red ring at 0:14. Drag a 4-second wait in before the corner and press Play again: the cone passes and she slips by. Then you add the technician to cut the camera and the carrier to lift the loot. *(guessed)*

## Challenge
The first real snag comes in minutes 2 to 4: two guards' routes cross outside the vault, leaving a gap of a few seconds, while the vault takes time to pick and the camera has to be off. Three crew timings must line up. Being spotted freezes the run and costs only a rewind; your plan is kept. The result card counts tries and heist time against a target to beat. *(provisional)*

## Core loop
- Lay each crew member's route and waits on the model and the timeline
- Press Play and watch it run, with guards, cameras and doors all on fixed clockwork
- The run freezes where someone is spotted; scrub back to see why
- Adjust a route or a wait and run again, until the whole crew is out with the loot

## Goal & fail state
- Win: all three crew leave by the exit with the loot, and nobody was seen. *(provisional)*
- Fail: a guard or live camera sees a crew member for long enough to fill their suspicion mark; the run freezes and you return to the plan. Rewinds are unlimited. *(provisional)*

## Features
- [x] The cutaway bank model: rooms, doors, vault and exit, with rotate and zoom
- [x] Planning: lay a route per crew member, add, edit and delete waits; the plan is kept between runs
- [x] Playback on a timeline: play, pause, speed and scrub; no control of the crew during the run
- [x] Three specialists: the lockpick opens locked doors and the vault (it takes seconds), the technician cuts the cameras for a limited time, the carrier alone can lift the loot and is slower carrying it
- [x] Guards on fixed routes with sight drawn as a torch cone, sweeping cameras, and a suspicion mark that fills and drains
- [x] Spotted freezes the run and shows who saw whom, where and when
- [x] Steal and escape: once the loot is lifted the music shifts and the exit is shown; a result card with tries and time

## Keep
-

## Avoid
- No control of the crew while the heist plays ("with no control")

## Out of scope
- More buildings and jobs: grow it
- Several routes for every job, by talk, tools or force: grow it
- Sound that bends around walls and through doors: add it as a feature

## Build order
1. The slice: one bank job from planning to getaway, with the win and the freeze. Inside it, the planning tool and rewindable playback come first, because they are the least proven part.

---
**Kill condition:** if watching the run still feels like waiting rather than suspense after two rounds of changes. *(guessed)*

**Who it's for / what they feel:** puzzle and planning fans who love the moment a plan comes together. *(guessed)*

**Games you love / don't:** none given
