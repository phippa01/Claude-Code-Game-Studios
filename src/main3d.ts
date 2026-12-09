// Ironridge Mining Co. in 3D: an open-pit iron ore mine. You mark ground to dig and ground to
// dump waste on, buy shovels and haul trucks, ship ore by train, upgrade the plant, and build a
// steel mill that turns ore and coal into steel. Below the soft top benches the rock is hard:
// a drill rig drills it and you fire the blast. Click a machine, then a marked area, to send it
// there. The mine's rules are in
// src/pit/ (no browser), the 3D drawing in src/view3d/; this file is the controls, the panels
// drawn over the view, the scenes and the loop. Every value is in data/config.json.
// Design: design/game-brief.md.

import { isMuted, setAmbience, setMuted, sfx } from './audio';
import { CONFIG, tune } from './config';
import { STEP, fmtTime, incomePerMinute } from './game/rules';
import { clock, install, manual, params, seedFrom } from './hook';
import { actions, down, hit, mouse, pressed } from './input';
import { advice, costPerLoad, gradeShipped, margin, opCost, opProfit, revenue, verdict } from './pit/books';
import type { Results } from './pit/books';
import { carePerMinute, laidUpNow, setServiceAt } from './pit/care';
import { dayOf, fmtHour, hourShown } from './pit/clock';
import { fmtCash, fmtRatio, fmtTonnes } from './pit/format';
import { pitGuide } from './pit/guide';
import { loadPit, savePit } from './pit/save';
import type { PitGuide, PitMark } from './pit/guide';
import { contractNow, areaCells, areaName, blast, blastCost, buildMill, buyDrill, buyShovel, buyTruck, loadTime, needsDrill, sellDrill, shovelCost, shovelUpkeep, truckCost, truckLoads, truckUpkeep, crusherRate, digKind, gradeAt, gradeFactor, hopperSize, loadRate, loadValue, markDig, markDump, marketFactor, newPit, priceNow, sellShovel, sellTruck, sendTo, setCutoff, yardGrade, showcaseMine, starterMine, stepPit, stripRatio, trainSize, upgrade, upgradeCost, upkeep, whyNotDig, yardSize } from './pit/sim';
import type { Drill, Pit, PitCfg, Shovel, Stage, Truck } from './pit/sim';
import { COAL, DEPTH, NC, NX, NY, ORE, PLANT, blockKind, cell, inGrid, oreBelow, whyNotMine } from './pit/terrain';
import { H, W, canvas, ctx, hazard, poly, rrect, text, textW } from './screen';
import type { Action } from './game/types';
import { CELL, createView } from './view3d/view';

const TITLE = 'Ironridge Mining Co.';
const cfg = tune as unknown as PitCfg; // read live, so the tweak panel changes the running mine
const viewCanvas = document.getElementById('view') as HTMLCanvasElement;
// ?gfx=low draws without the finishing passes (soft corner shadows, glow): for slow machines
const view = createView(viewCanvas, params.get('gfx') !== 'low');
/** The hour of the day at the mine, or the daylight hour when day and night are off. ?hour=17.5 holds it still, for pictures and checks. */
const hourNow = (): number => (params.has('hour') ? Number(params.get('hour')) || 0 : hourShown(pit.t, tune, dayCycle));
const events: unknown[] = []; // window.game.events

/** How wide the site board at the top right is. */
const BOARD_W = 292;
type Tool = 'dig' | 'dump' | 'erase';
type Panel = 'plant' | 'fleet' | 'market';
interface Rect { x: number; y: number; w: number; h: number }
const inRect = (r: Rect | null, x: number, y: number): boolean => !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

let pit: Pit = newPit(cfg, seedFrom(CONFIG.seed));
let scene: 'title' | 'play' | 'pause' | 'report' = 'title';
const ui = {
  tool: null as Tool | null,
  box: null as { x0: number; y0: number; x1: number; y1: number; kind: Tool } | null,
  hover: -1,
  survey: false, surveySeen: false,
  /** The player has opened the Fleet panel since the first breakdown. */
  careSeen: false,
  speed: 1,
  guide: true, guideRect: null as Rect | null, guideBtn: null as Rect | null,
  /** The panel that is open above the toolbar, where it is, its buttons, and the keys that work while it is open. */
  panel: null as Panel | null, panelRect: null as Rect | null, panelBtns: [] as (Rect & { act: () => void })[],
  /** The id of the shovel, truck or drill rig the player has selected, or -1; its card, and the card's button. */
  sel: -1, selRect: null as Rect | null, selBtn: null as Rect | null,
  msg: '', msgT: 0,
  /** The toast's tone: news, or a refusal (red, and it shakes). */
  msgBad: false,
  /** The cash readout, counting toward the real figure; and the cash a step ago, to see jumps. */
  cashShown: 0, cashWas: 0,
  /** Gains and costs floating up from the cash readout: the amount, and seconds left. */
  floats: [] as { v: number; t: number }[],
  /** Seconds the open panel has been open, for its ease-in; and which panel that was. */
  panelAge: 0, panelWas: null as Panel | null,
  /** The toolbar button pressed last, and seconds its press shows for. */
  pressedK: '', pressedT: 0,
  /** A camera drag in progress: which button, where it began, and the camera then. */
  drag: null as { b: number; x: number; y: number; yaw: number; pitch: number; tx: number; tz: number } | null,
  soundT: 0,
  /** Seconds of play since the mine was last saved. */
  saveT: 0,
  /** How hard the view is shaking from a blast, 1 down to 0. */
  shake: 0,
};
const say = (m: string, bad = false): void => { ui.msg = m; ui.msgT = 3; ui.msgBad = bad; };
/** Tells the player why something was refused: a red toast that shakes, and the refusal sound. */
const refuse = (why: string): void => { say(why, true); sfx.nope(); };

// ---- Saving ---------------------------------------------------------------------------------
/** Where the mine is kept in this browser. Pictures and checks (?demo, ?show, ?nosave) neither read nor write it. */
const SAVE_KEY = 'ironridge-mining-co.save';
const savingOn = !params.has('demo') && !params.has('show') && !params.has('nosave');
/** Whether the last save was kept: a viewer that shuts a page off from the browser's storage cannot keep one. */
let saveState: 'none' | 'kept' | 'refused' = 'none';
/** The mine as it was last saved, read once when the game opens, or null. */
let resume: Pit | null = null;
function writeSave(): void {
  if (!savingOn) return;
  try { localStorage.setItem(SAVE_KEY, savePit(pit)); saveState = 'kept'; } catch { saveState = 'refused'; }
}
function readSave(): Pit | null {
  if (!savingOn) return null;
  try { const text = localStorage.getItem(SAVE_KEY); return text ? loadPit(text, cfg) : null; } catch { saveState = 'refused'; return null; }
}
// ---- Settings -------------------------------------------------------------------------------
/** The player's own choices, kept apart from the mine so that a new mine keeps them. */
const SETTINGS_KEY = 'ironridge-mining-co.settings';
/** Whether day turns to night and back. Off, the mine stays in daylight. L, or a click on the clock, switches it. */
let dayCycle = ((): boolean => {
  if (!savingOn) return true; // pictures and checks always start with the usual day
  try { return (JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as { dayCycle?: boolean }).dayCycle !== false; } catch { return true; }
})();
/** Switches day and night off or on, says so, and remembers the choice in this browser. */
function toggleDayCycle(): void {
  dayCycle = !dayCycle;
  say(dayCycle ? 'Day and night: on · L: keep it daylight' : 'Day and night: off, always daylight · L: turn it back on');
  if (!savingOn) return;
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ dayCycle })); } catch { /* a viewer with no storage: the choice lasts until the page closes */ }
}
/** What to tell the player about saving, in a line. */
const saveNote = (): string => (!savingOn ? '' : saveState === 'refused' ? 'This viewer cannot save: the mine lasts until the page is closed' : 'Your mine is saved in this browser as you play');


// ---- Layout ---------------------------------------------------------------------------------
const BAR_H = 56, TB_H = 86, TB_Y = H - TB_H;
/** The clock at the top right: a click left of W and above this line switches day and night. */
const CLOCK_X = W - 190, CLOCK_Y = 26;
const BUTTONS: { k: string; name: string; sub: () => string; note: () => string }[] = [
  { k: 'dig', name: 'Mark Dig', sub: () => 'drag a box', note: () => 'shovels dig it' },
  { k: 'dump', name: 'Waste Dump', sub: () => 'drag a box', note: () => 'trucks tip here' },
  { k: 'erase', name: 'Clear Marks', sub: () => 'drag a box', note: () => '' },
  { k: 'shovel', name: 'Buy Shovel', sub: () => fmtCash(cfg.cost_shovel), note: () => `-${fmtCash(cfg.upkeep_shovel * 60)}/min` },
  { k: 'truck', name: 'Buy Truck', sub: () => fmtCash(cfg.cost_haul_truck), note: () => `-${fmtCash(cfg.upkeep_haul_truck * 60)}/min` },
  { k: 'fleet', name: 'Fleet', sub: () => `${pit.shovels.length} shovel${pit.shovels.length === 1 ? '' : 's'}`, note: () => `${pit.trucks.length} truck${pit.trucks.length === 1 ? '' : 's'}` },
  { k: 'market', name: 'Market', sub: () => `ore ${fmtCash(priceNow(pit, cfg, 'ore'))}/t ${trend('ore')}`, note: () => (pit.hold ? 'SALES HELD' : `yard ${yardGrade(pit, cfg).toFixed(1)}% Fe`) },
  { k: 'plant', name: 'Plant', sub: () => 'upgrades', note: () => (pit.mill ? 'steel mill built' : 'mill not built') },
  { k: 'blast', name: 'Blast', sub: () => (pit.holeN ? `${pit.holeN} drilled` : 'none drilled'), note: () => (pit.holeN ? `fire: -${fmtCash(blastCost(pit, cfg))}` : pit.autoBlast ? 'on automatic' : pit.drills.length ? 'rig at work' : 'needs a rig') },
];
const BTN_W = 136, BTN_GAP = 4;
function buttonRects(): (Rect & { k: string; n: number })[] {
  const x0 = (W - (BUTTONS.length * BTN_W + (BUTTONS.length - 1) * BTN_GAP)) / 2;
  return BUTTONS.map((b, n) => ({ k: b.k, n, x: x0 + n * (BTN_W + BTN_GAP), y: TB_Y + 12, w: BTN_W, h: TB_H - 20 }));
}
const overUI = (x: number, y: number): boolean => y < BAR_H || y > TB_Y - 4 || inRect(ui.guideRect, x, y) || (ui.panel !== null && inRect(ui.panelRect, x, y)) || (ui.sel >= 0 && inRect(ui.selRect, x, y));

// ---- What the player does -------------------------------------------------------------------
function press(k: string): void {
  ui.pressedK = k; ui.pressedT = PRESS_SHOW;
  let why = '';
  if (k === 'dig' || k === 'dump' || k === 'erase') { ui.tool = ui.tool === k ? null : k; ui.box = null; return; }
  if (k === 'plant' || k === 'fleet' || k === 'market') { ui.panel = ui.panel === k ? null : k; return; }
  if (k === 'shovel') why = buyShovel(pit, cfg);
  else if (k === 'truck') why = buyTruck(pit, cfg);
  else if (k === 'blast') { why = blast(pit, cfg); if (why) refuse(why); return; } // the blast is heard when the mine reports it
  if (why) refuse(why); else sfx.place();
}
function applyBox(): void {
  const b = ui.box; ui.box = null;
  if (!b) return;
  let done = 0, why = '';
  for (let y = Math.min(b.y0, b.y1); y <= Math.max(b.y0, b.y1); y++) for (let x = Math.min(b.x0, b.x1); x <= Math.max(b.x0, b.x1); x++) {
    if (!inGrid(x, y)) continue;
    const i = cell(x, y);
    const r = b.kind === 'dig' ? markDig(pit, i, true) : b.kind === 'dump' ? markDump(pit, i, true) : markDig(pit, i, false) + markDump(pit, i, false);
    if (r) why = r; else done++;
  }
  if (!done && why) refuse(why); else if (done) sfx.belt();
}
const pickAt = (x: number, y: number): number => view.pick(x / W * 2 - 1, 1 - y / H * 2);

