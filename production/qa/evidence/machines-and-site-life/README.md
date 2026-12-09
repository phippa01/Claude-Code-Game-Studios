# Machine models and site life — evidence

Captured 2026-12-09 from the single-file build (`npm run build:single`), headless
Chromium with software WebGL, 1280×720. Every shot uses the `?show=…` showcase mine
(two shovels, eight trucks, a drill rig, the steel mill).

| File | What it shows |
|---|---|
| `01-haul-truck.jpg` | A loaded haul truck up close: treaded tyres with rims and wheel nuts, the stair across the grille, handrails round the deck, cab with glass between posts, mirrors, exhaust stack, fuel tank, ribbed tray with its canopy over the cab. |
| `02-shovel-loading.jpg` | A shovel mid-swing with rock in its toothed bucket: crawler tracks with pads, hydraulic rams on the boom, stick and bucket, louvred engine house, handrails, twin exhausts, hazard stripes on the counterweight. Two trucks queue. |
| `03-drill-rig.jpg` | The drill rig drilling beside a shovel: lattice mast with cross-bracing stood up on its ram, cab, dust collector. |
| `04-train.jpg` | The train under the load-out: ribbed ore wagons and the locomotive with handrails along its walkways. A worker in hi-vis stands by the stockyard. |
| `05-service-fleet.jpg` | The service fleet on its park by the workshop: the water cart (part in frame), the grader with its blade, a light vehicle with its flag, and two people on foot. |
| `06-water-cart.jpg` | The water cart out on a haul road beside a pit, spray coming off the bar at its back. |
| `07-workshop.jpg` | The workshop yard: parked light vehicles, the grader and three workers walking between the site office and the workshop doors. |
| `08-night-truck.jpg` | The same truck view at 21:00: headlights lit and throwing a pool of light on the road, the shovel working under its own lights. |
| `09-wide.jpg` | The whole mine late in the afternoon, at the usual playing distance. |

## What was checked

- The page console is clean in every shot.
- 153 unit tests pass (`npm run test:unit`); 11 are new in `tests/unit/pit-service.test.ts`
  (a service vehicle leaves its park, pulls up short of its stop, only drives onto cells a
  truck could, comes home each round, is put back on its park when cut off, finds a new way
  when the road is dug away, and changes nothing in the mine; the train reports its arrival once).
- 8 browser tests pass (`npm run test:e2e`).

## Not checked

- The pictures are from a software renderer. The game has not been watched on a real
  graphics card, so frame rate with the more detailed models is not measured.
- The two new sounds (the site's engine hum and the train's horn) were never listened to:
  the headless browser has no speakers. Their levels are first guesses
  (`ambience_volume` in `data/config.json`).
- Service vehicles and haul trucks can drive through one another on a narrow road. Haul
  trucks already did this to each other; it is not new, and not fixed here.
- The models are built in code from boxes and cylinders. They are far more detailed than
  before, but they are stylised, not photo-real scans of real machines.
