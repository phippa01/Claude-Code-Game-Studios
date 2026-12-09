# Evidence: cinematic lighting, day and night

Feature: the mine has a time of day. The sun rises in the east, stands to the north at noon
and sets in the west; the sky, the haze and the colour of the light follow it; at night the
moon lights the ground, flood lamps light the plant, and trucks and shovels throw pools of
light. Surfaces are physically based (paint, steel and glass answer the light differently and
reflect the sky), corners and creases are darkened where light would not reach, and anything
brighter than white glows. Design: `design/game-brief.md` (Features: "Cinematic lighting").
The clock is `src/pit/clock.ts` (tests: `tests/unit/clock.test.ts`); the sky and lights are
`src/view3d/sky.ts`; the finishing passes are `src/view3d/post.ts`.

Asked for after a review: "do them all" (improvement 9 of 10, cinematic lighting).

## The pictures

From the single-file build in headless Chromium with software WebGL, seed 7, `?show=900`,
the hour held with `?hour=`.

| File | What it shows |
|---|---|
| `01-morning-whole-mine.jpg` | 09:00, the hour a new mine starts at |
| `02-noon-plant-soft-corner-shadows.jpg` | 12:30 at the plant: short shadows, darkened corners under conveyors and buildings |
| `03-late-afternoon.jpg` | 17:12: warm low light and haze |
| `04-sunrise-long-shadows.jpg` | 06:36 looking east into the sun: long shadows, mesas in the haze |
| `05-dusk-lamps-coming-on.jpg` | 18:09: the flood lamps and headlights come on |
| `06-night-flood-lamps-and-headlights.jpg` | 23:00: moonlight, the plant under lamps, headlight pools, the furnace glow |
| `07-fast-graphics-setting.jpg` | The same morning with `?gfx=low` (or the 0 key): no finishing passes |

## What was checked by looking

- Night was first too dark to play and the flood lamps burnt the buildings white; the moon
  and sky light were raised and the lamps turned down until the pits read clearly.
- Twilight was darker than night (no sun yet no moon); the sun now gives a little light until
  it is just under the horizon.
- The furnace glow was too strong by day; it is now dimmer in daylight than at night.

## Known rough edges

- Checked only in software rendering: speed and exact look on a real graphics card are not
  measured. A machine that cannot keep up drops to the fast setting by itself (0 changes it).
- Headlights are pools of light on the ground, not real beams: they do not light walls.
- The hour runs with the mine's clock, so fast-forward makes the day pass faster.
