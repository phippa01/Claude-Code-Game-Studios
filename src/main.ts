// Ironridge Mining Co. A small iron and coal mine run as a business: excavators, belts, haul
// trucks on drawn roads, a run-of-mine crusher and a steel mill. Every value is in
// data/config.json. Design: design/game-brief.md.
//
// This file holds the map, the simulation, the camera and tools, the world view, the HUD,
// the scenes and the loop. Rules with no browser in them are in src/game/.

import { audible, isMuted, setMuted, sfx } from './audio';
import { CONFIG, hasTune, tune, tuneOf } from './config';
import { beltItemPos, drawB, drawBelt, drawBay, drawCrusher, drawDock, drawDrill, drawItem, drawMill, drawTruck, getVignette, renderBg, sign, truckDrawPos } from './figures';
import { guideFor } from './game/guide';
import type { Guide, Mark } from './game/guide';
import { rng, setSeed } from './game/random';
import {
  DOCK, DX, DY, MH, MW, NAMES, ORDERS, RAIL_X, RES_COAL, RES_IRON, STEP, TILE, TOOLS, TYPES,
  advanceBelt, chargeUpkeep, drillProgress, fmtMoney, fmtNum, fmtTime, footprint, idx, incomePerMinute, inMap, millNeeds,
  outTile, pickTip, tipWait, unlockOrder, upkeepPerSecond,
} from './game/rules';
import type { TipOption } from './game/rules';
import { byId, isRoad, occAt, resAt, setState, state } from './game/state';
import type { Action, Kind, Loose } from './game/types';
import { clock, install, manual, params, seedFrom } from './hook';
import { actions, down, hit, mouse, pressed } from './input';
import { H, W, clear, ctx, hazard, octagon, poly, rrect, text, textW } from './screen';

const TITLE = 'Ironridge Mining Co.';
const CONTROLS = [
  'Click the ore to dig it by hand',
  '1-8 or the bottom bar: pick a building · click to place · drag to lay belts and roads',
  'R: rotate · Right-click: pick up (full refund) · Q: put the tool down',
  'WASD / arrows / middle-drag: pan · Wheel: zoom · Space or P: pause · M: mute',
];
const events: unknown[] = []; // window.game.events

/** What a building of this type costs to place, in $. */
const cost = (t: string): number => tuneOf('cost_' + t);
/** Its running cost in $ per second; 0 for a type with none. */
const upkeepOf = (t: string): number => (hasTune('upkeep_' + t) ? tuneOf('upkeep_' + t) : 0);

let scene: string, bg: HTMLCanvasElement | null = null;
const ui: {
  tool: string | null; rot: number; drag: Loose; rdrag: boolean; pan: Loose;
  cam: { x: number; y: number; z: number }; msg: string; msgT: number;
  /** The guide card: shown or hidden (H), where it was last drawn, and its show/hide button. */
  guide: boolean; guideRect: Rect | null; guideBtn: Rect | null;
  /** Latched for the guide: a loading bay has held ore this run. */
  bayFed: boolean;
} = { tool: null, rot: 0, drag: null, rdrag: false, pan: null, cam: { x: 0, y: 0, z: 1 }, msg: '', msgT: 0, guide: true, guideRect: null, guideBtn: null, bayFed: false };
interface Rect { x: number; y: number; w: number; h: number }
const inRect = (r: Rect | null, x: number, y: number): boolean => !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

