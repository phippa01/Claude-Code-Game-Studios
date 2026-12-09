// The game: the one-shot's script, carried over as it was. The grow step splits it
// by what the code does and moves it to TypeScript.
import './config.js';

'use strict';
// Ironridge Mining Co. A small iron and coal mine run as a business: excavators, belts, haul
// trucks on drawn roads, a run-of-mine crusher and a steel mill. Every value is in config.js.

// ---- Built to be checked ----------------------------------------------------------------
const params = new URLSearchParams(location.search);
const tune = new Proxy({}, { get: (_, k) => CONFIG[k].value }); // live: tune.speed is CONFIG.speed.value
const STEP = 1 / 60;            // simulation step in seconds; motion is per second, never per frame
const W = 1280, H = 720;        // logical size
const PIXEL = false;
const FONT = '"Trebuchet MS", "Segoe UI", Verdana, sans-serif';
const TITLE = 'Ironridge Mining Co.';
const CONTROLS = [
  'Click the ore to dig it by hand',
  '1-8 or the bottom bar: pick a building · click to place · drag to lay belts and roads',
  'R: rotate · Right-click: pick up (full refund) · Q: put the tool down',
  'WASD / arrows / middle-drag: pan · Wheel: zoom · Space or P: pause · M: mute',
];
const clock = window.GAME_CLOCK || { now: () => performance.now() / 1000 }; // a check may inject one
const CHEAP = params.get('render') === 'cheap';
let seed;
function rng() { // mulberry32; every gameplay random call reads this, never Math.random
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function hash(x, y, k = 0) { // decoration-only noise: fixed per tile, never touches rng()
  let h = Math.imul(x * 374761393 + y * 668265263 + k * 2246822519, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const events = []; // window.game.events

// ---- Screen ---------------------------------------------------------------------------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let viewScale = 1;
function fit() {
  const k = Math.min(innerWidth / W, innerHeight / H);
  const s = PIXEL ? Math.max(1, Math.floor(k)) : k;
  const r = PIXEL ? 1 : s * (devicePixelRatio || 1);
  canvas.width = Math.round(W * r); canvas.height = Math.round(H * r);
  canvas.style.width = Math.round(W * s) + 'px'; canvas.style.height = Math.round(H * s) + 'px';
  canvas.style.marginTop = Math.max(0, Math.floor((innerHeight - H * s) / 2)) + 'px';
  canvas.style.imageRendering = PIXEL ? 'pixelated' : 'auto';
  viewScale = r;
  ctx.setTransform(r, 0, 0, r, 0, 0); ctx.imageSmoothingEnabled = !PIXEL;
}
addEventListener('resize', fit); fit();
function clear(c) { ctx.fillStyle = c; ctx.fillRect(0, 0, W, H); }
function text(s, x, y, size, c, align = 'center', bold = false) {
  ctx.fillStyle = c; ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`; ctx.textAlign = align;
  ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
}
function textW(s, size, bold = false) { ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`; return ctx.measureText(s).width; }

// ---- Input -------------------------------------------------------------------------------
const down = new Set(), hit = new Set();
const pressed = code => hit.has(code);
addEventListener('keydown', e => {
  startAudio();
  if (!e.repeat) { down.add(e.code); hit.add(e.code); }
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', e => down.delete(e.code));
addEventListener('pointerdown', () => startAudio());
addEventListener('blur', () => down.clear());

// Mouse: handlers only record; the step applies it, so game logic stays on the fixed step.
const mouse = { x: W / 2, y: H / 2, over: false };
const actions = [];
function toLogical(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
canvas.addEventListener('pointerdown', e => {
  const p = toLogical(e); mouse.x = p.x; mouse.y = p.y; mouse.over = true;
  actions.push({ t: 'down', b: e.button, x: p.x, y: p.y });
  canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
  e.preventDefault();
});
canvas.addEventListener('pointermove', e => {
  const p = toLogical(e); mouse.x = p.x; mouse.y = p.y; mouse.over = true;
  actions.push({ t: 'move', x: p.x, y: p.y });
});
canvas.addEventListener('pointerup', e => { const p = toLogical(e); actions.push({ t: 'up', b: e.button, x: p.x, y: p.y }); });
canvas.addEventListener('pointerleave', () => { mouse.over = false; });
canvas.addEventListener('wheel', e => { e.preventDefault(); actions.push({ t: 'wheel', d: Math.sign(e.deltaY), x: mouse.x, y: mouse.y }); }, { passive: false });
canvas.addEventListener('contextmenu', e => e.preventDefault());

// ---- Audio -------------------------------------------------------------------------------
let audio = null, muted = false;
function startAudio() {
  if (!audio) {
    const ac = window.GAME_AUDIO || new (window.AudioContext || window.webkitAudioContext)();
    const out = ac.createGain(); out.gain.value = muted ? 0 : tune.volume;
    out.connect(ac.destination); audio = { ac, out };
  }
  if (audio.ac.state === 'suspended') audio.ac.resume();
}
function setMuted(m) { muted = m; if (audio) audio.out.gain.value = m ? 0 : tune.volume; }
addEventListener('tune', () => setMuted(muted));
function tone(freq, dur, type = 'square', vol = 0.3, slide = 0) {
  if (!audio || muted) return;
  const t = audio.ac.currentTime, o = audio.ac.createOscillator(), g = audio.ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(audio.out); o.start(t); o.stop(t + dur);
}
const sfx = {
  dig() { tone(520 + rng() * 120, 0.07, 'square', 0.12, -200); tone(180, 0.09, 'triangle', 0.15); },
  place() { tone(140, 0.12, 'square', 0.18, -60); tone(90, 0.15, 'triangle', 0.2); },
  belt() { tone(300, 0.03, 'square', 0.05); },
  refund() { tone(400, 0.08, 'triangle', 0.15, 300); },
  cash() { tone(880, 0.06, 'square', 0.08); setTimeout(() => tone(1320, 0.1, 'square', 0.07), 60); },
  tip() { tone(70, 0.5, 'sawtooth', 0.12, -30); },
  order() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.18, 'square', 0.14), i * 110)); },
  nope() { tone(120, 0.12, 'square', 0.12, -40); },
};

// ---- The game: map, buildings and trucks --------------------------------------------------
const TILE = 32, MW = 60, MH = 36;
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
const RES_NONE = 0, RES_IRON = 1, RES_COAL = 2;
const NAMES = { ore: 'iron ore', coal: 'coal', crushed: 'crushed ore', steel: 'steel plates' };
const TYPES = {
  drill:    { name: 'Excavator',   w: 2, h: 2, dir: true,  desc: 'Digs the iron ore or coal under it' },
  belt:     { name: 'Belt',        w: 1, h: 1, dir: true,  drag: true, desc: 'Drag to lay. Carries anything' },
  bay:      { name: 'Loading Bay', w: 2, h: 2,             desc: 'Stores raw iron ore for trucks' },
  road:     { name: 'Haul Road',   w: 1, h: 1,             drag: true, desc: 'Drag to lay. Trucks drive on it' },
  truck:    { name: 'Haul Truck',  w: 1, h: 1,             desc: 'Click onto a road: bay to crusher' },
  crusher:  { name: 'ROM Crusher', w: 3, h: 3, dir: true,  desc: 'Trucks tip raw ore in; crushed ore out' },
  mill:     { name: 'Steel Mill',  w: 3, h: 3, dir: true,  desc: 'Crushed ore + coal make steel plates' },
  splitter: { name: 'Splitter',    w: 1, h: 1, dir: true,  desc: 'Shares a belt: forward, left and right' },
  dock:     { name: 'Rail Dock',   w: 3, h: 6 },
};
const TOOLS = ['drill', 'belt', 'bay', 'road', 'truck', 'crusher', 'mill', 'splitter'];
const cost = t => tune['cost_' + t];
const upkeepOf = t => (CONFIG['upkeep_' + t] ? tune['upkeep_' + t] : 0);
const ORDERS = [
  { kind: 'ore',     n: 'order1_count', r: 'order1_reward', unlock: ['bay', 'road', 'truck', 'crusher'] },
  { kind: 'crushed', n: 'order2_count', r: 'order2_reward', unlock: ['mill'] },
  { kind: 'steel',   n: 'order3_count', r: 'order3_reward', unlock: ['splitter'] },
  { kind: 'steel',   n: 'order4_count', r: 'order4_reward', unlock: [], final: true },
];
const DOCK = { x: 55, y: 15 };
const RAIL_X = 58;

let scene, state, bg = null;
const ui = { tool: null, rot: 0, drag: null, rdrag: false, pan: null, cam: { x: 0, y: 0, z: 1 }, msg: '', msgT: 0 };

function idx(x, y) { return y * MW + x; }
function inMap(x, y) { return x >= 0 && y >= 0 && x < MW && y < MH; }
function occAt(x, y) { return inMap(x, y) ? state.occ[idx(x, y)] : null; }
function resAt(x, y) { return inMap(x, y) ? state.res[idx(x, y)] : 0; }
function isRoad(x, y) { const o = occAt(x, y); return !!o && o.type === 'road'; }
function byId(id) { return state.byId.get(id); }

function genMap() {
  const blob = (cx, cy, rx, ry, type) => {
    for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++)
      for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
        if (!inMap(x, y)) continue;
        const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + (rng() - 0.5) * 0.5;
        if (d < 1) state.res[idx(x, y)] = type;
      }
  };
  blob(46, 18, 2.3, 2.0, RES_IRON);   // the starter patch beside the dock
  blob(34, 10, 3.5, 2.2, RES_COAL);   // coal seam in view at the start
  blob(14, 22, 5.0, 4.0, RES_IRON);   // the big pit: far away, a truck haul
  blob(24, 30, 3.0, 2.5, RES_IRON);
  blob(20, 9, 3.0, 2.0, RES_COAL);
  blob(39, 28, 2.5, 2.0, RES_COAL);
  for (let y = 0; y < MH; y++) for (let x = RAIL_X; x < MW; x++) state.res[idx(x, y)] = 0;
}

function reset() {
  seed = Number(params.get('seed')) || CONFIG.seed;
  state = {
    t: 0, score: 0, gained: '', money: tune.start_money,
    res: new Uint8Array(MW * MH), occ: new Array(MW * MH).fill(null),
    b: [], trucks: [], byId: new Map(), nextId: 1,
    order: 0, prog: 0, unlocked: new Set(['drill', 'belt']),
    shipped: { ore: 0, coal: 0, crushed: 0, steel: 0 }, earned: 0, spentRun: 0,
    broke: false, inc: new Array(60).fill(0), sec: 0,
    flags: { hand: 0, beltSold: false, crushedSold: false, steelSold: false },
    fly: [], fx: [], pops: [], popAcc: 0, popT: 0, banner: null, won: false, handT: 0,
  };
  genMap();
  const d = makeB('dock', DOCK.x, DOCK.y, 0);
  d.sold = 0;
  for (let y = 0; y < MH; y++) for (let x = RAIL_X; x < MW; x++) state.occ[idx(x, y)] = { type: 'rail' };
  bg = null;
  ui.tool = null; ui.rot = 0; ui.drag = null; ui.rdrag = false; ui.pan = null; ui.msg = ''; ui.msgT = 0;
  ui.cam = { x: 43 * TILE, y: 17.5 * TILE, z: 1 };
  actions.length = 0;
}

function makeB(type, x, y, dir) {
  const T = TYPES[type];
  const o = { id: state.nextId++, type, x, y, w: T.w, h: T.h, dir: dir || 0, status: 'ok' };
  if (type === 'belt' || type === 'splitter') { o.items = []; o.rr = 0; }
  if (type === 'drill') {
    let n = 0, k = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const r = resAt(x + i, y + j); if (r) { n++; k = r; } }
    o.n = n; o.kind = k === RES_COAL ? 'coal' : 'ore'; o.buf = 0; o.prog = 0;
  }
  if (type === 'bay') o.stock = 0;
  if (type === 'crusher') { o.hopper = 0; o.out = 0; o.prog = 0; o.queue = []; }
  if (type === 'bay') o.queue = [];
  if (type === 'mill') { o.cr = 0; o.co = 0; o.out = 0; o.prog = 0; o.cooking = false; o.smokeT = 0; }
  for (let j = 0; j < o.h; j++) for (let i = 0; i < o.w; i++) state.occ[idx(x + i, y + j)] = o;
  state.b.push(o); state.byId.set(o.id, o);
  return o;
}

