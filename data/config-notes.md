# The values' notes

What `prototypes/ironridge-mining-co/config.js` said beside its values, kept here because `data/config.json`
holds no comments. The values themselves are in `data/config.json`.

- `seed`: every gameplay random call reads rng(), seeded from this (or ?seed= in the address)

---- Money -------------------------------------------------------------------------
- `start_money`: $ at the start
- `price_ore`: $ per raw iron ore sold at the dock
- `price_coal`: $ per coal sold
- `price_crushed`: $ per crushed ore sold
- `price_steel`: $ per steel plate sold

Build costs ($). Picking a building up refunds it in full.
- `cost_belt`: per tile
- `cost_road`: per tile

Running costs ($ per second, charged whether busy or idle: an idle machine bleeds money)

---- Machines ----------------------------------------------------------------------
- `hand_cooldown`: s between hand-mining clicks
- `guide_hand_digs`: hand digs before the guide ticks off its first step
- `drill_rate_per_tile`: items/s for each ore tile under an excavator (4 tiles = 0.48/s)
- `drill_buffer`: items an excavator holds before it is blocked
- `belt_speed`: tiles/s
- `belt_spacing`: gap between items on a belt, in tiles
- `bay_capacity`: raw ore a loading bay stores
- `truck_capacity`: ore per truckload
- `truck_speed`: tiles/s on haul road
- `truck_load_time`: s per ore loaded
- `truck_dump_time`: s per ore tipped
- `truck_wait`: s a part-loaded truck waits before leaving
- `truck_reroute_wait`: s a loaded truck waits to tip before it looks for a crusher with a shorter wait
- `crusher_rate`: raw ore crushed per second
- `crusher_hopper`: raw ore the hopper holds
- `crusher_jam_time`: s a crusher's output is stuck before trucks treat it as jammed
- `mill_time`: s per steel plate
- `mill_iron`: crushed ore per plate
- `mill_coal`: coal per plate
- `mill_buffer`: each input a mill holds

---- Orders (the challenge's ramp) -------------------------------------------------
- `order1_count`: iron ore to ship
- `order2_count`: crushed ore to ship
- `order3_count`: steel plates to ship
- `order4_count`: steel plates: the final contract

---- Camera ------------------------------------------------------------------------
- `pan_speed`: screen px/s with WASD or arrows
