<!-- PROTOTYPE - NOT FOR PRODUCTION -->
<!-- Question: Is choosing between a safe contract and a risky market price, while stretching your pipeline network, tense and fun for 30 minutes? -->
<!-- Date: 2026-12-11 -->
# Wellhead art bible (first playable)

One direction, read by every visual change (decision 0005: clean realistic 3D, not photo-realism).

**Mood:** a polished model railway of an outback gas field. Hot, dry, wide days; quiet blue nights where the gas flares are the brightest thing on the map.

## Palette
| Role | Hex | Used for |
|---|---|---|
| Ochre earth | `#b4774a` | ground base |
| Red earth | `#9a4c2c` | ground variation, rocks `#7a3a24` |
| Sand / salt | `#d9a46c` / `#e7dcc6` | dry creek bed, pale patches |
| Spinifex / mulga | `#9c9456` / `#5f6b3b` | vegetation |
| Steel | `#9aa4ab` | rigs, stacks, structures |
| Pipe yellow (accent) | `#f2c230` | pipes, owned lease outlines, primary buttons only |
| Valve red | `#c0392b` | wellhead valves, power-station stack bands |
| Flare | `#ffd66e` to `#ff801e` | flames and night glow |
| UI panel | `rgba(22,20,19,0.84)` | graphite glass panels |
| UI text / muted | `#efe6d8` / `#a99d8b` | text |
| Good / bad / info | `#6fcf8a` / `#ec6a4f` / `#7cc6d8` | money up, money down, market price and news |

Pipe yellow is the one accent: it means "yours" (your pipes, your land, your next action).

## Type
- **Barlow Condensed** 600/700: headings, numbers in the top bar, buyer names. Industrial signage feel.
- **IBM Plex Sans** 400/500/600: body text, tips, tables. Tabular numbers everywhere.

## Lighting
Sun arcs across a sky shader; ACES tone mapping; soft shadows. Day/night cycle every 4 game weeks.
At night: moonlight from the north-west, stars, lit town windows, and bloom on the flares and their ground glow.

## Shapes and scale
Buildings and rigs are drawn far larger than life (about 1 unit = 1 km of map, a rig is ~5 units tall) so they read from the default camera.
Everything is built from simple solids with real proportions: lattice derrick, valve "Christmas tree", horizontal separator, flare stack, gabled compressor shed, spheres and prilling tower at the fertiliser plant, banded stacks at the power station.
No emoji, no flat icons standing in for objects. Icons in the UI are line drawings (SVG) in one stroke weight.

## Motion
Flames flicker; gas flow shows as dashes moving along pipes at the speed of the flow; the rig's travelling block rises and falls; steam drifts from the plants; a puff of dust (gas found) or brown dust (dud) when a drill finishes; cash change floats up in the top bar each week.

## Later (Blender pass)
Replace the code-built models with Blender models in the same palette and proportions; keep this file as the reference.