function footprint(type, tx, ty) { // the tool's footprint centred on the hovered tile
  const T = TYPES[type];
  return { x: tx - Math.floor((T.w - 1) / 2), y: ty - Math.floor((T.h - 1) / 2), w: T.w, h: T.h };
}
function canPlace(type, x, y) {
  const T = TYPES[type];
  if (type === 'truck') return isRoad(x, y) ? { ok: true } : { ok: false, why: 'Trucks go on a haul road' };
  let ores = 0, kinds = new Set();
  for (let j = 0; j < T.h; j++) for (let i = 0; i < T.w; i++) {
    if (!inMap(x + i, y + j)) return { ok: false, why: 'Off the map' };
    if (occAt(x + i, y + j)) return { ok: false, why: 'Something is already there' };
    const r = resAt(x + i, y + j); if (r) { ores++; kinds.add(r); }
  }
  if (type === 'drill') {
    if (!ores) return { ok: false, why: 'Excavators go on iron ore or coal' };
    if (kinds.size > 1) return { ok: false, why: 'Iron and coal in one dig: move it' };
    return { ok: true, n: ores };
  }
  return { ok: true };
}
function outTile(o) {
  const d = o.dir;
  if (d === 0) return [o.x + o.w, o.y + Math.floor(o.h / 2)];
  if (d === 1) return [o.x + Math.floor(o.w / 2), o.y + o.h];
  if (d === 2) return [o.x - 1, o.y + Math.floor(o.h / 2)];
  return [o.x + Math.floor(o.w / 2), o.y - 1];
}
function say(m) { ui.msg = m; ui.msgT = 2.5; }

function tryPlace(type, x, y, dir, quiet) {
  const c = canPlace(type, x, y);
  if (!c.ok) { if (!quiet) { say(c.why); sfx.nope(); } return null; }
  if (state.money < cost(type)) { if (!quiet) { say(`Not enough cash: ${TYPES[type].name} costs $${cost(type)}`); sfx.nope(); } return null; }
  state.money -= cost(type); state.spentRun += cost(type);
  if (type === 'truck') {
    const tr = { id: state.nextId++, type: 'truck', x: (x + 0.5) * TILE, y: (y + 0.5) * TILE, tx: x, ty: y,
      ang: 0, path: [], st: 'idle', load: 0, tgt: null, t: 0, wait: 0, tip: 0, note: '', stalled: false };
    state.trucks.push(tr); state.byId.set(tr.id, tr);
    if (!quiet) sfx.place();
    return tr;
  }
  const o = makeB(type, x, y, dir);
  if (!quiet) (type === 'belt' || type === 'road') ? sfx.belt() : sfx.place();
  return o;
}

function removeB(o) {
  if (!o || o.type === 'dock' || o.type === 'rail') return;
  for (let j = 0; j < o.h; j++) for (let i = 0; i < o.w; i++) state.occ[idx(o.x + i, o.y + j)] = null;
  state.b.splice(state.b.indexOf(o), 1); state.byId.delete(o.id);
  state.money += cost(o.type);
  for (const tr of state.trucks) if (tr.tgt === o.id) { tr.tgt = null; tr.st = 'idle'; tr.path = []; tr.t = 0; }
  sfx.refund();
}
function removeTruck(tr) {
  leaveQueues(tr);
  state.trucks.splice(state.trucks.indexOf(tr), 1); state.byId.delete(tr.id);
  state.money += cost('truck'); sfx.refund();
}
function truckAt(wx, wy) {
  for (const tr of state.trucks) if (Math.hypot(tr.x - wx, tr.y - wy) < 16) return tr;
  return null;
}

// ---- Selling and orders ----------------------------------------------------------------
function sell(k) {
  const p = tune['price_' + k];
  state.money += p; state.earned += p; state.inc[state.sec % 60] += p;
  state.shipped[k]++; state.popAcc += p;
  if (k === 'steel') state.score++;
  const ord = ORDERS[state.order];
  if (ord && !state.won && ord.kind === k) {
    state.prog++;
    if (state.prog >= tune[ord.n]) completeOrder();
  }
}
function completeOrder() {
  const ord = ORDERS[state.order];
  state.money += tune[ord.r]; state.earned += tune[ord.r];
  ord.unlock.forEach(u => state.unlocked.add(u));
  const names = ord.unlock.map(u => TYPES[u].name).join(', ');
  state.banner = { t: 5, title: `ORDER ${state.order + 1} FILLED  +$${tune[ord.r]}`, sub: names ? `Unlocked: ${names}` : '' };
  events.push({ t: 'order', n: state.order + 1 });
  sfx.order();
  state.order++; state.prog = 0;
  if (ord.final) {
    state.won = true;
    state.gained = `Shipped ${tune[ord.n]} steel plates in ${fmtTime(state.t)}`;
    scene = 'results';
  }
}

// ---- Belts and machines ------------------------------------------------------------------
function insertAt(tx, ty, k, fromDir) {
  const o = occAt(tx, ty);
  if (!o) return false;
  switch (o.type) {
    case 'belt': case 'splitter': {
      if (o.type === 'belt' && o.dir === (fromDir + 2) % 4) return false;
      const last = o.items[o.items.length - 1];
      if (last && last.p < tune.belt_spacing) return false;
      o.items.push({ k, p: 0 }); return true;
    }
    case 'bay': if (k === 'ore' && o.stock < tune.bay_capacity) { o.stock++; return true; } return false;
    case 'mill':
      if (k === 'crushed' && o.cr < tune.mill_buffer) { o.cr++; return true; }
      if (k === 'coal' && o.co < tune.mill_buffer) { o.co++; return true; }
      return false;
    case 'dock': sell(k); o.sold++; if (fromDir !== -1) { if (k === 'crushed') state.flags.crushedSold = true; if (k === 'steel') state.flags.steelSold = true; state.flags.beltSold = true; } return true;
  }
  return false;
}
function updBelt(o, dt) {
  const its = o.items, gap = tune.belt_spacing, sp = tune.belt_speed * dt;
  for (let i = 0; i < its.length; i++) {
    const lim = i === 0 ? 1 : its[i - 1].p - gap;
    its[i].p = Math.min(its[i].p + sp, Math.max(lim, its[i].p));
  }
  if (its.length && its[0].p >= 1) {
    if (o.type === 'belt') {
      if (insertAt(o.x + DX[o.dir], o.y + DY[o.dir], its[0].k, o.dir)) its.shift();
    } else {
      const ds = [o.dir, (o.dir + 1) % 4, (o.dir + 3) % 4];
      for (let j = 0; j < 3; j++) {
        const d = ds[(o.rr + j) % 3];
        if (insertAt(o.x + DX[d], o.y + DY[d], its[0].k, d)) { its.shift(); o.rr = (o.rr + j + 1) % 3; break; }
      }
    }
  }
}
function updDrill(o, dt) {
  const cap = tune.drill_buffer;
  o.working = false;
  if (!state.broke && o.buf < cap) {
    o.prog += tune.drill_rate_per_tile * o.n * dt; o.working = true;
    if (o.prog >= 1) { o.prog -= 1; o.buf++; }
  }
  if (o.buf > 0) { const [tx, ty] = outTile(o); if (insertAt(tx, ty, o.kind, o.dir)) o.buf--; }
  o.status = state.broke ? 'stalled' : o.buf >= cap ? 'blocked' : 'ok';
}
function updCrusher(o, dt) {
  o.working = false;
  if (!state.broke && o.hopper > 0 && o.out < 4) {
    o.prog += tune.crusher_rate * dt; o.working = true;
    if (o.prog >= 1) { o.prog -= 1; o.hopper--; o.out++; }
  }
  if (o.out > 0) { const [tx, ty] = outTile(o); if (insertAt(tx, ty, 'crushed', o.dir)) o.out--; }
  o.status = state.broke ? 'stalled' : o.out >= 4 ? 'blocked' : o.hopper <= 0 ? 'starved' : 'ok';
}
function updMill(o, dt) {
  const ni = tune.mill_iron, nc = tune.mill_coal;
  if (!o.cooking && !state.broke && o.cr >= ni && o.co >= nc && o.out < 3) {
    o.cr -= ni; o.co -= nc; o.cooking = true; o.prog = 0;
  }
  if (o.cooking && !state.broke) {
    o.prog += dt / tune.mill_time;
    o.smokeT -= dt;
    if (o.smokeT <= 0) { o.smokeT = 0.35; state.fx.push({ k: 'smoke', x: (o.x + 2.5) * TILE, y: (o.y + 0.5) * TILE, vx: 6 + rng() * 6, vy: -14 - rng() * 8, life: 2.4, max: 2.4, s: 5 + rng() * 3 }); }
    if (o.prog >= 1) { o.cooking = false; o.out++; }
  }
  if (o.out > 0) { const [tx, ty] = outTile(o); if (insertAt(tx, ty, 'steel', o.dir)) o.out--; }
  o.need = [];
  if (o.cr < ni) o.need.push('crushed');
  if (o.co < nc) o.need.push('coal');
  o.working = o.cooking && !state.broke;
  o.status = state.broke ? 'stalled' : (!o.cooking && o.out >= 3) ? 'blocked' : (!o.cooking && o.need.length) ? 'starved' : 'ok';
}

