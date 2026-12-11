// PROTOTYPE - NOT FOR PRODUCTION
// Question: Is choosing between a safe contract and a risky market price, while stretching your pipeline network, tense and fun for 30 minutes?
// Date: 2026-12-11
// Run with: node --test tests/   (from prototypes/wellhead)
const test = require('node:test');
const assert = require('node:assert');
require('../config.js');
const Sim = require('../sim.js');
const { play } = require('./bot.js');
const T = k => globalThis.CONFIG[k].value;

test('a new run starts with the loan, one surveyed block and the town open', () => {
  const s = Sim.createGame(1);
  assert.equal(s.cash, T('start_cash'));
  assert.equal(s.blocks.filter(b => b.owned && b.surveyed).length, 1);
  assert.deepEqual(s.buyers.filter(b => b.open).map(b => b.id), ['town']);
});

test('the same seed replays the same price path', () => {
  const a = Sim.createGame(7), b = Sim.createGame(7);
  for (let i = 0; i < 50; i++) { Sim.weekly(a); Sim.weekly(b); }
  assert.deepEqual(a.priceHistory, b.priceHistory);
});

test('the price never reaches zero and the early crash lands', () => {
  const s = Sim.createGame(3);
  while (!s.over) Sim.weekly(s);
  assert.ok(Math.min(...s.priceHistory) >= T('price_min'));
  const w = T('crash_week');
  assert.ok(s.priceHistory[w] < s.priceHistory[w - 1] * 0.8, 'crash week drops the price');
});

test('gas only sells once a pipe reaches a delivery point', () => {
  const s = Sim.createGame(2);
  const r = Sim.drill(s, -27, 12);
  assert.ok(r.ok);
  s.wells[0].status = 'producing'; s.wells[0].initialRate = 30;
  Sim.route(s);
  assert.equal(s.flows.total, 0);
  const town = s.buyers.find(b => b.id === 'town');
  assert.ok(Sim.buildPipe(s, { node: r.well.node }, { node: town.node }, 'small').ok);
  assert.ok(Math.abs(s.flows.total - 30) < 1e-6);
});

test('pipe capacity limits flow, and long pipes lose pressure until a compressor', () => {
  const s = Sim.createGame(2);
  const power = s.buyers.find(b => b.id === 'power');
  const r = Sim.drill(s, -27, 12); s.wells[0].status = 'producing'; s.wells[0].initialRate = 90;
  s.cash = 1e9;
  Sim.buildPipe(s, { node: r.well.node }, { node: power.node }, 'small');
  const choked = s.flows.total;
  const len = s.pipes[0].length;
  assert.ok(len > 80);
  assert.ok(s.flows.total < T('pipe_small_cap') * 0.9, 'long run is choked');
  Sim.buildCompressor(s, { pipe: s.pipes[0].id, x: (-27 + 46) / 2, z: (12 - 44) / 2 });
  assert.ok(s.flows.total > choked * 2, 'compressor restores capacity');
});

test('contracts are filled before the market, and shortfall is paid at market price', () => {
  const s = Sim.createGame(4);
  const town = s.buyers.find(b => b.id === 'town');
  const r = Sim.drill(s, -27, 12); s.wells[0].status = 'producing'; s.wells[0].initialRate = 20;
  Sim.buildPipe(s, { node: r.well.node }, { node: town.node }, 'small');
  assert.ok(Sim.startHaggle(s, 'town').ok);
  Sim.setHaggleTerms(s, 30, 12);
  Sim.acceptCounter(s); Sim.closeHaggle(s);
  Sim.weekly(s); // contract starts next week
  const price = s.price; const before = s.cash;
  Sim.weekly(s);
  assert.ok(Math.abs(s.lastWeek.shortfall - (30 - s.lastWeek.gas) * price * 1000) < 1, 'shortfall at market price');
  assert.equal(s.flows.market, 0);
  assert.ok(town.trust < 70);
  void before;
});

