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
- `cam_dist_min`, `cam_dist_max`: how close and how far the 3D camera zooms, in metres-ish world units. The closest was 28; it is 12 now that the machines have detail worth a close look (a haul truck is about 3.3 units long)
- `ambience_volume`: how loud the site's background hum (engines, rock on steel) is at its loudest, against the other sounds. A first guess, kept low so it sits under the effects; 0 turns it off
- `cam_pan_speed`: world units/s the 3D view moves on WASD at the opening zoom
- `demo_trucks`, `demo_seconds`: the trucks the ready-made mine has (`?demo=1`, and behind the title), and how long `?demo=1` has run when it opens
- `title_seconds`: how long the mine behind the title has been working when the page opens
- `contract4_loads`, `contract4_reward`: the steel contract: loads of steel to ship and the $ bonus
- `dump_lift_wait`: s of extra driving a truck will accept to tip on a dump cell one lift lower
- `conveyor_time`: s a load of crushed ore rides the conveyor from the ROM crusher to the stockyard
- `cost_crusher_upgrade`, `cost_yard_upgrade`, `cost_loadout_upgrade`: $ for level 2 of the ROM crusher, the stockyard and the train load-out
- `upgrade_cost_growth`: each further level costs this many times the one before
- `upgrade_gain`: each level multiplies the stage's size by this (crusher: rate and hopper; stockyard: capacity; load-out: loading rate and train size)
- `upgrade_max_level`: the top level of each stage
- `price_steel_t`: $ per tonne of steel on the train
- `cost_steel_mill`: $ to build the steel mill; `upkeep_steel_mill`: $ per second once built
- `steel_ore_loads`, `steel_coal_loads`: loads of crushed ore and of coal that make one load of steel (steel railed on an ore contract counts as the ore that went into it)
- `steel_rate`: loads of steel the mill makes a second when it has both
- `steel_yard_capacity`: loads of steel that wait for a train before the mill stops
- `coal_bunker`: loads of coal the mill's bunker holds
- `steel_ore_bin`: loads of crushed ore the mill's feed bin holds; it fills from the stockyard before the train loads
- `day_seconds`: seconds of mine time for one whole day and night; `day_share`: the part of that which is daylight (06:00 to 18:00), so the night passes quicker; `day_start_hour`: the hour a new mine starts at
- `daylight_hour`: the hour the mine is held at when the player switches day and night off (L, or a click on the clock). 10:30 gives a high sun with shadows that still show the shape of the pit; the mine's clock runs on, so days, ships and quarters are unchanged
- `grade_min`, `grade_max`: the poorest and the richest iron ore in the ground, in % iron (Fe); deeper blocks are richer
- `grade_benchmark`: the grade the ore price is quoted at (62% Fe is the trade's usual benchmark); `grade_premium`, `grade_penalty`: the share of the price each % above it adds and each % below takes off. The penalty is steeper than the premium, as in the real trade, which is what makes blending pay
- `market_period`: seconds for one main swing of the ore market (steel's is 1.3 times as long); `market_swing`: how far prices move either side of the usual price (0.3 is 30%)
- `free_dig_benches`: benches from the surface soft enough for a shovel to dig as they are (the weathered cap); below them the rock is hard and has to be drilled and blasted first
- `cost_drill_rig`, `upkeep_drill_rig`: $ to buy a drill rig and $ a second to run it; `drill_time`: seconds to drill one block (a shovel takes about 9 to dig one, so one rig keeps ahead of one shovel, not two); `drill_speed`: cells a second it moves
- `blast_cost_fixed`: $ every blast costs however small (the crew, clearing the pit); `blast_cost_block`: $ of explosives for each block in it; `blast_clear_time`: seconds shovels and rigs stand down after a blast. Together they make a few big blasts cheaper than many small ones
- `blast_auto_blocks`: with blasts on automatic, one fires when this many blocks are drilled (or a smaller one sooner, when the rigs have nothing left to drill and a shovel is idle for want of broken rock)
- `upkeep_shovel` (100 to 80), `upkeep_haul_truck` (50 to 30), `upkeep_drill_rig` (40 to 30): the flat $ a second was cut when wear, fuel and repairs were added, so a well-kept fleet costs about what it did and a neglected one costs more
- `wear_life_truck`, `wear_life_shovel`, `wear_life_drill`: seconds of work that take a machine from as new to worn out (a truck wears only while it drives, a shovel while it loads, a rig while it drills); `wear_loaded_factor`: how many times faster a truck wears with a load on
- `breakdown_rate`: the chance a worn-out machine breaks down in a second of work. The chance at any wear is this times the wear cubed, so it is nothing when new, an eighth of this at half worn, and climbs steeply after: that curve is what makes a service point of 40 to 60% the cheapest
- `repair_time_*`, `repair_cost_*`: seconds a broken-down truck, shovel or drill rig is out and the $ the repair costs, about five times a service; `repair_wear`: the wear a repaired machine comes back with at most (patched up, not as new)
- `service_at`: the wear a new mine services its machines at; `service_at_min`, `service_at_max`, `service_at_step`: how far and in what steps the player may move it in FLEET
- `service_time_*`, `service_cost_*`: seconds a planned service takes and its $. A truck is serviced at the workshop, a shovel or rig where it stands
- `workshop_bays`: trucks the workshop fuels or services at once; the rest wait outside
- `fuel_tank_time`: seconds an empty truck drives on a full tank; `fuel_loaded_factor`: how many times faster a loaded one burns it; `fuel_reserve`: the share of a tank at which an empty truck goes in to fill up (large enough for a whole haul cycle out of a deep pit, so a truck with a way to the workshop does not run dry)
- `fuel_tank_cost`: $ for a whole tank (a fill costs the empty share of it); `refuel_time`: seconds a fill takes
- `fuel_callout_time`, `fuel_callout_cost`, `fuel_callout_fill`: a truck that runs dry waits this long where it stopped, pays this, and gets this share of a tank from the fuel truck: dearer than two whole tanks at the workshop
- `cost_big_shovel`, `upkeep_big_shovel`, `big_shovel_rate`: a large shovel costs nearly twice a standard one and about 60% more to run, and puts a load on a truck this many times as fast. It pays only if trucks are there to take what it digs
- `cost_big_truck`, `upkeep_big_truck`, `big_truck_loads`: a large (400 t) truck costs about 1.7 times a standard one and half as much again to run, and carries this many loads a trip. On a long haul that is cheaper per tonne; behind a standard shovel it just takes twice as long to fill
- `big_truck_fuel_factor`: how many times a standard truck's fuel bill a large truck's is; `big_care_factor`: the same for a large truck's or shovel's service and repair bills
- `ship_loads`: loads of ore the first ship wants once the four contracts are filled (80 loads is 16,000 t in one ten-minute day: about twice what a mine that has just finished contract 4 rails, so the first ship asks for more trucks, not a new mine; the eighth wants about 49,000 t); `ship_growth`: how many times the last ship's cargo each new one wants, for the first `ship_growth_ships` ships, after which they stay the same size; `ship_time`: seconds a ship waits before it sails, loaded or not (one day). The cargo grows and the time does not, so the mine must grow to keep loading them
- `ship_bonus_share`: the bonus for loading a ship in time, as a share of what its cargo sells for at the usual price; `ship_steel_share`: a steel ship (every third, once there is a mill) wants this share of an ore ship's loads
- `quarter_days`: days in a quarter: a results report is shown at the end of each. `report_strong_margin`, `report_sound_margin`: the operating margin (profit over revenue) at which the report calls a quarter strong or sound
- `autosave_seconds`: seconds of play between automatic saves of the mine in the browser
- `cash_float_min`: the smallest jump in cash, in $, that floats up beside the CASH readout. $9,000 shows a sale of one load ($10,000 at the benchmark price), every purchase and every repair, and leaves out the services and fuel that come every few seconds with a big fleet