// ---- Haul trucks -------------------------------------------------------------------------
function goalsFor(type, filter) {
  const g = new Map();
  for (const o of state.b) {
    if (o.type !== type || (filter && !filter(o))) continue;
    const add = (x, y) => { if (isRoad(x, y) && !g.has(idx(x, y))) g.set(idx(x, y), o); };
    for (let i = 0; i < o.w; i++) { add(o.x + i, o.y - 1); add(o.x + i, o.y + o.h); }
    for (let j = 0; j < o.h; j++) { add(o.x - 1, o.y + j); add(o.x + o.w, o.y + j); }
  }
  return g;
}
function bfs(sx, sy, goals) {
  if (!goals.size) return null;
  const start = idx(sx, sy);
  if (goals.has(start)) return { path: [], b: goals.get(start) };
  const prev = new Int32Array(MW * MH).fill(-2); prev[start] = -1;
  const q = [start]; let h = 0;
  while (h < q.length) {
    const c = q[h++], cx = c % MW, cy = (c / MW) | 0;
    for (let d = 0; d < 4; d++) {
      const x = cx + DX[d], y = cy + DY[d];
      if (!inMap(x, y)) continue;
      const i = idx(x, y);
      if (prev[i] !== -2 || !isRoad(x, y)) continue;
      prev[i] = c;
      if (goals.has(i)) {
        const path = []; let k = i;
        while (k !== start) { path.unshift([k % MW, (k / MW) | 0]); k = prev[k]; }
        return { path, b: goals.get(i) };
      }
      q.push(i);
    }
  }
  return null;
}
function seek(tr, kind, exclude) {
  let r;
  if (kind === 'bay') {
    r = bfs(tr.tx, tr.ty, goalsFor('bay', o => o !== exclude && o.stock >= Math.min(4, tune.truck_capacity)));
    if (!r && !exclude) r = bfs(tr.tx, tr.ty, goalsFor('bay'));
  } else {
    r = bfs(tr.tx, tr.ty, goalsFor('crusher', o => o.hopper < tune.crusher_hopper));
    if (!r) r = bfs(tr.tx, tr.ty, goalsFor('crusher'));
  }
  if (!r) { if (!exclude) tr.note = kind === 'bay' ? 'No road to a loading bay' : 'No road to a crusher'; return false; }
  tr.note = ''; tr.path = r.path; tr.tgt = r.b.id; tr.st = kind === 'bay' ? 'toBay' : 'toCrusher';
  return true;
}
function leaveQueues(tr) { for (const o of state.b) if (o.queue) { const i = o.queue.indexOf(tr.id); if (i >= 0) o.queue.splice(i, 1); } }
function depart(tr, next) {
  leaveQueues(tr); tr.tgt = null; tr.st = 'idle'; tr.t = 0; tr.wait = 0;
  if (!seek(tr, next)) tr.t = 1;
}
function truckMove(tr, dt) {
  if (!tr.path.length) return true;
  const [nx, ny] = tr.path[0];
  if (!isRoad(nx, ny)) { tr.path = []; tr.st = 'idle'; tr.tgt = null; tr.t = 0.5; return false; }
  const gx = (nx + 0.5) * TILE, gy = (ny + 0.5) * TILE;
  const dx = gx - tr.x, dy = gy - tr.y, d = Math.hypot(dx, dy), sp = tune.truck_speed * TILE * dt;
  if (d > 0.5) {
    const want = Math.atan2(dy, dx);
    let da = want - tr.ang; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    tr.ang += da * Math.min(1, dt * 12);
  }
  if (d <= sp) { tr.x = gx; tr.y = gy; tr.tx = nx; tr.ty = ny; tr.path.shift(); return tr.path.length === 0; }
  tr.x += dx / d * sp; tr.y += dy / d * sp;
  return false;
}
function faceTo(tr, o) { // park nose-on to the station
  const cx = (o.x + o.w / 2) * TILE, cy = (o.y + o.h / 2) * TILE;
  const want = Math.atan2(cy - tr.y, cx - tr.x);
  const snapped = Math.round(want / (Math.PI / 2)) * (Math.PI / 2);
  let da = snapped - tr.ang; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
  tr.ang += da * 0.2;
}
function updTruck(tr, dt) {
  const cap = tune.truck_capacity;
  tr.stalled = state.broke;
  if (state.broke) return;
  const tb = tr.tgt != null ? byId(tr.tgt) : null;
  let tipping = false;
  switch (tr.st) {
    case 'idle':
      tr.t -= dt;
      if (tr.t <= 0) {
        tr.t = 1;
        if (tr.load >= cap * 0.5) { seek(tr, 'crusher') || (tr.load < cap && seek(tr, 'bay')); }
        else { seek(tr, 'bay') || (tr.load > 0 && seek(tr, 'crusher')); }
      }
      break;
    case 'toBay': case 'toCrusher':
      if (!tb) { tr.st = 'idle'; tr.path = []; break; }
      if (truckMove(tr, dt)) {
        tr.st = tr.st === 'toBay' ? 'atBay' : 'atCrusher';
        if (!tb.queue.includes(tr.id)) tb.queue.push(tr.id);
        tr.t = 0; tr.wait = 0;
      }
      break;
    case 'atBay': {
      if (!tb) { tr.st = 'idle'; break; }
      if (tb.queue[0] !== tr.id) break;
      faceTo(tr, tb);
      tr.t += dt; tr.wait += dt;
      while (tr.t >= tune.truck_load_time && tr.load < cap && tb.stock > 0) { tr.t -= tune.truck_load_time; tb.stock--; tr.load++; tr.wait = 0; }
      if (tb.stock === 0) tr.t = Math.min(tr.t, tune.truck_load_time);
      if (tr.load >= cap || (tr.load > 0 && tr.wait > tune.truck_wait)) { depart(tr, 'crusher'); break; }
      if (tr.load === 0 && tr.wait > 2) { // an empty bay: try a fuller one
        tr.wait = 0;
        const keep = { path: tr.path, tgt: tr.tgt, st: tr.st };
        if (seek(tr, 'bay', tb)) { const nt = { path: tr.path, tgt: tr.tgt, st: tr.st }; leaveQueues(tr); Object.assign(tr, nt); }
        else Object.assign(tr, keep);
      }
      break;
    }
    case 'atCrusher': {
      if (!tb) { tr.st = 'idle'; break; }
      if (tb.queue[0] !== tr.id) break;
      faceTo(tr, tb);
      tr.t += dt;
      while (tr.t >= tune.truck_dump_time && tr.load > 0 && tb.hopper < tune.crusher_hopper) { tr.t -= tune.truck_dump_time; tb.hopper++; tr.load--; tipping = true; }
      if (tr.load > 0 && tb.hopper >= tune.crusher_hopper) tr.t = Math.min(tr.t, tune.truck_dump_time);
      if (tr.load > 0) tipping = true;
      if (tr.load === 0 && (tr.tip > 0.95 || tr.tip === 0)) depart(tr, 'bay');
      if (tipping && tr.tip < 0.05) sfx.tip();
      break;
    }
  }
  tr.tip = tipping || (tr.st === 'atCrusher' && tr.load === 0 && tr.tip < 0.95 && tr.tip > 0) ? Math.min(1, tr.tip + dt * 2.5) : Math.max(0, tr.tip - dt * 2.5);
  if (tr.tip > 0.6 && tipping && rng() < 0.4) {
    const bx = tr.x - Math.cos(tr.ang) * 18, by = tr.y - Math.sin(tr.ang) * 18;
    state.fx.push({ k: 'dust', x: bx, y: by, vx: (rng() - 0.5) * 20, vy: (rng() - 0.5) * 20, life: 0.8, max: 0.8, s: 4 + rng() * 4 });
  }
}

// ---- Upkeep, ledger, hand mining -------------------------------------------------------
function upkeepRate() {
  let u = 0;
  for (const o of state.b) u += upkeepOf(o.type);
  return u + state.trucks.length * upkeepOf('truck');
}
function incomePerMin() {
  const span = Math.max(10, Math.min(60, state.t));
  return state.inc.reduce((a, b) => a + b, 0) * 60 / span;
}
function handMine(tx, ty) {
  const r = resAt(tx, ty);
  if (!r || occAt(tx, ty)) return false;
  if (state.handT > 0) return true;
  state.handT = tune.hand_cooldown;
  const k = r === RES_COAL ? 'coal' : 'ore';
  const sx = (tx + 0.5) * TILE, sy = (ty + 0.5) * TILE;
  state.fly.push({ k, sx, sy, ex: (DOCK.x + 1.5) * TILE, ey: (DOCK.y + 2.6) * TILE, t: 0, dur: 0.5 + Math.hypot(sx - DOCK.x * TILE, sy - DOCK.y * TILE) / 900 });
  for (let i = 0; i < 5; i++) state.fx.push({ k: 'chip', c: k === 'coal' ? '#2a2c33' : '#c25a2c', x: sx, y: sy, vx: (rng() - 0.5) * 120, vy: (rng() - 0.5) * 120, life: 0.4, max: 0.4, s: 3 });
  state.flags.hand++;
  sfx.dig();
  return true;
}

// ---- Camera ---------------------------------------------------------------------------
const BAR_H = 52, TB_H = 86, TB_Y = H - TB_H;
const VIEW_CY = (BAR_H + TB_Y) / 2; // the screen point the camera centres on (between the bars)
function clampCam() { // the map always fills the space between the bars
  const c = ui.cam, hw = W / 2 / c.z, mw = MW * TILE, mh = MH * TILE;
  const up = (VIEW_CY - BAR_H) / c.z, dn = (TB_Y - VIEW_CY) / c.z;
  c.x = mw < hw * 2 ? mw / 2 : Math.max(hw, Math.min(mw - hw, c.x));
  c.y = mh < up + dn ? mh / 2 : Math.max(up, Math.min(mh - dn, c.y));
}
function toWorld(sx, sy) { return { x: (sx - W / 2) / ui.cam.z + ui.cam.x, y: (sy - VIEW_CY) / ui.cam.z + ui.cam.y }; }
function toTile(sx, sy) { const w = toWorld(sx, sy); return { x: Math.floor(w.x / TILE), y: Math.floor(w.y / TILE) }; }

// ---- UI layout ---------------------------------------------------------------------------
const BTN_W = 142, BTN_GAP = 6;
function toolRects() {
  const total = TOOLS.length * BTN_W + (TOOLS.length - 1) * BTN_GAP, x0 = (W - total) / 2;
  return TOOLS.map((t, i) => ({ t, x: x0 + i * (BTN_W + BTN_GAP), y: TB_Y + 8, w: BTN_W, h: TB_H - 14 }));
}
function unlockOrder(t) { const i = ORDERS.findIndex(o => o.unlock.includes(t)); return i + 1; }
function pickTool(t) {
  if (!state.unlocked.has(t)) { say(`${TYPES[t].name} unlocks when you fill order ${unlockOrder(t)}`); sfx.nope(); return; }
  ui.tool = ui.tool === t ? null : t; sfx.belt();
}
function overUI(x, y) { return y < BAR_H || y > TB_Y - 4; }

function dragTo(tx, ty) {
  const dr = ui.drag;
  let guard = 0;
  while ((dr.lx !== tx || dr.ly !== ty) && guard++ < 200) {
    const ax = Math.abs(tx - dr.lx), ay = Math.abs(ty - dr.ly);
    const d = ax >= ay ? (tx > dr.lx ? 0 : 2) : (ty > dr.ly ? 1 : 3);
    if (dr.type === 'belt') { const prev = occAt(dr.lx, dr.ly); if (prev && prev.type === 'belt' && dr.mine.has(prev.id)) prev.dir = d; }
    dr.lx += DX[d]; dr.ly += DY[d]; ui.rot = d;
    dragTile(dr.lx, dr.ly, d);
  }
}
function dragTile(x, y, d) {
  const dr = ui.drag;
  if (!inMap(x, y)) return;
  const o = occAt(x, y);
  if (dr.type === 'belt') {
    if (!o) { const n = tryPlace('belt', x, y, d, dr.count > 0); if (n) { dr.mine.add(n.id); dr.count++; } }
    else if (o.type === 'belt') { o.dir = d; dr.mine.add(o.id); }
  } else if (!o) { if (tryPlace('road', x, y, 0, dr.count > 0)) dr.count++; }
}

function handleAction(a) {
  if (a.t === 'wheel') {
    const before = toWorld(a.x, a.y);
    ui.cam.z = Math.max(tune.zoom_min, Math.min(tune.zoom_max, ui.cam.z * (a.d < 0 ? 1.15 : 1 / 1.15)));
    const after = toWorld(a.x, a.y);
    ui.cam.x += before.x - after.x; ui.cam.y += before.y - after.y; clampCam();
    return;
  }
  if (a.t === 'move') {
    if (ui.pan) { ui.cam.x = ui.pan.cx - (a.x - ui.pan.x) / ui.cam.z; ui.cam.y = ui.pan.cy - (a.y - ui.pan.y) / ui.cam.z; clampCam(); }
    const tl = toTile(a.x, a.y);
    if (ui.drag) dragTo(tl.x, tl.y);
    if (ui.rdrag && !overUI(a.x, a.y)) { const o = occAt(tl.x, tl.y); if (o && (o.type === 'belt' || o.type === 'road' || o.type === 'splitter')) removeB(o); }
    return;
  }
  if (a.t === 'up') { ui.drag = null; ui.rdrag = false; ui.pan = null; return; }
  // down
  if (a.b === 1) { ui.pan = { x: a.x, y: a.y, cx: ui.cam.x, cy: ui.cam.y }; return; }
  if (a.y > TB_Y) {
    for (const r of toolRects()) if (a.x >= r.x && a.x <= r.x + r.w && a.y >= r.y && a.y <= r.y + r.h) pickTool(r.t);
    return;
  }
  if (a.y < BAR_H) return;
  const w = toWorld(a.x, a.y), tl = toTile(a.x, a.y);
  if (a.b === 2) {
    const tr = truckAt(w.x, w.y);
    if (tr) { removeTruck(tr); return; }
    const o = occAt(tl.x, tl.y);
    if (o && o.type !== 'dock' && o.type !== 'rail') { removeB(o); ui.rdrag = true; }
    else if (ui.tool) ui.tool = null;
    return;
  }
  if (a.b !== 0) return;
  if (!ui.tool) {
    if (!handMine(tl.x, tl.y)) {
      const o = occAt(tl.x, tl.y);
      if (!o) say('Pick a building below, or click the ore to dig by hand');
    }
    return;
  }
  const T = TYPES[ui.tool];
  if (T.drag) {
    ui.drag = { type: ui.tool, lx: tl.x, ly: tl.y, mine: new Set(), count: 0 };
    dragTile(tl.x, tl.y, ui.rot);
    return;
  }
  if (ui.tool === 'truck') { tryPlace('truck', tl.x, tl.y, 0); return; }
  const f = footprint(ui.tool, tl.x, tl.y);
  tryPlace(ui.tool, f.x, f.y, ui.rot);
}

