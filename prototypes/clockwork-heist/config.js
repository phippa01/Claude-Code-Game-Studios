// PROTOTYPE - NOT FOR PRODUCTION
// Question: Is laying routes and timings, then watching them play out hands-off, satisfying enough that you want one more rewind?
// Date: 2026-12-11
// Every tuning value lives here, each with value, min, max and step. The game reads them live
// through tune.<name> (index.html); the tweak panel, an add-on, writes them back here.
window.CONFIG = {
  seed: 1, // every gameplay random call reads rng(), seeded from this (or ?seed= in the address)
  volume: { value: 0.5, min: 0, max: 1, step: 0.05 },

  // ---- The crew ----
  crew_speed: { value: 1.25, min: 0.5, max: 3, step: 0.05 },          // cells per second, empty-handed
  carry_speed_factor: { value: 0.8, min: 0.3, max: 1, step: 0.05 },   // the carrier's speed with the gold, as a share of crew_speed
  pick_door_time: { value: 6, min: 1, max: 15, step: 0.5 },           // seconds for the lockpick to open a wooden door
  pick_vault_time: { value: 6, min: 1, max: 20, step: 0.5 },          // seconds for the lockpick to open the vault
  cut_time: { value: 2, min: 0.5, max: 10, step: 0.5 },               // seconds for the technician to throw the fuse lever
  camera_off_time: { value: 24, min: 4, max: 60, step: 1 },           // seconds the cameras stay dark after one cut
  lift_time: { value: 2, min: 0.5, max: 10, step: 0.5 },              // seconds for the carrier to lift the gold
  default_wait: { value: 2, min: 0.5, max: 10, step: 0.5 },           // seconds a new wait starts at
  wait_step: { value: 0.5, min: 0.1, max: 2, step: 0.1 },             // the smallest change to a wait, in seconds

  // ---- The guards: fixed clockwork, the same on every try ----
  guard_a_speed: { value: 1.0, min: 0.4, max: 3, step: 0.05 },        // Harlan, back corridor, cells per second
  guard_a_east_pause: { value: 2.4, min: 0, max: 10, step: 0.1 },     // seconds he looks at the vault door
  guard_a_corner_look: { value: 1.6, min: 0, max: 10, step: 0.1 },    // seconds he looks down the west corridor
  guard_a_corner_time: { value: 13.2, min: 0, max: 60, step: 0.1 },   // seconds into the job when he first reaches the corner
  guard_b_speed: { value: 1.25, min: 0.4, max: 3, step: 0.05 },       // Pike, main lobby and hall, cells per second
  guard_b_pause: { value: 2, min: 0, max: 10, step: 0.1 },            // seconds he stops at each end of his round
  guard_b_vault_time: { value: 10.5, min: 0, max: 60, step: 0.1 },    // seconds into the job when he first reaches the vault lobby
  guard_turn_rate: { value: 360, min: 60, max: 1440, step: 30 },      // degrees per second a guard turns

  // ---- Sight and suspicion ----
  sight_range: { value: 5, min: 2, max: 10, step: 0.25 },             // cells a torch reaches
  sight_half_angle: { value: 30, min: 10, max: 80, step: 1 },         // degrees either side of where a guard looks
  touch_range: { value: 0.75, min: 0.3, max: 2, step: 0.05 },         // cells: this close, a guard notices at once
  fill_near: { value: 0.6, min: 0.1, max: 5, step: 0.05 },            // seconds in sight to be spotted, right under the torch
  fill_far: { value: 1.5, min: 0.1, max: 8, step: 0.05 },             // the same at the very end of the torch's reach
  drain_time: { value: 2, min: 0.2, max: 10, step: 0.1 },             // seconds for a full suspicion mark to drain away
  camera_range: { value: 6, min: 2, max: 12, step: 0.25 },            // cells the camera sees
  camera_half_angle: { value: 18, min: 5, max: 60, step: 1 },         // degrees either side of the camera's aim
  camera_sweep: { value: 35, min: 0, max: 90, step: 1 },              // degrees the camera swings each way
  camera_period: { value: 8, min: 2, max: 30, step: 0.5 },            // seconds for one full swing there and back
  camera_fill: { value: 1.0, min: 0.1, max: 5, step: 0.05 },          // seconds in a live camera's view to be spotted

  // ---- The job ----
  max_time: { value: 180, min: 60, max: 300, step: 10 },              // seconds before the plan is called off
  ran_out_grace: { value: 1.5, min: 0, max: 10, step: 0.5 },          // seconds the run plays on after everyone has stopped
  target_time: { value: 140, min: 30, max: 300, step: 5 },            // seconds: a getaway this fast earns a star
  target_tries: { value: 12, min: 1, max: 50, step: 1 },              // tries: a getaway within this many earns a star
  preview_loop: { value: 56, min: 10, max: 180, step: 1 },            // seconds of the guards' rounds the planning view loops over

  // ---- Feel ----
  beat_calm: { value: 0.5, min: 0.1, max: 2, step: 0.05 },            // seconds between clock ticks before the gold is lifted
  beat_escape: { value: 0.25, min: 0.1, max: 2, step: 0.05 },         // the same once the gold is lifted
  cam_distance: { value: 34, min: 10, max: 48, step: 1 },             // the view's starting distance, in cells
  cam_elevation: { value: 50, min: 20, max: 85, step: 1 },            // the view's starting tilt, in degrees
};
