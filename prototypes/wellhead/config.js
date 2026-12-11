// PROTOTYPE - NOT FOR PRODUCTION
// Question: Is choosing between a safe contract and a risky market price, while stretching your pipeline network, tense and fun for 30 minutes?
// Date: 2026-12-11
// Every tuning value lives here, each with value, min, max and step. The game reads them live
// through tune.<name> (index.html and sim.js); the tweak panel, an add-on, writes them back here.
// Units: gas in TJ (terajoules) per game week, prices in $ per GJ, money in dollars, distance in km.
(typeof window !== 'undefined' ? window : globalThis).CONFIG = {
  seed: 1, // every gameplay random call reads rng(), seeded from this (or ?seed= in the address)
  volume: { value: 0.5, min: 0, max: 1, step: 0.05 },

  // ---- Time ----
  week_seconds: { value: 6, min: 2, max: 20, step: 0.5 },        // real seconds per game week at 1x
  run_weeks: { value: 260, min: 26, max: 520, step: 1 },        // five game years
  day_night_weeks: { value: 4, min: 1, max: 12, step: 0.5 },    // one day-night cycle, in game weeks

  // ---- Money ----
  start_cash: { value: 14000000, min: 2000000, max: 40000000, step: 500000 },
  start_loan: { value: 14000000, min: 0, max: 40000000, step: 500000 },
  loan_rate: { value: 0.07, min: 0, max: 0.3, step: 0.005 },          // per game year
  loan2_amount: { value: 10000000, min: 0, max: 30000000, step: 500000 },
  loan2_rate: { value: 0.13, min: 0, max: 0.4, step: 0.005 },         // the second loan's rate
  repay_step: { value: 1000000, min: 100000, max: 5000000, step: 100000 },
  callin_weeks: { value: 4, min: 1, max: 12, step: 1 },               // weeks below zero before the bank calls in

  // ---- Land and surveys ----
  lease_price_base: { value: 900000, min: 0, max: 5000000, step: 50000 },
  lease_price_gas: { value: 2200000, min: 0, max: 8000000, step: 50000 }, // added for a gassy block
  survey_cost: { value: 350000, min: 0, max: 3000000, step: 25000 },
  survey_noise: { value: 0.12, min: 0, max: 0.4, step: 0.01 },        // how far a survey can be off

  // ---- Wells ----
  drill_cost: { value: 2600000, min: 200000, max: 10000000, step: 100000 },
  drill_weeks: { value: 4, min: 1, max: 16, step: 1 },
  well_spacing_km: { value: 2.5, min: 0.5, max: 8, step: 0.5 },
  well_rate_min: { value: 10, min: 1, max: 80, step: 1 },             // TJ/week from a weak find
  well_rate_max: { value: 44, min: 2, max: 150, step: 1 },            // TJ/week from the richest spot
  decline_weeks: { value: 62, min: 10, max: 300, step: 1 },           // weeks of full flow to fall to about 37%
  well_opex: { value: 32000, min: 0, max: 400000, step: 5000 },       // $/week while producing
  shutin_opex: { value: 8000, min: 0, max: 200000, step: 1000 },     // $/week while shut in

  // ---- Pipes and compressors ----
  pipe_small_cap: { value: 60, min: 5, max: 400, step: 5 },           // TJ/week
  pipe_large_cap: { value: 200, min: 10, max: 1000, step: 10 },
  pipe_small_cost_km: { value: 45000, min: 1000, max: 500000, step: 1000 },
  pipe_large_cost_km: { value: 105000, min: 1000, max: 800000, step: 1000 },
  pressure_free_km: { value: 35, min: 5, max: 150, step: 1 },         // km from a well or compressor at full capacity
  pressure_loss_per_km: { value: 0.012, min: 0, max: 0.05, step: 0.001 },
  pressure_min: { value: 0.25, min: 0.05, max: 1, step: 0.05 },       // a pipe never falls below this share
  compressor_cost: { value: 2400000, min: 100000, max: 10000000, step: 100000 },
  compressor_opex: { value: 30000, min: 0, max: 300000, step: 1000 },
  salvage_share: { value: 0.5, min: 0, max: 1, step: 0.05 },          // share of a pipe's or compressor's cost counted in company value
  well_value_share: { value: 0.6, min: 0, max: 1.5, step: 0.05 },     // a well is worth this x drill cost x (output now / first output)

  // ---- Market price ----
  price_start: { value: 8.5, min: 1, max: 30, step: 0.1 },            // $/GJ
  price_base: { value: 8.5, min: 1, max: 30, step: 0.1 },             // where the price drifts back to
  price_min: { value: 2.2, min: 0.5, max: 10, step: 0.1 },            // never zero
  price_max: { value: 22, min: 5, max: 60, step: 0.5 },
  price_reversion: { value: 0.05, min: 0, max: 0.5, step: 0.01 },     // share of the gap closed each week
  price_noise: { value: 0.035, min: 0, max: 0.2, step: 0.005 },       // weekly wobble
  shock_every_weeks: { value: 10, min: 3, max: 52, step: 1 },         // average gap between big moves
  shock_min: { value: 0.18, min: 0, max: 1, step: 0.01 },
  shock_max: { value: 0.42, min: 0, max: 1, step: 0.01 },
  headline_accuracy: { value: 0.8, min: 0.5, max: 1, step: 0.05 },
  crash_week: { value: 42, min: 5, max: 200, step: 1 },               // the early crash (about minute 4)
  crash_size: { value: 0.45, min: 0, max: 0.9, step: 0.05 },

  // ---- Buyers and haggling ----
  trust_shortfall_loss: { value: 5, min: 0, max: 40, step: 1 },       // trust lost in a short week (more if very short)
  trust_weekly_gain: { value: 0.35, min: 0, max: 5, step: 0.05 },     // trust gained in a full-delivery week
  haggle_open_share: { value: 0.8, min: 0.4, max: 1, step: 0.01 },    // a buyer's first counter as a share of its walk-away price
  haggle_meet_share: { value: 0.55, min: 0, max: 1, step: 0.05 },     // how far a buyer moves toward a fair offer
  walkaway_cooldown_weeks: { value: 6, min: 0, max: 52, step: 1 },
  insult_over: { value: 0.15, min: 0, max: 1, step: 0.01 },           // an offer this far past the limit costs two patience
  ref_price_weeks: { value: 12, min: 1, max: 52, step: 1 },           // buyers judge price on this many past weeks

  // ---- The rival (decision 0016: it competes but can never go bust) ----
  rival_start_week: { value: 8, min: 0, max: 100, step: 1 },        // weeks before it starts moving
  rival_lease_every: { value: 11, min: 2, max: 60, step: 1 },       // average weeks between lease purchases
  rival_jump_chance: { value: 0.35, min: 0, max: 1, step: 0.05 },   // chance it grabs a rich block anywhere, not just next door
  rival_max_blocks: { value: 9, min: 1, max: 30, step: 1 },
  rival_drill_every: { value: 8, min: 1, max: 40, step: 1 },        // average weeks between wells
  rival_contract_every: { value: 7, min: 1, max: 40, step: 1 },     // average weeks between contract bids
  rival_contract_share: { value: 0.75, min: 0.1, max: 1, step: 0.05 }, // share of its spare gas it will contract
  rival_max_share: { value: 0.5, min: 0, max: 1, step: 0.05 },      // most of any buyer's need the rival will hold
  rival_courting_weeks: { value: 4, min: 1, max: 20, step: 1 },     // warning you get before it signs
  rival_spare_cap: { value: 60, min: 0, max: 400, step: 5 },        // it stops drilling with this much unsold gas
  rival_pressure: { value: 0.96, min: 0.8, max: 1, step: 0.01 },    // a buyer the rival is courting pays you this much less
  year_report: { value: 1, min: 0, max: 1, step: 1 },               // 1 = show a report card at each year end

  // Buyers are data, not sliders: each one's place, size and temperament.
  buyers: [
    { id: 'town', name: 'Corella Creek Gas', role: 'Town gas utility', x: -36, z: 30, need: 30,
      premium: 1.28, patience: 5, trust: 70, prefMonths: 12, lengthSlope: -0.03, openAtStart: true,
      blurb: 'Small, steady and loyal. Pays well, but only needs a little gas.' },
    { id: 'fert', name: 'Saltbush Fertilisers', role: 'Fertiliser plant', x: 38, z: 42, need: 70,
      premium: 1.14, patience: 4, trust: 55, prefMonths: 24, lengthSlope: 0.05, openAtStart: false,
      blurb: 'Wants long, reliable supply and pays more the longer you commit.' },
    { id: 'power', name: 'Barra Ridge Power Station', role: 'Power station', x: 46, z: -44, need: 140,
      premium: 1.06, patience: 3, trust: 50, prefMonths: 6, lengthSlope: -0.035, openAtStart: false,
      blurb: 'Huge appetite, tight-fisted, short on patience. Prefers short deals.' },
  ],

  // The basin: 6 x 6 lease blocks of 20 km. Gas pockets are hidden; surveys only hint at them.
  map: {
    size_km: 120, blocks: 6, start_block: [1, 3], rival_block: [4, 1], rival_name: 'Gidgee Energy',
    pockets: [
      { x: -27, z: 12, r: 5, rich: 0.72 }, { x: -6, z: 22, r: 7, rich: 0.9 },
      { x: 22, z: -6, r: 10, rich: 0.82 }, { x: -38, z: -30, r: 7, rich: 0.62 },
      { x: 42, z: 30, r: 6, rich: 0.95 }, { x: -4, z: -34, r: 9, rich: 0.7 },
      { x: 50, z: -26, r: 6, rich: 0.55 }, { x: 14, z: 46, r: 6, rich: 0.6 },
      { x: -50, z: 50, r: 5, rich: 0.5 }, { x: 30, z: -50, r: 5, rich: 0.65 },
      { x: -20, z: -8, r: 4, rich: 0.45 }, { x: 4, z: 4, r: 4, rich: 0.5 },
    ],
  },
};
if (typeof module !== 'undefined') module.exports = globalThis.CONFIG;