// ---- The step ----------------------------------------------------------------------------
function updatePlay(dt) {
  while (actions.length) handleAction(actions.shift());
  // keys
  TOOLS.forEach((t, i) => { if (pressed('Digit' + (i + 1))) pickTool(t); });
  if (pressed('KeyQ')) ui.tool = null;
  if (pressed('KeyR')) { ui.rot = (ui.rot + 1) % 4; if (!ui.tool) { const tl = toTile(mouse.x, mouse.y), o = occAt(tl.x, tl.y); if (o && TYPES[o.type] && TYPES[o.type].dir && o.type !== 'drill') o.dir = (o.dir + 1) % 4; } }
  const pan = tune.pan_speed * dt / ui.cam.z;
  if (down.has('KeyA') || down.has('ArrowLeft')) ui.cam.x -= pan;
  if (down.has('KeyD') || down.has('ArrowRight')) ui.cam.x += pan;
  if (down.has('KeyW') || down.has('ArrowUp')) ui.cam.y -= pan;
  if (down.has('KeyS') || down.has('ArrowDown')) ui.cam.y += pan;
  clampCam();

  state.t += dt;
  const sec = Math.floor(state.t);
  if (sec !== state.sec) { state.sec = sec; state.inc[sec % 60] = 0; }
  state.handT = Math.max(0, state.handT - dt);

  // money: running costs, and the soft failure at $0
  const up = upkeepRate();
  if (state.money > 0) {
    state.money -= up * dt; state.broke = false;
    if (state.money <= 0) { state.money = 0; state.broke = up > 0; }
  } else state.broke = up > 0;

  for (const o of state.b) {
    if (o.type === 'belt' || o.type === 'splitter') updBelt(o, dt);
    else if (o.type === 'drill') updDrill(o, dt);
    else if (o.type === 'crusher') updCrusher(o, dt);
    else if (o.type === 'mill') updMill(o, dt);
  }
  for (const tr of state.trucks) updTruck(tr, dt);

  for (let i = state.fly.length - 1; i >= 0; i--) {
    const f = state.fly[i]; f.t += dt;
    if (f.t >= f.dur) { state.fly.splice(i, 1); insertAt(DOCK.x, DOCK.y, f.k, -1); }
  }
  for (let i = state.fx.length - 1; i >= 0; i--) {
    const p = state.fx[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.k === 'smoke') { p.s += dt * 5; p.vx += 4 * dt; }
    if (p.life <= 0) state.fx.splice(i, 1);
  }
  state.popT -= dt;
  if (state.popT <= 0 && state.popAcc > 0) {
    state.pops.push({ v: state.popAcc, x: (DOCK.x + 1.5) * TILE, y: (DOCK.y - 0.2) * TILE, life: 1.4 });
    state.popAcc = 0; state.popT = 0.5;
    if (!muted && audio) sfx.cash();
  }
  for (let i = state.pops.length - 1; i >= 0; i--) { const p = state.pops[i]; p.life -= dt; p.y -= 22 * dt; if (p.life <= 0) state.pops.splice(i, 1); }
  if (state.banner) { state.banner.t -= dt; if (state.banner.t <= 0) state.banner = null; }
  if (ui.msgT > 0) ui.msgT -= dt;
}

// ---- Drawing helpers ------------------------------------------------------------------
function poly(pts, fill, stroke, lw = 1) {
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
function rrect(x, y, w, h, r, fill, stroke, lw = 1) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
function rivets(x, y, w, h, c = '#9aa7b1') {
  ctx.fillStyle = c;
  for (const [a, b] of [[x + 3, y + 3], [x + w - 5, y + 3], [x + 3, y + h - 5], [x + w - 5, y + h - 5]]) ctx.fillRect(a, b, 2, 2);
}
function hazard(x, y, w, h) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = '#e0b21c'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#1b1712';
  for (let i = -h; i < w + h; i += 8) { ctx.beginPath(); ctx.moveTo(x + i, y + h); ctx.lineTo(x + i + 4, y + h); ctx.lineTo(x + i + 4 + h, y); ctx.lineTo(x + i + h, y); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
function gear(cx, cy, r, teeth, ang, fill, stroke) {
  const pts = [];
  for (let i = 0; i < teeth * 2; i++) {
    const a = ang + i * Math.PI / teeth, rr = i % 2 ? r * 0.72 : r;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  poly(pts, fill, stroke, 1.2);
}
function octagon(cx, cy, r, fill, stroke, lw = 1) {
  const pts = []; for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  poly(pts, fill, stroke, lw);
}

const ORE = [[-5, -3], [-1, -6], [4, -4], [6, 0], [3, 5], [-2, 5], [-6, 1]];
const COAL = [[-5, -2], [-2, -5], [3, -5], [6, -1], [4, 4], [-1, 5], [-5, 3]];
function drawItem(k, x, y, s = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  if (k === 'ore') {
    poly(ORE, '#a2441f', '#3a160a', 1.2); poly([[-1, -6], [4, -4], [1, -1], [-3, -3]], '#df7b3f');
  } else if (k === 'coal') {
    poly(COAL, '#15161a', '#000', 1.2); poly([[-2, -5], [3, -5], [1, -1]], '#5d6d82'); poly([[3, 1], [4, 4], [1, 3]], '#38424f');
  } else if (k === 'crushed') {
    for (const [a, b, c] of [[-3, -2, '#b4552c'], [3, -1, '#cf7a45'], [0, 3, '#9a3f1c'], [-4, 3, '#cf7a45'], [4, 4, '#b4552c']]) poly([[a - 2.5, b - 1], [a, b - 2.5], [a + 2.5, b], [a + 0.5, b + 2.5], [a - 2, b + 1.5]], c, '#3a160a', 0.8);
  } else if (k === 'steel') {
    poly([[-7, -4], [7, -4], [7, 4], [-7, 4]], '#c9d1d9', '#4d5660', 1.2);
    ctx.fillStyle = '#eef3f7'; ctx.fillRect(-6, -3, 12, 1.5);
    ctx.fillStyle = '#8d97a2'; ctx.fillRect(-6, 2, 12, 1);
    ctx.fillStyle = '#5c6670'; ctx.fillRect(-5.5, -0.8, 1.5, 1.5); ctx.fillRect(4, -0.8, 1.5, 1.5);
  }
  ctx.restore();
}

// ---- The background: dirt, rock, ore and coal, drawn once -------------------------------
function renderBg() {
  const c = document.createElement('canvas'); c.width = MW * TILE; c.height = MH * TILE;
  const g = c.getContext('2d');
  g.fillStyle = '#3b2b20'; g.fillRect(0, 0, c.width, c.height);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const v = hash(x, y);
    g.fillStyle = `rgba(${v > 0.5 ? '90,66,46' : '28,20,14'},${0.25 + hash(x, y, 1) * 0.3})`;
    g.fillRect(x * TILE, y * TILE, TILE, TILE);
    for (let i = 0; i < 6; i++) {
      const px = x * TILE + hash(x, y, i + 2) * TILE, py = y * TILE + hash(x, y, i + 9) * TILE;
      g.fillStyle = hash(x, y, i + 20) > 0.5 ? 'rgba(120,92,64,0.5)' : 'rgba(20,14,10,0.5)';
      g.fillRect(px, py, 2, 2);
    }
    if (hash(x, y, 40) > 0.93 && !state.res[idx(x, y)]) { // a boulder
      const bx = x * TILE + 8 + hash(x, y, 41) * 14, by = y * TILE + 8 + hash(x, y, 42) * 14, s = 4 + hash(x, y, 43) * 4;
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.moveTo(bx - s + 2, by + 2); g.lineTo(bx + 2, by - s + 3); g.lineTo(bx + s + 2, by + 2); g.lineTo(bx + 2, by + s + 2); g.fill();
      g.fillStyle = '#6a5a4c'; g.beginPath(); g.moveTo(bx - s, by); g.lineTo(bx - 1, by - s); g.lineTo(bx + s, by - 1); g.lineTo(bx + 1, by + s); g.fill();
      g.fillStyle = '#857565'; g.beginPath(); g.moveTo(bx - s, by); g.lineTo(bx - 1, by - s); g.lineTo(bx, by); g.fill();
    }
  }
  // ore and coal
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const r = state.res[idx(x, y)]; if (!r) continue;
    const X = x * TILE, Y = y * TILE;
    g.fillStyle = r === RES_IRON ? '#4d2416' : '#17140f'; g.fillRect(X, Y, TILE, TILE);
    for (let i = 0; i < 5; i++) {
      const cx = X + 5 + hash(x, y, 60 + i) * 22, cy = Y + 5 + hash(x, y, 70 + i) * 22, s = 3 + hash(x, y, 80 + i) * 4;
      const pts = []; for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + hash(x, y, 90 + i) * 2, rr = s * (0.7 + hash(x, y, 100 + i * 6 + k) * 0.5); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); pts.forEach(p => g.lineTo(p[0], p[1])); g.closePath();
      g.fillStyle = r === RES_IRON ? (i % 2 ? '#9c3f20' : '#b4532a') : (i % 2 ? '#0b0b0d' : '#202228'); g.fill();
      g.strokeStyle = r === RES_IRON ? '#2e1209' : '#000'; g.lineWidth = 1; g.stroke();
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); g.lineTo(pts[1][0], pts[1][1]); g.lineTo(cx, cy); g.closePath();
      g.fillStyle = r === RES_IRON ? '#e08a4c' : '#6b7d94'; g.fill();
    }
    // rough edge where the seam meets dirt
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], ny = y + DY[d];
      if (inMap(nx, ny) && state.res[idx(nx, ny)] === r) continue;
      g.fillStyle = 'rgba(0,0,0,0.35)';
      if (d === 0) g.fillRect(X + TILE - 3, Y, 3, TILE); if (d === 2) g.fillRect(X, Y, 3, TILE);
      if (d === 1) g.fillRect(X, Y + TILE - 3, TILE, 3); if (d === 3) g.fillRect(X, Y, TILE, 3);
    }
  }
  // the rail line along the east edge
  const rx = RAIL_X * TILE;
  g.fillStyle = '#2a2420'; g.fillRect(rx, 0, (MW - RAIL_X) * TILE, c.height);
  for (let y = 0; y < c.height; y += 12) { g.fillStyle = '#4a3a2c'; g.fillRect(rx + 8, y, 48, 6); }
  g.fillStyle = '#8f99a3'; g.fillRect(rx + 18, 0, 4, c.height); g.fillRect(rx + 42, 0, 4, c.height);
  // faint grid
  g.strokeStyle = 'rgba(255,230,200,0.035)'; g.lineWidth = 1;
  for (let x = 0; x <= RAIL_X; x++) { g.beginPath(); g.moveTo(x * TILE + 0.5, 0); g.lineTo(x * TILE + 0.5, c.height); g.stroke(); }
  for (let y = 0; y <= MH; y++) { g.beginPath(); g.moveTo(0, y * TILE + 0.5); g.lineTo(RAIL_X * TILE, y * TILE + 0.5); g.stroke(); }
  return c;
}
let vignette = null;
function getVignette() {
  if (vignette) return vignette;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.75);
  gr.addColorStop(0, 'rgba(10,12,30,0)'); gr.addColorStop(1, 'rgba(10,8,24,0.55)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  return (vignette = c);
}

