// PROTOTYPE - NOT FOR PRODUCTION
// Question: is running a two-ingredient mine (trucks, crusher, belts, steel mill), finding its bottleneck and fixing it for profit, fun for 15-20 minutes?
// Date: 2026-12-08
// Every tuning value lives here, each with value, min, max and step. The game reads them live
// through tune.<name> (index.html); the tweak panel, an add-on, writes them back here.
window.CONFIG = {
  seed: 1, // every gameplay random call reads rng(), seeded from this (or ?seed= in the address)
  volume: { value: 0.5, min: 0, max: 1, step: 0.05 },

  // ---- Money -------------------------------------------------------------------------
  start_money:   { value: 250, min: 0, max: 5000, step: 10 },   // $ at the start
  price_ore:     { value: 2,   min: 0, max: 20,  step: 0.5 },   // $ per raw iron ore sold at the dock
  price_coal:    { value: 3,   min: 0, max: 20,  step: 0.5 },   // $ per coal sold
  price_crushed: { value: 4,   min: 0, max: 40,  step: 0.5 },   // $ per crushed ore sold
  price_steel:   { value: 30,  min: 0, max: 200, step: 1 },     // $ per steel plate sold

  // Build costs ($). Picking a building up refunds it in full.
  cost_drill:    { value: 60,  min: 0, max: 1000, step: 5 },
  cost_belt:     { value: 2,   min: 0, max: 50,   step: 1 },     // per tile
  cost_bay:      { value: 80,  min: 0, max: 1000, step: 5 },
  cost_road:     { value: 2,   min: 0, max: 50,   step: 1 },     // per tile
  cost_truck:    { value: 120, min: 0, max: 2000, step: 10 },
  cost_crusher:  { value: 250, min: 0, max: 3000, step: 10 },
  cost_mill:     { value: 350, min: 0, max: 5000, step: 10 },
  cost_splitter: { value: 20,  min: 0, max: 500,  step: 5 },

  // Running costs ($ per second, charged whether busy or idle: an idle machine bleeds money)
  upkeep_drill:   { value: 0.15, min: 0, max: 5, step: 0.05 },
  upkeep_bay:     { value: 0.05, min: 0, max: 5, step: 0.05 },
  upkeep_truck:   { value: 0.25, min: 0, max: 5, step: 0.05 },
  upkeep_crusher: { value: 0.4,  min: 0, max: 5, step: 0.05 },
  upkeep_mill:    { value: 0.6,  min: 0, max: 5, step: 0.05 },

  // ---- Machines ----------------------------------------------------------------------
  hand_cooldown:      { value: 0.12, min: 0, max: 1, step: 0.02 },  // s between hand-mining clicks
  drill_rate_per_tile:{ value: 0.12, min: 0.02, max: 1, step: 0.01 }, // items/s for each ore tile under an excavator (4 tiles = 0.48/s)
  drill_buffer:       { value: 4,    min: 1, max: 20, step: 1 },      // items an excavator holds before it is blocked
  belt_speed:         { value: 1.6,  min: 0.5, max: 6, step: 0.1 },   // tiles/s
  belt_spacing:       { value: 0.34, min: 0.2, max: 1, step: 0.02 },  // gap between items on a belt, in tiles
  bay_capacity:       { value: 40,   min: 5, max: 200, step: 5 },     // raw ore a loading bay stores
  truck_capacity:     { value: 12,   min: 1, max: 60, step: 1 },      // ore per truckload
  truck_speed:        { value: 3,    min: 0.5, max: 10, step: 0.25 }, // tiles/s on haul road
  truck_load_time:    { value: 0.12, min: 0.02, max: 1, step: 0.02 }, // s per ore loaded
  truck_dump_time:    { value: 0.08, min: 0.02, max: 1, step: 0.02 }, // s per ore tipped
  truck_wait:         { value: 3,    min: 0, max: 20, step: 0.5 },    // s a part-loaded truck waits before leaving
  crusher_rate:       { value: 1.0,  min: 0.1, max: 5, step: 0.1 },   // raw ore crushed per second
  crusher_hopper:     { value: 36,   min: 5, max: 200, step: 1 },     // raw ore the hopper holds
  mill_time:          { value: 3.0,  min: 0.5, max: 20, step: 0.25 }, // s per steel plate
  mill_iron:          { value: 2,    min: 1, max: 10, step: 1 },      // crushed ore per plate
  mill_coal:          { value: 1,    min: 1, max: 10, step: 1 },      // coal per plate
  mill_buffer:        { value: 8,    min: 2, max: 40, step: 1 },      // each input a mill holds

  // ---- Orders (the challenge's ramp) -------------------------------------------------
  order1_count:  { value: 20,  min: 1, max: 500, step: 1 },   // iron ore to ship
  order1_reward: { value: 300, min: 0, max: 5000, step: 10 },
  order2_count:  { value: 60,  min: 1, max: 500, step: 1 },   // crushed ore to ship
  order2_reward: { value: 500, min: 0, max: 5000, step: 10 },
  order3_count:  { value: 20,  min: 1, max: 500, step: 1 },   // steel plates to ship
  order3_reward: { value: 800, min: 0, max: 5000, step: 10 },
  order4_count:  { value: 300, min: 1, max: 2000, step: 10 }, // steel plates: the final contract
  order4_reward: { value: 5000, min: 0, max: 50000, step: 100 },

  // ---- Camera ------------------------------------------------------------------------
  pan_speed: { value: 700, min: 100, max: 2000, step: 50 },  // screen px/s with WASD or arrows
  zoom_min:  { value: 0.6, min: 0.3, max: 1, step: 0.05 },
  zoom_max:  { value: 2,   min: 1, max: 4, step: 0.1 },
};