// ---- Selecting a machine and sending it to a mining area ------------------------------------
/** The machine the player has selected, with its place in the fleet, or null (it may have been sold). */
function selected(): { kind: 'shovel'; m: Shovel; n: number } | { kind: 'truck'; m: Truck; n: number } | { kind: 'drill'; m: Drill; n: number } | null {
  const s = pit.shovels.findIndex(o => o.id === ui.sel), t = pit.trucks.findIndex(o => o.id === ui.sel), d = pit.drills.findIndex(o => o.id === ui.sel);
  if (s >= 0) return { kind: 'shovel', m: pit.shovels[s], n: s + 1 };
  if (t >= 0) return { kind: 'truck', m: pit.trucks[t], n: t + 1 };
  if (d >= 0) return { kind: 'drill', m: pit.drills[d], n: d + 1 };
  ui.sel = -1;
  return null;
}
/** What a machine is called: its kind and, for a truck or a shovel, its class. */
const kindName = (m: Shovel | Truck | Drill): string => ('queue' in m ? (m.big ? 'Large Shovel' : 'Shovel') : 'fuel' in m ? (m.big ? `${fmtTonnes(truckLoads(cfg, true), cfg.truck_payload_t)} Truck` : 'Haul Truck') : 'Drill Rig');
/** The machine drawn nearest a point of the screen and within a click's reach of it, or -1. */
function machineAt(x: number, y: number): number {
  let best = -1, reach = Math.max(30, 2600 / view.cam.dist); // a machine is bigger on screen from close up
  for (const m of [...pit.shovels, ...pit.trucks, ...pit.drills]) {
    const w = view.where(m.id);
    if (!w) continue;
    const s = view.project(w.x, w.y + 1, w.z), d = Math.hypot(s.x * W - x, s.y * H - y);
    if (s.front && d < reach) { reach = d; best = m.id; }
  }
  return best;
}
/** A share as a whole percentage. */
const pc = (v: number): string => `${Math.round(v * 100)}%`;
/** Why a machine is out of action and for how long, in words; '' when it is fit to work. */
const downWords = (m: Shovel | Truck | Drill): string => m.down <= 0 ? '' : `${{ repair: 'BROKEN DOWN: under repair', service: 'IN FOR SERVICE', fuel: 'OUT OF FUEL: waiting for the fuel truck', '': '' }[m.why]} (${Math.ceil(m.down)} s)`;
/** A machine's name: its kind and its place in the fleet. */
function machineName(m: Shovel | Truck | Drill): string {
  const s = pit.shovels.indexOf(m as Shovel), t = pit.trucks.indexOf(m as Truck);
  return `${kindName(m)} ${s >= 0 ? s + 1 : t >= 0 ? t + 1 : pit.drills.indexOf(m as Drill) + 1}`;
}
/** What a shovel is doing, in words. */
const shovelState = (sh: Shovel): string => downWords(sh) || ({ loading: 'LOADING a truck', waiting: 'WAITING for a truck', moving: 'moving to its next block', idle: sh.note || 'no work' })[sh.st];
/** What a drill rig is doing, in words. */
const drillState = (dr: Drill): string => downWords(dr) || ({ drilling: 'DRILLING a block', moving: 'moving to its next block', idle: dr.note || 'no work' })[dr.st];
/** What a truck is doing, in words. */
function truckState(tr: Truck): string {
  if (tr.down > 0) return downWords(tr);
  const due = tr.wear >= pit.serviceAt;
  const q = tr.st === 'atShovel' ? pit.shovels.find(o => o.id === tr.tgt)?.queue.indexOf(tr.id) ?? 0 : tr.st === 'atCrusher' ? pit.tipQueue.indexOf(tr.id) : tr.st === 'atMill' ? pit.coalQueue.indexOf(tr.id) : 0;
  const states: Record<Truck['st'], string> = {
    idle: tr.note || 'looking for work', toShovel: 'driving to a shovel', atShovel: q > 0 ? 'QUEUING at the shovel' : 'being loaded',
    toCrusher: 'hauling ore to the crusher', atCrusher: q > 0 || pit.hopper >= hopperSize(pit, cfg) ? 'QUEUING at the crusher' : 'tipping ore',
    toMill: 'hauling coal to the steel mill', atMill: q > 0 || pit.coal >= cfg.coal_bunker ? 'QUEUING at the coal bunker' : 'tipping coal',
    toDump: 'hauling waste to the dump', atDump: 'tipping waste',
    toShop: due ? 'going in for a service' : 'going in for fuel',
    atShop: pit.shopQueue.indexOf(tr.id) >= cfg.workshop_bays ? 'QUEUING for a workshop bay' : due ? 'in the workshop: service and fuel' : 'filling up at the workshop',
  };
  return states[tr.st];
}
/** Where a machine has been sent, in words: the area's name, or that it picks its own work. */
function sentWords(m: Shovel | Truck | Drill): string {
  if (m.home < 0 || !pit.plan[m.home]) return 'automatic';
  return `sent to the ${areaName(pit, areaCells(pit, m.home))}`;
}
/** Selects the next machine after the selected one: shovels first, then trucks, then drill rigs. */
function selectNext(): void {
  const all = [...pit.shovels, ...pit.trucks, ...pit.drills];
  if (!all.length) { say('No machines yet: buy a shovel [4] and trucks [5]'); return; }
  ui.sel = all[(all.findIndex(o => o.id === ui.sel) + 1) % all.length].id;
  sfx.belt();
}
/** Sends the selected machine to the area a cell is in, or back to automatic with -1. */
function sendSelected(i: number): void {
  const why = sendTo(pit, ui.sel, i);
  if (why) refuse(why); else sfx.place();
}
/** The card for the selected machine: what it is doing, where it is sent, and how to send it. */
function drawSelection(): void {
  const sel = selected();
  if (!sel) { ui.selRect = null; ui.selBtn = null; return; }
  const m = sel.m, sent = m.home >= 0 && !!pit.plan[m.home], area = sent ? areaCells(pit, m.home) : [];
  // sent somewhere with nothing to do there just now, it works elsewhere until there is
  const at = sel.kind === 'truck' ? (sel.m.st === 'toShovel' || sel.m.st === 'atShovel' ? pit.shovels.find(o => o.id === sel.m.tgt)?.tgt ?? -1 : -1) : sel.m.tgt;
  const away = sent && at >= 0 && !area.includes(at);
  const head = `${kindName(sel.m).toUpperCase()} ${sel.n} · ${sel.kind === 'shovel' ? shovelState(sel.m) : sel.kind === 'truck' ? truckState(sel.m) : drillState(sel.m)}`;
  const elsewhere = { shovel: ' (nothing to dig there now: working elsewhere)', truck: ' (no shovel there now: working elsewhere)', drill: ' (nothing to drill there now: working elsewhere)' };
  const where = sent ? `Sent to the ${areaName(pit, area)}${away ? elsewhere[sel.kind] : ''}` : 'Automatic: it goes where the work is';
  const cond = `Wear ${pc(m.wear)}${sel.kind === 'truck' ? ` · fuel ${pc(sel.m.fuel)}` : ''} · serviced at ${pc(pit.serviceAt)} wear (FLEET [6])`;
  const how = `Click ground marked to dig to send it there · Tab: next machine · V: view it · Esc: done`;
  const btn = 'AUTOMATIC [X]', bw = sent ? textW(btn, 12, true) + 20 : 0;
  const w = 28 + Math.max(textW(head, 14, true), textW(where, 14) + (bw ? bw + 14 : 0), textW(cond, 13), textW(how, 12)), h = 94;
  const x = 12, y = (ui.panel && ui.panelRect ? ui.panelRect.y : TB_Y - 30) - h - 8;
  rrect(x, y, w, h, 6, 'rgba(14,26,16,0.94)', '#7ef08a', 1.5);
  ctx.fillStyle = '#7ef08a'; ctx.fillRect(x, y, 5, h);
  text(head, x + 16, y + 17, 14, '#7ef08a', 'left', true);
  text(where, x + 16, y + 38, 14, away ? '#ffb38f' : '#f6ecd8', 'left');
  text(cond, x + 16, y + 58, 13, m.down > 0 || m.wear >= 0.8 || (sel.kind === 'truck' && sel.m.fuel <= cfg.fuel_reserve) ? '#ffb38f' : '#cfe3d1', 'left');
  text(how, x + 16, y + 78, 12, '#a9c4ac', 'left');
  ui.selRect = { x, y, w, h }; ui.selBtn = null;
  if (sent) {
    const b = { x: x + w - bw - 10, y: y + 26, w: bw, h: 24 };
    rrect(b.x, b.y, b.w, b.h, 4, '#2b241d', '#7ef08a', 1);
    text(btn, b.x + b.w / 2, b.y + 12, 12, '#f6ecd8', 'center', true);
    ui.selBtn = b;
  }
}