// ---- Figures -----------------------------------------------------------------------------
function rotAbout(cx, cy, dir) { ctx.translate(cx, cy); ctx.rotate(dir * Math.PI / 2); ctx.translate(-cx, -cy); }
function drawBelt(X, Y, dir, t, splitter) {
  ctx.save(); rotAbout(X + 16, Y + 16, dir);
  ctx.fillStyle = '#26262a'; ctx.fillRect(X, Y + 3, 32, 26);
  ctx.fillStyle = '#3a3a40'; ctx.fillRect(X, Y + 6, 32, 20);
  ctx.fillStyle = '#d6a91e'; ctx.fillRect(X, Y + 3, 32, 3); ctx.fillRect(X, Y + 26, 32, 3);
  const off = ((t * tune.belt_speed) % 1) * 32;
  ctx.save(); ctx.beginPath(); ctx.rect(X, Y + 6, 32, 20); ctx.clip();
  ctx.strokeStyle = '#55555d'; ctx.lineWidth = 2;
  for (let i = -32; i < 32; i += 10.67) { const cx = X + i + off; ctx.beginPath(); ctx.moveTo(cx, Y + 9); ctx.lineTo(cx + 5, Y + 16); ctx.lineTo(cx, Y + 23); ctx.stroke(); }
  ctx.restore();
  if (splitter) {
    poly([[X + 8, Y + 16], [X + 26, Y + 6], [X + 26, Y + 26]], '#596470', '#1b1f24', 1.2);
    ctx.fillStyle = '#e0b21c'; ctx.fillRect(X + 22, Y + 14, 4, 4);
    poly([[X + 28, Y + 12], [X + 32, Y + 16], [X + 28, Y + 20]], '#e0b21c');
    poly([[X + 13, Y + 3], [X + 16, Y - 1], [X + 19, Y + 3]], '#e0b21c'); poly([[X + 13, Y + 29], [X + 16, Y + 33], [X + 19, Y + 29]], '#e0b21c');
  }
  ctx.restore();
}
function drawRoad(X, Y, x, y) {
  ctx.fillStyle = '#76614b'; ctx.fillRect(X, Y, 32, 32);
  ctx.fillStyle = '#86715a'; ctx.fillRect(X + 2, Y + 2, 28, 28);
  ctx.fillStyle = 'rgba(40,30,20,0.45)';
  const conn = [0, 1, 2, 3].map(d => isRoad(x + DX[d], y + DY[d]));
  const horiz = conn[0] || conn[2] || !(conn[1] || conn[3]);
  const vert = conn[1] || conn[3];
  if (horiz) { ctx.fillRect(conn[2] ? X : X + 6, Y + 8, conn[0] ? (conn[2] ? 32 : 26) : (conn[2] ? 26 : 20), 3); ctx.fillRect(conn[2] ? X : X + 6, Y + 21, conn[0] ? (conn[2] ? 32 : 26) : (conn[2] ? 26 : 20), 3); }
  if (vert) { ctx.fillRect(X + 8, conn[3] ? Y : Y + 6, 3, conn[1] ? (conn[3] ? 32 : 26) : 20); ctx.fillRect(X + 21, conn[3] ? Y : Y + 6, 3, conn[1] ? (conn[3] ? 32 : 26) : 20); }
  ctx.fillStyle = 'rgba(30,22,14,0.5)';
  for (let d = 0; d < 4; d++) if (!conn[d]) {
    if (d === 0) ctx.fillRect(X + 29, Y, 3, 32); if (d === 2) ctx.fillRect(X, Y, 3, 32);
    if (d === 1) ctx.fillRect(X, Y + 29, 32, 3); if (d === 3) ctx.fillRect(X, Y, 32, 3);
  }
}
function chute(X, Y, w, h, dir) { // the output side's chute
  const cx = X + w / 2, cy = Y + h / 2;
  ctx.save(); rotAbout(cx, cy, dir);
  const ex = cx + w / 2;
  poly([[ex - 6, cy - 7], [ex + 2, cy - 5], [ex + 2, cy + 5], [ex - 6, cy + 7]], '#5d6873', '#1d2228', 1.2);
  poly([[ex - 2, cy - 3], [ex + 2, cy], [ex - 2, cy + 3]], '#e0b21c');
  ctx.restore();
}
function drawDrill(o, X, Y, t) {
  const w = 64, h = 64;
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(X + 4, Y + 5, w - 4, h - 4);
  rrect(X + 2, Y + 2, w - 4, h - 4, 4, '#4b5761', '#171c21', 1.5);
  rrect(X + 6, Y + 6, w - 12, h - 12, 3, '#5c6974');
  rivets(X + 2, Y + 2, w - 4, h - 4);
  ctx.save(); rotAbout(X + 32, Y + 32, o.dir); hazard(X + 6, Y + 52, 52, 5); ctx.restore();
  // the cab
  ctx.save(); rotAbout(X + 32, Y + 32, o.dir);
  rrect(X + 8, Y + 8, 14, 12, 2, '#e0b21c', '#6d5407', 1); ctx.fillStyle = '#22313f'; ctx.fillRect(X + 16, Y + 10, 4, 8);
  ctx.restore();
  // the drill head: a toothed bit that turns while digging
  const a = o.working ? t * 4 : 0;
  gear(X + 34, Y + 34, 15, 9, a, '#8b97a1', '#1d2329');
  gear(X + 34, Y + 34, 8, 6, -a * 1.5, '#596570', '#1d2329');
  ctx.fillStyle = o.kind === 'coal' ? '#1b1c21' : '#a2441f'; ctx.fillRect(X + 32, Y + 32, 4, 4);
  chute(X, Y, w, h, o.dir);
  for (let i = 0; i < (o.buf || 0); i++) {
    const [ox, oy] = [[50, 26], [54, 34], [50, 40], [56, 22]][i % 4];
    ctx.save(); rotAbout(X + 32, Y + 32, o.dir); drawItem(o.kind || 'ore', X + ox, Y + oy, 0.55); ctx.restore();
  }
}
function drawBay(o, X, Y, t) {
  const w = 64, h = 64;
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(X + 4, Y + 5, w - 4, h - 4);
  rrect(X + 1, Y + 1, w - 2, h - 2, 3, '#6a645d', '#25221f', 1.5);
  // sloped hopper walls
  poly([[X + 6, Y + 6], [X + 58, Y + 6], [X + 46, Y + 18], [X + 18, Y + 18]], '#7f8b95', '#2a3138');
  poly([[X + 6, Y + 58], [X + 58, Y + 58], [X + 46, Y + 46], [X + 18, Y + 46]], '#4d5861', '#2a3138');
  poly([[X + 6, Y + 6], [X + 18, Y + 18], [X + 18, Y + 46], [X + 6, Y + 58]], '#67737d', '#2a3138');
  poly([[X + 58, Y + 6], [X + 46, Y + 18], [X + 46, Y + 46], [X + 58, Y + 58]], '#5a6670', '#2a3138');
  ctx.fillStyle = '#20180f'; ctx.fillRect(X + 18, Y + 18, 28, 28);
  const n = Math.ceil((o.stock || 0) / tune.bay_capacity * 12);
  for (let i = 0; i < n; i++) drawItem('ore', X + 23 + (i % 4) * 6, Y + 41 - Math.floor(i / 4) * 8, 0.6);
  hazard(X + 2, Y + 60, 60, 3);
}
function drawCrusher(o, X, Y, t) {
  const w = 96, h = 96;
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(X + 5, Y + 6, w - 5, h - 5);
  rrect(X + 2, Y + 2, w - 4, h - 4, 4, '#625a52', '#201c19', 1.5);
  // the big hopper trucks tip into
  poly([[X + 8, Y + 8], [X + 88, Y + 8], [X + 64, Y + 32], [X + 32, Y + 32]], '#8a959e', '#262d33');
  poly([[X + 8, Y + 88], [X + 88, Y + 88], [X + 64, Y + 64], [X + 32, Y + 64]], '#4c565f', '#262d33');
  poly([[X + 8, Y + 8], [X + 32, Y + 32], [X + 32, Y + 64], [X + 8, Y + 88]], '#6f7a84', '#262d33');
  poly([[X + 88, Y + 8], [X + 64, Y + 32], [X + 64, Y + 64], [X + 88, Y + 88]], '#5d6872', '#262d33');
  ctx.fillStyle = '#17120d'; ctx.fillRect(X + 32, Y + 32, 32, 32);
  // jaws: two toothed plates that chew while working
  const j = o.working ? Math.abs(Math.sin(t * 9)) * 4 : 2;
  ctx.save(); rotAbout(X + 48, Y + 48, o.dir);
  const tooth = (sx, dirn) => { const pts = [[sx, Y + 33]]; for (let i = 0; i < 6; i++) { pts.push([sx + dirn * 9, Y + 36 + i * 5]); pts.push([sx, Y + 38 + i * 5]); } pts.push([sx, Y + 63]); poly(pts, '#9aa5ae', '#1d2329', 1); };
  tooth(X + 33 + j, 1); tooth(X + 63 - j, -1);
  ctx.restore();
  const n = Math.min(8, Math.ceil((o.hopper || 0) / tune.crusher_hopper * 8));
  for (let i = 0; i < n; i++) drawItem('ore', X + 40 + (i % 3) * 8, Y + 44 + Math.floor(i / 3) * 6, 0.55);
  // the flywheel motor in one corner
  const fx = X + 80, fy = Y + 80;
  octagon(fx, fy, 9, '#3c454d', '#15191d', 1.2);
  ctx.strokeStyle = '#a3aeb7'; ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) { const a = (o.working ? t * 6 : 0) + i * 2.094; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + Math.cos(a) * 7, fy + Math.sin(a) * 7); ctx.stroke(); }
  chute(X, Y, w, h, o.dir);
  hazard(X + 4, Y + 4, 20, 3);
}
function drawMill(o, X, Y, t) {
  const w = 96, h = 96;
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(X + 5, Y + 6, w - 5, h - 5);
  rrect(X + 2, Y + 2, w - 4, h - 4, 5, '#5b3226', '#1e0f0a', 1.6);
  // brick courses
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  for (let r = 0; r < 11; r++) for (let c = 0; c < 6; c++) ctx.fillRect(X + 6 + c * 15 + (r % 2) * 7, Y + 6 + r * 8, 1.5, 7);
  for (let r = 1; r < 11; r++) ctx.fillRect(X + 4, Y + 4 + r * 8, 88, 1);
  // steel frame
  ctx.strokeStyle = '#7c8892'; ctx.lineWidth = 3; ctx.strokeRect(X + 10, Y + 10, 76, 76);
  rivets(X + 10, Y + 10, 76, 76, '#c2ccd4');
  // furnace mouth
  const glow = o.working ? 0.75 + Math.sin(t * 7) * 0.2 : 0.12;
  rrect(X + 30, Y + 34, 36, 28, 4, '#1a0d08', '#0d0604', 1.5);
  ctx.fillStyle = `rgba(255,${o.working ? 150 : 90},40,${glow})`; ctx.fillRect(X + 34, Y + 38, 28, 20);
  ctx.fillStyle = `rgba(255,230,140,${glow * 0.8})`; ctx.fillRect(X + 40, Y + 44, 16, 8);
  // input marks: what it eats
  drawItem('crushed', X + 20, Y + 22, 0.9); drawItem('coal', X + 20, Y + 74, 0.9);
  // the stack
  octagon(X + 76, Y + 18, 12, '#2c2f33', '#0c0d0f', 1.5);
  octagon(X + 76, Y + 18, 7, '#0a0a0b');
  if (o.working) { ctx.fillStyle = `rgba(255,140,40,${0.35 + Math.sin(t * 5) * 0.15})`; octagon(X + 76, Y + 18, 5, ctx.fillStyle); }
  chute(X, Y, w, h, o.dir);
  for (let i = 0; i < (o.out || 0); i++) drawItem('steel', X + 74, Y + 70 - i * 6, 0.7);
}
function drawDock(o, X, Y, t) {
  const w = 96, h = 192;
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(X + 5, Y + 6, w, h - 4);
  rrect(X + 2, Y + 2, w - 2, h - 4, 3, '#6d6862', '#25221f', 1.5);
  ctx.fillStyle = '#7d7871'; ctx.fillRect(X + 6, Y + 6, w - 10, h - 12);
  hazard(X + 4, Y + 4, 6, h - 8);
  // a gondola wagon on the rail, filled with what is sold
  const gx = X + 100, gy = Y + 18;
  rrect(gx, gy, 52, 156, 3, '#5a2c1e', '#1e0e08', 2);
  ctx.fillStyle = '#2a170f'; ctx.fillRect(gx + 5, gy + 5, 42, 146);
  ctx.fillStyle = '#3b2418'; for (let i = 1; i < 4; i++) ctx.fillRect(gx + 2, gy + i * 39, 48, 3);
  const n = Math.min(30, Math.floor((o.sold || 0) / 4));
  const ks = ['ore', 'coal', 'crushed', 'steel'];
  for (let i = 0; i < n; i++) drawItem(ks[(i * 7) % 4], gx + 12 + (i % 3) * 14, gy + 140 - Math.floor(i / 3) * 13, 0.75);
  // the loading gantry
  ctx.fillStyle = '#4a5560'; ctx.fillRect(X + 14, Y + 70, 140, 8); ctx.fillRect(X + 14, Y + 112, 140, 8);
  ctx.fillStyle = '#e0b21c'; ctx.fillRect(X + 60 + Math.sin(t * 0.8) * 30, Y + 66, 16, 58);
  ctx.fillStyle = '#1b1712'; ctx.fillRect(X + 64 + Math.sin(t * 0.8) * 30, Y + 90, 8, 10);
  // the sign
  rrect(X + 14, Y + 20, 72, 30, 3, '#1d2a1f', '#0b100c', 1.5);
  text('RAIL', X + 50, Y + 29, 12, '#e8d27a', 'center', true);
  text('DOCK', X + 50, Y + 42, 12, '#e8d27a', 'center', true);
  // lamps
  for (const ly of [Y + 150, Y + 176]) { octagon(X + 24, ly, 4, '#2b2b2b', '#000'); ctx.fillStyle = '#ffcf6a'; ctx.fillRect(X + 22, ly - 2, 4, 4); }
}
function drawTruck(tr, x, y, ang, opt = {}) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.fillRect(-16, -8, 35, 20);
  ctx.fillStyle = '#121212';
  for (const [a, b] of [[-14, -11], [-14, 7], [-5, -11], [-5, 7], [9, -11], [9, 7]]) ctx.fillRect(a, b, 7, 4);
  ctx.fillStyle = '#2b2b2b'; ctx.fillRect(-16, -7, 32, 14);
  // the cab at the front
  rrect(6, -9, 11, 18, 2, '#e8b923', '#6e5409', 1.2);
  ctx.fillStyle = '#23323f'; ctx.fillRect(13, -7, 3, 14);
  ctx.fillStyle = '#fff1b8'; ctx.fillRect(16, -8, 2, 3); ctx.fillRect(16, 5, 2, 3);
  // the dump tray, raised when tipping
  const lift = tr.tip || 0;
  ctx.save(); ctx.translate(-lift * 4, 0); ctx.scale(1 + lift * 0.12, 1 + lift * 0.12);
  if (lift > 0.05) { ctx.fillStyle = `rgba(0,0,0,${0.3 * lift})`; ctx.fillRect(-16, -6, 22, 16); }
  rrect(-19, -10, 24, 20, 2, '#d9a51c', '#5e4507', 1.4);
  ctx.fillStyle = '#3a2e22'; ctx.fillRect(-16, -7, 18, 14);
  ctx.fillStyle = '#b8880f'; ctx.fillRect(-19, -2, 24, 1.5);
  const cap = tune.truck_capacity, n = Math.ceil((tr.load || 0) / cap * 8);
  const slots = [[-12, -3], [-6, -3], [0, -3], [-12, 3], [-6, 3], [0, 3], [-9, 0], [-3, 0]];
  for (let i = 0; i < n; i++) drawItem('ore', slots[i][0], slots[i][1], 0.55);
  ctx.restore();
  ctx.restore();
}
function sign(x, y, inner, c = '#f2c21b') { // a warning triangle with what is wrong inside
  poly([[x, y - 13], [x + 13, y + 9], [x - 13, y + 9]], c, '#1b1712', 2);
  if (inner === '!') { ctx.fillStyle = '#1b1712'; ctx.fillRect(x - 1.5, y - 6, 3, 8); ctx.fillRect(x - 1.5, y + 4, 3, 3); }
  else if (inner === 'stop') { ctx.fillStyle = '#1b1712'; ctx.fillRect(x - 5, y - 1, 10, 3); }
  else drawItem(inner, x, y + 2, 0.75);
}

