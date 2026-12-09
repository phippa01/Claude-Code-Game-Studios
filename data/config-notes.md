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

## The 3D pit (src/pit/)

- `pit_start_money`: $ at the start of a run
- `price_ore_t`: $ per tonne of ore on the train
- `truck_payload_t`: tonnes in one truckload; a load of ore is worth payload x price
- `cost_shovel`, `cost_haul_truck`: $ to buy; `sell_back`: share of the price returned on selling
- `upkeep_shovel`, `upkeep_haul_truck`, `upkeep_plant`: $ per second, working or not
- `block_loads`: truckloads in one block of ground (one cell, one bench)
- `shovel_load_time`: s for a shovel to load one truck; `shovel_speed`: cells/s when it moves
- `haul_speed`: cells/s for an empty truck on the flat
- `haul_loaded_factor`, `haul_uphill_factor`, `haul_downhill_factor`: how many times longer a cell takes loaded, uphill, downhill
- `haul_dump_time`: s to tip a load
- `haul_reroute_wait`: s a truck queues at a shovel before it looks for a quicker one
- `dump_max_height`: lifts a waste dump can rise above the ground
- `plant_hopper`: loads the ROM crusher's hopper holds; `plant_rate`: loads crushed per second
- `stockpile_capacity`: loads the stockpile holds before the crusher stops
- `train_interval`: s between trains; `train_travel`: s to pull in or out
- `train_capacity`: loads a train takes; `train_load_rate`: loads/s; `train_wait`: s it waits at an empty stockpile
- `contractN_loads`, `contractN_reward`: loads to ship and the $ bonus
- `game_speed_max`: the fastest game speed, times normal
- `cam_dist_min`, `cam_dist_max`: how close and how far the 3D camera zooms, in metres-ish world units
- `cam_pan_speed`: world units/s the 3D view moves on WASD at the opening zoom
- `demo_trucks`, `demo_seconds`: the trucks the ready-made mine has (`?demo=1`, and behind the title), and how long `?demo=1` has run when it opens
- `title_seconds`: how long the mine behind the title has been working when the page opens