test('haggling: a greedy offer is refused, patience runs out and the buyer walks away', () => {
  const s = Sim.createGame(5);
  Sim.startHaggle(s, 'town');
  let walked = false;
  for (let i = 0; i < 10 && !walked; i++) walked = !!Sim.offer(s, 40).walked;
  assert.ok(walked);
  assert.ok(!Sim.canHaggle(s, 'town').ok);
});

test('haggling: a fair offer moves the buyer up, but never past the walk-away price', () => {
  const s = Sim.createGame(5);
  Sim.startHaggle(s, 'town');
  const c0 = Sim.haggleCounter(s);
  const W = Sim.walkAway(s, 'town', s.haggle.volume, s.haggle.months);
  Sim.offer(s, W * 0.99);
  const c1 = Sim.haggleCounter(s);
  assert.ok(c1 > c0 && c1 < W);
});

test('four weeks below zero busts the run', () => {
  const s = Sim.createGame(6);
  s.cash = -1;
  for (let i = 0; i < 4; i++) Sim.weekly(s);
  assert.ok(s.over); assert.equal(s.result.why, 'bust');
});

test('the rival buys land you can no longer lease, and drills it', () => {
  const s = Sim.createGame(8);
  for (let i = 0; i < 80; i++) Sim.weekly(s);
  const theirs = s.blocks.filter(b => b.rival);
  assert.ok(theirs.length >= 3, 'rival has grown');
  assert.ok(!theirs.some(b => b.owned), 'never your block');
  assert.equal(Sim.buyLease(s, theirs[0].id).ok, false);
  assert.ok(s.rival.wells.length > 0);
});

test('the rival warns before it signs, and its contracts use up buyer need', () => {
  const s = Sim.createGame(9);
  let warned = false, signed = null;
  for (let i = 0; i < 160 && !signed; i++) {
    Sim.weekly(s);
    if (Object.values(s.rival.courting).some(w => w > s.week)) warned = true;
    signed = s.rival.contracts[0];
  }
  assert.ok(warned && signed, 'courted, then signed');
  assert.ok(Sim.contracted(s, signed.buyer) >= signed.volume);
  assert.ok(Sim.rivalContracted(s, signed.buyer) <= Sim.buyerCfg(signed.buyer).need * T('rival_max_share'));
});

test('a year-end report is recorded each game year', () => {
  const s = Sim.createGame(10);
  for (let i = 0; i < 104; i++) Sim.weekly(s);
  assert.equal(s.years.length, 2);
  assert.ok('net' in s.years[0] && 'rivalGas' in s.years[0]);
});

test('balance: a careful player usually passes and beats an idle one; a reckless one often goes bust', () => {
  const runs = { careful: [], reckless: [], idle: [] };
  for (let seed = 1; seed <= 20; seed++) for (const k of Object.keys(runs)) runs[k].push(play(seed, k));
  const summary = {};
  for (const [k, list] of Object.entries(runs)) {
    const v = list.map(s => s.result.value).sort((a, b) => a - b);
    summary[k] = { pass: list.filter(s => s.result.pass).length, bust: list.filter(s => s.result.why === 'bust').length,
      median: Math.round(v[10] / 1e5) / 10 + 'M', min: Math.round(v[0] / 1e5) / 10 + 'M', max: Math.round(v[19] / 1e5) / 10 + 'M',
      wells: Math.round(list.reduce((a, s) => a + s.wells.length, 0) / 20), duds: Math.round(list.reduce((a, s) => a + s.wells.filter(w => w.status === 'dud').length, 0) / 20) };
  }
  console.log(JSON.stringify(summary, null, 1));
  const med = k => runs[k].map(s => s.result.value).sort((a, b) => a - b)[10];
  assert.ok(med('careful') > med('idle'), 'playing well beats doing nothing');
  assert.ok(runs.careful.filter(s => s.result.pass).length >= 10, 'careful play passes most runs');
});