function drawB(o, t) {
  const X = o.x * TILE, Y = o.y * TILE;
  switch (o.type) {
    case 'belt': drawBelt(X, Y, o.dir, t, false); break;
    case 'splitter': drawBelt(X, Y, o.dir, t, true); break;
    case 'road': drawRoad(X, Y, o.x, o.y); break;
    case 'drill': drawDrill(o, X, Y, t); break;
    case 'bay': drawBay(o, X, Y, t); break;
    case 'crusher': drawCrusher(o, X, Y, t); break;
    case 'mill': drawMill(o, X, Y, t); break;
    case 'dock': drawDock(o, X, Y, t); break;
  }
}
function beltItemPos(o, it) {
  return [(o.x + 0.5) * TILE + DX[o.dir] * (it.p - 0.5) * TILE, (o.y + 0.5) * TILE + DY[o.dir] * (it.p - 0.5) * TILE];
}
function truckDrawPos(tr) { // keep to the right of the road; queued trucks wait behind the first
  let x = tr.x, y = tr.y;
  const moving = tr.st === 'toBay' || tr.st === 'toCrusher';
  if (moving) { x += -Math.sin(tr.ang) * 5; y += Math.cos(tr.ang) * 5; }
  const tb = tr.tgt != null ? byId(tr.tgt) : null;
  if (tb && tb.queue && (tr.st === 'atBay' || tr.st === 'atCrusher')) {
    const qi = tb.queue.indexOf(tr.id);
    if (qi > 0) { x -= Math.cos(tr.ang) * qi * 14; y -= Math.sin(tr.ang) * qi * 14; x += -Math.sin(tr.ang) * 4 * qi; y += Math.cos(tr.ang) * 4 * qi; }
  }
  return [x, y];
}

// ---- The world view ----------------------------------------------------------------------
function drawWorld(t) {
  if (!bg) bg = renderBg();
  const c = ui.cam;
  ctx.save();
  ctx.translate(W / 2, VIEW_CY); ctx.scale(c.z, c.z); ctx.translate(-c.x, -c.y);
  clear('#120e0a');
  ctx.drawImage(bg, 0, 0);
  const v0 = toWorld(0, 0), v1 = toWorld(W, H);
  const vis = o => (o.x + o.w) * TILE >= v0.x - 64 && o.x * TILE <= v1.x + 64 && (o.y + o.h) * TILE >= v0.y - 64 && o.y * TILE <= v1.y + 64;
  const order = { road: 0, belt: 1, splitter: 1, bay: 2, drill: 3, crusher: 3, mill: 3, dock: 2 };
  const list = state.b.filter(vis).sort((a, b) => order[a.type] - order[b.type]);
  for (const o of list) if (o.type === 'road') drawB(o, t);
  for (const o of list) if (o.type === 'belt' || o.type === 'splitter') drawB(o, t);
  for (const o of list) if (o.type === 'belt' || o.type === 'splitter') for (const it of o.items) { const [x, y] = beltItemPos(o, it); drawItem(it.k, x, y, 0.85); }
  for (const o of list) if (order[o.type] >= 2) drawB(o, t);
  for (const tr of state.trucks) { const [x, y] = truckDrawPos(tr); drawTruck(tr, x, y, tr.ang); }
  // flying hand-dug chunks
  for (const f of state.fly) {
    const k = f.t / f.dur, x = f.sx + (f.ex - f.sx) * k, y = f.sy + (f.ey - f.sy) * k - Math.sin(k * Math.PI) * 60;
    drawItem(f.k, x, y, 1.1);
  }
  for (const p of state.fx) {
    const a = Math.max(0, p.life / p.max);
    if (p.k === 'smoke') { ctx.fillStyle = `rgba(70,66,64,${a * 0.55})`; octagon(p.x, p.y, p.s, ctx.fillStyle); octagon(p.x + p.s * 0.6, p.y - p.s * 0.3, p.s * 0.7, ctx.fillStyle); }
    else if (p.k === 'dust') { ctx.fillStyle = `rgba(150,100,70,${a * 0.5})`; octagon(p.x, p.y, p.s, ctx.fillStyle); }
    else { ctx.fillStyle = p.c; ctx.globalAlpha = a; ctx.fillRect(p.x - 1.5, p.y - 1.5, p.s, p.s); ctx.globalAlpha = 1; }
  }
  // glow: furnaces and dock lamps (the dusk light)
  ctx.globalCompositeOperation = 'lighter';
  for (const o of list) {
    if (o.type === 'mill' && o.working) glowAt((o.x + 1.5) * TILE, (o.y + 1.6) * TILE, 80, `rgba(255,140,40,${0.28 + Math.sin(t * 7) * 0.06})`);
    if (o.type === 'dock') { glowAt((o.x + 0.75) * TILE, (o.y + 4.7) * TILE, 50, 'rgba(255,200,100,0.22)'); glowAt((o.x + 0.75) * TILE, (o.y + 5.5) * TILE, 50, 'rgba(255,200,100,0.22)'); }
  }
  ctx.globalCompositeOperation = 'source-over';
  // signs over machines in trouble
  for (const o of list) {
    if (o.type !== 'drill' && o.type !== 'crusher' && o.type !== 'mill') continue;
    const sx = (o.x + o.w / 2) * TILE, sy = o.y * TILE - 6 + Math.sin(t * 4) * 2;
    if (o.status === 'stalled') { ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(o.x * TILE, o.y * TILE, o.w * TILE, o.h * TILE); sign(sx, sy, 'stop', '#e2563b'); }
    else if (o.status === 'blocked') sign(sx, sy, '!');
    else if (o.status === 'starved') {
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(o.x * TILE, o.y * TILE, o.w * TILE, o.h * TILE);
      if (o.type === 'crusher') sign(sx, sy, 'ore');
      else o.need.forEach((k, i) => sign(sx + (i - (o.need.length - 1) / 2) * 30, sy, k));
    }
  }
  for (const tr of state.trucks) if (tr.note && tr.st === 'idle') { const [x, y] = truckDrawPos(tr); sign(x, y - 20, '!'); }
  // dock cash pops
  for (const p of state.pops) { ctx.globalAlpha = Math.min(1, p.life * 1.5); text(`+$${fmtNum(p.v)}`, p.x, p.y, 16, '#7ef08a', 'center', true); ctx.globalAlpha = 1; }
  drawGhost(t);
  ctx.restore();
  ctx.drawImage(getVignette(), 0, 0, W, H);
}
function glowAt(x, y, r, c) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
}
function drawGhost(t) {
  if (!ui.tool || !mouse.over || overUI(mouse.x, mouse.y)) return;
  const tl = toTile(mouse.x, mouse.y);
  if (ui.tool === 'truck') {
    const ok = isRoad(tl.x, tl.y);
    ctx.globalAlpha = 0.6; drawTruck({ load: 0 }, (tl.x + 0.5) * TILE, (tl.y + 0.5) * TILE, 0); ctx.globalAlpha = 1;
    ctx.strokeStyle = ok ? '#7ef08a' : '#ff5a4a'; ctx.lineWidth = 2; ctx.strokeRect(tl.x * TILE + 1, tl.y * TILE + 1, TILE - 2, TILE - 2);
    return;
  }
  const f = footprint(ui.tool, tl.x, tl.y);
  const c = canPlace(ui.tool, f.x, f.y);
  const ok = c.ok && state.money >= cost(ui.tool);
  const fake = { type: ui.tool, x: f.x, y: f.y, w: f.w, h: f.h, dir: ui.rot, n: c.n || 0, kind: resAt(tl.x, tl.y) === RES_COAL ? 'coal' : 'ore', stock: 0, hopper: 0, items: [], need: [] };
  ctx.globalAlpha = 0.55; drawB(fake, t); ctx.globalAlpha = 1;
  ctx.fillStyle = ok ? 'rgba(126,240,138,0.18)' : 'rgba(255,90,74,0.22)'; ctx.fillRect(f.x * TILE, f.y * TILE, f.w * TILE, f.h * TILE);
  ctx.strokeStyle = ok ? '#7ef08a' : '#ff5a4a'; ctx.lineWidth = 2; ctx.strokeRect(f.x * TILE + 1, f.y * TILE + 1, f.w * TILE - 2, f.h * TILE - 2);
  if (TYPES[ui.tool].dir && ui.tool !== 'belt' && ui.tool !== 'splitter') { // where it puts things out
    const [ox, oy] = outTile(fake);
    ctx.strokeStyle = '#f2c21b'; ctx.setLineDash([4, 3]); ctx.strokeRect(ox * TILE + 3, oy * TILE + 3, TILE - 6, TILE - 6); ctx.setLineDash([]);
  }
  if (ui.tool === 'drill' && c.n) text(`${c.n} tiles: ${fmtNum(tune.drill_rate_per_tile * c.n * 60)}/min`, (f.x + 1) * TILE, f.y * TILE - 12, 14, '#fff', 'center', true);
}