// ---- The plant panel: upgrades and the steel mill -------------------------------------------
type PlantKey = Stage | 'mill';
const PLANT_ROWS: { k: PlantKey; key: string; name: string }[] = [
  { k: 'crusher', key: 'C', name: 'ROM Crusher' }, { k: 'yard', key: 'Y', name: 'Stockyard' }, { k: 'loadout', key: 'L', name: 'Train Load-out' }, { k: 'mill', key: 'B', name: 'Steel Mill' },
];
/** Pays for a stage's next level, or builds the steel mill. */
function plantBuy(k: PlantKey): void {
  const why = k === 'mill' ? buildMill(pit, cfg) : upgrade(pit, cfg, k);
  if (why) refuse(why); else { sfx.place(); sfx.order(); }
}
/** What a row of the plant panel says: what the stage does now, what the next level makes it, and what holds it back. */
function plantRow(k: PlantKey): { level: string; now: string; next: string; warn: string; cost: number } {
  const t = (loads: number): string => fmtTonnes(loads, cfg.truck_payload_t);
  if (k === 'mill') {
    const recipe = `${cfg.steel_ore_loads} ore + ${cfg.steel_coal_loads} coal make 1 steel, sold at ${fmtCash(cfg.price_steel_t)}/t (ore ${fmtCash(cfg.price_ore_t)}/t)`;
    if (!pit.mill) return { level: 'not built', now: recipe, next: `running cost ${fmtCash(cfg.upkeep_steel_mill * 60)}/min once built`, warn: '', cost: cfg.cost_steel_mill };
    const warn = pit.millOn ? '' : pit.steel >= cfg.steel_yard_capacity ? 'steel bay full: waiting for a train' : pit.coal < cfg.steel_coal_loads ? 'WAITING for coal: mark the coal seam to dig' : pit.millOre < cfg.steel_ore_loads ? 'WAITING for ore from the stockyard' : '';
    return { level: pit.millOn ? 'running' : 'stopped', now: `coal ${pit.coal}/${cfg.coal_bunker} loads · ore ${pit.millOre}/${cfg.steel_ore_bin} · steel ready ${t(pit.steel)}`, next: recipe, warn, cost: Infinity };
  }
  const lvl = pit.lvl[k], top = lvl >= cfg.upgrade_max_level, was = { ...pit.lvl }, level = `level ${lvl} of ${cfg.upgrade_max_level}`, cost = upgradeCost(pit, cfg, k);
  const read = (): string => k === 'crusher' ? `crushes ${t(crusherRate(pit, cfg) * 60)}/min · hopper ${hopperSize(pit, cfg)} loads` : k === 'yard' ? `holds ${t(yardSize(pit, cfg))}` : `a train takes ${t(trainSize(pit, cfg))}, loaded in ${Math.round(trainSize(pit, cfg) / loadRate(pit, cfg))} s`;
  const now = read();
  pit.lvl[k] = lvl + 1; const next = top ? 'at its biggest' : `next: ${read()}`; pit.lvl = was; // read the next level's numbers off the same rules
  const warn = k === 'crusher' ? (pit.tipQueue.length > 1 ? `HOLDING THE MINE BACK: ${pit.tipQueue.length} trucks queuing to tip` : '')
    : k === 'yard' ? (pit.stock + pit.belt.length >= yardSize(pit, cfg) ? 'FULL: the crusher has stopped' : '')
    : (pit.train.st === 'away' && pit.stock >= trainSize(pit, cfg) ? 'more ore waiting than a train can take' : '');
  return { level, now, next, warn, cost };
}
function drawPlantPanel(): void {
  const w = 720, rowH = 54, h = 44 + PLANT_ROWS.length * rowH + 8, x = (W - w) / 2, y = TB_Y - 34 - h;
  rrect(x, y, w, h, 6, 'rgba(18,14,10,0.95)', '#f2c21b', 1.5);
  hazard(x + 1, y + 1, w - 2, 4);
  text('PLANT', x + 16, y + 24, 16, '#f2c21b', 'left', true);
  text('bigger stages move more ore · press the letter or click · close [8]', x + w - 14, y + 24, 12, '#a99c86', 'right');
  ui.panelRect = { x, y, w, h }; ui.panelBtns = [];
  PLANT_ROWS.forEach((row, n) => {
    const r = plantRow(row.k), ry = y + 40 + n * rowH, can = r.cost !== Infinity, afford = pit.money >= r.cost;
    ctx.fillStyle = '#3a3026'; ctx.fillRect(x + 12, ry, w - 24, 1);
    rrect(x + 14, ry + 13, 26, 26, 4, '#2b241d', '#f2c21b', 1); text(row.key, x + 27, ry + 27, 15, '#f2c21b', 'center', true);
    text(row.name, x + 52, ry + 18, 15, '#f6ecd8', 'left', true);
    text(r.level, x + 52, ry + 38, 12, row.k === 'mill' && pit.mill ? (pit.millOn ? '#7ef08a' : '#ff9a7a') : '#b9a98f', 'left');
    text(r.now, x + 190, ry + 18, 13, '#efe4d0', 'left');
    text(r.warn || r.next, x + 190, ry + 38, 12, r.warn ? '#ff9a7a' : '#9fd0a8', 'left', !!r.warn);
    const b = { k: row.k, x: x + w - 142, y: ry + 9, w: 128, h: 36 };
    if (can) {
      rrect(b.x, b.y, b.w, b.h, 5, afford ? '#2f4a2a' : '#2b241d', afford ? '#7ef08a' : '#5a4d3e', 1.5);
      text(row.k === 'mill' ? 'BUILD' : 'UPGRADE', b.x + b.w / 2, b.y + 12, 12, afford ? '#f6ecd8' : '#8f8470', 'center', true);
      text(fmtCash(r.cost), b.x + b.w / 2, b.y + 26, 13, afford ? '#7ef08a' : '#ff9a7a', 'center', true);
      ui.panelBtns.push({ ...b, act: () => plantBuy(row.k) });
    } else text(row.k === 'mill' ? 'BUILT' : 'TOP LEVEL', b.x + b.w / 2, b.y + 18, 12, '#8fae8f', 'center', true);
  });
}
// ---- The fleet panel and the market panel ---------------------------------------------------
/** Which way a price has moved over the last ten seconds: an arrow. */
function trend(kind: 'ore' | 'steel'): string {
  const now = marketFactor(pit.seed, pit.t, cfg, kind), was = marketFactor(pit.seed, pit.t - 10, cfg, kind);
  return now > was + 0.002 ? '▲' : now < was - 0.002 ? '▼' : '▬';
}
/** A panel's frame above the toolbar; a tall one is moved left, clear of the site board. Returns where its first row starts and how wide it is. */
function panelFrame(title: string, hint: string, rows: number, rowH = 54, clear = false): { x: number; y: number; w: number } {
  const w = 720, h = 44 + rows * rowH + 8, x = clear ? W - BOARD_W - 20 - w : (W - w) / 2, y = TB_Y - 34 - h;
  rrect(x, y, w, h, 6, 'rgba(18,14,10,0.95)', '#f2c21b', 1.5);
  hazard(x + 1, y + 1, w - 2, 4);
  text(title, x + 16, y + 24, 16, '#f2c21b', 'left', true);
  text(hint, x + w - 14, y + 24, 12, '#a99c86', 'right');
  ui.panelRect = { x, y, w, h }; ui.panelBtns = [];
  return { x, y: y + 40, w };
}
/** A row of a panel: a rule above it, its name, and two lines of what it says. */
function panelRow(x: number, y: number, w: number, name: string, line1: string, line2: string, warn = false): void {
  ctx.fillStyle = '#3a3026'; ctx.fillRect(x + 12, y, w - 24, 1);
  text(name, x + 16, y + 18, 15, '#f6ecd8', 'left', true);
  text(line1, x + 150, y + 18, 13, '#efe4d0', 'left');
  text(line2, x + 150, y + 38, 12, warn ? '#ff9a7a' : '#9fd0a8', 'left', warn);
}
/** A button in a panel: a label, a line under it, and what a click does. Its key, if it has one, is in PANEL_KEYS. */
function panelBtn(x: number, y: number, w: number, label: string, sub: string, on: boolean, act: () => void): void {
  rrect(x, y, w, 36, 5, on ? '#2f4a2a' : '#2b241d', on ? '#7ef08a' : '#5a4d3e', 1.5);
  text(label, x + w / 2, y + (sub ? 12 : 18), 12, on ? '#f6ecd8' : '#8f8470', 'center', true);
  if (sub) text(sub, x + w / 2, y + 26, 13, on ? '#7ef08a' : '#ff9a7a', 'center', true);
  ui.panelBtns.push({ x, y, w, h: 36, act });
}
/** Does something the rules may refuse, and says why not when they do. */
function attempt(why: string, sold = false): void {
  if (why) refuse(why); else if (sold) sfx.refund(); else sfx.place();
}
const toggleHold = (): void => { pit.hold = !pit.hold; sfx.place(); };
const cutoffBy = (d: number): void => { setCutoff(pit, cfg, pit.cutoff + d); sfx.belt(); };
const toggleAutoBlast = (): void => { pit.autoBlast = !pit.autoBlast; sfx.place(); };
/** Moves the wear machines are serviced at by a number of steps. */
const serviceBy = (d: number): void => { setServiceAt(pit, cfg, pit.serviceAt + d * cfg.service_at_step); sfx.belt(); };
/** The height of a row of the fleet panel, which has more rows than the others. */
const FLEET_ROW = 52;
function drawFleetPanel(): void {
  const { x, y, w } = panelFrame('FLEET', 'what you own · buy and sell · close [6]', 7, FLEET_ROW, true), perMin = (n: number): string => `${fmtCash(n * 60)}/min`, t = (loads: number): string => fmtTonnes(loads, cfg.truck_payload_t);
  const queues = (o: Truck): boolean => (o.st === 'atShovel' && (pit.shovels.find(sh => sh.id === o.tgt)?.queue.indexOf(o.id) ?? 0) > 0) || (o.st === 'atCrusher' && pit.tipQueue[0] !== o.id);
  /** The BUY and SELL buttons of a row. */
  const buySell = (ry: number, cost: number, have: number, buy: () => string, sell: () => string): void => {
    panelBtn(x + w - 258, ry + 9, 118, 'BUY', fmtCash(cost), pit.money >= cost, () => attempt(buy()));
    panelBtn(x + w - 132, ry + 9, 118, 'SELL', `+${fmtCash(cost * cfg.sell_back)}`, have > 0, () => attempt(sell(), true));
  };
  let ry = y;
  for (const big of [false, true]) { // the two classes of shovel: a large one digs faster and needs the trucks to match
    const mine = pit.shovels.filter(o => o.big === big), waiting = mine.filter(o => o.st === 'waiting' && o.down <= 0).length;
    panelRow(x, ry, w, big ? 'Large shovels' : 'Shovels', `${mine.length} owned · loads ${t(1)} in ${loadTime(cfg, big)} s · ${perMin(shovelUpkeep(cfg, big))} each`,
      waiting ? `${waiting} WAITING for a truck: buy trucks` : big ? `digs ${cfg.big_shovel_rate} times as fast: needs more or larger trucks` : 'a shovel loads one truck at a time', waiting > 0);
    buySell(ry, shovelCost(cfg, big), mine.length, () => buyShovel(pit, cfg, big), () => sellShovel(pit, cfg, big));
    ry += FLEET_ROW;
  }
  for (const big of [false, true]) { // the two classes of truck: a large one carries more a trip
    const mine = pit.trucks.filter(o => o.big === big), queuing = mine.filter(queues).length;
    panelRow(x, ry, w, `Trucks ${t(truckLoads(cfg, big))}`, `${mine.length} owned · carries ${t(truckLoads(cfg, big))} a trip · ${perMin(truckUpkeep(cfg, big))} each`,
      queuing ? `${queuing} QUEUING: too many trucks, or too few shovels` : big ? 'best on long hauls, loaded by a large shovel' : 'trucks queuing cost money and move nothing', queuing > 0);
    buySell(ry, truckCost(cfg, big), mine.length, () => buyTruck(pit, cfg, big), () => sellTruck(pit, cfg, big));
    ry += FLEET_ROW;
  }
  // hard rock a shovel could dig at once if it were broken, with no rig to drill it
  let held = false;
  for (let i = 0; i < NC && !held; i++) if (pit.plan[i] && needsDrill(pit, i) && !whyNotMine(pit, i)) held = true;
  const rigs = pit.drills.length, drilling = pit.drills.filter(o => o.st === 'drilling').length;
  panelRow(x, ry, w, 'Drill rigs', `${rigs} owned · running cost ${perMin(cfg.upkeep_drill_rig)} each`,
    !rigs ? (held ? 'HARD ROCK is holding the shovels up: buy a rig' : `bench ${cfg.free_dig_benches + 1} down is hard rock: a rig drills it for the blast`) : pit.holeN ? `${pit.holeN} block${pit.holeN === 1 ? '' : 's'} drilled and waiting for the blast` : drilling ? `${drilling} drilling · a block takes ${cfg.drill_time} s` : pit.drills[0].note || 'moving to the next block', !rigs && held);
  buySell(ry, cfg.cost_drill_rig, rigs, () => buyDrill(pit, cfg), () => sellDrill(pit, cfg));
  ry += FLEET_ROW;
  panelRow(x, ry, w, 'Blasting', pit.autoBlast ? `AUTOMATIC: fires at ${cfg.blast_auto_blocks} blocks drilled, or when a shovel runs out` : 'BY HAND: you fire each blast with BLAST [9]',
    `a blast costs ${fmtCash(cfg.blast_cost_fixed)} + ${fmtCash(cfg.blast_cost_block)} a block and stops the pit for ${cfg.blast_clear_time} s`);
  panelBtn(x + w - 150, ry + 9, 136, pit.autoBlast ? 'FIRE BY HAND [B]' : 'GO AUTOMATIC [B]', '', true, toggleAutoBlast);
  ry += FLEET_ROW;
  const broke = laidUpNow(pit).filter(o => o.why === 'repair').length, many = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (pit.breakdowns > 0) ui.careSeen = true;
  panelRow(x, ry, w, 'Maintenance', `machines are serviced at ${pc(pit.serviceAt)} wear · ${many(pit.services, 'service')} · ${many(pit.breakdowns, 'breakdown')}`,
    broke ? `${broke} BROKEN DOWN: a repair costs far more than a service` : `spent: services ${fmtCash(pit.spent.service)} · repairs ${fmtCash(pit.spent.repair)} · fuel ${fmtCash(pit.spent.fuel)}`, broke > 0);
  panelBtn(x + w - 150, ry + 9, 64, '− [-]', '', pit.serviceAt > cfg.service_at_min, () => serviceBy(-1));
  panelBtn(x + w - 78, ry + 9, 64, '[=] +', '', pit.serviceAt < cfg.service_at_max, () => serviceBy(1));
}
/** A small chart of where a price has been over the last few minutes; the dashed line is the usual price. */
function sparkline(kind: 'ore' | 'steel', x: number, y: number, w: number, h: number): void {
  const SPAN = 240, N = 48, lo = 1 - cfg.market_swing - 0.03, hi = 1 + cfg.market_swing + 0.03, at = (f: number): number => y + h - (f - lo) / (hi - lo) * h;
  rrect(x, y, w, h, 3, '#16110d', '#3a3026', 1);
  ctx.strokeStyle = '#5a4d3e'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x + 2, at(1)); ctx.lineTo(x + w - 2, at(1)); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = kind === 'ore' ? '#c9b6ff' : '#b9c0c6'; ctx.lineWidth = 2; ctx.beginPath();
  for (let k = 0; k <= N; k++) { const f = marketFactor(pit.seed, pit.t - SPAN + SPAN * k / N, cfg, kind), px = x + 3 + (w - 6) * k / N; if (k) ctx.lineTo(px, at(f)); else ctx.moveTo(px, at(f)); }
  ctx.stroke();
}
function drawMarketPanel(): void {
  const { x, y, w } = panelFrame('MARKET', 'prices move: sell high, blend to the benchmark · close [7]', 4), t = (loads: number): string => fmtTonnes(loads, cfg.truck_payload_t);
  const ore = priceNow(pit, cfg, 'ore'), steel = priceNow(pit, cfg, 'steel'), fe = yardGrade(pit, cfg), f = gradeFactor(cfg, fe), pct = (v: number): string => `${v >= 1 ? '+' : ''}${Math.round((v - 1) * 100)}%`;
  panelRow(x, y, w, 'Iron ore', `${fmtCash(ore)}/t ${trend('ore')} at ${cfg.grade_benchmark}% Fe (usual ${fmtCash(cfg.price_ore_t)}/t, now ${pct(ore / cfg.price_ore_t)})`,
    pit.stock > 0 ? `your stockyard is ${fe.toFixed(1)}% Fe: you are paid ${fmtCash(ore * f)}/t (${pct(f)} for grade)` : `each % under ${cfg.grade_benchmark} takes off ${Math.round(cfg.grade_penalty * 100)}% · each % over adds ${Math.round(cfg.grade_premium * 100)}%`, pit.stock > 0 && f < 0.9);
  sparkline('ore', x + w - 150, y + 9, 136, 36);
  panelRow(x, y + 54, w, 'Steel', `${fmtCash(steel)}/t ${trend('steel')} (usual ${fmtCash(cfg.price_steel_t)}/t, now ${pct(steel / cfg.price_steel_t)})`, pit.mill ? `steel ready for the train: ${t(pit.steel)}` : 'build the steel mill in PLANT [8] to sell steel');
  sparkline('steel', x + w - 150, y + 63, 136, 36);
  const full = pit.stock + pit.belt.length >= yardSize(pit, cfg);
  panelRow(x, y + 108, w, 'Ore sales', pit.hold ? `HELD: ${t(pit.stock)} waiting in the stockyard (room for ${t(yardSize(pit, cfg))})` : 'SELLING: each train loads the ore in the stockyard',
    pit.hold ? (full ? 'STOCKYARD FULL: the crusher has stopped. Sell, or upgrade the yard' : 'held ore earns nothing until you sell: watch the yard fill') : 'hold when the price is low, sell when it is high', pit.hold && full);
  panelBtn(x + w - 150, y + 117, 136, pit.hold ? 'SELL AGAIN [T]' : 'HOLD SALES [T]', '', true, toggleHold);
  panelRow(x, y + 162, w, 'Cut-off grade', `${pit.cutoff}% Fe: ore poorer than this goes to the dump as waste`, `ore in the ground runs ${cfg.grade_min}% to ${cfg.grade_max}% Fe · deeper is richer · [ and ] change it`);
  panelBtn(x + w - 150, y + 171, 64, '− [', '', pit.cutoff > cfg.grade_min, () => cutoffBy(-1));
  panelBtn(x + w - 78, y + 171, 64, '] +', '', pit.cutoff < cfg.grade_max, () => cutoffBy(1));
}
/** The keys that work while each panel is open. They are set here, not as the panel is drawn, so a key works the moment the panel opens. */
const PANEL_KEYS: Record<Panel, Record<string, () => void>> = {
  plant: Object.fromEntries(PLANT_ROWS.map(r => ['Key' + r.key, (): void => plantBuy(r.k)])),
  fleet: { KeyB: toggleAutoBlast, Minus: () => serviceBy(-1), Equal: () => serviceBy(1) },
  market: { KeyT: toggleHold, BracketLeft: () => cutoffBy(-1), BracketRight: () => cutoffBy(1) },
};