function genMap(): void {
  const blob = (cx: number, cy: number, rx: number, ry: number, type: number): void => {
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

function reset(): void {
  setSeed(seedFrom(CONFIG.seed));
  setState({
    t: 0, score: 0, gained: '', money: tune.start_money,
    res: new Uint8Array(MW * MH), occ: new Array(MW * MH).fill(null),
    b: [], trucks: [], byId: new Map(), nextId: 1,
    order: 0, prog: 0, unlocked: new Set(['drill', 'belt']),
    shipped: { ore: 0, coal: 0, crushed: 0, steel: 0 }, earned: 0, spentRun: 0,
    broke: false, inc: new Array(60).fill(0), sec: 0,
    flags: { hand: 0, beltSold: false, crushedSold: false, steelSold: false },
    fly: [], fx: [], pops: [], popAcc: 0, popT: 0, banner: null, won: false, handT: 0,
  });
  genMap();
  const d = makeB('dock', DOCK.x, DOCK.y, 0);
  d.sold = 0;
  for (let y = 0; y < MH; y++) for (let x = RAIL_X; x < MW; x++) state.occ[idx(x, y)] = { type: 'rail' };
  bg = null;
  ui.tool = null; ui.rot = 0; ui.drag = null; ui.rdrag = false; ui.pan = null; ui.msg = ''; ui.msgT = 0; ui.bayFed = false; linkKey = '';
  ui.cam = { x: 43 * TILE, y: 17.5 * TILE, z: 1 };
  actions.length = 0;
}

function makeB(type: string, x: number, y: number, dir: number): Loose {
  const T = TYPES[type];
  const o: Loose = { id: state.nextId++, type, x, y, w: T.w, h: T.h, dir: dir || 0, status: 'ok' };
  if (type === 'belt' || type === 'splitter') { o.items = []; o.rr = 0; }
  if (type === 'drill') {
    let n = 0, k = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const r = resAt(x + i, y + j); if (r) { n++; k = r; } }
    o.n = n; o.kind = k === RES_COAL ? 'coal' : 'ore'; o.buf = 0; o.prog = 0;
  }
  if (type === 'bay') o.stock = 0;
  if (type === 'crusher') { o.hopper = 0; o.out = 0; o.prog = 0; o.queue = []; o.jam = 0; }
  if (type === 'bay') o.queue = [];
  if (type === 'mill') { o.cr = 0; o.co = 0; o.out = 0; o.prog = 0; o.cooking = false; o.smokeT = 0; }
  for (let j = 0; j < o.h; j++) for (let i = 0; i < o.w; i++) state.occ[idx(x + i, y + j)] = o;
  state.b.push(o); state.byId.set(o.id, o);
  return o;
}

function canPlace(type: string, x: number, y: number): { ok: boolean; why?: string; n?: number } {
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
function say(m: string): void { ui.msg = m; ui.msgT = 2.5; }

function tryPlace(type: string, x: number, y: number, dir: number, quiet?: boolean): Loose {
  const c = canPlace(type, x, y);
  if (!c.ok) { if (!quiet) { say(c.why!); sfx.nope(); } return null; }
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

function removeB(o: Loose): void {
  if (!o || o.type === 'dock' || o.type === 'rail') return;
  for (let j = 0; j < o.h; j++) for (let i = 0; i < o.w; i++) state.occ[idx(o.x + i, o.y + j)] = null;
  state.b.splice(state.b.indexOf(o), 1); state.byId.delete(o.id);
  state.money += cost(o.type);
  for (const tr of state.trucks) if (tr.tgt === o.id) { tr.tgt = null; tr.st = 'idle'; tr.path = []; tr.t = 0; }
  sfx.refund();
}
function removeTruck(tr: Loose): void {
  leaveQueues(tr);
  state.trucks.splice(state.trucks.indexOf(tr), 1); state.byId.delete(tr.id);
  state.money += cost('truck'); sfx.refund();
}
function truckAt(wx: number, wy: number): Loose {
  for (const tr of state.trucks) if (Math.hypot(tr.x - wx, tr.y - wy) < 16) return tr;
  return null;
}

// ---- Selling and orders ----------------------------------------------------------------
function sell(k: Kind): void {
  const p = tuneOf('price_' + k);
  state.money += p; state.earned += p; state.inc[state.sec % 60] += p;
  state.shipped[k]++; state.popAcc += p;
  if (k === 'steel') state.score++;
  const ord = ORDERS[state.order];
  if (ord && !state.won && ord.kind === k) {
    state.prog++;
    if (state.prog >= tune[ord.n]) completeOrder();
  }
}
function completeOrder(): void {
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
function insertAt(tx: number, ty: number, k: Kind, fromDir: number): boolean {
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
function updBelt(o: Loose, dt: number): void {
  const its = o.items, gap = tune.belt_spacing, sp = tune.belt_speed * dt;
  advanceBelt(its, sp, gap);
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
function updDrill(o: Loose, dt: number): void {
  const cap = tune.drill_buffer;
  o.working = false;
  if (!state.broke && o.buf < cap) {
    o.prog += drillProgress(tune.drill_rate_per_tile, o.n, dt); o.working = true;
    if (o.prog >= 1) { o.prog -= 1; o.buf++; }
  }
  if (o.buf > 0) { const [tx, ty] = outTile(o); if (insertAt(tx, ty, o.kind, o.dir)) o.buf--; }
  o.status = state.broke ? 'stalled' : o.buf >= cap ? 'blocked' : 'ok';
}
function updCrusher(o: Loose, dt: number): void {
  o.working = false;
  if (!state.broke && o.hopper > 0 && o.out < 4) {
    o.prog += tune.crusher_rate * dt; o.working = true;
    if (o.prog >= 1) { o.prog -= 1; o.hopper--; o.out++; }
  }
  if (o.out > 0) { const [tx, ty] = outTile(o); if (insertAt(tx, ty, 'crushed', o.dir)) o.out--; }
  o.jam = o.out >= 4 ? o.jam + dt : 0; // seconds its output has had nowhere to go
  o.status = state.broke ? 'stalled' : o.out >= 4 ? 'blocked' : o.hopper <= 0 ? 'starved' : 'ok';
}
function updMill(o: Loose, dt: number): void {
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
  o.need = millNeeds(o.cr, o.co, ni, nc);
  o.working = o.cooking && !state.broke;
  o.status = state.broke ? 'stalled' : (!o.cooking && o.out >= 3) ? 'blocked' : (!o.cooking && o.need.length) ? 'starved' : 'ok';
}

// ---- Haul trucks -------------------------------------------------------------------------
function goalsFor(type: string, filter?: (o: Loose) => boolean): Map<number, Loose> {
  const g = new Map<number, Loose>();
  for (const o of state.b) {
    if (o.type !== type || (filter && !filter(o))) continue;
    const add = (x: number, y: number): void => { if (isRoad(x, y) && !g.has(idx(x, y))) g.set(idx(x, y), o); };
    for (let i = 0; i < o.w; i++) { add(o.x + i, o.y - 1); add(o.x + i, o.y + o.h); }
    for (let j = 0; j < o.h; j++) { add(o.x - 1, o.y + j); add(o.x + o.w, o.y + j); }
  }
  return g;
}
function bfs(sx: number, sy: number, goals: Map<number, Loose>): { path: number[][]; b: Loose } | null {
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
        const path: number[][] = []; let k = i;
        while (k !== start) { path.unshift([k % MW, (k / MW) | 0]); k = prev[k]; }
        return { path, b: goals.get(i) };
      }
      q.push(i);
    }
  }
  return null;
}
/** A route to a station: the road tiles to drive, and the station at the end. */
interface Route { path: number[][]; b: Loose }
/** The shortest road route from a tile to every station of this type it can reach, nearest first. */
function routesTo(sx: number, sy: number, type: string): Route[] {
  const at = new Map<number, Loose[]>(); // road tile -> the stations it stands beside
  for (const o of state.b) {
    if (o.type !== type) continue;
    const add = (x: number, y: number): void => { if (!isRoad(x, y)) return; const i = idx(x, y); if (!at.has(i)) at.set(i, []); at.get(i)!.push(o); };
    for (let i = 0; i < o.w; i++) { add(o.x + i, o.y - 1); add(o.x + i, o.y + o.h); }
    for (let j = 0; j < o.h; j++) { add(o.x - 1, o.y + j); add(o.x + o.w, o.y + j); }
  }
  const found = new Map<number, Route>();
  if (!at.size) return [];
  const start = idx(sx, sy);
  const prev = new Int32Array(MW * MH).fill(-2); prev[start] = -1;
  const reach = (i: number): void => {
    for (const b of at.get(i) ?? []) {
      if (found.has(b.id)) continue;
      const path: number[][] = []; let k = i;
      while (k !== start) { path.unshift([k % MW, (k / MW) | 0]); k = prev[k]; }
      found.set(b.id, { path, b });
    }
  };
  reach(start);
  const q = [start]; let h = 0;
  while (h < q.length) {
    const c = q[h++], cx = c % MW, cy = (c / MW) | 0;
    for (let d = 0; d < 4; d++) {
      const x = cx + DX[d], y = cy + DY[d];
      if (!inMap(x, y)) continue;
      const i = idx(x, y);
      if (prev[i] !== -2 || !isRoad(x, y)) continue;
      prev[i] = c; reach(i); q.push(i);
    }
  }
  return [...found.values()];
}
/** Every crusher this truck can reach, as the truck sees it: the drive, the trucks ahead, the hopper. */
function tipOptions(tr: Loose): { opt: TipOption; route: Route }[] {
  return routesTo(tr.tx, tr.ty, 'crusher').map(route => {
    const b = route.b, mine = b.queue.indexOf(tr.id);
    let ahead = Math.max(0, mine);
    if (mine < 0) for (const o of state.trucks) if (o !== tr && o.tgt === b.id && (o.st === 'toCrusher' || o.st === 'atCrusher')) ahead++;
    const opt: TipOption = { id: b.id, tiles: route.path.length, ahead, room: tune.crusher_hopper - b.hopper, rate: b.jam >= tune.crusher_jam_time ? 0 : tune.crusher_rate };
    return { opt, route };
  });
}
const tipWaitFor = (tr: Loose, o: TipOption): number => tipWait(o, tr.load, tune.truck_capacity, tune.truck_speed, tune.truck_dump_time);
/** A truck that has waited too long to tip looks again, and leaves for a crusher with a shorter wait. */
function retip(tr: Loose, tb: Loose): boolean {
  const opts = tipOptions(tr);
  const cur = opts.find(o => o.route.b === tb);
  const best = pickTip(opts.map(o => o.opt), tr.load, tune.truck_capacity, tune.truck_speed, tune.truck_dump_time);
  if (!best || !cur || best === cur.opt || !(tipWaitFor(tr, best) < tipWaitFor(tr, cur.opt))) return false;
  const r = opts.find(o => o.opt === best)!.route;
  leaveQueues(tr);
  tr.note = ''; tr.path = r.path; tr.tgt = r.b.id; tr.st = 'toCrusher'; tr.t = 0;
  return true;
}
function seek(tr: Loose, kind: string, exclude?: Loose): boolean {
  let r;
  if (kind === 'bay') {
    r = bfs(tr.tx, tr.ty, goalsFor('bay', o => o !== exclude && o.stock >= Math.min(4, tune.truck_capacity)));
    if (!r && !exclude) r = bfs(tr.tx, tr.ty, goalsFor('bay'));
  } else {
    // the crusher with the shortest wait, not simply the nearest: see tipWait in game/rules.ts
    const opts = tipOptions(tr);
    const best = pickTip(opts.map(o => o.opt), tr.load, tune.truck_capacity, tune.truck_speed, tune.truck_dump_time);
    r = best ? opts.find(o => o.opt === best)!.route : null;
  }
  if (!r) { if (!exclude) tr.note = kind === 'bay' ? 'No road to a loading bay' : 'No road to a crusher'; return false; }
  tr.note = ''; tr.path = r.path; tr.tgt = r.b.id; tr.st = kind === 'bay' ? 'toBay' : 'toCrusher';
  return true;
}
function leaveQueues(tr: Loose): void { for (const o of state.b) if (o.queue) { const i = o.queue.indexOf(tr.id); if (i >= 0) o.queue.splice(i, 1); } }
function depart(tr: Loose, next: string): void {
  leaveQueues(tr); tr.tgt = null; tr.st = 'idle'; tr.t = 0; tr.wait = 0;
  if (!seek(tr, next)) tr.t = 1;
}
function truckMove(tr: Loose, dt: number): boolean {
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
function faceTo(tr: Loose, o: Loose): void { // park nose-on to the station
  const cx = (o.x + o.w / 2) * TILE, cy = (o.y + o.h / 2) * TILE;
  const want = Math.atan2(cy - tr.y, cx - tr.x);
  const snapped = Math.round(want / (Math.PI / 2)) * (Math.PI / 2);
  let da = snapped - tr.ang; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
  tr.ang += da * 0.2;
}
function updTruck(tr: Loose, dt: number): void {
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
      let tipped = false;
      if (tb.queue[0] === tr.id) {
        faceTo(tr, tb);
        tr.t += dt;
        while (tr.t >= tune.truck_dump_time && tr.load > 0 && tb.hopper < tune.crusher_hopper) { tr.t -= tune.truck_dump_time; tb.hopper++; tr.load--; tipping = true; tipped = true; }
        if (tr.load > 0 && tb.hopper >= tune.crusher_hopper) tr.t = Math.min(tr.t, tune.truck_dump_time);
        if (tr.load > 0) tipping = true;
        if (tr.load === 0 && (tr.tip > 0.95 || tr.tip === 0)) depart(tr, 'bay');
        if (tipping && tr.tip < 0.05) sfx.tip();
      }
      // Still loaded and not tipping (behind another truck, or at a full hopper): after a
      // while, look for a crusher with a shorter wait.
      if (tipped) tr.wait = 0;
      else if (tr.st === 'atCrusher' && tr.load > 0) {
        tr.wait += dt;
        if (tr.wait >= tune.truck_reroute_wait) { tr.wait = 0; retip(tr, tb); }
      }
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
function upkeepRate(): number {
  return upkeepPerSecond(state.b.map(o => o.type), state.trucks.length, upkeepOf);
}
function incomePerMin(): number {
  return incomePerMinute(state.inc, state.t);
}
function handMine(tx: number, ty: number): boolean {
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
function clampCam(): void { // the map always fills the space between the bars
  const c = ui.cam, hw = W / 2 / c.z, mw = MW * TILE, mh = MH * TILE;
  const up = (VIEW_CY - BAR_H) / c.z, dn = (TB_Y - VIEW_CY) / c.z;
  c.x = mw < hw * 2 ? mw / 2 : Math.max(hw, Math.min(mw - hw, c.x));
  c.y = mh < up + dn ? mh / 2 : Math.max(up, Math.min(mh - dn, c.y));
}
function toWorld(sx: number, sy: number): { x: number; y: number } { return { x: (sx - W / 2) / ui.cam.z + ui.cam.x, y: (sy - VIEW_CY) / ui.cam.z + ui.cam.y }; }
function toTile(sx: number, sy: number): { x: number; y: number } { const w = toWorld(sx, sy); return { x: Math.floor(w.x / TILE), y: Math.floor(w.y / TILE) }; }

// ---- UI layout ---------------------------------------------------------------------------
const BTN_W = 142, BTN_GAP = 6;
function toolRects(): { t: string; x: number; y: number; w: number; h: number }[] {
  const total = TOOLS.length * BTN_W + (TOOLS.length - 1) * BTN_GAP, x0 = (W - total) / 2;
  return TOOLS.map((t, i) => ({ t, x: x0 + i * (BTN_W + BTN_GAP), y: TB_Y + 8, w: BTN_W, h: TB_H - 14 }));
}
function pickTool(t: string): void {
  if (!state.unlocked.has(t)) { say(`${TYPES[t].name} unlocks when you fill order ${unlockOrder(t)}`); sfx.nope(); return; }
  ui.tool = ui.tool === t ? null : t; sfx.belt();
}
function overUI(x: number, y: number): boolean { return y < BAR_H || y > TB_Y - 4; }

function dragTo(tx: number, ty: number): void {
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
function dragTile(x: number, y: number, d: number): void {
  const dr = ui.drag;
  if (!inMap(x, y)) return;
  const o = occAt(x, y);
  if (dr.type === 'belt') {
    if (!o) { const n = tryPlace('belt', x, y, d, dr.count > 0); if (n) { dr.mine.add(n.id); dr.count++; } }
    else if (o.type === 'belt') { o.dir = d; dr.mine.add(o.id); }
  } else if (!o) { if (tryPlace('road', x, y, 0, dr.count > 0)) dr.count++; }
}

function handleAction(a: Action): void {
  if (a.t === 'wheel') {
    const before = toWorld(a.x, a.y);
    ui.cam.z = Math.max(tune.zoom_min, Math.min(tune.zoom_max, ui.cam.z * (a.d! < 0 ? 1.15 : 1 / 1.15)));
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
  // the guide card takes its own clicks: its button shows or hides it, the rest does nothing
  if (a.b === 0 && inRect(ui.guideBtn, a.x, a.y)) { ui.guide = !ui.guide; return; }
  if (inRect(ui.guideRect, a.x, a.y)) return;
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
function updatePlay(dt: number): void {
  while (actions.length) handleAction(actions.shift()!);
  // keys
  TOOLS.forEach((t, i) => { if (pressed('Digit' + (i + 1))) pickTool(t); });
  if (pressed('KeyQ')) ui.tool = null;
  if (pressed('KeyH')) ui.guide = !ui.guide;
  if (!ui.bayFed && state.b.some(o => o.type === 'bay' && o.stock > 0)) ui.bayFed = true;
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
  const charged = chargeUpkeep(state.money, up, dt);
  state.money = charged.money; state.broke = charged.broke;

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
    if (audible()) sfx.cash();
  }
  for (let i = state.pops.length - 1; i >= 0; i--) { const p = state.pops[i]; p.life -= dt; p.y -= 22 * dt; if (p.life <= 0) state.pops.splice(i, 1); }
  if (state.banner) { state.banner.t -= dt; if (state.banner.t <= 0) state.banner = null; }
  if (ui.msgT > 0) ui.msgT -= dt;
}

// ---- The world view ----------------------------------------------------------------------
function drawWorld(t: number): void {
  if (!bg) bg = renderBg();
  const c = ui.cam;
  ctx.save();
  ctx.translate(W / 2, VIEW_CY); ctx.scale(c.z, c.z); ctx.translate(-c.x, -c.y);
  clear('#120e0a');
  ctx.drawImage(bg, 0, 0);
  const v0 = toWorld(0, 0), v1 = toWorld(W, H);
  const vis = (o: Loose): boolean => (o.x + o.w) * TILE >= v0.x - 64 && o.x * TILE <= v1.x + 64 && (o.y + o.h) * TILE >= v0.y - 64 && o.y * TILE <= v1.y + 64;
  const order: Record<string, number> = { road: 0, belt: 1, splitter: 1, bay: 2, drill: 3, crusher: 3, mill: 3, dock: 2 };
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
      else o.need.forEach((k: string, i: number) => sign(sx + (i - (o.need.length - 1) / 2) * 30, sy, k));
    }
  }
  for (const tr of state.trucks) if (tr.note && tr.st === 'idle') { const [x, y] = truckDrawPos(tr); sign(x, y - 20, '!'); }
  // dock cash pops
  for (const p of state.pops) { ctx.globalAlpha = Math.min(1, p.life * 1.5); text(`+$${fmtNum(p.v)}`, p.x, p.y, 16, '#7ef08a', 'center', true); ctx.globalAlpha = 1; }
  drawGhost(t);
  ctx.restore();
  ctx.drawImage(getVignette(), 0, 0, W, H);
}
function glowAt(x: number, y: number, r: number, c: string): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
}
function drawGhost(t: number): void {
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
// ---- The guide: a job card, and markers on the map (rules in game/guide.ts) -----------------
let linkKey = '', linkVal = false;
/** True when a haul road joins a loading bay to a crusher. Worked out again only when something is built or sold. */
function roadLinked(): boolean {
  const key = `${state.nextId}:${state.b.length}`;
  if (key === linkKey) return linkVal;
  linkKey = key; linkVal = false;
  for (const b of state.b) {
    if (b.type !== 'bay') continue;
    const tiles: number[][] = [];
    for (let i = 0; i < b.w; i++) tiles.push([b.x + i, b.y - 1], [b.x + i, b.y + b.h]);
    for (let j = 0; j < b.h; j++) tiles.push([b.x - 1, b.y + j], [b.x + b.w, b.y + j]);
    if (tiles.some(([x, y]) => isRoad(x, y) && routesTo(x, y, 'crusher').length > 0)) { linkVal = true; break; }
  }
  return linkVal;
}
/** The guide card for the mine as it stands. */
function currentGuide(): Guide {
  const count = (t: string): number => state.b.reduce((n, o) => n + (o.type === t ? 1 : 0), 0);
  const ord = ORDERS[state.order];
  const feeds = (o: Loose): boolean => { const [x, y] = outTile(o); const to = occAt(x, y); return !!to && (to.type === 'belt' || to.type === 'splitter' || to.type === 'mill'); };
  return guideFor({
    order: state.order, won: state.won, need: ord ? tune[ord.n] : 0,
    handDug: state.flags.hand >= tune.guide_hand_digs,
    oreDrill: state.b.some(o => o.type === 'drill' && o.kind === 'ore'),
    beltSold: !!state.flags.beltSold,
    hasCrusher: count('crusher') > 0,
    crusherBelted: state.b.some(o => o.type === 'crusher' && feeds(o)),
    hasBay: count('bay') > 0, bayFed: ui.bayFed, roadLinked: roadLinked(), trucks: state.trucks.length,
    coalDrill: state.b.some(o => o.type === 'drill' && o.kind === 'coal'),
    mills: count('mill'), steelSold: !!state.flags.steelSold, hasSplitter: count('splitter') > 0,
    priceOre: tune.price_ore, priceCrushed: tune.price_crushed, priceSteel: tune.price_steel,
    crusherCostMin: Math.round(upkeepOf('crusher') * 60), truckCostMin: Math.round(upkeepOf('truck') * 60),
    millIron: tune.mill_iron, millCoal: tune.mill_coal,
  });
}
/** Places in the ground the guide points at, found once a run: world pixels. */
let spots: { res: Uint8Array; ore: number[] | null; coal: number[] | null; pit: number[] | null } | null = null;
function guideSpots(): NonNullable<typeof spots> {
  if (spots && spots.res === state.res) return spots;
  const block = (x: number, y: number, type: number): boolean => resAt(x, y) === type && resAt(x + 1, y) === type && resAt(x, y + 1) === type && resAt(x + 1, y + 1) === type;
  // the 2x2 block of this resource nearest a point: room for an excavator or a bay
  const nearest = (type: number, px: number, py: number, among?: Set<number>): number[] | null => {
    let best: number[] | null = null, bd = Infinity;
    for (let y = 0; y < MH - 1; y++) for (let x = 0; x < MW - 1; x++) {
      if (!block(x, y, type) || (among && !among.has(idx(x, y)))) continue;
      const d = Math.hypot(x + 1 - px, y + 1 - py);
      if (d < bd) { bd = d; best = [(x + 1) * TILE, (y + 1) * TILE]; }
    }
    return best;
  };
  // the biggest iron patch, and its middle
  const seen = new Uint8Array(MW * MH); let big: number[] = [];
  for (let i = 0; i < MW * MH; i++) {
    if (seen[i] || state.res[i] !== RES_IRON) continue;
    const patch = [i]; seen[i] = 1;
    for (let h = 0; h < patch.length; h++) {
      const cx = patch[h] % MW, cy = (patch[h] / MW) | 0;
      for (let d = 0; d < 4; d++) { const x = cx + DX[d], y = cy + DY[d]; if (inMap(x, y) && !seen[idx(x, y)] && state.res[idx(x, y)] === RES_IRON) { seen[idx(x, y)] = 1; patch.push(idx(x, y)); } }
    }
    if (patch.length > big.length) big = patch;
  }
  const mx = big.reduce((a, i) => a + i % MW, 0) / (big.length || 1), my = big.reduce((a, i) => a + ((i / MW) | 0), 0) / (big.length || 1);
  const dx = DOCK.x, dy = DOCK.y + 3;
  spots = { res: state.res, ore: nearest(RES_IRON, dx, dy), coal: nearest(RES_COAL, dx, dy), pit: nearest(RES_IRON, mx + 0.5, my + 0.5, new Set(big)) };
  return spots;
}
/** Where a guide mark is now, in world pixels, and what to call it when it is off the screen. */
function markAt(m: Mark): { x: number; y: number; label: string } | null {
  const first = (t: string, ok?: (o: Loose) => boolean): Loose => state.b.find(o => o.type === t && (!ok || ok(o)));
  const mid = (o: Loose, label: string): { x: number; y: number; label: string } | null => (o ? { x: (o.x + o.w / 2) * TILE, y: (o.y + o.h / 2) * TILE, label } : null);
  const out = (o: Loose): { x: number; y: number; label: string } | null => { if (!o) return null; const [x, y] = outTile(o); return { x: (x + 0.5) * TILE, y: (y + 0.5) * TILE, label: 'outlet' }; };
  const at = (p: number[] | null, label: string): { x: number; y: number; label: string } | null => (p ? { x: p[0], y: p[1], label } : null);
  const sp = guideSpots();
  switch (m) {
    case 'ore': return at(sp.ore, 'iron ore');
    case 'pit': return at(sp.pit, 'the big pit');
    case 'coal': return at(sp.coal, 'coal seam');
    case 'dock': return { x: (DOCK.x + 0.5) * TILE, y: (DOCK.y + 3) * TILE, label: 'rail dock' };
    case 'drillOut': return out(first('drill', o => o.kind === 'ore'));
    case 'crusherOut': return out(first('crusher', o => !occAt(outTile(o)[0], outTile(o)[1])) || first('crusher'));
    case 'bay': return mid(first('bay'), 'loading bay');
    case 'crusher': return mid(first('crusher'), 'crusher');
    case 'mill': return mid(first('mill'), 'steel mill');
    case 'road': return mid(first('road'), 'haul road');
  }
}
/** The guide's markers: a pulsing ring where the step happens, or an arrow at the screen's edge towards it. */
function drawMarks(g: Guide, t: number): void {
  const left = 30, right = W - 30, top = BAR_H + 34, bot = TB_Y - 56;
  for (const m of g.marks) {
    const p = markAt(m);
    if (!p) continue;
    const sx = (p.x - ui.cam.x) * ui.cam.z + W / 2, sy = (p.y - ui.cam.y) * ui.cam.z + VIEW_CY;
    const beat = Math.sin(t * 5);
    ctx.save();
    if (sx >= left && sx <= right && sy >= top && sy <= bot) {
      const r = (24 + beat * 4) * Math.max(0.7, ui.cam.z);
      ctx.strokeStyle = 'rgba(18,14,10,0.8)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#f2c21b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.stroke();
      const ay = sy - r - 8 + beat * 3;
      poly([[sx - 9, ay - 14], [sx + 9, ay - 14], [sx, ay]], '#f2c21b', '#16110d', 2);
    } else {
      const cx = Math.max(left, Math.min(right, sx)), cy = Math.max(top, Math.min(bot, sy));
      const ang = Math.atan2(sy - cy, sx - cx), push = 4 + beat * 3;
      const lw = textW(p.label, 13, true) + 16, lx = Math.max(left + lw / 2, Math.min(right - lw / 2, cx - Math.cos(ang) * (lw / 2 + 22))), ly = Math.max(top, Math.min(bot, cy - Math.sin(ang) * 30));
      rrect(lx - lw / 2, ly - 11, lw, 22, 4, 'rgba(18,14,10,0.9)', '#f2c21b', 1);
      text(p.label, lx, ly, 13, '#f2c21b', 'center', true);
      ctx.translate(cx + Math.cos(ang) * push, cy + Math.sin(ang) * push); ctx.rotate(ang);
      poly([[-10, -10], [8, 0], [-10, 10]], '#f2c21b', '#16110d', 2);
    }
    ctx.restore();
  }
}
/** The guide card, top left: the job, its steps ticked off, what is left, and why it matters. */
function drawGuide(g: Guide, t: number): void {
  const x = 12, y = BAR_H + 12, pad = 12, lh = 22;
  if (!ui.guide) {
    const r = { x, y, w: 92, h: 26 };
    rrect(r.x, r.y, r.w, r.h, 5, 'rgba(18,14,10,0.88)', '#4a3d2e', 1);
    text('GUIDE [H]', r.x + r.w / 2, r.y + r.h / 2, 13, '#f2c21b', 'center', true);
    ui.guideRect = r; ui.guideBtn = r;
    return;
  }
  const head = `JOB ${g.job} OF ${g.jobs} · ${g.title}`, hide = 'hide [H]';
  const then = g.current < 0 ? g.then : '';
  const w = pad * 2 + 6 + Math.max(
    textW(head, 14, true) + textW(hide, 12) + 28,
    ...g.steps.map((s, i) => textW(s.text, 14, i === g.current) + 24),
    then ? textW(then, 14, true) + 24 : 0,
    ...g.why.map(l => textW(l, 13) + 40),
  );
  const rows = g.steps.length + (then ? 1 : 0);
  const h = pad + 22 + rows * lh + 10 + g.why.length * 18 + pad - 4;
  rrect(x, y, w, h, 6, 'rgba(18,14,10,0.93)', '#4a3d2e', 1);
  ctx.fillStyle = '#f2c21b'; ctx.fillRect(x, y, 5, h);
  text(head, x + pad + 6, y + pad + 8, 14, '#f2c21b', 'left', true);
  text(hide, x + w - pad, y + pad + 8, 12, '#a99c86', 'right');
  ui.guideRect = { x, y, w, h }; ui.guideBtn = { x: x + w - pad - textW(hide, 12) - 8, y, w: textW(hide, 12) + pad + 8, h: 32 };
  let ly = y + pad + 22 + lh / 2;
  const ix = x + pad + 14, tx = x + pad + 30;
  const now = (): void => { ctx.globalAlpha = 0.65 + Math.sin(t * 5) * 0.35; poly([[ix - 5, ly - 6], [ix + 6, ly], [ix - 5, ly + 6]], '#f2c21b'); ctx.globalAlpha = 1; };
  g.steps.forEach((s, i) => {
    if (s.done) { ctx.strokeStyle = '#7ef08a'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(ix - 6, ly); ctx.lineTo(ix - 2, ly + 5); ctx.lineTo(ix + 6, ly - 5); ctx.stroke(); }
    else if (i === g.current) now();
    else { ctx.strokeStyle = '#7d705c'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(ix, ly, 5, 0, Math.PI * 2); ctx.stroke(); }
    text(s.text, tx, ly, 14, s.done ? '#8fae8f' : i === g.current ? '#ffffff' : '#b9a98f', 'left', i === g.current);
    ly += lh;
  });
  if (then) { now(); text(then, tx, ly, 14, '#ffffff', 'left', true); ly += lh; }
  ctx.fillStyle = '#4a3d2e'; ctx.fillRect(x + pad + 6, ly - lh / 2 + 3, w - pad * 2 - 6, 1);
  ly += 4;
  text('WHY', x + pad + 6, ly, 11, '#f2c21b', 'left', true);
  for (const l of g.why) { text(l, x + pad + 40, ly, 13, '#d9ccb6', 'left'); ly += 18; }
}
function drawHUD(t: number): void {
  // the guide's markers sit on the map, under the bars
  const g = currentGuide();
  if (ui.guide && !state.broke) drawMarks(g, t);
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

  // the guide card; the banners sit beside it
  drawGuide(g, t);
  const mid = ui.guideRect ? Math.max(W / 2, ui.guideRect.x + ui.guideRect.w + 316) : W / 2;
  // out of cash
  if (state.broke) {
    const s = 'Out of cash! Machines have stalled. Dig ore by hand, or right-click a building to sell it back.';
    const tw = textW(s, 16) + 36, hx = Math.min(W - tw - 12, mid - tw / 2), hy = BAR_H + 8;
    rrect(hx, hy, tw, 32, 4, 'rgba(90,20,14,0.92)', '#ff6a52', 1);
    ctx.fillStyle = '#ff6a52'; ctx.fillRect(hx, hy, 5, 32);
    text(s, hx + 20, hy + 16, 16, '#f6ecd8', 'left');
  }
  // order-filled banner
  if (state.banner) {
    const a = Math.min(1, state.banner.t), by = BAR_H + 54;
    ctx.globalAlpha = a;
    rrect(mid - 300, by, 600, state.banner.sub ? 66 : 44, 6, 'rgba(20,40,22,0.93)', '#7ef08a', 2);
    text(state.banner.title, mid, by + 22, 24, '#7ef08a', 'center', true);
    if (state.banner.sub) text(state.banner.sub, mid, by + 50, 16, '#f6ecd8', 'center');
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
  ctx.fillStyle = 'rgba(14,11,8,0.7)'; ctx.fillRect(W / 2 - 470, TB_Y - 26, 940, 24);
  text('R rotate · right-click: pick up (full refund) · Q: put tool down · WASD/wheel: move the view · Space: pause · M: mute · H: guide', W / 2, TB_Y - 14, 14, '#e8dcc6', 'center');
  const pulse = ui.guide && !state.broke ? g.tool : null;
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
function toolIcon(type: string, cx: number, cy: number, t: number): void {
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
function drawTooltip(): void {
  if (!mouse.over || overUI(mouse.x, mouse.y) || ui.drag) return;
  const w = toWorld(mouse.x, mouse.y);
  const tr = truckAt(w.x, w.y);
  let lines: string[] | null = null;
  if (tr) {
    const st = ({ idle: 'waiting for a road', toBay: 'driving to the loading bay', atBay: 'loading', toCrusher: 'hauling to the crusher', atCrusher: 'tipping' } as Record<string, string>)[tr.st];
    const tb = tr.tgt != null ? byId(tr.tgt) : null;
    const queued = tb && tb.queue && tb.queue.indexOf(tr.id) > 0;
    const held = tb && tr.st === 'atCrusher' && tr.load > 0 && tb.hopper >= tune.crusher_hopper
      ? (tb.status === 'blocked' ? 'WAITING: this crusher is blocked' : 'WAITING: the hopper is full') : '';
    lines = ['Haul Truck', `${tr.stalled ? 'STALLED: out of cash' : queued ? 'QUEUING behind another truck' : held || tr.note || st}`, `load ${tr.load} / ${tune.truck_capacity} · ${tune.truck_speed} tiles/s`, `running cost ${fmtMoney(upkeepOf('truck') * 60)}/min · right-click to sell`];
  } else {
    const tl = toTile(mouse.x, mouse.y), o = occAt(tl.x, tl.y);
    if (!o) {
      const r = resAt(tl.x, tl.y);
      if (r && !ui.tool) lines = [r === RES_COAL ? 'Coal seam' : 'Iron ore', 'Click to dig by hand', `sells for $${tune[r === RES_COAL ? 'price_coal' : 'price_ore']}`];
    } else if (o.type !== 'rail') {
      const sNames: Record<string, string> = { ok: 'working', blocked: 'BLOCKED: output is full', starved: 'IDLE: missing input', stalled: 'STALLED: out of cash' };
      const up = upkeepOf(o.type) ? `running cost ${fmtMoney(upkeepOf(o.type) * 60)}/min` : '';
      switch (o.type) {
        case 'drill': lines = [`Excavator (${NAMES[o.kind as Kind]})`, sNames[o.status], `${o.n} tiles: ${fmtNum(tune.drill_rate_per_tile * o.n * 60)} ${o.kind === 'coal' ? 'coal' : 'ore'}/min`, up]; break;
        case 'bay': lines = ['Loading Bay', `stock ${o.stock} / ${tune.bay_capacity} raw ore`, o.queue.length > 1 ? `${o.queue.length} trucks here` : o.stock >= tune.bay_capacity ? 'FULL: send more trucks' : 'excavators fill it; trucks empty it', up]; break;
        case 'crusher': lines = ['ROM Crusher', o.status === 'starved' ? 'IDLE: hopper empty, needs trucks' : o.status === 'blocked' ? 'BLOCKED: crushed ore has nowhere to go' : sNames[o.status], o.status === 'blocked' ? 'Belt its output (yellow arrow) to a mill or the dock' : '', `hopper ${o.hopper} / ${tune.crusher_hopper} · crushes ${fmtNum(tune.crusher_rate * 60)}/min`, o.queue.length > 1 ? `${o.queue.length} trucks at the hopper: ${o.queue.length - 1} waiting to tip` : `${o.queue.length} truck${o.queue.length === 1 ? '' : 's'} at the hopper`, up]; break;
        case 'mill': lines = ['Steel Mill', o.status === 'starved' ? `IDLE: needs ${o.need.map((k: Kind) => NAMES[k]).join(' and ')}` : sNames[o.status], `makes ${fmtNum(60 / tune.mill_time)} steel/min from ${fmtNum(tune.mill_iron * 60 / tune.mill_time)} crushed + ${fmtNum(tune.mill_coal * 60 / tune.mill_time)} coal`, `holding ${o.cr} crushed · ${o.co} coal`, up]; break;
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
  lines.forEach((l, i) => text(l, x + 11, y + 16 + i * 20, i ? 14 : 15, i === 0 ? '#f2c21b' : /BLOCKED|IDLE|STALLED|FULL|BACKED|QUEUING|WAITING/.test(l) ? '#ff9a7a' : '#efe4d0', 'left', i === 0));
}

// ---- Scenes ------------------------------------------------------------------------------
const scenes: Record<string, { update(dt: number): void; draw(): void }> = {
  figures: {
    update(dt) { state.t += dt; },
    draw() {
      clear('#2e2219');
      const t = state.t;
      text('Ironridge Mining Co.: every figure', W / 2, 34, 24, '#f2c21b', 'center', true);
      const cells: [string, () => void][] = [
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
      while (actions.length) { const a = actions.shift()!; if (a.t === 'down') { start(); return; } }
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
function start(): void { reset(); scene = 'play'; if (params.get('demo')) demo(); }

// ---- Loop: fixed step, frame time clamped ---------------------------------------------
function step(): void {
  if (pressed('KeyM')) { setMuted(!isMuted()); hit.delete('KeyM'); }
  scenes[scene].update(STEP); hit.clear();
}
let last = 0, acc = 0, ALPHA = 1;
function tick(): void {
  const now = clock.now();
  acc += Math.min(now - last, 0.25); last = now;
  while (acc >= STEP) { step(); acc -= STEP; }
  ALPHA = acc / STEP;
  drawFrame();
}
function drawFrame(): void { scenes[scene].draw(); }
function frame(): void { tick(); requestAnimationFrame(frame); }
function timer(): void { if (document.visibilityState === 'visible' && clock.now() - last > 0.1) tick(); }

install({
  get scene() { return scene; },
  get state() { return state; },
  press(code: string) { hit.add(code); },
  hold(code: string, on: boolean) { if (on) down.add(code); else down.delete(code); },
  get events() { return events; },
  step(n = 1, draw = true, alpha = 1) {
    for (let i = 0; i < n; i++) step();
    if (draw) { ALPHA = alpha; drawFrame(); }
  },
});

// ---- A showcase mine (?demo=1): the same placement rules, built for a look at the whole chain
function demo(): void {
  state.money = 20000;
  const P = (t: string, x: number, y: number, d = 0): Loose => tryPlace(t, x, y, d, true);
  const line = (t: string, pts: number[][]): void => { for (let i = 0; i < pts.length - 1; i++) { const [ax, ay] = pts[i], [bx, by] = pts[i + 1]; const d = bx > ax ? 0 : bx < ax ? 2 : by > ay ? 1 : 3; let x = ax, y = ay; while (true) { const nd = (x === bx && y === by) ? (pts[i + 2] ? (() => { const [cx, cy] = pts[i + 2]; return cx > bx ? 0 : cx < bx ? 2 : cy > by ? 1 : 3; })() : d) : d; const o = occAt(x, y); if (!o) P(t, x, y, nd); else if (o.type === 'belt') o.dir = nd; if (x === bx && y === by) break; x += DX[d]; y += DY[d]; } } };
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
if (manual) drawFrame();
else { requestAnimationFrame(frame); setInterval(timer, 50); }