// ---- HUD ---------------------------------------------------------------------------------
function fmtNum(n) { return Math.round(n).toLocaleString('en-US'); }
function fmtMoney(n) { return (n < 0 ? '-$' : '$') + fmtNum(Math.abs(n)); }
function fmtTime(s) { const m = Math.floor(s / 60), x = Math.floor(s % 60); return `${m}:${String(x).padStart(2, '0')}`; }
function currentHint() {
  const f = state.flags, has = t => state.b.some(o => o.type === t);
  if (state.broke) return { s: 'Out of cash! Machines have stalled. Click ore to dig by hand, or right-click a building to sell it back.', tool: null, red: true };
  if (state.won) return { s: 'All contracts filled. Keep growing the mine: every plate still sells.', tool: null };
  switch (state.order) {
    case 0:
      if (f.hand < 3 && !has('drill')) return { s: 'Click the rust-red iron ore to dig it by hand. Each chunk sells at the rail dock.', tool: null };
      if (!has('drill')) return { s: 'Now automate it: pick EXCAVATOR [1] and place it on the iron ore. The yellow box shows where ore comes out.', tool: 'drill' };
      if (!f.beltSold) return { s: 'Pick BELT [2] and drag a line from the excavator\'s yellow box to the RAIL DOCK.', tool: 'belt' };
      return { s: 'Your mine runs itself! More excavators ship ore faster. R rotates before you place.', tool: 'drill' };
    case 1:
      if (!has('crusher')) return { s: 'Trucks unlocked! Build a ROM CRUSHER [6]. Belt its crushed ore to the dock: it sells for double.', tool: 'crusher' };
      if (!has('bay')) return { s: 'Build a LOADING BAY [3] beside an ore patch, and point excavators into it. The big pit is to the west.', tool: 'bay' };
      if (!state.b.some(o => o.type === 'road')) return { s: 'Drag HAUL ROAD [4] from beside the bay to beside the crusher.', tool: 'road' };
      if (!state.trucks.length) return { s: 'Buy a HAUL TRUCK [5] and click it onto the road. It loads at the bay and tips into the crusher.', tool: 'truck' };
      if (!f.crushedSold) return { s: 'Belt the crusher\'s output (yellow arrow) to the rail dock.', tool: 'belt' };
      return { s: 'Watch the pit: too few trucks and ore piles up in the bay, too many and they queue at the crusher.', tool: 'truck' };
    case 2:
      if (!has('mill')) return { s: 'Build a STEEL MILL [7]. It needs crushed ore AND coal: put excavators on the black coal seam.', tool: 'mill' };
      if (!f.steelSold) return { s: 'Belt crushed ore and coal into the mill, and its steel out to the dock. A sign shows what it is missing.', tool: 'belt' };
      return { s: 'Hover any machine to see its rate. A mill eats 2 crushed ore for every 1 coal.', tool: null };
    default:
      return { s: 'Final contract: 300 steel plates. SPLITTERS [8] share one belt between mills. Find the bottleneck!', tool: 'splitter' };
  }
}
function drawHUD(t) {
  // top bar
  ctx.fillStyle = 'rgba(22,17,13,0.94)'; ctx.fillRect(0, 0, W, BAR_H);
  hazard(0, BAR_H - 4, W, 4);
  text('CASH', 22, 15, 13, '#b9a98f', 'left', true);
  text(fmtMoney(state.money), 22, 34, 26, state.broke ? '#ff6a52' : '#7ef08a', 'left', true);
  const inc = incomePerMin(), cst = upkeepRate() * 60, net = inc - cst;
  text('PROFIT / MIN', 200, 15, 13, '#b9a98f', 'left', true);
  text(`${net >= 0 ? '+' : ''}${fmtMoney(net)}`, 200, 34, 22, net >= 0 ? '#7ef08a' : '#ff8a6a', 'left', true);
  text(`in ${fmtMoney(inc)} · running costs ${fmtMoney(cst)}`, 330, 34, 14, '#d9ccb6', 'left');
  // the order
  const ord = ORDERS[state.order];
  const ox = 610;
  if (ord && !state.won) {
    const need = tune[ord.n];
    text(`ORDER ${state.order + 1} OF 4${ord.final ? ': THE STEELWORKS CONTRACT' : ''}`, ox, 14, 13, '#b9a98f', 'left', true);
    text(`Ship ${need} ${NAMES[ord.kind]}`, ox, 34, 18, '#fff', 'left', true);
    const bx = ox + 210, bw = 200;
    rrect(bx, 26, bw, 16, 3, '#2d241c', '#0d0a07');
    rrect(bx + 2, 28, Math.max(0, (bw - 4) * Math.min(1, state.prog / need)), 12, 2, '#e0b21c');
    text(`${state.prog} / ${need}`, bx + bw / 2, 34, 13, '#fff', 'center', true);
    text(`reward ${fmtMoney(tune[ord.r])}`, bx + bw + 10, 34, 14, '#7ef08a', 'left');
  } else text('ALL CONTRACTS FILLED', ox, 30, 18, '#7ef08a', 'left', true);
  text(fmtTime(state.t), W - 16, 15, 13, '#b9a98f', 'right', true);
  text(`steel ${state.shipped.steel}`, W - 16, 36, 14, '#c9d1d9', 'right');

  // the hint
  const h = currentHint();
  if (h) {
    const s = h.s, tw = Math.min(1040, textW(s, 16) + 36), hx = (W - tw) / 2, hy = BAR_H + 8;
    rrect(hx, hy, tw, 32, 4, h.red ? 'rgba(90,20,14,0.92)' : 'rgba(18,14,10,0.88)', h.red ? '#ff6a52' : '#4a3d2e', 1);
    ctx.fillStyle = h.red ? '#ff6a52' : '#f2c21b'; ctx.fillRect(hx, hy, 5, 32);
    text(s, hx + 20, hy + 16, 16, '#f6ecd8', 'left');
  }
  // order-filled banner
  if (state.banner) {
    const a = Math.min(1, state.banner.t), by = BAR_H + 54;
    ctx.globalAlpha = a;
    rrect(W / 2 - 300, by, 600, state.banner.sub ? 66 : 44, 6, 'rgba(20,40,22,0.93)', '#7ef08a', 2);
    text(state.banner.title, W / 2, by + 22, 24, '#7ef08a', 'center', true);
    if (state.banner.sub) text(state.banner.sub, W / 2, by + 50, 16, '#f6ecd8', 'center');
    ctx.globalAlpha = 1;
  }
  // a short message
  if (ui.msgT > 0) {
    ctx.globalAlpha = Math.min(1, ui.msgT * 2);
    const tw = textW(ui.msg, 16, true) + 28;
    rrect((W - tw) / 2, TB_Y - 72, tw, 30, 4, 'rgba(40,14,10,0.92)', '#ff6a52', 1);
    text(ui.msg, W / 2, TB_Y - 57, 16, '#ffd9cf', 'center', true);
    ctx.globalAlpha = 1;
  }
  drawTooltip();
  // the toolbar
  ctx.fillStyle = 'rgba(22,17,13,0.95)'; ctx.fillRect(0, TB_Y, W, TB_H);
  hazard(0, TB_Y, W, 4);
  ctx.fillStyle = 'rgba(14,11,8,0.7)'; ctx.fillRect(W / 2 - 430, TB_Y - 26, 860, 24);
  text('R rotate · right-click: pick up (full refund) · Q: put tool down · WASD/wheel: move the view · Space: pause · M: mute', W / 2, TB_Y - 14, 14, '#e8dcc6', 'center');
  const pulse = h && h.tool;
  for (const r of toolRects()) {
    const T = TYPES[r.t], locked = !state.unlocked.has(r.t), sel = ui.tool === r.t;
    const glow = pulse === r.t && !sel && !locked ? 0.5 + Math.sin(t * 6) * 0.5 : 0;
    rrect(r.x, r.y, r.w, r.h, 5, sel ? '#4a3c22' : '#2b241d', sel ? '#f2c21b' : glow ? `rgba(242,194,27,${0.3 + glow * 0.7})` : '#4a3d2e', sel || glow ? 2.5 : 1);
    // the icon
    ctx.save(); ctx.beginPath(); ctx.rect(r.x + 4, r.y + 4, 44, r.h - 8); ctx.clip();
    if (locked) ctx.globalAlpha = 0.3;
    toolIcon(r.t, r.x + 26, r.y + r.h / 2 + 2, t);
    ctx.globalAlpha = 1;
    ctx.restore();
    text(`${TOOLS.indexOf(r.t) + 1}`, r.x + 8, r.y + 11, 13, '#f2c21b', 'left', true);
    text(T.name, r.x + 52, r.y + 22, 14, locked ? '#8f8470' : '#f6ecd8', 'left', true);
    if (!locked) text(`$${cost(r.t)}${r.t === 'belt' || r.t === 'road' ? '/tile' : ''}`, r.x + 52, r.y + 42, 14, '#7ef08a', 'left');
    if (upkeepOf(r.t) && !locked) text(`-$${fmtNum(upkeepOf(r.t) * 60)}/min`, r.x + 52, r.y + 58, 13, '#e3a88f', 'left');
    if (locked) {
      // a padlock over the icon
      const lx = r.x + 26, ly = r.y + 34;
      ctx.strokeStyle = '#a99c86'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(lx - 6, ly); ctx.lineTo(lx - 6, ly - 7); ctx.lineTo(lx - 3, ly - 10); ctx.lineTo(lx + 3, ly - 10); ctx.lineTo(lx + 6, ly - 7); ctx.lineTo(lx + 6, ly); ctx.stroke();
      rrect(lx - 9, ly, 18, 13, 2, '#a99c86');
      text('unlocks at', r.x + 52, r.y + 42, 13, '#a99c86', 'left');
      text(`order ${unlockOrder(r.t)}`, r.x + 52, r.y + 58, 13, '#d9ccb6', 'left', true);
    }
  }
}
function toolIcon(type, cx, cy, t) {
  const T = TYPES[type];
  ctx.save(); ctx.translate(cx, cy);
  if (type === 'truck') { ctx.scale(1.15, 1.15); drawTruck({ load: tune.truck_capacity }, 0, 0, 0); ctx.restore(); return; }
  const s = 40 / (Math.max(T.w, T.h) * TILE);
  ctx.scale(s, s); ctx.translate(-T.w * TILE / 2, -T.h * TILE / 2);
  const fake = { type, x: 0, y: 0, w: T.w, h: T.h, dir: 0, n: 4, kind: 'ore', stock: tune.bay_capacity / 2, hopper: 10, items: [], need: [], working: true, out: 0 };
  if (type === 'road') { ctx.fillStyle = '#86715a'; ctx.fillRect(0, 0, 32, 32); ctx.fillStyle = 'rgba(40,30,20,0.45)'; ctx.fillRect(0, 8, 32, 3); ctx.fillRect(0, 21, 32, 3); }
  else { const save = state; drawB(fake, t); }
  ctx.restore();
}
function drawTooltip() {
  if (!mouse.over || overUI(mouse.x, mouse.y) || ui.drag) return;
  const w = toWorld(mouse.x, mouse.y);
  const tr = truckAt(w.x, w.y);
  let lines = null;
  if (tr) {
    const st = { idle: 'waiting for a road', toBay: 'driving to the loading bay', atBay: 'loading', toCrusher: 'hauling to the crusher', atCrusher: 'tipping' }[tr.st];
    const tb = tr.tgt != null ? byId(tr.tgt) : null;
    const queued = tb && tb.queue && tb.queue.indexOf(tr.id) > 0;
    lines = ['Haul Truck', `${tr.stalled ? 'STALLED: out of cash' : queued ? 'QUEUING behind another truck' : tr.note || st}`, `load ${tr.load} / ${tune.truck_capacity} · ${tune.truck_speed} tiles/s`, `running cost ${fmtMoney(upkeepOf('truck') * 60)}/min · right-click to sell`];
  } else {
    const tl = toTile(mouse.x, mouse.y), o = occAt(tl.x, tl.y);
    if (!o) {
      const r = resAt(tl.x, tl.y);
      if (r && !ui.tool) lines = [r === RES_COAL ? 'Coal seam' : 'Iron ore', 'Click to dig by hand', `sells for $${tune[r === RES_COAL ? 'price_coal' : 'price_ore']}`];
    } else if (o.type !== 'rail') {
      const sNames = { ok: 'working', blocked: 'BLOCKED: output is full', starved: 'IDLE: missing input', stalled: 'STALLED: out of cash' };
      const up = upkeepOf(o.type) ? `running cost ${fmtMoney(upkeepOf(o.type) * 60)}/min` : '';
      switch (o.type) {
        case 'drill': lines = [`Excavator (${NAMES[o.kind]})`, sNames[o.status], `${o.n} tiles: ${fmtNum(tune.drill_rate_per_tile * o.n * 60)} ${o.kind === 'coal' ? 'coal' : 'ore'}/min`, up]; break;
        case 'bay': lines = ['Loading Bay', `stock ${o.stock} / ${tune.bay_capacity} raw ore`, o.queue.length > 1 ? `${o.queue.length} trucks here` : o.stock >= tune.bay_capacity ? 'FULL: send more trucks' : 'excavators fill it; trucks empty it', up]; break;
        case 'crusher': lines = ['ROM Crusher', o.status === 'starved' ? 'IDLE: hopper empty, needs trucks' : sNames[o.status], `hopper ${o.hopper} / ${tune.crusher_hopper} · crushes ${fmtNum(tune.crusher_rate * 60)}/min`, `${o.queue.length} truck${o.queue.length === 1 ? '' : 's'} at the hopper`, up]; break;
        case 'mill': lines = ['Steel Mill', o.status === 'starved' ? `IDLE: needs ${o.need.map(k => NAMES[k]).join(' and ')}` : sNames[o.status], `makes ${fmtNum(60 / tune.mill_time)} steel/min from ${fmtNum(tune.mill_iron * 60 / tune.mill_time)} crushed + ${fmtNum(tune.mill_coal * 60 / tune.mill_time)} coal`, `holding ${o.cr} crushed · ${o.co} coal`, up]; break;
        case 'belt': lines = ['Belt', `${fmtNum(tune.belt_speed * 60 / tune.belt_spacing)} items/min max`, o.items.length >= 3 ? 'BACKED UP' : 'R rotates it']; break;
        case 'splitter': lines = ['Splitter', 'shares items forward, left and right']; break;
        case 'road': lines = ['Haul Road', 'trucks drive here']; break;
        case 'dock': lines = ['Rail Dock: everything sold here', `ore $${tune.price_ore} · coal $${tune.price_coal} · crushed $${tune.price_crushed} · steel $${tune.price_steel}`, `shipped: ${state.shipped.ore} ore, ${state.shipped.coal} coal, ${state.shipped.crushed} crushed, ${state.shipped.steel} steel`]; break;
      }
    }
  }
  if (!lines) return;
  lines = lines.filter(Boolean);
  const tw = Math.max(...lines.map((l, i) => textW(l, i ? 14 : 15, i === 0))) + 22, th = lines.length * 20 + 12;
  let x = mouse.x + 18, y = mouse.y + 18;
  if (x + tw > W - 8) x = mouse.x - tw - 12;
  if (y + th > TB_Y - 30) y = mouse.y - th - 12;
  rrect(x, y, tw, th, 4, 'rgba(14,11,8,0.94)', '#6a5a44', 1);
  lines.forEach((l, i) => text(l, x + 11, y + 16 + i * 20, i ? 14 : 15, i === 0 ? '#f2c21b' : /BLOCKED|IDLE|STALLED|FULL|BACKED|QUEUING/.test(l) ? '#ff9a7a' : '#efe4d0', 'left', i === 0));
}

