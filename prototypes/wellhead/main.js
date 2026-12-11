// PROTOTYPE - NOT FOR PRODUCTION
// Question: Is choosing between a safe contract and a risky market price, while stretching your pipeline network, tense and fun for 30 minutes?
// Date: 2026-12-11
// The game loop, scenes and the check hooks (window.game), kept from the /prototype one-shot starter.
'use strict';
// ---- Built to be checked (the one-shot starter's hooks, kept) -------------------------------
const params = new URLSearchParams(location.search);
const tune = new Proxy({}, { get: (_, k) => CONFIG[k].value }); // live: tune.week_seconds is CONFIG.week_seconds.value
const STEP = 1 / 60;            // simulation step in seconds
const TITLE = 'Wellhead';
const clock = window.GAME_CLOCK || { now: () => performance.now() / 1000 }; // a check may inject one
const CHEAP = params.get('render') === 'cheap'; // a headless shot or check: 3D draws cheap; players never see it
const events = []; // window.game.events
// Gameplay randomness lives in the sim's own seeded rng (sim.js), stored in the state, so a run replays exactly.

// ---- Input: keys by position (event.code), OS key repeat ignored ----
const down = new Set(), hit = new Set();
const pressed = code => hit.has(code);
addEventListener('keydown', e => {
  if (e.target && (e.target.tagName === 'INPUT')) return;
  Audio2.start();
  if (!e.repeat) { down.add(e.code); hit.add(e.code); }
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', e => down.delete(e.code));
addEventListener('pointerdown', () => Audio2.start());
addEventListener('blur', () => down.clear());

// ---- Scenes: title, play, pause (the sim stops; you can still build), results, over, figures ----
let scene, state, speed = 1, dayPhase = 0.18;
function reset() {
  const seed = Number(params.get('seed')) || CONFIG.seed || 1;
  state = Sim.createGame(seed);
  speed = 1; dayPhase = 0.18;
  UI.newRun(state);
}
function setScene(s) { scene = s; UI.showScene(s); }
const scenes = {
  title: { update(dt) { dayPhase = (dayPhase + dt / 40) % 1; if (pressed('Enter')) { reset(); setScene('play'); } } },
  figures: { update() {} },
  play: {
    update(dt) {
      if (pressed('Space') || pressed('KeyP')) { setSpeed(0); return; }
      if (state.haggle) return; // time stops at the negotiating table
      const weeks = Sim.advance(state, dt, speed);
      if (weeks) { UI.onWeek(state, weeks); events.push({ type: 'week', week: state.week }); }
      dayPhase = (dayPhase + dt * speed / (tune.day_night_weeks * tune.week_seconds)) % 1;
      if (state.over) { setScene(state.result.why === 'bust' ? 'over' : 'results'); }
    },
  },
  pause: { update() { if (pressed('Space') || pressed('KeyP')) setSpeed(UI.lastSpeed || 1); } },
  over: { update() { if (pressed('KeyR') || pressed('Enter')) { reset(); setScene('play'); } } },
  results: { update() { if (pressed('Enter')) { reset(); setScene('play'); } } },
};
function setSpeed(v) {
  if (scene !== 'play' && scene !== 'pause') return;
  if (v > 0) UI.lastSpeed = v;
  speed = v; setScene(v === 0 ? 'pause' : 'play'); UI.speedChanged(v);
}

// ---- Loop: fixed step, frame time clamped ----
function step() {
  if (pressed('KeyM')) { Audio2.toggleMute(); UI.muteChanged(); hit.delete('KeyM'); }
  if (scene === 'play' || scene === 'pause') UI.keys(pressed);
  scenes[scene].update(STEP); hit.clear();
}
let last, acc = 0, lastDraw = 0;
function tick() {
  const now = clock.now();
  acc += Math.min(now - last, 0.25); last = now;
  while (acc >= STEP) { step(); acc -= STEP; }
  drawFrame();
}
function drawFrame() {
  const now = clock.now(), dt = Math.min(0.1, Math.max(0, now - (lastDraw || now))); lastDraw = now;
  if (scene !== 'figures') World.sync(state);
  World.frame(state, dt, scene === 'figures' ? 0.25 : dayPhase, scene === 'play' ? speed : 0);
  World.render();
  UI.frame(state, scene, speed, dt);
}
function frame() { tick(); requestAnimationFrame(frame); }
function timer() { if (document.visibilityState === 'visible' && clock.now() - last > 0.1) tick(); }

// ---- What a check can read and drive (?manual=1 stops the loop; players never see it) ----
window.game = {
  get scene() { return scene; },
  get state() { return state; },
  press(code) { hit.add(code); },
  hold(code, on) { on ? down.add(code) : down.delete(code); },
  get events() { return events; },
  step(n = 1, draw = true) { for (let i = 0; i < n; i++) step(); if (draw) drawFrame(); },
  start() { reset(); setScene('play'); },
  setSpeed,
  act(name, ...args) { const r = Sim[name](state, ...args); World.sync(state); UI.refresh(state); return r; },
  weeks(n) { for (let i = 0; i < n && !state.over; i++) { Sim.weekly(state); UI.onWeek(state, 1); } if (state.over) setScene(state.result.why === 'bust' ? 'over' : 'results'); drawFrame(); },
  ui: () => UI,
};

World.init(document.getElementById('game'), { cheap: CHEAP });
reset();
UI.init({ setSpeed, start: () => { reset(); setScene('play'); }, restart: () => { reset(); setScene('play'); } });
const sceneParam = params.get('scene');
if (sceneParam === 'figures') { UI.figures(World.figures()); setScene('figures'); }
else setScene(sceneParam === 'play' ? 'play' : 'title');
last = clock.now();
if (params.get('manual') === '1') drawFrame();
else { requestAnimationFrame(frame); setInterval(timer, 50); }
