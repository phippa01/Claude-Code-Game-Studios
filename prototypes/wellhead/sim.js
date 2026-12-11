// PROTOTYPE - NOT FOR PRODUCTION
// Question: Is choosing between a safe contract and a risky market price, while stretching your pipeline network, tense and fun for 30 minutes?
// Date: 2026-12-11
//
// Wellhead's rules, with no drawing and no browser code: plain data in, plain data out.
// The 3D view (world.js) and the screens (ui.js) only read `state` and call the actions below.
// Every number comes from CONFIG through `tune.<name>`; every random roll comes from the
// seeded rng stored inside the state, so the same seed and the same clicks replay the same run.
// Words follow design/GLOSSARY.md (lease block, survey, dud, shut in, contract, shortfall...).
(function (root) {
  'use strict';
  const CONFIG = root.CONFIG || (typeof require !== 'undefined' ? require('./config.js') : null);
  const tune = new Proxy({}, { get: (_, k) => CONFIG[k].value });

  // ---- Random numbers: mulberry32, its position kept in state so a run is replayable ----
  function rng(s) {
    s.rngState = (s.rngState + 0x6D2B79F5) | 0;
    let t = Math.imul(s.rngState ^ (s.rngState >>> 15), s.rngState | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function gauss(s) { // a bell-curve roll, mean 0, spread 1
    const u = Math.max(1e-9, rng(s)), v = rng(s);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  // A fixed hash for the map: the same basin every run (decision 0011), whatever the seed.
  function hash2(i, j, k) {
    let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (((h ^ (h >>> 16)) >>> 0) % 100000) / 100000;
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const WEEKS_PER_MONTH = 52 / 12;

  // ---- The basin ----
  const map = () => CONFIG.map;
  const blockSize = () => map().size_km / map().blocks;
  function blockOf(x, z) {
    const half = map().size_km / 2, n = map().blocks, bs = blockSize();
    const i = Math.floor((x + half) / bs), j = Math.floor((z + half) / bs);
    if (i < 0 || j < 0 || i >= n || j >= n) return null;
    return j * n + i;
  }
  function blockBounds(id) {
    const n = map().blocks, bs = blockSize(), half = map().size_km / 2;
    const i = id % n, j = Math.floor(id / n);
    return { x0: -half + i * bs, z0: -half + j * bs, x1: -half + (i + 1) * bs, z1: -half + (j + 1) * bs, i, j };
  }
  /** Gas strength 0..1 at a point: the strongest pocket's pull there. Hidden from the player. */
  function gasStrength(x, z) {
    let best = 0;
    for (const p of map().pockets) {
      const d2 = (x - p.x) ** 2 + (z - p.z) ** 2;
      best = Math.max(best, p.rich * Math.exp(-d2 / (2 * p.r * p.r)));
    }
    return best;
  }
  /** The true chance that a well drilled here finds gas. */
  function trueChance(x, z) { return clamp(0.04 + 0.86 * gasStrength(x, z), 0.03, 0.92); }
  /** What a survey shows at a point: the true chance plus a fixed, smooth error (never a certainty). */
  function surveyChance(x, z) {
    const cell = 4; // km between error points, blended smoothly
    const gx = x / cell, gz = z / cell, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
    const n = (a, b) => hash2(a, b, 7) * 2 - 1;
    const e = (n(i, j) * (1 - fx) + n(i + 1, j) * fx) * (1 - fz) + (n(i, j + 1) * (1 - fx) + n(i + 1, j + 1) * fx) * fz;
    return clamp(trueChance(x, z) + e * tune.survey_noise, 0.02, 0.95);
  }
  function leasePrice(id) {
    const b = blockBounds(id);
    let sum = 0, k = 0;
    for (let x = b.x0 + 2; x < b.x1; x += 4) for (let z = b.z0 + 2; z < b.z1; z += 4) { sum += gasStrength(x, z); k++; }
    const gassy = Math.min(1, (sum / k) * 3);
    const wobble = 0.85 + 0.3 * hash2(b.i, b.j, 3);
    return Math.round((tune.lease_price_base + tune.lease_price_gas * gassy) * wobble / 50000) * 50000;
  }

  // ---- A new run ----
  function createGame(seed) {
    const n = map().blocks;
    const [si, sj] = map().start_block;
    const startBlock = sj * n + si;
    const s = {
      seed: seed >>> 0, rngState: seed | 0,
      week: 0, weekProgress: 0, over: false, result: null,
      cash: tune.start_cash, loan: tune.start_loan, loanRate: tune.loan_rate,
      loan2Taken: false, loan2Balance: 0, weeksNegative: 0,
      price: tune.price_start, priceHistory: [tune.price_start], cashHistory: [tune.start_cash],
      blocks: [], wells: [], nodes: [], pipes: [], compressors: [], contracts: [],
      buyers: [], shocks: [], headlines: [], log: [],
      lastWeek: null, nextId: 1, years: [], year: freshYear(), reactions: [], firstGas: false, haggle: null,
      flows: { pipes: {}, wells: {}, contract: {}, atGate: {}, total: 0, market: 0 }, pressure: {},
      best: null,
    };
    for (let id = 0; id < n * n; id++) {
      s.blocks.push({ id, owned: id === startBlock, surveyed: id === startBlock, price: leasePrice(id), rival: false });
    }
    const [ri, rj] = map().rival_block;
    s.blocks[rj * n + ri].rival = true;
    s.rival = { name: map().rival_name, wells: [], contracts: [], nextLease: tune.rival_start_week + 2, nextDrill: tune.rival_start_week,
      nextBid: tune.rival_start_week + 6, courting: {}, gas: 0, lastWeekGas: 0 };
    for (const b of CONFIG.buyers) {
      const node = addNode(s, 'delivery', b.x, b.z, b.id);
      s.buyers.push({ id: b.id, node: node.id, trust: b.trust, open: !!b.openAtStart, cooldown: 0,
        delivered: 0, shortWeeks: 0 });
    }
    // The early crash the brief asks for, with its headline two weeks ahead.
    scheduleShock(s, tune.crash_week, -tune.crash_size, true);
    planShocks(s, 1);
    route(s);
    note(s, 'Welcome to the basin. The bank has lent you ' + money(tune.start_loan) + '. Your first lease block is surveyed for free.');
    return s;
  }

  function freshYear() { return { contract: 0, market: 0, shortfall: 0, opex: 0, interest: 0, net: 0, gas: 0, shortWeeks: 0, wellsDrilled: 0, duds: 0, contracts: 0, spent: 0 }; }
  function addNode(s, kind, x, z, ref) {
    const node = { id: s.nextId++, kind, x, z, ref: ref ?? null };
    s.nodes.push(node);
    return node;
  }
  const nodeById = (s, id) => s.nodes.find(n => n.id === id);
  const buyerCfg = id => CONFIG.buyers.find(b => b.id === id);
  /** A buyer speaks: shown in the log and as a speech bubble over its plant on the map. */
  function react(s, buyerId, text, tone) {
    note(s, buyerCfg(buyerId).name + ': "' + text + '"', tone);
    s.reactions.push({ buyer: buyerId, text, tone, week: s.week, id: s.nextId++ });
    if (s.reactions.length > 20) s.reactions.shift();
  }
  function note(s, text, tone) { s.log.push({ week: s.week, text, tone: tone || 'info' }); if (s.log.length > 60) s.log.shift(); }
  function money(v) {
    const a = Math.abs(v), sign = v < 0 ? '-' : '';
    if (a >= 1e6) return sign + '$' + (a / 1e6).toFixed(a >= 1e8 ? 0 : 1) + 'M';
    if (a >= 1e3) return sign + '$' + Math.round(a / 1e3) + 'k';
    return sign + '$' + Math.round(a);
  }
  function spend(s, amount, what) {
    if (s.cash < amount) return { ok: false, reason: 'Not enough cash for ' + what + ' (' + money(amount) + ').' };
    s.cash -= amount;
    return { ok: true };
  }

  // ---- Market price and headlines ----
  const UP = [
    'Cold snap forecast for the east coast: heating demand set to jump',
    'Coal plant outage puts pressure on gas supply',
    'LNG export terminal restarts and starts buying domestic gas',
    'Major offshore field reports a production fault',
    'Heatwave tipped to drive record air-conditioning load',
  ];
  const DOWN = [
    'Mild winter forecast trims heating demand',
    'New offshore field comes online ahead of schedule',
    'Smelter announces a temporary shutdown',
    'LNG ship delays leave surplus gas in the domestic market',
    'Big solar farm connects early, easing gas-fired power demand',
  ];
  function scheduleShock(s, week, size, accurate) {
    const lead = 1 + Math.floor(rng(s) * 2); // the headline lands one or two weeks ahead
    const truthful = accurate || rng(s) < tune.headline_accuracy;
    const saysUp = truthful ? size > 0 : size <= 0;
    const pool = saysUp ? UP : DOWN;
    s.shocks.push({ week, size });
    s.headlines.push({ week: Math.max(0, week - lead), text: pool[Math.floor(rng(s) * pool.length)], up: saysUp, shown: false });
  }
  function planShocks(s, from) {
    let w = from;
    while (w < tune.run_weeks) {
      w += Math.max(3, Math.round(tune.shock_every_weeks * (0.5 + rng(s))));
      if (Math.abs(w - tune.crash_week) < 5 || w >= tune.run_weeks) continue;
      const mag = tune.shock_min + rng(s) * (tune.shock_max - tune.shock_min);
      scheduleShock(s, w, rng(s) < 0.5 ? mag : -mag, false);
    }
    s.headlines.sort((a, b) => a.week - b.week);
  }
  function movePrice(s) {
    let p = s.price;
    p += (tune.price_base - p) * tune.price_reversion;
    p *= 1 + gauss(s) * tune.price_noise;
    for (const sh of s.shocks) if (sh.week === s.week) p *= 1 + sh.size;
    s.price = clamp(p, tune.price_min, tune.price_max);
  }
  function refPrice(s) { // what buyers think gas is worth: recent prices, pulled toward the long-run norm
    const h = s.priceHistory.slice(-tune.ref_price_weeks);
    const avg = h.reduce((a, b) => a + b, 0) / h.length;
    return 0.6 * avg + 0.4 * tune.price_base;
  }

  // ---- Land, surveys and drilling ----
  function buyLease(s, blockId) {
    const b = s.blocks[blockId];
    if (!b) return { ok: false, reason: 'Outside the basin.' };
    if (b.owned) return { ok: false, reason: 'You already own this lease block.' };
    if (b.rival) return { ok: false, reason: map().rival_name + ' owns this lease block.' };
    const r = spend(s, b.price, 'this lease block'); if (!r.ok) return r;
    b.owned = true;
    note(s, 'Bought a lease block for ' + money(b.price) + '.');
    return { ok: true };
  }
  function survey(s, blockId) {
    const b = s.blocks[blockId];
    if (!b || !b.owned) return { ok: false, reason: 'Buy the lease block before surveying it.' };
    if (b.surveyed) return { ok: false, reason: 'Already surveyed.' };
    const r = spend(s, tune.survey_cost, 'a survey'); if (!r.ok) return r;
    b.surveyed = true;
    note(s, 'Survey complete: the heat map shows the gas chance across the block.');
    return { ok: true };
  }
  function canDrillAt(s, x, z) {
    const id = blockOf(x, z);
    if (id === null) return { ok: false, reason: 'Outside the basin.' };
    if (!s.blocks[id].owned) return { ok: false, reason: s.blocks[id].rival ? map().rival_name + ' owns this lease block.' : 'You need to own this lease block to drill here.' };
    for (const w of s.wells) if (Math.hypot(w.x - x, w.z - z) < tune.well_spacing_km) return { ok: false, reason: 'Too close to another well.' };
    for (const n of s.nodes) if (n.kind !== 'junction' && n.kind !== 'well' && Math.hypot(n.x - x, n.z - z) < 2) return { ok: false, reason: 'Too close to a building.' };
    return { ok: true, block: id };
  }
  function drill(s, x, z) {
    const c = canDrillAt(s, x, z); if (!c.ok) return c;
    const r = spend(s, tune.drill_cost, 'drilling'); if (!r.ok) return r;
    const node = addNode(s, 'well', x, z);
    const well = { id: node.id, node: node.id, x, z, status: 'drilling', weeksLeft: tune.drill_weeks,
      initialRate: 0, cum: 0, rate: 0, firstGasWeek: null };
    node.ref = well.id;
    s.wells.push(well); s.year.wellsDrilled++; s.year.spent += tune.drill_cost;
    note(s, 'Rig moving in. Drilling takes ' + tune.drill_weeks + ' weeks.');
    return { ok: true, well };
  }
  /** Output a well could send this week, after decline (based on gas already produced). */
  function wellPotential(w) {
    if (w.status !== 'producing') return 0;
    return w.initialRate * Math.exp(-w.cum / (w.initialRate * tune.decline_weeks));
  }
  function setShutIn(s, wellId, shut) {
    const w = s.wells.find(x => x.id === wellId);
    if (!w || (w.status !== 'producing' && w.status !== 'shut')) return { ok: false, reason: 'Only a producing well can be shut in.' };
    w.status = shut ? 'shut' : 'producing';
    return { ok: true };
  }
  function finishDrilling(s, w) {
    const chance = trueChance(w.x, w.z);
    if (rng(s) < chance) {
      const k = gasStrength(w.x, w.z) * (0.75 + 0.5 * rng(s));
      w.initialRate = Math.round(clamp(tune.well_rate_min + (tune.well_rate_max - tune.well_rate_min) * k, tune.well_rate_min, tune.well_rate_max * 1.15));
      w.status = 'producing'; w.firstGasWeek = s.week;
      note(s, 'Gas! The new well tests at ' + w.initialRate + ' TJ a week.', 'good');
      if (!s.firstGas) {
        s.firstGas = true;
        for (const b of s.buyers) if (!b.open) b.open = true;
        note(s, 'Word is out that you are a producer. The fertiliser plant and the power station will now talk contracts.', 'good');
      }
    } else {
      w.status = 'dud'; s.year.duds++;
      note(s, 'Dud. The well found no gas worth producing; the ' + money(tune.drill_cost) + ' is lost.', 'bad');
    }
  }

  // ---- Pipes and compressors ----
  function pipeCost(len, size) { return len * (size === 'large' ? tune.pipe_large_cost_km : tune.pipe_small_cost_km); }
  /** Split a pipe at a point, putting a junction there. Returns the new node. */
  function splitPipe(s, pipeId, x, z, kind) {
    const p = s.pipes.find(q => q.id === pipeId); if (!p) return null;
    const a = nodeById(s, p.a), b = nodeById(s, p.b);
    const node = addNode(s, kind || 'junction', x, z);
    s.pipes = s.pipes.filter(q => q.id !== pipeId);
    const share = dist(a, node) / Math.max(0.001, p.length);
    s.pipes.push({ id: s.nextId++, a: a.id, b: node.id, size: p.size, length: dist(a, node), cost: p.cost * share });
    s.pipes.push({ id: s.nextId++, a: node.id, b: b.id, size: p.size, length: dist(node, b), cost: p.cost * (1 - share) });
    return node;
  }
  /**
   * Lay a pipe. `from` and `to` are each { node } (an existing well, junction, compressor or
   * delivery point), { pipe, x, z } (tee into an existing pipe) or { x, z } (a new junction).
   */
  function buildPipe(s, from, to, size) {
    const pa = endPoint(from), pb = endPoint(to);
    if (!pa || !pb) return { ok: false, reason: 'Pick where the pipe starts and ends.' };
    const len = Math.hypot(pa.x - pb.x, pa.z - pb.z);
    if (len < 0.5) return { ok: false, reason: 'That pipe is too short.' };
    if (from.pipe && to.pipe && from.pipe === to.pipe) return { ok: false, reason: 'Both ends are on the same pipe.' };
    if (from.node && to.node && from.node === to.node) return { ok: false, reason: 'A pipe needs two ends.' };
    if (from.node && to.node && s.pipes.some(p => (p.a === from.node && p.b === to.node) || (p.b === from.node && p.a === to.node)))
      return { ok: false, reason: 'Those two points are already joined.' };
    const cost = pipeCost(len, size);
    const r = spend(s, cost, 'this pipe'); if (!r.ok) return r;
    const a = resolve(s, from), b = resolve(s, to);
    const pipe = { id: s.nextId++, a: a.id, b: b.id, size, length: len, cost };
    s.pipes.push(pipe);
    route(s);
    return { ok: true, pipe, cost };
    function endPoint(e) { if (!e) return null; if (e.node) return nodeById(s, e.node); return { x: e.x, z: e.z }; }
  }
  function resolve(s, e) {
    if (e.node) return nodeById(s, e.node);
    if (e.pipe) return splitPipe(s, e.pipe, e.x, e.z);
    return addNode(s, 'junction', e.x, e.z);
  }
  function buildCompressor(s, at) {
    if (at.node) {
      const n = nodeById(s, at.node);
      if (!n || n.kind !== 'junction') return { ok: false, reason: 'A compressor goes on open ground, a pipe or a junction.' };
    }
    const r = spend(s, tune.compressor_cost, 'a compressor'); if (!r.ok) return r;
    let node;
    if (at.node) { node = nodeById(s, at.node); node.kind = 'compressor'; }
    else if (at.pipe) node = splitPipe(s, at.pipe, at.x, at.z, 'compressor');
    else node = addNode(s, 'compressor', at.x, at.z);
    s.compressors.push({ id: node.id, node: node.id, cost: tune.compressor_cost });
    route(s);
    note(s, 'Compressor station built. Pipes near it run at full capacity again.');
    return { ok: true, node };
  }
  /** Sell a pipe for scrap (no refund) so the network can be re-laid. */
  function removePipe(s, pipeId) {
    const before = s.pipes.length;
    s.pipes = s.pipes.filter(p => p.id !== pipeId);
    if (s.pipes.length === before) return { ok: false, reason: 'No pipe there.' };
    route(s);
    return { ok: true };
  }

  /** Pipe distance from every node to the nearest well or compressor (pressure source). */
  function pressureDistances(s) {
    const d = {};
    const adj = adjacency(s);
    const open = [];
    for (const n of s.nodes) {
      const isSource = n.kind === 'compressor' || (n.kind === 'well' && wellOf(s, n.id)?.status === 'producing');
      d[n.id] = isSource ? 0 : Infinity;
      if (isSource) open.push(n.id);
    }
    while (open.length) { // small graphs: a simple Dijkstra
      open.sort((a, b) => d[a] - d[b]);
      const u = open.shift();
      for (const e of adj[u] || []) {
        const nd = d[u] + e.len;
        if (nd < d[e.to]) { d[e.to] = nd; open.push(e.to); }
      }
    }
    return d;
  }
  const wellOf = (s, nodeId) => s.wells.find(w => w.node === nodeId);
  function adjacency(s) {
    const adj = {};
    for (const p of s.pipes) {
      (adj[p.a] = adj[p.a] || []).push({ to: p.b, len: p.length, pipe: p });
      (adj[p.b] = adj[p.b] || []).push({ to: p.a, len: p.length, pipe: p });
    }
    return adj;
  }
  /** Pressure share for a pipe: 1 near a well or compressor, falling with distance beyond the free run. */
  function pressureShare(s, p, d) {
    const far = Math.max(d[p.a], d[p.b]);
    if (!isFinite(far)) return 1;
    return clamp(1 - Math.max(0, far - tune.pressure_free_km) * tune.pressure_loss_per_km, tune.pressure_min, 1);
  }
  function capacity(p) { return p.size === 'large' ? tune.pipe_large_cap : tune.pipe_small_cap; }

  /**
   * Route this week's gas: maximum flow from producing wells to delivery points, filling
   * contracts first and the market second. Stores flows on state for the view and settlement.
   */
  function route(s) {
    const d = pressureDistances(s);
    s.pressure = {};
    for (const p of s.pipes) s.pressure[p.id] = pressureShare(s, p, d);
    // Build a flow graph. Node ids: 'S' source, 'T' sink, numbers for map nodes, 'c<id>'/'m<id>' for buyer outlets.
    const cap = new Map(); const adj = new Map();
    const key = (u, v) => u + '>' + v;
    const addEdge = (u, v, c) => {
      cap.set(key(u, v), (cap.get(key(u, v)) || 0) + c);
      if (!cap.has(key(v, u))) cap.set(key(v, u), 0);
      if (!adj.has(u)) adj.set(u, new Set()); if (!adj.has(v)) adj.set(v, new Set());
      adj.get(u).add(v); adj.get(v).add(u);
    };
    for (const w of s.wells) if (w.status === 'producing') addEdge('S', w.node, wellPotential(w));
    for (const p of s.pipes) { const c = capacity(p) * s.pressure[p.id]; addEdge(p.a, p.b, c); addEdge(p.b, p.a, c); }
    const due = {};
    for (const c of activeContracts(s)) due[c.buyer] = (due[c.buyer] || 0) + c.volume;
    for (const b of s.buyers) if (due[b.id]) addEdge(b.node, 'T', due[b.id]);
    const flowAll = () => { while (true) { const f = augment(); if (f <= 1e-9) break; } };
    function augment() { // one shortest augmenting path (Edmonds-Karp)
      const prev = new Map([['S', null]]); const q = ['S'];
      while (q.length && !prev.has('T')) {
        const u = q.shift();
        for (const v of adj.get(u) || []) if (!prev.has(v) && cap.get(key(u, v)) > 1e-9) { prev.set(v, u); q.push(v); }
      }
      if (!prev.has('T')) return 0;
      let f = Infinity;
      for (let v = 'T'; prev.get(v) !== null; v = prev.get(v)) f = Math.min(f, cap.get(key(prev.get(v), v)));
      for (let v = 'T'; prev.get(v) !== null; v = prev.get(v)) {
        const u = prev.get(v);
        cap.set(key(u, v), cap.get(key(u, v)) - f); cap.set(key(v, u), cap.get(key(v, u)) + f);
      }
      return f;
    }
    if (adj.has('S') && adj.has('T')) flowAll();
    // Contract flow per buyer = what went down its contract edge so far.
    const contractFlow = {};
    for (const b of s.buyers) if (due[b.id]) contractFlow[b.id] = due[b.id] - cap.get(key(b.node, 'T'));
    // Then everything else goes to the market at any delivery point the network reaches.
    const before = {};
    for (const b of s.buyers) { before[b.id] = (cap.get(key(b.node, 'T')) || 0) + 1e9; addEdge(b.node, 'T', 1e9); }
    if (adj.has('S')) flowAll();
    const atGate = {};
    for (const b of s.buyers) atGate[b.id] = Math.max(0, before[b.id] - cap.get(key(b.node, 'T')) + (due[b.id] ? (contractFlow[b.id] || 0) : 0) - 0);
    // Read the flows back.
    const wells = {}, pipes = {};
    let total = 0;
    for (const w of s.wells) if (w.status === 'producing') {
      const pot = wellPotential(w), left = cap.get(key('S', w.node)) || 0;
      wells[w.id] = { potential: pot, flow: Math.max(0, pot - left) }; total += wells[w.id].flow;
    }
    for (const p of s.pipes) {
      const c = capacity(p) * s.pressure[p.id];
      // net flow a->b: capacity used on a->b minus on b->a (both started at c)
      const ab = c - cap.get(key(p.a, p.b)), ba = c - cap.get(key(p.b, p.a));
      const net = (ab - ba) / 2;
      pipes[p.id] = { flow: Math.abs(net), dir: net >= 0 ? 1 : -1, cap: c, share: s.pressure[p.id] };
    }
    const delivered = {};
    for (const b of s.buyers) delivered[b.id] = contractFlow[b.id] || 0;
    s.flows = { wells, pipes, total, contract: delivered, atGate, market: Math.max(0, total - Object.values(delivered).reduce((a, b) => a + b, 0)) };
    return s.flows;
  }

  // ---- Contracts and haggling ----
  const activeContracts = s => s.contracts.filter(c => c.start <= s.week && c.end > s.week);
  function contracted(s, buyerId) { // weekly volume tied up with this buyer, now or signed for later
    return [...s.contracts, ...s.rival.contracts].filter(c => c.buyer === buyerId && c.end > s.week).reduce((a, c) => a + c.volume, 0);
  }
  function rivalContracted(s, buyerId) { return s.rival.contracts.filter(c => c.buyer === buyerId && c.end > s.week).reduce((a, c) => a + c.volume, 0); }
  function monthsLeft(s) { return Math.floor((tune.run_weeks - s.week - 1) / WEEKS_PER_MONTH); }
  /** The buyer's hidden walk-away price for these terms. */
  function walkAway(s, buyerId, volume, months) {
    const cfg = buyerCfg(buyerId), b = s.buyers.find(x => x.id === buyerId);
    // A positive slope pays more for longer deals; a negative one pays less the further from the preferred length.
    const lf = cfg.lengthSlope > 0 ? 1 + cfg.lengthSlope * (months - 12) / 6 : 1 + cfg.lengthSlope * Math.abs(months - cfg.prefMonths) / 6;
    const volF = 1 - 0.08 * (volume / cfg.need);
    const trustF = 0.82 + 0.18 * (b.trust / 100);
    const rivalF = (s.rival.courting[buyerId] || 0) > s.week ? tune.rival_pressure : 1; // they have another offer on the table
    return refPrice(s) * cfg.premium * lf * volF * trustF * rivalF;
  }
  function canHaggle(s, buyerId) {
    const b = s.buyers.find(x => x.id === buyerId);
    if (!b) return { ok: false, reason: 'No such buyer.' };
    if (!b.open) return { ok: false, reason: 'They won\'t talk until you have produced your first gas.' };
    if (b.cooldown > 0) return { ok: false, reason: 'They walked away. Try again in ' + b.cooldown + ' weeks.' };
    if (contracted(s, buyerId) >= buyerCfg(buyerId).need - 0.5) return { ok: false, reason: 'Their need is fully contracted until a contract ends.' };
    if (monthsLeft(s) < 6) return { ok: false, reason: 'Too little of the run is left for a 6-month contract.' };
    return { ok: true };
  }
  function startHaggle(s, buyerId) {
    const c = canHaggle(s, buyerId); if (!c.ok) return c;
    const cfg = buyerCfg(buyerId), b = s.buyers.find(x => x.id === buyerId);
    const free = cfg.need - contracted(s, buyerId);
    const months = clamp(cfg.prefMonths, 6, Math.min(24, monthsLeft(s)));
    const volume = Math.max(5, Math.min(free, Math.round(free / 2 / 5) * 5 || free));
    const patience = cfg.patience + (b.trust >= 80 ? 1 : 0) - (b.trust < 40 ? 1 : 0);
    s.haggle = { buyer: buyerId, give: tune.haggle_open_share, patience, maxPatience: patience,
      volume, months, lastOffer: null, said: null, done: false };
    const counter = haggleCounter(s);
    s.haggle.said = 'We could do ' + priceText(counter) + ' for ' + volume + ' TJ a week over ' + months + ' months.';
    return { ok: true };
  }
  function priceText(p) { return '$' + p.toFixed(2) + '/GJ'; }
  /** The buyer's current counter-offer for the terms on the table. */
  function haggleCounter(s) {
    const h = s.haggle; if (!h) return 0;
    return h.give * walkAway(s, h.buyer, h.volume, h.months);
  }
  function setHaggleTerms(s, volume, months) {
    const h = s.haggle; if (!h) return { ok: false };
    const cfg = buyerCfg(h.buyer);
    h.volume = clamp(Math.round(volume), 5, Math.max(5, cfg.need - contracted(s, h.buyer)));
    h.months = clamp(Math.round(months), 6, Math.min(24, monthsLeft(s)));
    return { ok: true };
  }
  /** Offer a price per GJ. The buyer accepts, counters, or walks away. */
  function offer(s, price) {
    const h = s.haggle; if (!h || h.done) return { ok: false, reason: 'No haggle open.' };
    const W = walkAway(s, h.buyer, h.volume, h.months);
    const C = h.give * W;
    h.lastOffer = price;
    if (price <= C + 1e-6) return sign(s, price, price < C * 0.97 ? 'Done. Happy to lock that in.' : 'Deal. We\'ll draw up the papers.');
    if (price <= W) {
      const newC = C + (price - C) * tune.haggle_meet_share;
      h.give = newC / W;
      h.patience -= 1;
      const gap = (price - newC) / Math.max(0.01, price);
      h.said = gap < 0.03 ? 'We\'re very close. ' + priceText(newC) + ' and we shake hands.'
        : 'We can stretch to ' + priceText(newC) + ', not more.';
    } else {
      h.give = h.give + (1 - h.give) * 0.15;
      const insult = price > W * (1 + tune.insult_over);
      h.patience -= insult ? 2 : 1;
      h.said = insult ? 'That\'s not a serious number. ' + priceText(h.give * W) + ' is where we are.'
        : 'That\'s past what we can pay. We could go to ' + priceText(h.give * W) + '.';
    }
    if (h.patience <= 0) {
      const b = s.buyers.find(x => x.id === h.buyer);
      b.cooldown = tune.walkaway_cooldown_weeks; b.trust = Math.max(0, b.trust - 2);
      h.done = true; h.walked = true;
      h.said = 'We\'re done for now. Come back in a few weeks.';
      note(s, buyerCfg(h.buyer).name + ' walked away from the table.', 'bad');
      return { ok: true, walked: true };
    }
    return { ok: true, counter: h.give * W };
  }
  function acceptCounter(s) {
    const h = s.haggle; if (!h || h.done) return { ok: false };
    return sign(s, haggleCounter(s), 'Glad we could agree.');
  }
  function sign(s, price, line) {
    const h = s.haggle;
    const weeks = Math.round(h.months * WEEKS_PER_MONTH);
    const start = s.week + 1;
    const c = { id: s.nextId++, buyer: h.buyer, price: Math.round(price * 100) / 100, volume: h.volume, months: h.months,
      start, end: Math.min(tune.run_weeks, start + weeks), delivered: 0, short: 0 };
    s.contracts.push(c); s.year.contracts++;
    h.done = true; h.signed = c; h.said = line;
    react(s, h.buyer, ['Pleasure doing business. We\'ll expect the first gas next week.', 'Good. Don\'t leave us short.', 'Signed. Our engineers are already counting on it.'][Math.floor(rng(s) * 3)], 'good');
    note(s, 'Signed with ' + buyerCfg(h.buyer).name + ': ' + c.volume + ' TJ/week at ' + priceText(c.price) + ' for ' + c.months + ' months.', 'good');
    return { ok: true, contract: c };
  }
  function closeHaggle(s) { s.haggle = null; return { ok: true }; }

  // ---- The bank ----
  function repay(s, amount) {
    const owed = s.loan + s.loan2Balance;
    const pay = Math.min(amount ?? tune.repay_step, owed, Math.max(0, s.cash));
    if (pay <= 0) return { ok: false, reason: owed <= 0 ? 'Nothing owed.' : 'No cash to repay with.' };
    s.cash -= pay;
    // the dearer loan goes first
    const p2 = Math.min(pay, s.loan2Balance); s.loan2Balance -= p2; s.loan -= pay - p2;
    if (s.loan + s.loan2Balance <= 0.5) { s.loan = 0; s.loan2Balance = 0; note(s, 'The bank loan is fully repaid. That is the pass mark.', 'good'); }
    return { ok: true, paid: pay };
  }
  function takeLoan2(s) {
    if (s.loan2Taken) return { ok: false, reason: 'The bank will only lend once more.' };
    s.loan2Taken = true; s.loan2Balance = tune.loan2_amount; s.cash += tune.loan2_amount;
    note(s, 'Second loan of ' + money(tune.loan2_amount) + ' taken at ' + (tune.loan2_rate * 100).toFixed(1) + '% a year.', 'warn');
    return { ok: true };
  }
  const debt = s => s.loan + s.loan2Balance;

  // ---- Company value (the score, decision 0004): the same formula every run ----
  function companyValue(s) {
    let wells = 0, pipes = 0, comps = 0;
    for (const w of s.wells) if (w.status === 'producing' || w.status === 'shut')
      wells += tune.well_value_share * tune.drill_cost * (wellPotential({ ...w, status: 'producing' }) / w.initialRate);
    for (const p of s.pipes) pipes += tune.salvage_share * p.cost;
    for (const c of s.compressors) comps += tune.salvage_share * c.cost;
    const total = s.cash + wells + pipes + comps - debt(s);
    return { cash: s.cash, wells, pipes: pipes + comps, debt: debt(s), total };
  }

  // ---- One game week ----
  function weekly(s) {
    if (s.over) return;
    route(s);
    const f = s.flows;
    const ledger = { contract: 0, market: 0, shortfall: 0, opex: 0, interest: 0, gas: f.total };
    // Contracts in the order they were signed share each buyer's delivered gas.
    const got = { ...f.contract };
    for (const c of activeContracts(s)) {
      const give = Math.min(c.volume, got[c.buyer] || 0);
      got[c.buyer] = (got[c.buyer] || 0) - give;
      const short = c.volume - give;
      c.delivered += give; c.short += short;
      ledger.contract += give * c.price * 1000;
      ledger.shortfall += short * s.price * 1000;
      const b = s.buyers.find(x => x.id === c.buyer);
      if (short > 0.05) {
        b.trust = Math.max(0, b.trust - tune.trust_shortfall_loss * (0.5 + short / c.volume));
        b.shortWeeks++; s.year.shortWeeks++;
        if (!b.lastComplaint || s.week - b.lastComplaint > 3) {
          b.lastComplaint = s.week;
          const lines = short / c.volume > 0.6 ? ['You promised gas and sent almost none. We are looking at other suppliers.', 'Our gate is nearly empty. This is not what we signed.']
            : ['We were ' + Math.round(short) + ' TJ short this week. Don\'t make a habit of it.', 'Short again. We\'re paying the market price for your gap, and so are you.'];
          react(s, c.buyer, lines[Math.floor(rng(s) * lines.length)], 'bad');
        }
      } else {
        b.trust = Math.min(100, b.trust + tune.trust_weekly_gain);
        if (c.end === s.week + 1) { b.trust = Math.min(100, b.trust + 5); react(s, c.buyer, 'Contract delivered in full. Thank you, we would sign with you again.', 'good'); }
      }
    }
    ledger.market = f.market * s.price * 1000;
    for (const w of s.wells) {
      if (w.status === 'producing') { ledger.opex += tune.well_opex; w.cum += f.wells[w.id]?.flow || 0; w.rate = f.wells[w.id]?.flow || 0; }
      else if (w.status === 'shut') { ledger.opex += tune.shutin_opex; w.rate = 0; }
    }
    ledger.opex += s.compressors.length * tune.compressor_opex;
    ledger.interest = (s.loan * s.loanRate + s.loan2Balance * tune.loan2_rate) / 52;
    ledger.net = ledger.contract + ledger.market - ledger.shortfall - ledger.opex - ledger.interest;
    s.cash += ledger.net;
    s.lastWeek = ledger;
    for (const k of ['contract', 'market', 'shortfall', 'opex', 'interest', 'net', 'gas']) s.year[k] += ledger[k];
    if (ledger.shortfall > 0) note(s, 'Shortfall: you paid ' + money(ledger.shortfall) + ' for contract gas you could not deliver.', 'bad');

    // Drilling, buyers, the price, the clock.
    for (const w of s.wells) if (w.status === 'drilling' && --w.weeksLeft <= 0) finishDrilling(s, w);
    for (const b of s.buyers) if (b.cooldown > 0) b.cooldown--;
    for (const c of s.contracts) if (c.end === s.week + 1) note(s, 'Contract with ' + buyerCfg(c.buyer).name + ' ends this week.', 'info');
    s.week++;
    rivalTurn(s);
    if (s.week % 52 === 0) {
      s.years.push({ ...s.year, number: s.week / 52, cashEnd: s.cash, debtEnd: debt(s), value: companyValue(s).total,
        rivalGas: s.rival.lastWeekGas, rivalBlocks: s.blocks.filter(b => b.rival).length, rivalWells: s.rival.wells.filter(w => w.status === 'producing').length,
        rivalContracted: s.rival.contracts.filter(c => c.end > s.week).reduce((a, c) => a + c.volume, 0),
        youContracted: s.contracts.filter(c => c.end > s.week).reduce((a, c) => a + c.volume, 0) });
      s.year = freshYear();
    }
    movePrice(s);
    s.priceHistory.push(s.price); s.cashHistory.push(s.cash);
    for (const h of s.headlines) if (!h.shown && h.week <= s.week) { h.shown = true; h.shownWeek = s.week; }

    // The bank: four weeks in a row below zero and the loan is called in.
    s.weeksNegative = s.cash < 0 ? s.weeksNegative + 1 : 0;
    if (s.weeksNegative >= tune.callin_weeks) return endRun(s, 'bust');
    if (s.cash < 0) note(s, 'Cash is below zero. The bank calls in the loan after ' + tune.callin_weeks + ' weeks in a row (' + s.weeksNegative + ' so far).', 'bad');
    if (s.week >= tune.run_weeks) return endRun(s, 'end');
    route(s);
  }
  // ---- The rival: Gidgee Energy. No cash to run out of (decision 0016); it moves on a schedule ----
  function rivalTurn(s) {
    const R = s.rival, n = map().blocks;
    if (s.week < tune.rival_start_week) return;
    const jitter = base => Math.max(1, Math.round(base * (0.6 + 0.8 * rng(s))));
    // wells drilled, decline and production
    let gas = 0;
    for (const w of R.wells) {
      if (w.status === 'drilling' && --w.weeksLeft <= 0) {
        if (rng(s) < trueChance(w.x, w.z)) {
          const k = gasStrength(w.x, w.z) * (0.75 + 0.5 * rng(s));
          w.initialRate = Math.round(clamp(tune.well_rate_min + (tune.well_rate_max - tune.well_rate_min) * k, tune.well_rate_min, tune.well_rate_max * 1.15));
          w.status = 'producing';
        } else w.status = 'dud';
      }
      if (w.status === 'producing') { const r = wellPotential(w); w.rate = r; w.cum += r; gas += r; }
    }
    R.lastWeekGas = gas;
    // lease race
    const mine = s.blocks.filter(b => b.rival);
    if (s.week >= R.nextLease && mine.length < tune.rival_max_blocks) {
      R.nextLease = s.week + jitter(tune.rival_lease_every);
      const free = s.blocks.filter(b => !b.owned && !b.rival);
      const near = b => mine.some(o => Math.abs(o.id % n - b.id % n) + Math.abs(Math.floor(o.id / n) - Math.floor(b.id / n)) === 1);
      const pool = rng(s) < tune.rival_jump_chance ? free : free.filter(near);
      const scored = pool.map(b => ({ b, v: b.price * (0.8 + 0.4 * rng(s)) })).sort((a, b) => b.v - a.v);
      if (scored.length) {
        const b = scored[0].b; b.rival = true;
        note(s, R.name + ' bought a lease block' + (near(b) ? '' : ' across the basin') + '. That land is gone.', 'warn');
      }
    }
    // drilling: best surveyed-looking spot on its land
    const unsold = gas - R.contracts.filter(c => c.end > s.week).reduce((a, c) => a + c.volume, 0);
    if (s.week >= R.nextDrill && unsold < tune.rival_spare_cap) {
      R.nextDrill = s.week + jitter(tune.rival_drill_every);
      let best = null;
      for (const b of s.blocks.filter(x => x.rival)) {
        const bb = blockBounds(b.id);
        for (let k = 0; k < 14; k++) {
          const x = bb.x0 + 1.5 + rng(s) * (bb.x1 - bb.x0 - 3), z = bb.z0 + 1.5 + rng(s) * (bb.z1 - bb.z0 - 3);
          if (R.wells.some(w => Math.hypot(w.x - x, w.z - z) < tune.well_spacing_km * 1.4)) continue;
          if (CONFIG.buyers.some(c => Math.hypot(c.x - x, c.z - z) < 6)) continue;
          const c = surveyChance(x, z); if (!best || c > best.c) best = { x, z, c };
        }
      }
      if (best && best.c > 0.25) {
        const nearest = CONFIG.buyers.slice().sort((a, b) => Math.hypot(a.x - best.x, a.z - best.z) - Math.hypot(b.x - best.x, b.z - best.z))[0];
        R.wells.push({ id: s.nextId++, x: best.x, z: best.z, status: 'drilling', weeksLeft: tune.drill_weeks, initialRate: 0, cum: 0, rate: 0, to: nearest.id });
      }
    }
    // contract bids: it courts a buyer for a few weeks (squeezing your price there), then signs
    const promised = R.contracts.filter(c => c.end > s.week).reduce((a, c) => a + c.volume, 0);
    const spare = gas - promised;
    const room = c => Math.min(c.need - contracted(s, c.id), c.need * tune.rival_max_share - rivalContracted(s, c.id));
    const courted = CONFIG.buyers.find(c => (R.courting[c.id] || 0) > 0);
    if (courted && s.week >= R.courting[courted.id]) {
      R.courting[courted.id] = 0;
      const vol = Math.min(room(courted), Math.floor(spare * tune.rival_contract_share / 5) * 5);
      if (vol >= 5 && monthsLeft(s) >= 6) {
        const months = clamp(courted.prefMonths, 6, Math.min(24, monthsLeft(s)));
        const start = s.week + 1;
        R.contracts.push({ buyer: courted.id, volume: vol, price: Math.round(walkAway(s, courted.id, vol, months) * 0.93 * 100) / 100, start, end: Math.min(tune.run_weeks, start + Math.round(months * WEEKS_PER_MONTH)) });
        note(s, R.name + ' signed ' + vol + ' TJ/week with ' + courted.name + ' for ' + months + ' months.', 'bad');
      } else note(s, R.name + ' lost interest in ' + courted.name + ' for now.', 'info');
      R.nextBid = s.week + jitter(tune.rival_contract_every);
    } else if (!courted && s.week >= R.nextBid && spare >= 5 && monthsLeft(s) >= 6) {
      const open = CONFIG.buyers.filter(c => room(c) >= 5);
      if (open.length) {
        const c = open[Math.floor(rng(s) * open.length)];
        R.courting[c.id] = s.week + tune.rival_courting_weeks;
        note(s, R.name + ' is courting ' + c.name + ' and will sign in ' + tune.rival_courting_weeks + ' weeks. Their price for you is tighter meanwhile; sign first to beat them.', 'warn');
      } else R.nextBid = s.week + jitter(tune.rival_contract_every);
    }
  }

  function endRun(s, why) {
    s.over = true;
    const v = companyValue(s);
    s.result = { why, pass: why === 'end' && debt(s) <= 0.5, value: why === 'bust' ? Math.min(0, v.total) : v.total, breakdown: v, week: s.week };
    note(s, why === 'bust' ? 'The bank has called in the loan. The company is bust.' : 'Five years are up.', why === 'bust' ? 'bad' : 'info');
  }
  /** Advance real time by `dt` seconds at the given speed (0 = paused). Returns weeks completed. */
  function advance(s, dt, speed) {
    if (s.over || !speed || s.haggle) return 0;
    s.weekProgress += dt * speed / tune.week_seconds;
    let n = 0;
    while (s.weekProgress >= 1 && !s.over) { s.weekProgress -= 1; weekly(s); n++; }
    return n;
  }

  const Sim = {
    createGame, advance, weekly, route,
    buyLease, survey, drill, canDrillAt, setShutIn, buildPipe, buildCompressor, removePipe, pipeCost,
    startHaggle, setHaggleTerms, offer, acceptCounter, closeHaggle, haggleCounter, canHaggle, walkAway,
    repay, takeLoan2, companyValue, debt, contracted, rivalContracted, activeContracts, monthsLeft, refPrice, wellPotential,
    blockOf, blockBounds, surveyChance, trueChance, gasStrength, money, priceText, nodeById, buyerCfg, capacity,
    WEEKS_PER_MONTH,
  };
  root.Sim = Sim;
  if (typeof module !== 'undefined') module.exports = Sim;
})(typeof window !== 'undefined' ? window : globalThis);