// ---- Scenes ------------------------------------------------------------------------------
const scenes = {
  figures: {
    update(dt) { state.t += dt; },
    draw() {
      clear('#2e2219');
      const t = state.t;
      text('Ironridge Mining Co.: every figure', W / 2, 34, 24, '#f2c21b', 'center', true);
      const cells = [
        ['Excavator (iron)', () => drawDrill({ dir: 0, working: true, kind: 'ore', buf: 2 }, -32, -32, t)],
        ['Excavator (coal)', () => drawDrill({ dir: 1, working: true, kind: 'coal', buf: 1 }, -32, -32, t)],
        ['Loading Bay', () => drawBay({ stock: 26 }, -32, -32, t)],
        ['ROM Crusher', () => drawCrusher({ dir: 0, working: true, hopper: 20 }, -48, -48, t)],
        ['Steel Mill', () => drawMill({ dir: 0, working: true, out: 2 }, -48, -48, t)],
        ['Haul Truck (empty)', () => { ctx.scale(2, 2); drawTruck({ load: 0, tip: 0 }, 0, 0, 0); }],
        ['Haul Truck (loaded)', () => { ctx.scale(2, 2); drawTruck({ load: 12, tip: 0 }, 0, 0, 0); }],
        ['Haul Truck (tipping)', () => { ctx.scale(2, 2); drawTruck({ load: 6, tip: 1 }, 0, 0, 0); }],
        ['Belt', () => { ctx.scale(2, 2); drawBelt(-16, -16, 0, t, false); drawItem('ore', 0, 0, 0.85); }],
        ['Splitter', () => { ctx.scale(2, 2); drawBelt(-16, -16, 0, t, true); }],
        ['Haul Road', () => { ctx.fillStyle = '#86715a'; ctx.fillRect(-16, -16, 32, 32); ctx.fillStyle = 'rgba(40,30,20,0.45)'; ctx.fillRect(-16, -8, 32, 3); ctx.fillRect(-16, 5, 32, 3); }],
        ['Iron ore', () => drawItem('ore', 0, 0, 2.5)],
        ['Coal', () => drawItem('coal', 0, 0, 2.5)],
        ['Crushed ore', () => drawItem('crushed', 0, 0, 2.5)],
        ['Steel plate', () => drawItem('steel', 0, 0, 2.5)],
        ['Warning: missing coal', () => { ctx.scale(2, 2); sign(0, 0, 'coal'); }],
      ];
      cells.forEach(([name, fn], i) => {
        const col = i % 6, row = Math.floor(i / 6);
        const cx = 120 + col * 208, cy = 150 + row * 210;
        ctx.save(); ctx.translate(cx, cy); fn(); ctx.restore();
        text(name, cx, cy + 78, 16, '#f6ecd8', 'center');
      });
      ctx.save(); ctx.translate(1000, 560); ctx.scale(0.62, 0.62); drawDock({ sold: 60 }, -80, -96, t); ctx.restore();
      text('Rail Dock', 1000, 640, 16, '#f6ecd8', 'center');
    },
  },
  title: {
    update() {
      while (actions.length) { const a = actions.shift(); if (a.t === 'down') { start(); return; } }
      if (pressed('Enter') || pressed('Space')) start();
    },
    draw() {
      const t = clock.now();
      drawWorld(state.t);
      ctx.fillStyle = 'rgba(12,9,6,0.72)'; ctx.fillRect(0, 0, W, H);
      ctx.save(); ctx.translate(W / 2 - 330, 150); ctx.scale(1.6, 1.6); drawTruck({ load: 10, tip: 0 }, 0, 0, 0); ctx.restore();
      ctx.save(); ctx.translate(W / 2 + 330, 150); ctx.scale(0.9, 0.9); drawMill({ dir: 0, working: true, out: 1 }, -48, -48, t); ctx.restore();
      text('IRONRIDGE', W / 2, 128, 72, '#f2c21b', 'center', true);
      text('MINING CO.', W / 2, 190, 34, '#e8dcc6', 'center', true);
      hazard(W / 2 - 220, 220, 440, 6);
      text('Dig iron and coal, haul it, crush it, smelt it into steel, and sell it by rail.', W / 2, 262, 18, '#f6ecd8');
      text('Fill four orders. The last is 300 steel plates for the steelworks.', W / 2, 290, 18, '#f6ecd8');
      CONTROLS.forEach((c, i) => text(c, W / 2, 360 + i * 34, 18, '#d9ccb6'));
      const p = 0.6 + Math.sin(t * 4) * 0.4;
      ctx.globalAlpha = p; text('Click or press Enter to start', W / 2, H - 90, 28, '#7ef08a', 'center', true); ctx.globalAlpha = 1;
    },
  },
  play: {
    update(dt) {
      if (pressed('Space') || pressed('KeyP')) { scene = 'pause'; return; }
      if (pressed('Escape')) { if (ui.tool) ui.tool = null; else { scene = 'pause'; return; } }
      updatePlay(dt);
    },
    draw() { drawWorld(state.t); drawHUD(state.t); },
  },
  pause: {
    update() {
      actions.length = 0;
      if (pressed('Space') || pressed('KeyP') || pressed('Escape')) scene = 'play';
      if (pressed('KeyR')) { reset(); scene = 'play'; }
    },
    draw() {
      scenes.play.draw();
      ctx.fillStyle = 'rgba(8,6,4,0.6)'; ctx.fillRect(0, 0, W, H);
      text('PAUSED', W / 2, H / 2 - 40, 52, '#f2c21b', 'center', true);
      text('Space or P: resume  ·  R: start a new mine', W / 2, H / 2 + 20, 22, '#f6ecd8');
    },
  },
  results: {
    update() {
      actions.length = 0;
      if (pressed('Enter') || pressed('Space')) scene = 'play';
      if (pressed('KeyR')) { reset(); scene = 'play'; }
    },
    draw() {
      scenes.play.draw();
      ctx.fillStyle = 'rgba(8,6,4,0.72)'; ctx.fillRect(0, 0, W, H);
      text('CONTRACT COMPLETE', W / 2, H / 2 - 110, 52, '#7ef08a', 'center', true);
      text(state.gained, W / 2, H / 2 - 50, 24, '#fff', 'center', true);
      text(`Earned ${fmtMoney(state.earned)} · cash ${fmtMoney(state.money)} · ${state.trucks.length} trucks · ${state.b.filter(o => o.type === 'mill').length} mills`, W / 2, H / 2 - 10, 20, '#e8dcc6');
      text(`Shipped ${state.shipped.ore} ore · ${state.shipped.coal} coal · ${state.shipped.crushed} crushed · ${state.shipped.steel} steel`, W / 2, H / 2 + 22, 18, '#d9ccb6');
      text('Enter: keep running your mine  ·  R: start a new mine', W / 2, H / 2 + 80, 22, '#f2c21b', 'center', true);
    },
  },
};
function start() { reset(); scene = 'play'; if (params.get('demo')) demo(); }

// ---- Loop: fixed step, frame time clamped ---------------------------------------------
function step() {
  if (pressed('KeyM')) { setMuted(!muted); hit.delete('KeyM'); }
  scenes[scene].update(STEP); hit.clear();
}
let last, acc = 0, ALPHA = 1;
function tick() {
  const now = clock.now();
  acc += Math.min(now - last, 0.25); last = now;
  while (acc >= STEP) { step(); acc -= STEP; }
  ALPHA = acc / STEP;
  drawFrame();
}
function drawFrame() { scenes[scene].draw(); }
function frame() { tick(); requestAnimationFrame(frame); }
function timer() { if (document.visibilityState === 'visible' && clock.now() - last > 0.1) tick(); }

window.game = {
  get scene() { return scene; },
  get state() { return state; },
  press(code) { hit.add(code); },
  hold(code, on) { on ? down.add(code) : down.delete(code); },
  get events() { return events; },
  step(n = 1, draw = true, alpha = 1) {
    for (let i = 0; i < n; i++) step();
    if (draw) { ALPHA = alpha; drawFrame(); }
  },
};

// ---- A showcase mine (?demo=1): the same placement rules, built for a look at the whole chain
function demo() {
  state.money = 20000;
  const P = (t, x, y, d = 0) => tryPlace(t, x, y, d, true);
  const line = (t, pts) => { for (let i = 0; i < pts.length - 1; i++) { const [ax, ay] = pts[i], [bx, by] = pts[i + 1]; const d = bx > ax ? 0 : bx < ax ? 2 : by > ay ? 1 : 3; let x = ax, y = ay; while (true) { const nd = (x === bx && y === by) ? (pts[i + 2] ? (() => { const [cx, cy] = pts[i + 2]; return cx > bx ? 0 : cx < bx ? 2 : cy > by ? 1 : 3; })() : d) : d; const o = occAt(x, y); if (!o) P(t, x, y, nd); else if (o.type === 'belt') o.dir = nd; if (x === bx && y === by) break; x += DX[d]; y += DY[d]; } } };
  P('drill', 45, 16, 0); line('belt', [[47, 17], [54, 17]]);
  P('drill', 14, 21, 0); P('drill', 16, 19, 1); P('bay', 16, 21);
  line('road', [[18, 21], [25, 21], [25, 18], [30, 18]]);
  P('crusher', 31, 17, 0); line('belt', [[34, 18], [39, 18]]);
  P('mill', 40, 17, 1); line('belt', [[41, 20], [54, 20]]);
  P('drill', 35, 10, 1); line('belt', [[36, 12], [36, 15], [41, 15], [41, 16]]);
  P('truck', 20, 21); P('truck', 25, 19);
  state.unlocked = new Set(TOOLS); state.order = 2; state.money = 1200;
  for (let i = 0; i < 60 * 90; i++) updatePlay(STEP);
  ui.cam = { x: 33 * TILE, y: 18 * TILE, z: 0.85 }; clampCam();
}

reset();
scene = params.get('scene') || 'title';
if (scene === 'play' && params.get('demo')) demo();
last = clock.now();
if (params.get('manual') === '1') drawFrame();
else { requestAnimationFrame(frame); setInterval(timer, 50); }