/** The part of the plant a cell belongs to, if any. */
function plantAt(i: number): 'crusher' | 'yard' | 'rail' | 'mill' | 'workshop' | null {
  const x = i % NX, y = (i / NX) | 0, inside = (r: { x: number; y: number; w: number; h: number }, grow = 0): boolean => x >= r.x - grow && x < r.x + r.w + grow && y >= r.y - grow && y < r.y + r.h + grow;
  if (inside(PLANT.crusher) || (x === PLANT.tip.x && y === PLANT.tip.y)) return 'crusher';
  if (inside(PLANT.stockpile)) return 'yard';
  if (inside(PLANT.mill) || (x === PLANT.coalTip.x && y === PLANT.coalTip.y)) return 'mill';
  if (inside(PLANT.workshop)) return 'workshop';
  if (x >= PLANT.railX - 1 && x <= PLANT.railX && Math.abs(y - PLANT.lineY) <= 3) return 'rail';
  return x === PLANT.railX ? 'rail' : null;
}

function handleAction(a: Action): void {
  const cam = view.cam;
  if (a.t === 'wheel') { cam.dist = Math.max(cfg_cam.min(), Math.min(cfg_cam.max(), cam.dist * (a.d! > 0 ? 1.12 : 1 / 1.12))); return; }
  if (a.t === 'move') {
    const d = ui.drag;
    if (d && d.b === 2) { cam.yaw = d.yaw - (a.x - d.x) * 0.006; cam.pitch = Math.max(0.3, Math.min(1.45, d.pitch + (a.y - d.y) * 0.005)); }
    else if (d) { // drag the ground with the mouse
      const k = cam.dist / 620, dx = (a.x - d.x) * k, dy = (a.y - d.y) * k / Math.max(0.35, Math.sin(cam.pitch));
      cam.tx = d.tx - Math.cos(cam.yaw) * dx - Math.sin(cam.yaw) * dy; cam.tz = d.tz + Math.sin(cam.yaw) * dx - Math.cos(cam.yaw) * dy;
      clampCam();
    }
    if (ui.box) { const i = pickAt(a.x, a.y); if (i >= 0) { ui.box.x1 = i % NX; ui.box.y1 = (i / NX) | 0; } }
    return;
  }
  if (a.t === 'up') {
    if (a.b === 0 && ui.box) applyBox();
    // a click on the plant, not a drag, opens its panel
    else if (a.b === 0 && ui.drag && Math.hypot(a.x - ui.drag.x, a.y - ui.drag.y) < 5 && !overUI(a.x, a.y)) {
      // a click, not a drag: on a machine it selects it; with one selected, on marked ground it sends it there
      const id = machineAt(a.x, a.y), i = pickAt(a.x, a.y), at = i >= 0 ? plantAt(i) : null;
      if (id >= 0) { ui.sel = id; sfx.belt(); }
      else if (ui.sel >= 0 && selected() && i >= 0 && pit.plan[i]) sendSelected(i);
      else if (at) ui.panel = at === 'workshop' ? 'fleet' : at === 'yard' ? 'market' : 'plant';
      else if (ui.sel >= 0 && i >= 0) say('That ground is not marked to dig. Esc lets the machine go');
    }
    ui.drag = null; return;
  }
  // down
  const grab = (): void => { ui.drag = { b: a.b!, x: a.x, y: a.y, yaw: cam.yaw, pitch: cam.pitch, tx: cam.tx, tz: cam.tz }; };
  if (a.b === 2) { if (ui.box) ui.box = null; else grab(); return; }
  if (a.b === 1) { grab(); return; }
  if (a.y > TB_Y) { for (const r of buttonRects()) if (inRect(r, a.x, a.y)) press(r.k); return; }
  if (a.y < BAR_H) { if (a.x > CLOCK_X && a.y < CLOCK_Y) toggleDayCycle(); return; } // the clock at the top right
  if (inRect(ui.guideBtn, a.x, a.y)) { ui.guide = !ui.guide; return; }
  if (inRect(ui.guideRect, a.x, a.y)) return;
  if (ui.sel >= 0 && inRect(ui.selRect, a.x, a.y)) { if (inRect(ui.selBtn, a.x, a.y)) sendSelected(-1); return; }
  if (ui.panel && inRect(ui.panelRect, a.x, a.y)) { for (const b of ui.panelBtns) if (inRect(b, a.x, a.y)) { b.act(); break; } return; }
  if (!ui.tool) { grab(); return; }
  const i = pickAt(a.x, a.y);
  if (i >= 0) ui.box = { x0: i % NX, y0: (i / NX) | 0, x1: i % NX, y1: (i / NX) | 0, kind: ui.tool };
}
const cfg_cam = { min: (): number => tune.cam_dist_min, max: (): number => tune.cam_dist_max };
function clampCam(): void {
  const c = view.cam, mx = NX * CELL / 2 + 20, mz = NY * CELL / 2 + 20;
  c.tx = Math.max(-mx, Math.min(mx, c.tx)); c.tz = Math.max(-mz, Math.min(mz, c.tz));
}

// ---- The step -------------------------------------------------------------------------------
function updatePlay(dt: number): void {
  while (actions.length) handleAction(actions.shift()!);
  BUTTONS.forEach((b, n) => { if (pressed('Digit' + (n + 1))) press(b.k); });
  if (pressed('Escape')) { if (ui.tool) { ui.tool = null; ui.box = null; } else if (ui.panel) ui.panel = null; else ui.sel = -1; }
  if (pressed('Tab')) selectNext();
  if (ui.sel >= 0 && pressed('KeyX') && selected()) sendSelected(-1);
  if (ui.sel >= 0 && pressed('KeyV')) { const w = view.where(ui.sel); if (w) { view.cam.tx = w.x; view.cam.tz = w.z; } }
  if (ui.panel) for (const [code, act] of Object.entries(PANEL_KEYS[ui.panel])) if (pressed(code)) act();
  if (pressed('KeyG')) { ui.survey = !ui.survey; ui.surveySeen = true; }
  if (pressed('KeyH')) ui.guide = !ui.guide;
  if (pressed('KeyF')) ui.speed = ui.speed >= tune.game_speed_max ? 1 : ui.speed * 2;
  const c = view.cam, pan = tune.cam_pan_speed * dt * c.dist / 90;
  let fx = 0, fz = 0;
  if (down.has('KeyW') || down.has('ArrowUp')) fz -= 1;
  if (down.has('KeyS') || down.has('ArrowDown')) fz += 1;
  if (down.has('KeyA') || down.has('ArrowLeft')) fx -= 1;
  if (down.has('KeyD') || down.has('ArrowRight')) fx += 1;
  c.tx += (Math.cos(c.yaw) * fx + Math.sin(c.yaw) * fz) * pan; c.tz += (-Math.sin(c.yaw) * fx + Math.cos(c.yaw) * fz) * pan;
  if (down.has('KeyQ')) c.yaw += dt * 1.4;
  if (down.has('KeyE')) c.yaw -= dt * 1.4;
  clampCam();
  for (let n = 0; n < ui.speed; n++) {
    stepPit(pit, cfg, dt);
    for (const e of pit.events) {
      if (e === 'blast') { sfx.blast(); ui.shake = 1; ui.soundT = 0.5; continue; }
      if (e === 'train') { sfx.horn(); continue; }
      if (e === 'missed') { sfx.nope(); continue; }
      if (e === 'report') { scene = 'report'; ui.panel = null; ui.tool = null; ui.box = null; writeSave(); sfx.order(); continue; }
      if (e === 'breakdown') {
        const m = laidUpNow(pit).filter(o => o.why === 'repair').sort((a, b) => b.down - a.down)[0];
        if (m) say(`${machineName(m)} has broken down: out for ${Math.ceil(m.down)} s while it is repaired`);
        sfx.alarm(); continue;
      }
      if (ui.soundT > 0 && e !== 'order') continue;
      if (e === 'drill') sfx.drill(); else if (e === 'load') sfx.dig(); else if (e === 'tip') sfx.tip(); else if (e === 'cash') sfx.cash(); else if (e === 'order') sfx.order();
      ui.soundT = 0.18;
    }
    pit.events.length = 0;
    if (scene !== 'play') break; // the quarter has closed: the mine stops for the report
  }
  ui.saveT += dt;
  if (ui.saveT >= tune.autosave_seconds) { ui.saveT = 0; writeSave(); }
  ui.soundT -= dt;
  if (ui.shake > 0) ui.shake = Math.max(0, ui.shake - dt * 1.1);
  if (ui.msgT > 0) ui.msgT -= dt;
  feel(dt);
}
/** Seconds a toolbar press shows; seconds a panel takes to ease in; seconds a gain or cost floats. */
const PRESS_SHOW = 0.15, PANEL_EASE = 0.18, FLOAT_LIFE = 1.6;
/** Moves the readouts on: the cash counts toward the real figure, jumps float up, panels ease in. */
function feel(dt: number): void {
  const jump = pit.money - ui.cashWas;
  if (Math.abs(jump) >= tune.cash_float_min) {
    const last = ui.floats[ui.floats.length - 1];
    if (last && last.t > FLOAT_LIFE - 0.4 && Math.sign(last.v) === Math.sign(jump)) last.v += jump; // a burst of sales is one figure
    else ui.floats.push({ v: jump, t: FLOAT_LIFE });
    if (ui.floats.length > 3) ui.floats.shift();
  }
  ui.cashWas = pit.money;
  for (const f of ui.floats) f.t -= dt;
  ui.floats = ui.floats.filter(f => f.t > 0);
  // the readout covers most of the gap each step: a sale ticks up over about a third of a second
  ui.cashShown += (pit.money - ui.cashShown) * Math.min(1, dt * 9);
  if (Math.abs(pit.money - ui.cashShown) < 1) ui.cashShown = pit.money;
  if (ui.panel !== ui.panelWas) { ui.panelWas = ui.panel; ui.panelAge = 0; }
  ui.panelAge += dt;
  if (ui.pressedT > 0) ui.pressedT -= dt;
}
/** Eases from 0 to 1, fast at first: for things arriving. */
const easeOut = (u: number): number => 1 - (1 - Math.min(1, Math.max(0, u))) ** 3;

