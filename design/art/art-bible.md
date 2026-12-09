# Art bible: Ironridge Mining Co.

Every visual decision reads from this file. Change the file first, then the game.
Written 2026-12-09 from the game as built (stages A to H), so it describes what is on screen
and fixes it as the rule for what comes next.

## Direction

- **Style:** stylised low-poly diorama. Simple shapes, soft corners, real light and shadow.
- **Mood:** hot, hard-working, under control.
- **Real-world reference points:** the Pilbara in Western Australia: red iron earth, grey-green
  spinifex and snappy gums, pale dust, a hazy blue sky. Haul-truck yellow, hazard stripes,
  site signage, and the amber and black of a control room at night.
- **Must never look like:** a spreadsheet with a 3D picture behind it; photoreal; neon arcade.

## Palette

| Role | Hex | Used for |
|---|---|---|
| Background (world) | `#b4532a` | Red iron earth: most of every frame |
| Background alt | `#dcc7a8` | Dust haze, fog and the horizon by day |
| Surface | `#16110d` | Panels, the top bar, the toolbar (at 90 to 97% opacity) |
| Surface raised | `#2b241d` | Buttons, rows, bars inside a panel |
| Surface line | `#4a3d2e` | Panel rules and button edges |
| Text | `#f6ecd8` | Warm white: all body text |
| Text muted | `#b9a98f` | Labels, small print, the clock |
| Primary accent | `#f2c21b` | Haul-truck yellow: hazard stripes, headings, the thing to look at |
| Secondary accent | `#b9c0c6` | Steel: steel loads, steel ships, the mill |
| Success | `#7ef08a` | Money in, a contract filled, the guide's next step |
| Warning | `#ff9a7a` | Time running out, prices falling |
| Danger | `#ff6a52` | Broken down, refused, running at a loss |

Rule: 60% world, 30% surfaces, 10% accent. Yellow is the accent and marks the one thing to
look at in a panel. Green is only used for money in and progress. Colour is never the only
signal: every coloured state also has a word, an arrow or an icon.

## Typography

- **Display face** (titles and big numbers, bold at 22 px and up): Barlow Condensed Bold.
- **Body face** (interface and text): Barlow, Medium for regular and Bold for bold.
- Both are bundled with the game from `@fontsource` (SIL Open Font Licence), so they look the
  same on every machine with no download from a font server. `src/screen.ts` picks the face
  from the size and weight.
- **Size scale** (in the game's 1280 x 720 units): 12, 13, 14, 16, 18, 20, 24, 32, 62.
- Numbers use tabular figures: yes.

## Shape and line

- Corner radius: 3 (bars), 6 (buttons, cards), 8 (big panels).
- Stroke: 1 px for rules, 1.5 to 2 px for the frame of something that wants attention.
- Icons: drawn in code in the toolbar style (flat, two colours, no outline).
- Shadows: real shadows in the 3D world; none on the 2D panels, which sit on a dark wash.
- Hazard stripes (yellow and black) mark the top bar, the toolbar and important panels.

## Lighting and atmosphere

- Time of day: a turning day with a long day and a short night (`day_share`), or held at 10:30
  when the player switches it off. A low morning and evening sun gives long shadows.
- Sky: a shader gradient dome (no photo HDRI), horizon colour shared with the fog.
- Fog: `#dcc7a8` by day, darkening at night, so the world fades into haze, not an edge.
- Renderer: ACES filmic tone mapping, soft shadows, ambient occlusion (soft contact shadows)
  and a light bloom on lamps and hot metal. "Graphics: fast" (0) turns the last two off.

## Camera

- Angle: a three-quarter view from the south; a long lens for the diorama look.
- Movement: drag to pan, Q/E or right-drag to turn, wheel to zoom; eased.
- Idle: the title turns slowly around the mine.

## Motion

- Durations: 150 ms for small changes (a button, a counter), 250 ms for panels, 6 s for a
  banner.
- Easing: ease-out on arrival.
- Idle: trucks, shovels, service vehicles, conveyors, the train, dust, smoke and clouds.

## Audio

- No music; the site is the music. Ambience: engine hum that rises with the fleet.
- Interface sounds: short and mechanical (clicks, a register for an order, an alarm for a
  breakdown), generated in code with Web Audio.

## Asset register

| Asset | Source | Licence | Notes |
|---|---|---|---|
| Every model, texture and sound | Code in `src/view3d/` and `src/audio.ts` | the project's | No files: all made in code |
| Barlow, Barlow Condensed | `@fontsource/barlow`, `@fontsource/barlow-condensed` 5.3.0 | OFL-1.1 | Latin letters only, three cuts |
| three.js | npm `three` 0.186.1 | MIT | Rendering |

## Budgets

- Models: low-poly, built from a few hundred triangles each; repeated props instanced.
- Textures: generated in code, 256 px or less.
- Total first load: under 1 MB as one HTML file (about 870 KB, 290 KB compressed).