// ---- The guide ------------------------------------------------------------------------------
let outcrop: { seed: Pit['ore']; x: number; y: number; kx: number; ky: number } | null = null;
/** The middle of the iron ore that shows at the surface (x, y) and of the coal (kx, ky), found once a run. */
function outcropCell(): { x: number; y: number; kx: number; ky: number } {
  if (outcrop && outcrop.seed === pit.ore) return outcrop;
  const mid = (what: number): [number, number] => {
    let sx = 0, sy = 0, n = 0;
    for (let i = 0; i < NC; i++) if (pit.ore[i * DEPTH] === what) { sx += i % NX; sy += (i / NX) | 0; n++; }
    return [Math.round(sx / Math.max(1, n)), Math.round(sy / Math.max(1, n))];
  };
  const [x, y] = mid(ORE), [kx, ky] = mid(COAL);
  outcrop = { seed: pit.ore, x, y, kx, ky };
  return outcrop;
}
function currentGuide(): PitGuide {
  const job = contractNow(pit, cfg);
  let dig = false, dmp = false, coal = false, depth = 0, hard = false;
  for (let i = 0; i < NC; i++) { if (pit.plan[i]) { if (!hard && (needsDrill(pit, i) || pit.holes[i]) && !whyNotMine(pit, i)) hard = true; const k = blockKind(pit, i); if (k === 'ore') dig = true; else if (k === 'coal') coal = true; } if (pit.dump[i]) dmp = true; if (-pit.h[i] > depth) depth = -pit.h[i]; }
  const moved = pit.moved.ore > 0; // a box that misses the ore does not open the pit
  return pitGuide({
    order: pit.order, won: pit.won, need: fmtTonnes(job.need, cfg.truck_payload_t),
    digMarked: dig || moved, dumpMarked: dmp || pit.moved.waste > 0, shovels: pit.shovels.length, trucks: pit.trucks.length,
    surveySeen: ui.surveySeen, depth, shovelBusy: pit.shovels.reduce((m, s) => Math.max(m, s.util), 0),
    strip: fmtRatio(stripRatio(pit), pit.moved.ore > 0),
    upgrades: pit.lvl.crusher + pit.lvl.yard + pit.lvl.loadout - 3, mill: pit.mill, coalMarked: coal || pit.moved.coal > 0,
    steelWorth: `${Math.round(loadValue(cfg, 'steel') / loadValue(cfg) * 10) / 10} times`,
    drills: pit.drills.length, blasts: pit.blasts, hardBench: cfg.free_dig_benches + 1, hardWaiting: hard,
    breakdowns: pit.breakdowns, careSeen: ui.careSeen,
  });
}
function markCell(m: PitMark): { i: number; label: string } {
  const o = outcropCell();
  if (m === 'outcrop') return { i: cell(o.x, o.y), label: 'the ore' };
  if (m === 'dumpSite') return { i: cell(Math.min(NX - 3, o.x + 1), Math.min(NY - 4, o.y + 11)), label: 'room for a dump' };
  if (m === 'plant') return { i: cell(PLANT.crusher.x, PLANT.crusher.y), label: 'the plant' };
  if (m === 'coal') return { i: cell(o.kx, o.ky), label: 'the coal' };
  if (m === 'mill') return { i: cell(PLANT.mill.x + 3, PLANT.mill.y + 2), label: 'the steel mill site' };
  return { i: cell(o.x, o.y), label: 'the pit' };
}
function drawMarks(g: PitGuide, t: number): void {
  const left = 30, right = W - 30, top = BAR_H + 34, bot = TB_Y - 56;
  for (const m of g.marks) {
    const mk = markCell(m), wp = view.top(pit, mk.i), s = view.project(wp.x, wp.y, wp.z);
    const sx = s.x * W, sy = s.y * H, beat = Math.sin(t * 5);
    ctx.save();
    if (s.front && sx >= left && sx <= right && sy >= top && sy <= bot) {
      const r = 26 + beat * 4;
      ctx.strokeStyle = 'rgba(18,14,10,0.8)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(sx, sy, r, r * 0.6, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#f2c21b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(sx, sy, r, r * 0.6, 0, 0, Math.PI * 2); ctx.stroke();
      const ay = sy - r * 0.6 - 8 + beat * 3;
      poly([[sx - 9, ay - 14], [sx + 9, ay - 14], [sx, ay]], '#f2c21b', '#16110d', 2);
    } else {
      const fx = s.front ? sx : W - sx, fy = s.front ? sy : H * 2;
      const cx = Math.max(left, Math.min(right, fx)), cy = Math.max(top, Math.min(bot, fy));
      const ang = Math.atan2(fy - cy, fx - cx), push = 4 + beat * 3;
      const lw = textW(mk.label, 13, true) + 16, lx = Math.max(left + lw / 2, Math.min(right - lw / 2, cx - Math.cos(ang) * (lw / 2 + 22))), ly = Math.max(top, Math.min(bot, cy - Math.sin(ang) * 30));
      rrect(lx - lw / 2, ly - 11, lw, 22, 4, 'rgba(18,14,10,0.9)', '#f2c21b', 1);
      text(mk.label, lx, ly, 13, '#f2c21b', 'center', true);
      ctx.translate(cx + Math.cos(ang) * push, cy + Math.sin(ang) * push); ctx.rotate(ang);
      poly([[-10, -10], [8, 0], [-10, 10]], '#f2c21b', '#16110d', 2);
    }
    ctx.restore();
  }
}
function drawGuide(g: PitGuide, t: number): void {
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
  rrect(x, y, w, h, 6, 'rgba(18,14,10,0.9)', '#4a3d2e', 1);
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

// ---- The panels over the view ---------------------------------------------------------------
function icon(k: string, cx: number, cy: number): void {
  const truck = (): void => { rrect(cx - 16, cy - 2, 30, 8, 2, '#3a3d42'); poly([[cx - 16, cy - 2], [cx - 14, cy - 13], [cx + 6, cy - 13], [cx + 6, cy - 2]], '#e8b21a', '#16110d', 1); rrect(cx + 7, cy - 10, 8, 8, 1, '#e8b21a', '#16110d', 1); for (const wx of [-9, 9]) { ctx.fillStyle = '#1b1b1d'; ctx.beginPath(); ctx.arc(cx + wx, cy + 8, 5.5, 0, Math.PI * 2); ctx.fill(); } };
  const shovel = (): void => { rrect(cx - 16, cy + 5, 26, 7, 3, '#3a3d42'); rrect(cx - 13, cy - 7, 18, 12, 2, '#e8b21a', '#16110d', 1); ctx.strokeStyle = '#e8b21a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(cx + 3, cy - 3); ctx.lineTo(cx + 13, cy - 14); ctx.lineTo(cx + 17, cy + 2); ctx.stroke(); rrect(cx + 13, cy + 1, 8, 7, 1, '#3a3d42'); };
  if (k === 'dig') { rrect(cx - 15, cy - 13, 30, 26, 2, '#5a4a20', '#f2c21b', 2); ctx.save(); ctx.beginPath(); ctx.rect(cx - 15, cy - 13, 30, 26); ctx.clip(); ctx.strokeStyle = '#f2c21b'; ctx.lineWidth = 3; for (let o = -40; o < 40; o += 10) { ctx.beginPath(); ctx.moveTo(cx + o, cy + 14); ctx.lineTo(cx + o + 28, cy - 14); ctx.stroke(); } ctx.restore(); }
  else if (k === 'dump') { rrect(cx - 15, cy - 13, 30, 26, 2, '#22384f', '#4f8fd8', 2); poly([[cx - 12, cy + 9], [cx - 3, cy - 6], [cx + 3, cy - 1], [cx + 8, cy - 5], [cx + 13, cy + 9]], '#a89480'); }
  else if (k === 'erase') { rrect(cx - 15, cy - 13, 30, 26, 2, '#2d241c', '#8f8470', 2); ctx.strokeStyle = '#ff6a52'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(cx - 8, cy - 7); ctx.lineTo(cx + 8, cy + 7); ctx.moveTo(cx + 8, cy - 7); ctx.lineTo(cx - 8, cy + 7); ctx.stroke(); }
  else if (k === 'plant') { rrect(cx - 16, cy - 2, 20, 14, 1, '#cfc8b6', '#16110d', 1); poly([[cx - 17, cy - 2], [cx - 6, cy - 11], [cx + 5, cy - 2]], '#6f8797', '#16110d', 1); rrect(cx + 8, cy - 14, 6, 26, 1, '#8a4a34', '#16110d', 1); ctx.strokeStyle = '#3a3d42'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx - 4, cy + 4); ctx.lineTo(cx + 18, cy - 6); ctx.stroke(); }
  else if (k === 'market') { // a price chart
    rrect(cx - 16, cy - 13, 32, 26, 2, '#1d2a22', '#7ef08a', 1.5);
    ctx.strokeStyle = '#7ef08a'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(cx - 12, cy + 6); ctx.lineTo(cx - 5, cy - 2); ctx.lineTo(cx + 1, cy + 3); ctx.lineTo(cx + 11, cy - 8); ctx.stroke();
  } else if (k === 'blast') { // a burst
    const pts: [number, number][] = [];
    for (let n = 0; n < 16; n++) { const a = n / 16 * Math.PI * 2 - Math.PI / 2, r = n % 2 ? 7 : 16; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.9]); }
    poly(pts, pit.holeN ? '#ff8a2a' : '#6a5a48', '#16110d', 1.5);
    ctx.fillStyle = pit.holeN ? '#ffe08a' : '#8f8470'; ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'fleet') { cx -= 3; truck(); ctx.fillStyle = '#16110d'; ctx.beginPath(); ctx.arc(cx + 17, cy - 10, 8, 0, Math.PI * 2); ctx.fill(); text('$', cx + 17, cy - 9, 13, '#7ef08a', 'center', true); }
  else if (k === 'shovel') shovel();
  else truck();
}
function hoverLines(): string[] | null {
  const i = ui.hover;
  if (i < 0 || ui.box) return null;
  const x = i % NX, y = (i / NX) | 0, perMin = (n: number): string => `${fmtCash(n * 60)}/min`, t = (loads: number): string => fmtTonnes(loads, cfg.truck_payload_t);
  const sel = ui.tool ? null : selected();
  if (sel && pit.plan[i] && machineAt(mouse.x, mouse.y) < 0) return [`Click: send ${kindName(sel.m)} ${sel.n} here`, `the ${areaName(pit, areaCells(pit, i))}`];
  const sh = pit.shovels.find(o => o.x === x && o.y === y);
  if (sh) return [kindName(sh), shovelState(sh), `loading ${Math.round(sh.util * 100)}% of the last half minute`, `${sh.queue.length} truck${sh.queue.length === 1 ? '' : 's'} here · running cost ${perMin(shovelUpkeep(cfg, sh.big))} · wear ${pc(sh.wear)}`, `${sentWords(sh)} · click it to send it somewhere`];
  const tr = pit.trucks.find(o => o.x === x && o.y === y);
  if (tr) return [kindName(tr), truckState(tr), tr.load ? `carrying ${t(tr.n)} of ${tr.load === 'ore' ? `iron ore at ${tr.fe.toFixed(1)}% Fe` : tr.load === 'coal' ? 'coal' : 'waste rock'}` : 'empty', `running cost ${perMin(truckUpkeep(cfg, tr.big))} · wear ${pc(tr.wear)} · fuel ${pc(tr.fuel)}`, `${sentWords(tr)} · click it to send it somewhere`];
  const dr = pit.drills.find(o => o.x === x && o.y === y);
  if (dr) return ['Drill Rig', drillState(dr), `${pit.holeN} block${pit.holeN === 1 ? '' : 's'} drilled and waiting for the blast`, `running cost ${perMin(cfg.upkeep_drill_rig)} · wear ${pc(dr.wear)}`, `${sentWords(dr)} · click it to send it somewhere`];
  const at = plantAt(i), click = 'click to open PLANT [8]';
  if (at === 'crusher') return [`ROM Crusher · level ${pit.lvl.crusher}`, `hopper ${pit.hopper} / ${hopperSize(pit, cfg)} loads · crushes ${t(crusherRate(pit, cfg) * 60)} a minute`, `${pit.belt.length} load${pit.belt.length === 1 ? '' : 's'} on the conveyor to the stockyard`, `${pit.tipQueue.length} truck${pit.tipQueue.length === 1 ? '' : 's'} at the tip · plant cost ${perMin(cfg.upkeep_plant)}`, click];
  if (at === 'yard') return [`Stockyard · level ${pit.lvl.yard}`, `${t(pit.stock)} of crushed ore, room for ${t(yardSize(pit, cfg))}`, pit.stock > 0 ? `blended grade ${yardGrade(pit, cfg).toFixed(1)}% Fe: worth ${fmtCash(priceNow(pit, cfg, 'ore') * gradeFactor(cfg, yardGrade(pit, cfg)))}/t today` : 'ore tipped here is blended into one pile', pit.stock + pit.belt.length >= yardSize(pit, cfg) ? 'FULL: the crusher has stopped' : pit.hold ? 'ORE SALES HELD: waiting for a better price' : 'waiting for a train', 'click to open MARKET [7]'];
  if (at === 'rail') return [`Train Load-out · level ${pit.lvl.loadout}`, `a train takes up to ${t(trainSize(pit, cfg))}`, pit.mill ? 'steel goes on first, then ore' : 'ore is paid for as it is loaded', click];
  if (at === 'mill') return pit.mill
    ? ['Steel Mill', pit.millOn ? 'RUNNING: making steel' : 'stopped', `coal bunker ${pit.coal} / ${cfg.coal_bunker} loads · ore bin ${pit.millOre} / ${cfg.steel_ore_bin}`, `steel ready for the train: ${t(pit.steel)} · made so far ${t(pit.made)}`, `running cost ${perMin(cfg.upkeep_steel_mill)}`]
    : ['Steel mill site', `${cfg.steel_ore_loads} ore + ${cfg.steel_coal_loads} coal make 1 steel`, `build it for ${fmtCash(cfg.cost_steel_mill)}: ${click}`];
  if (at === 'workshop') return ['Workshop', `trucks fill up and are serviced here, ${cfg.workshop_bays} at a time`, `${pit.shopQueue.length} truck${pit.shopQueue.length === 1 ? '' : 's'} here now · machines are serviced at ${pc(pit.serviceAt)} wear`, 'click to open FLEET [6]'];
  const h = pit.h[i], kind = blockKind(pit, i), lines = [h > 0 ? `Waste dump, lift ${h}` : h < 0 ? `Pit floor, bench ${-h} down` : 'Ground level'];
  if (!pit.keep[i]) {
    lines.push(`next block: ${kind === 'ore' ? `IRON ORE at ${gradeAt(pit, cfg, i).toFixed(1)}% Fe` : kind === 'coal' ? 'COAL' : 'waste rock'}`);
    if (kind === 'ore' && digKind(pit, cfg, i) === 'waste') lines.push(`below the ${pit.cutoff}% cut-off: hauled to the dump as waste`);
    if (ui.survey && kind === 'waste') {
      const n = oreBelow(pit, i), m = oreBelow(pit, i, COAL), down = (b: number): string => `${b} bench${b === 1 ? '' : 'es'} further down`;
      lines.push(n < 0 && m < 0 ? 'no ore or coal under here' : n >= 0 && (m < 0 || n <= m) ? `iron ore ${down(n)}` : `coal ${down(m)}`);
    }
    if (pit.loose[i] === 2) lines.push('broken by a blast: ready to dig');
    else if (!pit.plan[i] && needsDrill(pit, i)) lines.push('hard rock: it needs a drill rig and a blast');
    else if (!pit.plan[i] && pit.holes[i]) lines.push('drilled: waiting for the blast');
    if (pit.plan[i]) { const why = whyNotDig(pit, i); lines.push(why ? `MARKED TO DIG, waiting: ${why.replace(/^(\w)/, m => m.toLowerCase())}` : 'marked to dig'); }
    if (pit.dump[i]) lines.push('marked as waste dump');
  } else lines.push('kept clear for the plant');
  return lines;
}
function drawHUD(t: number): void {
  const g = currentGuide();
  if (ui.guide) drawMarks(g, t);
  // a tag over every machine that is out of action, and how long it has to go
  for (const m of laidUpNow(pit)) {
    const at = view.where(m.id), s = at ? view.project(at.x, at.y + 4.4, at.z) : null;
    if (!s || !s.front || s.y * H < BAR_H + 14 || s.y * H > TB_Y - 44) continue;
    const label = `${m.why === 'repair' ? 'REPAIR' : m.why === 'service' ? 'SERVICE' : 'NO FUEL'} ${Math.ceil(m.down)} s`, tw = textW(label, 12, true) + 14, soft = m.why === 'service';
    rrect(s.x * W - tw / 2, s.y * H - 10, tw, 20, 4, soft ? 'rgba(58,44,8,0.92)' : 'rgba(74,16,10,0.92)', soft ? '#f2c21b' : '#ff6a52', 1.5);
    text(label, s.x * W, s.y * H, 12, '#fff', 'center', true);
  }
  // top bar
  ctx.fillStyle = 'rgba(22,17,13,0.94)'; ctx.fillRect(0, 0, W, BAR_H);
  hazard(0, BAR_H - 4, W, 4);
  text(pit.money < 0 ? 'CASH (OVERDRAWN)' : 'CASH', 22, 15, 13, '#b9a98f', 'left', true);
  text(fmtCash(ui.cashShown), 22, 35, 26, pit.money < 0 ? '#ff6a52' : '#7ef08a', 'left', true);
  const cashEnd = 22 + textW(fmtCash(ui.cashShown), 26, true) + 10;
  for (const f of ui.floats) { // gains rise from the readout in green, costs in orange
    const u = 1 - f.t / FLOAT_LIFE;
    ctx.globalAlpha = Math.min(1, f.t * 2.5);
    text(`${f.v > 0 ? '+' : '−'}${fmtCash(Math.abs(f.v))}`, cashEnd, 36 - easeOut(u) * 14, 15, f.v > 0 ? '#7ef08a' : '#ffb38f', 'left', true);
    ctx.globalAlpha = 1;
  }
  const inc = incomePerMinute(pit.inc, pit.t), cst = upkeep(pit, cfg) * 60 + carePerMinute(pit), net = inc - cst;
  text('PROFIT / MIN', 200, 15, 13, '#b9a98f', 'left', true);
  text(`${net >= 0 ? '+' : ''}${fmtCash(net)}`, 200, 35, 22, net >= 0 ? '#7ef08a' : '#ff8a6a', 'left', true);
  text(`in ${fmtCash(inc)} · running costs ${fmtCash(cst)}`, 320, 36, 14, '#d9ccb6', 'left');
  // the contract, or the ship at the port and how long before it sails
  const job = contractNow(pit, cfg), ox = 590, left = job.due === null ? Infinity : Math.max(0, job.due - pit.t);
  text(job.due === null ? job.title : `${job.title.toUpperCase()} · sails in ${fmtTime(left)}`, ox, 15, 13, left < 60 ? '#ff9a7a' : '#b9a98f', 'left', true);
  text(`Ship ${fmtTonnes(job.need, cfg.truck_payload_t)} of ${job.kind}`, ox, 35, 18, '#fff', 'left', true);
  const cbx = ox + 215, cbw = 210;
  rrect(cbx, 27, cbw, 16, 3, '#2d241c', '#0d0a07');
  rrect(cbx + 2, 29, Math.max(0, (cbw - 4) * Math.min(1, pit.prog / job.need)), 12, 2, job.kind === 'steel' ? '#b9c0c6' : '#e0b21c');
  text(`${fmtTonnes(pit.prog, cfg.truck_payload_t)}`, cbx + cbw / 2, 35, 13, '#fff', 'center', true);
  text(`bonus ${fmtCash(job.reward)}`, cbx + cbw + 10, 35, 14, '#7ef08a', 'left');
  text(`Day ${dayOf(pit.t, tune)} · ${dayCycle ? fmtHour(hourNow()) : 'always day'} [L]`, W - 16, 15, 13, dayCycle ? '#b9a98f' : '#f2c21b', 'right', true);
  text(`speed ×${ui.speed} [F]`, W - 16, 36, 14, ui.speed > 1 ? '#f2c21b' : '#c9d1d9', 'right', ui.speed > 1);

  // the site board, top right
  const tn = pit.train, queuing = pit.trucks.filter(o => (o.st === 'atShovel' && (pit.shovels.find(s => s.id === o.tgt)?.queue.indexOf(o.id) ?? 0) > 0) || (o.st === 'atCrusher' && pit.tipQueue[0] !== o.id)).length;
  const board: [string, string][] = [
    ['STRIP RATIO', fmtRatio(stripRatio(pit), pit.moved.ore > 0)],
    ['ORE MINED', fmtTonnes(pit.moved.ore, cfg.truck_payload_t)],
    ['WASTE MOVED', fmtTonnes(pit.moved.waste, cfg.truck_payload_t)],
    ['STOCKYARD', `${fmtTonnes(pit.stock, cfg.truck_payload_t)} of ${fmtTonnes(yardSize(pit, cfg), cfg.truck_payload_t)}`],
    ['ORE PRICE', `${fmtCash(priceNow(pit, cfg, 'ore'))}/t ${trend('ore')} · yard ${yardGrade(pit, cfg).toFixed(1)}% Fe`],
    ['TRAIN', tn.st === 'loading' ? `loading ${fmtTonnes(tn.load, cfg.truck_payload_t)}` : tn.st === 'away' ? `due in ${fmtTime(Math.max(0, cfg.train_interval - tn.t))}` : tn.st === 'in' ? 'arriving' : 'leaving'],
    ['FLEET', `${pit.shovels.length} shovel${pit.shovels.length === 1 ? '' : 's'} · ${pit.trucks.length} truck${pit.trucks.length === 1 ? '' : 's'}${queuing ? ` (${queuing} queuing)` : ''}`],
  ];
  const out = laidUpNow(pit).length;
  board.push(['WORKSHOP', `${out ? `${out} down` : 'all fit'} · service at ${pc(pit.serviceAt)}`]);
  if (pit.drills.length || pit.holeN) board.push(['DRILL & BLAST', `${pit.drills.length} rig${pit.drills.length === 1 ? '' : 's'} · ${pit.holeN} drilled${pit.autoBlast ? ' · auto' : ''}`]);
  if (pit.mill) board.splice(5, 0, ['COAL MINED', fmtTonnes(pit.moved.coal, cfg.truck_payload_t)], ['STEEL', `${fmtTonnes(pit.made, cfg.truck_payload_t)} made · ${pit.millOn ? 'mill running' : 'mill stopped'}`]);
  const bw = BOARD_W, bx = W - bw - 12, by = BAR_H + 12;
  rrect(bx, by, bw, board.length * 20 + 14, 6, 'rgba(18,14,10,0.88)', '#4a3d2e', 1);
  board.forEach(([k, v], n) => { text(k, bx + 12, by + 17 + n * 20, 12, '#b9a98f', 'left', true); text(v, bx + bw - 12, by + 17 + n * 20, 14, n === 0 ? '#f2c21b' : '#f6ecd8', 'right', n === 0); });
  if (ui.survey) { rrect(bx, by + board.length * 20 + 20, bw, 24, 5, 'rgba(60,14,40,0.9)', '#ff4fa0', 1); text('SURVEY ON [G]: pink is iron ore, teal is coal', bx + bw / 2, by + board.length * 20 + 32, 12, '#ffd0e6', 'center', true); }

  drawGuide(g, t);
  const mid = ui.guideRect ? Math.max(W / 2, Math.min(bx - 310, ui.guideRect.x + ui.guideRect.w + 316)) : W / 2;
  if (pit.banner) {
    const a = Math.min(1, pit.banner.t), y = BAR_H + 150;
    ctx.globalAlpha = a;
    const tone = pit.banner.bad ? '#ff8a6a' : '#7ef08a'; // bad news is not dressed as good
    rrect(mid - 240, y, 480, 66, 6, pit.banner.bad ? 'rgba(46,22,16,0.93)' : 'rgba(20,40,22,0.93)', tone, 2);
    text(pit.banner.title, mid, y + 22, 24, tone, 'center', true);
    text(pit.banner.sub, mid, y + 50, 16, '#f6ecd8', 'center');
    ctx.globalAlpha = 1;
  }
  if (pit.clear > 0 && pit.shot) { // the pit is cleared after a blast
    const line = `BLAST FIRED · ${pit.shot.cells.length} block${pit.shot.cells.length === 1 ? '' : 's'} broken · shovels back in ${Math.ceil(pit.clear)} s`, tw = textW(line, 15, true) + 30, y = BAR_H + 108;
    rrect(mid - tw / 2, y, tw, 30, 4, 'rgba(58,26,8,0.93)', '#ff8a2a', 1.5);
    text(line, mid, y + 15, 15, '#ffe0b8', 'center', true);
  }
  if (ui.msgT > 0) {
    ctx.globalAlpha = Math.min(1, ui.msgT * 2);
    const tw = textW(ui.msg, 16, true) + 28;
    const my = Math.min(ui.panel && ui.panelRect ? ui.panelRect.y : TB_Y - 32, ui.selRect ? ui.selRect.y : H) - 40; // clear of the panel and of the machine's card
    const age = 3 - ui.msgT, dx = ui.msgBad && age < 0.3 ? Math.sin(age * 60) * 6 * (1 - age / 0.3) : 0; // a refusal shakes its head
    rrect((W - tw) / 2 + dx, my, tw, 30, 4, ui.msgBad ? 'rgba(40,14,10,0.92)' : 'rgba(18,14,10,0.94)', ui.msgBad ? '#ff6a52' : '#f2c21b', ui.msgBad ? 1.5 : 1);
    text(ui.msg, W / 2 + dx, my + 15, 16, ui.msgBad ? '#ffd9cf' : '#f6ecd8', 'center', true);
    ctx.globalAlpha = 1;
  }
  // what is under the mouse
  const lines = mouse.over && !overUI(mouse.x, mouse.y) ? hoverLines() : null;
  if (lines) {
    const tw = Math.max(...lines.map((l, i) => textW(l, i ? 14 : 15, i === 0))) + 22, th = lines.length * 20 + 12;
    const x = Math.min(W - tw - 8, mouse.x + 18), y = Math.max(BAR_H + 6, Math.min(TB_Y - th - 34, mouse.y + 18));
    rrect(x, y, tw, th, 5, 'rgba(18,14,10,0.95)', '#4a3d2e', 1);
    lines.forEach((l, i) => text(l, x + 11, y + 16 + i * 20, i ? 14 : 15, i === 0 ? '#f2c21b' : /BROKEN DOWN|OUT OF FUEL|WAITING|QUEUING|MARKED TO DIG, waiting|IRON ORE|COAL$|FULL|RUNNING|^click| · click it /.test(l) ? (l.includes('IRON ORE') ? '#c9b6ff' : l.endsWith('COAL') ? '#8fe6dd' : l.startsWith('RUNNING') ? '#7ef08a' : l.startsWith('click') || l.includes(' · click it ') ? '#a99c86' : '#ff9a7a') : '#efe4d0', 'left', i === 0));
  }
  const ease = easeOut(ui.panelAge / PANEL_EASE);
  ctx.save(); ctx.globalAlpha = ease; ctx.translate(0, (1 - ease) * 14); // drawn lower, then in place: the buttons work where they settle
  if (ui.panel === 'plant') drawPlantPanel(); else if (ui.panel === 'fleet') drawFleetPanel(); else if (ui.panel === 'market') drawMarketPanel(); else ui.panelRect = null;
  ctx.restore();
  drawSelection();
  // the toolbar
  ctx.fillStyle = 'rgba(22,17,13,0.95)'; ctx.fillRect(0, TB_Y, W, TB_H);
  hazard(0, TB_Y, W, 4);
  ctx.fillStyle = 'rgba(14,11,8,0.72)'; ctx.fillRect(W / 2 - 520, TB_Y - 26, 1040, 24);
  text('drag: move · right-drag or Q/E: turn · wheel: zoom · click a machine, then a dig area: send it there · G: survey · F: speed · Space: pause · H: guide · 0: graphics', W / 2, TB_Y - 14, 13, '#e8dcc6', 'center');
  for (const r of buttonRects()) {
    const b = BUTTONS[r.n], sel = ui.tool === r.k || r.k === ui.panel, ready = r.k === 'blast' && pit.holeN > 0, glowing = (ui.guide && g.tool === r.k && !sel) || ready;
    const glow = glowing ? 0.5 + Math.sin(t * 6) * 0.5 : 0;
    const hot = mouse.over && inRect(r, mouse.x, mouse.y), pushed = ui.pressedT > 0 && ui.pressedK === r.k;
    rrect(r.x, r.y + (pushed ? 2 : 0), r.w, r.h, 5, pushed ? '#5a4826' : sel ? '#4a3c22' : ready ? '#3a2412' : hot ? '#3a3026' : '#2b241d', sel ? '#f2c21b' : glowing ? `rgba(${ready ? '255,138,42' : '242,194,27'},${0.3 + glow * 0.7})` : '#4a3d2e', sel || glowing ? 2.5 : 1);
    icon(r.k, r.x + 27, r.y + r.h / 2 + 2);
    text(`${r.n + 1}`, r.x + 7, r.y + 11, 13, '#f2c21b', 'left', true);
    text(b.name, r.x + 52, r.y + 20, 13, '#f6ecd8', 'left', true);
    const plain = r.n < 3 || r.n > 4;
    text(b.sub(), r.x + 52, r.y + 39, 13, ready ? '#ffb070' : plain ? '#d9ccb6' : '#7ef08a', 'left');
    if (b.note()) text(b.note(), r.x + 52, r.y + 56, 12, plain ? '#a99c86' : '#e3a88f', 'left');
  }
}

// ---- Scenes and the loop --------------------------------------------------------------------
/** Opens a mine on p and runs it for a while: the demo, and the mine behind the title. showcase adds coal, the steel mill and upgrades. */
function runAhead(p: Pit, trucks: number, seconds: number, showcase = false): void {
  if (showcase) showcaseMine(p, cfg, trucks * 2); else starterMine(p, cfg, trucks);
  for (let i = 0; i < seconds / STEP; i++) { stepPit(p, cfg, STEP); p.events.length = 0; }
}
/** The title's view: low over the working pit, looking across to the plant and the steel mill. */
function titleScene(): void {
  runAhead(pit, tune.demo_trucks, tune.title_seconds, true);
  const o = outcropCell();
  Object.assign(view.cam, { tx: (o.x + 9 - NX / 2) * CELL, tz: (o.y - 3 - NY / 2) * CELL, yaw: -1.05, pitch: 0.3, dist: 96 });
}
/** Opens a mine: the saved one when it is given, a new one otherwise. */
function start(saved: Pit | null = null): void {
  pit = saved ?? newPit(cfg, seedFrom(CONFIG.seed));
  ui.saveT = 0; resume = null; ui.cashShown = ui.cashWas = pit.money; ui.floats = [];
  ui.tool = null; ui.box = null; ui.survey = false; ui.surveySeen = !!saved; ui.careSeen = !!saved; ui.speed = 1; ui.msgT = 0; ui.drag = null; ui.panel = null; ui.sel = -1; // a mine carried on has been through these lessons
  actions.length = 0;
  // the opening view: from the south, the ore on the left and the plant on the right
  const o = outcropCell();
  Object.assign(view.cam, { tx: ((o.x + PLANT.stockpile.x) / 2 - NX / 2) * CELL, tz: ((o.y + PLANT.crusher.y) / 2 - 1 - NY / 2) * CELL, yaw: 0.12, pitch: 0.82, dist: 158 });
  // ?demo=1 (or a number of seconds) opens on a starter mine already working; ?show= on one with coal, the steel mill and upgrades
  const secs = (v: string | null, usual: number): number => (Number(v) > 1 ? Number(v) : usual);
  if (params.get('show')) runAhead(pit, tune.demo_trucks, secs(params.get('show'), tune.title_seconds), true);
  else if (params.get('demo')) runAhead(pit, tune.demo_trucks, secs(params.get('demo'), tune.demo_seconds));
  // ?cam=x,y,turn,tilt,distance (x and y in cells): a set view, for pictures and checks
  const at = (params.get('cam') ?? '').split(',').map(Number);
  if (at.length === 5 && at.every(Number.isFinite)) Object.assign(view.cam, { tx: (at[0] - NX / 2) * CELL, tz: (at[1] - NY / 2) * CELL, yaw: at[2], pitch: at[3], dist: at[4] });
  scene = pit.report ? 'report' : 'play';
}
/** How loud the site's hum should be, 0 to 1: more machines at work is louder, and so is a closer view. Quiet when paused. */
function humLevel(): number {
  if (scene === 'pause' || scene === 'report') return 0;
  const busy = pit.trucks.filter(o => o.path.length > 0).length + 2 * pit.shovels.filter(o => o.st === 'loading').length + 2 * pit.drills.filter(o => o.st === 'drilling').length;
  return Math.min(1, 0.15 + busy / 14) * Math.max(0.3, Math.min(1, 1.3 - view.cam.dist / 200)) * (scene === 'title' ? 0.5 : 1);
}
function step(): void {
  if (pressed('KeyM')) setMuted(!isMuted());
  setAmbience(humLevel());
  if (pressed('KeyL')) toggleDayCycle();
  if (pressed('Digit0')) say(view.quality(!view.quality()) ? 'Graphics: fine (soft shadows and glow)' : 'Graphics: fast');
  if (scene === 'title') {
    view.cam.yaw += STEP * 0.035;
    stepPit(pit, cfg, STEP); pit.events.length = 0; pit.report = null; // the mine behind the title keeps working
    const fresh = pressed('KeyN') && !!resume;
    let go = pressed('Enter') || pressed('Space');
    while (actions.length) { const a = actions.shift()!; if (a.t === 'down') go = true; }
    if (fresh) start(); else if (go) start(resume);
  } else if (scene === 'play') {
    if (pressed('Space') || pressed('KeyP')) { scene = 'pause'; writeSave(); } else updatePlay(STEP);
  } else if (scene === 'report') { // the quarter's results: the mine waits until they have been read
    let go = pressed('Enter') || pressed('Space');
    while (actions.length) { const a = actions.shift()!; if (a.t === 'down') go = true; }
    if (go) { pit.report = null; scene = 'play'; writeSave(); }
  } else {
    while (actions.length) handleAction(actions.shift()!); // the view still turns while paused
    if (pressed('Space') || pressed('KeyP') || pressed('Enter')) scene = 'play';
  }
  hit.clear();
}
/** ?follow=<id>: the view stays on one machine (a machine's id, or -1 to -4 for the water cart, the grader and the two light vehicles). For pictures and checks. */
const follow = params.has('follow') ? Number(params.get('follow')) : null;
let sized = '';
function fitView(): void {
  const key = `${canvas.style.width}|${canvas.style.height}|${canvas.style.marginTop}|${devicePixelRatio}`;
  if (key === sized) return;
  sized = key;
  viewCanvas.style.width = canvas.style.width; viewCanvas.style.height = canvas.style.height; viewCanvas.style.top = canvas.style.marginTop || '0px';
  view.resize(parseFloat(canvas.style.width) || W, parseFloat(canvas.style.height) || H, Math.min(2, devicePixelRatio || 1));
}
function drawFrame(): void {
  const t = clock.now();
  fitView();
  if (follow !== null) { const w = view.where(follow); if (w) { view.cam.tx = w.x; view.cam.tz = w.z; } }
  ui.hover = scene !== 'title' && mouse.over && !overUI(mouse.x, mouse.y) && !ui.drag ? pickAt(mouse.x, mouse.y) : -1;
  const chosen = scene === 'title' ? null : selected();
  const areas = { home: chosen ? areaCells(pit, chosen.m.home) : [], aim: chosen && !ui.tool && ui.hover >= 0 && pit.plan[ui.hover] ? areaCells(pit, ui.hover) : [] };
  view.sync(pit, { time: t, hour: hourNow(), survey: ui.survey, select: chosen ? ui.sel : -1, areas, shake: ui.shake, ground: cfg, drillTime: cfg.drill_time, hover: ui.tool || ui.hover < 0 ? ui.hover : -1, box: ui.box, loadTime: cfg.shovel_load_time, bigRate: cfg.big_shovel_rate, hopperSize: hopperSize(pit, cfg), yardSize: yardSize(pit, cfg), trainSize: trainSize(pit, cfg), trainTravel: cfg.train_travel, conveyorTime: cfg.conveyor_time, coalBunker: cfg.coal_bunker, steelYard: cfg.steel_yard_capacity });
  view.render();
  ctx.clearRect(0, 0, W, H);
  // the corners fall away a little, like a photograph
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 1.05); vg.addColorStop(0, 'rgba(20,12,6,0)'); vg.addColorStop(1, 'rgba(20,12,6,0.42)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  if (scene === 'title') {
    const gr = ctx.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(18,14,10,0.7)'); gr.addColorStop(0.32, 'rgba(18,14,10,0.08)'); gr.addColorStop(0.7, 'rgba(18,14,10,0.08)'); gr.addColorStop(1, 'rgba(18,14,10,0.8)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    hazard(0, 150, W, 6);
    text(TITLE, W / 2, 96, 62, '#f2c21b', 'center', true);
    text('Run an open-pit iron ore mine: strip the waste, dig the ore, haul it, crush it, rail it. Then make steel.', W / 2, 190, 20, '#f6ecd8', 'center');
    if (resume) {
      text(`Click or press Enter to carry on with your mine`, W / 2, H - 172 + Math.sin(t * 3) * 3, 24, '#ffffff', 'center', true);
      text(`Day ${dayOf(resume.t, tune)} · ${fmtCash(resume.money)} in the bank · N: start a new mine instead`, W / 2, H - 140, 16, '#7ef08a', 'center', true);
    } else text(`Click or press Enter to start`, W / 2, H - 150 + Math.sin(t * 3) * 3, 24, '#ffffff', 'center', true);
    ['Mark ground to dig and ground for waste · buy shovels and haul trucks · drill and blast the hard rock · upgrade the plant · make steel',
      'Drag: move the view · right-drag or Q/E: turn · wheel: zoom · G: survey · F: speed · Space: pause · L: day and night · 0: graphics fine/fast'].forEach((l, n) => text(l, W / 2, H - 96 + n * 26, 15, '#d9ccb6', 'center'));
    return;
  }
  drawHUD(t);
  if (scene === 'report') drawReport();
  if (scene === 'pause') {
    ctx.fillStyle = 'rgba(10,8,6,0.45)'; ctx.fillRect(0, BAR_H, W, TB_Y - BAR_H);
    text('PAUSED', W / 2, H / 2 - 20, 54, '#f2c21b', 'center', true);
    text('Space to carry on · you can still turn the view', W / 2, H / 2 + 30, 18, '#f6ecd8', 'center');
    text(saveNote(), W / 2, H / 2 + 60, 14, saveState === 'refused' ? '#ffb38f' : '#a9c4ac', 'center');
  }
}
/** A figure that is better when it is higher (or lower): an arrow for how it moved since last quarter. */
function moved(now: number, was: number | null, higherIsBetter: boolean): { mark: string; colour: string } {
  if (was === null || Math.abs(now - was) < 1e-9) return { mark: '', colour: '#b9a98f' };
  return { mark: now > was ? '▲' : '▼', colour: (now > was) === higherIsBetter ? '#7ef08a' : '#ff9a7a' };
}
/** The quarterly results, over the stopped mine: what was earned and spent, against the quarter before. */
function drawReport(): void {
  const rep = pit.report;
  if (!rep) return;
  const r = rep.now, was = rep.prev, t = (loads: number): string => fmtTonnes(loads, cfg.truck_payload_t), days = cfg.quarter_days;
  const perT = (x: Results): number => costPerLoad(x, cfg) / cfg.truck_payload_t, strip = (x: Results): string => fmtRatio(x.dug > 0 ? x.waste / x.dug : 0, x.dug > 0);
  // label, this quarter, last quarter, whether higher is better (null: no arrow), and whether the row is a sub-line or a total
  const rows: [string, string, string, number | null, number | null, boolean | null, 'sub' | 'total' | ''][] = [
    ['Revenue', fmtCash(revenue(r)), was ? fmtCash(revenue(was)) : '', revenue(r), was ? revenue(was) : null, true, ''],
    ['of which bonuses', fmtCash(r.bonuses), was ? fmtCash(was.bonuses) : '', null, null, null, 'sub'],
    ['Operating cost', fmtCash(opCost(r)), was ? fmtCash(opCost(was)) : '', opCost(r), was ? opCost(was) : null, false, ''],
    ['running the plant and fleet', fmtCash(r.running), was ? fmtCash(was.running) : '', null, null, null, 'sub'],
    ['fuel, services and repairs', fmtCash(r.care), was ? fmtCash(was.care) : '', null, null, null, 'sub'],
    ['blasting', fmtCash(r.blasting), was ? fmtCash(was.blasting) : '', null, null, null, 'sub'],
    ['Operating profit', `${fmtCash(opProfit(r))} (${pc(margin(r))} margin)`, was ? `${fmtCash(opProfit(was))} (${pc(margin(was))})` : '', opProfit(r), was ? opProfit(was) : null, true, 'total'],
    ['Spent on machines and plant', fmtCash(r.capital), was ? fmtCash(was.capital) : '', null, null, null, ''],
    ['Ore shipped', r.ore > 0 ? `${t(r.ore)} at ${gradeShipped(r).toFixed(1)}% Fe` : t(0), was ? t(was.ore) : '', r.ore, was ? was.ore : null, true, ''],
    ['Steel shipped', t(r.steel), was ? t(was.steel) : '', r.steel, was ? was.steel : null, true, ''],
    ['Cost per tonne shipped', `$${perT(r).toFixed(2)}`, was ? `$${perT(was).toFixed(2)}` : '', perT(r), was && perT(was) > 0 ? perT(was) : null, false, ''],
    ['Strip ratio (waste to ore and coal)', strip(r), was ? strip(was) : '', null, null, null, ''],
    ['Breakdowns', `${r.breakdowns}`, was ? `${was.breakdowns}` : '', r.breakdowns, was ? was.breakdowns : null, false, ''],
  ];
  if (pit.ship || r.filled + r.missed > 0) rows.push(['Ships loaded · sailed short', `${r.filled} · ${r.missed}`, was ? `${was.filled} · ${was.missed}` : '', null, null, null, '']);
  const w = 760, rowH = 24, h = 150 + rows.length * rowH, x = (W - w) / 2, y = Math.max(BAR_H + 8, (H - h) / 2 - 10), c1 = x + w - 250, c2 = x + w - 30;
  ctx.fillStyle = 'rgba(10,8,6,0.55)'; ctx.fillRect(0, BAR_H, W, TB_Y - BAR_H);
  rrect(x, y, w, h, 8, 'rgba(18,14,10,0.97)', '#f2c21b', 2);
  hazard(x + 2, y + 2, w - 4, 5);
  text(`QUARTER ${r.quarter} RESULTS`, x + 24, y + 32, 24, '#f2c21b', 'left', true);
  text(`days ${(r.quarter - 1) * days + 1} to ${r.quarter * days}`, x + 24, y + 58, 14, '#b9a98f', 'left');
  const good = margin(r) >= cfg.report_sound_margin;
  text(verdict(r, cfg), x + w - 24, y + 34, 22, good ? '#7ef08a' : margin(r) >= 0 && revenue(r) > 0 ? '#f2c21b' : '#ff8a6a', 'right', true);
  text('THIS QUARTER', c1, y + 82, 12, '#b9a98f', 'right', true); text('LAST QUARTER', c2, y + 82, 12, '#b9a98f', 'right', true);
  rows.forEach(([label, now, before, a, b, up, style], n) => {
    const ry = y + 104 + n * rowH, sub = style === 'sub', total = style === 'total';
    if (total) { ctx.fillStyle = 'rgba(126,240,138,0.10)'; ctx.fillRect(x + 14, ry - rowH / 2, w - 28, rowH); }
    text(label, x + (sub ? 44 : 24), ry, sub ? 13 : 15, sub ? '#a99c86' : '#f6ecd8', 'left', total);
    text(now, c1, ry, sub ? 13 : 15, sub ? '#cfc3ad' : total ? (opProfit(r) >= 0 ? '#7ef08a' : '#ff8a6a') : '#ffffff', 'right', !sub);
    if (a !== null && up !== null) { const m = moved(a, b, up); if (m.mark) text(m.mark, c1 + 16, ry, 12, m.colour, 'left'); }
    text(before || (n === 0 ? 'first quarter' : ''), c2, ry, sub ? 13 : 14, '#a99c86', 'right');
  });
  const fy = y + 104 + rows.length * rowH;
  ctx.fillStyle = '#3a3026'; ctx.fillRect(x + 14, fy - 6, w - 28, 1);
  text(advice(r), x + 24, fy + 14, 15, '#ffd9a8', 'left', true);
  text(saveNote(), x + 24, fy + 34, 12, '#a99c86', 'left');
  text('Enter or click to carry on', x + w - 24, fy + 24, 16, '#ffffff', 'right', true);
}
let last = 0, acc = 0, slow = 0, frames = 0;
function tick(): void {
  const now = clock.now();
  // a machine that cannot keep up with the finishing passes goes without them
  if (view.quality() && now > last) { slow = slow * 0.97 + (now - last) * 0.03; if (++frames > 150 && slow > 0.045) { view.quality(false); say('Graphics set to fast for this machine · 0: change'); } }
  acc += Math.min(0.1, now - last); last = now;
  while (acc >= STEP) { step(); acc -= STEP; }
  drawFrame();
}
function frame(): void { tick(); requestAnimationFrame(frame); }

install({
  get scene() { return scene; },
  get state() { return pit; },
  press(code: string) { hit.add(code); },
  hold(code: string, on: boolean) { if (on) down.add(code); else down.delete(code); },
  get events() { return events; },
  step(n = 1, draw = true) {
    for (let i = 0; i < n; i++) step();
    if (draw) drawFrame();
  },
});
// The game-forge playtest's view of the mine: a few plain numbers, and keys pressed by name.
window.__game = {
  ready: true,
  snapshot: () => ({ scene, day: dayOf(pit.t, tune), money: Math.round(pit.money), contract: contractNow(pit, cfg).title, shovels: pit.shovels.length, trucks: pit.trucks.length, shipped: pit.shipped, dayCycle }),
  act: (name: string) => { hit.add(name); window.game!.step(1, true); },
};

if (params.get('scene') === 'play' || params.get('demo') || params.get('show')) start(); else { resume = readSave(); titleScene(); }
last = clock.now();
drawFrame();
if (!manual) requestAnimationFrame(frame);
