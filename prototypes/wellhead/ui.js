// PROTOTYPE - NOT FOR PRODUCTION
// Question: Is choosing between a safe contract and a risky market price, while stretching your pipeline network, tense and fun for 30 minutes?
// Date: 2026-12-11
//
// The screens: top bar, tool palette, buyers / accounts / wells panels, the goals card, news and
// log, hover tips, map labels, the haggling table and the results. It reads the sim's state and
// calls the sim's actions; the rules themselves live in sim.js.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const M = v => Sim.money(v);
  const P = v => '$' + v.toFixed(2);
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let S = null, hooks = null;
  const ui = { heat: false, tool: 'inspect', pipeFrom: null, hover: null, selected: null, tab: 'buyers', lastLog: 0, lastHeadline: null, lastSpeed: 1, goalsMin: false };

  const ICON = {
    inspect: '<path d="M6 3l13 8-6 1.6L10 19z"/>',
    lease: '<path d="M6 21V3"/><path d="M6 4h11l-3 4 3 4H6"/><path d="M3 21h8"/>',
    survey: '<circle cx="12" cy="12" r="2"/><path d="M7.5 7.5a6.5 6.5 0 0 0 0 9M16.5 7.5a6.5 6.5 0 0 1 0 9M4.5 4.5a10.5 10.5 0 0 0 0 15M19.5 4.5a10.5 10.5 0 0 1 0 15"/>',
    drill: '<path d="M12 2L7 21M12 2l5 19M9.2 12.5h5.6M8.2 16.5h7.6M10.3 8h3.4M4 21h16"/>',
    pipe: '<path d="M3 12h18"/><path d="M3 9v6M21 9v6M9 10.5v3M15 10.5v3"/>',
    bigpipe: '<path d="M3 9.5h18M3 14.5h18"/><path d="M3 7v10M21 7v10"/>',
    compressor: '<path d="M3 20V11l5-3v3l5-3v12z"/><path d="M15 20V7h5v13"/><path d="M17.5 3v4"/><path d="M2 20h20"/>',
    remove: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/><path d="M10 11v6M14 11v6"/>',
  };
  const TOOLS = [
    ['inspect', 'Inspect', 'Digit1'], ['lease', 'Lease', 'Digit2'], ['survey', 'Survey', 'Digit3'], ['drill', 'Drill', 'Digit4'],
    ['pipe', 'Pipe', 'Digit5'], ['bigpipe', 'Big pipe', 'Digit6'], ['compressor', 'Compressor', 'Digit7'], ['remove', 'Remove', 'Digit8'],
  ];
  const BADGE = {
    town: { bg: '#3f6e52', svg: '<path d="M4 20V11l8-6 8 6v9z" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 20v-5h4v5" fill="none" stroke="#fff" stroke-width="1.8"/>' },
    fert: { bg: '#5d7891', svg: '<circle cx="9" cy="13" r="5" fill="none" stroke="#fff" stroke-width="1.8"/><path d="M16 20V4h3v16M5 20h15" fill="none" stroke="#fff" stroke-width="1.8"/>' },
    power: { bg: '#a5492f', svg: '<path d="M13 2L5 14h6l-1 8 8-12h-6z" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>' },
  };
  /** The best score is the only thing remembered between runs; storage can be blocked, so never rely on it. */
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } return null; }
  const badge = id => `<div class="badge" style="background:${BADGE[id].bg}"><svg viewBox="0 0 24 24">${BADGE[id].svg}</svg></div>`;

  // ---------------------------------------------------------------- setup
  function init(h) {
    hooks = h;
    const tools = $('tools');
    tools.innerHTML = TOOLS.map(([id, name], i) => `<button class="tool" data-tool="${id}" title="${name} (${i + 1})"><i>${i + 1}</i><svg viewBox="0 0 24 24">${ICON[id]}</svg><span>${name}</span></button>`).join('');
    tools.addEventListener('click', e => { const b = e.target.closest('.tool'); if (b) setTool(b.dataset.tool); });
    document.querySelectorAll('.speed button[data-speed]').forEach(b => b.addEventListener('click', () => { Audio2.play('click'); hooks.setSpeed(Number(b.dataset.speed)); }));
    $('muteBtn').addEventListener('click', () => { Audio2.toggleMute(); muteChanged(); });
    document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => { ui.tab = b.dataset.tab; Audio2.play('click'); refresh(S); }));
    $('startBtn').addEventListener('click', () => { Audio2.start(); Audio2.play('deal'); hooks.start(); });
    const best = Number(store('wellhead.best') ?? NaN);
    if (!isNaN(best)) $('bestScore').textContent = 'Best company value so far: ' + M(best);

    const cv = $('game'); let downAt = null;
    cv.addEventListener('pointerdown', e => { downAt = { x: e.clientX, y: e.clientY, b: e.button }; });
    cv.addEventListener('pointerup', e => {
      if (!downAt) return; const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y); const b = downAt.b; downAt = null;
      if (moved > 6 || !isPlaying()) return;
      if (b === 0) click(e.clientX, e.clientY); else if (b === 2) cancel();
    });
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointermove', e => { if (isPlaying()) hover(e.clientX, e.clientY); });
    cv.addEventListener('pointerleave', () => { $('tip').classList.add('hidden'); World.clearPreview(); });
    document.addEventListener('click', e => {
      const a = e.target.closest('[data-act]'); if (!a) return;
      act(a.dataset.act, a.dataset);
    });
  }
  const isPlaying = () => S && !S.over && (window.game.scene === 'play' || window.game.scene === 'pause');
  function newRun(s) {
    S = s; ui.tool = 'inspect'; ui.pipeFrom = null; ui.selected = null; ui.lastLog = 0; ui.lastHeadline = null; ui.tab = 'buyers';
    $('haggle').classList.add('hidden'); $('results').classList.add('hidden'); $('year').classList.add('hidden'); ui.yearsShown = 0; ui.lastReaction = 0; ui.bubbles = {};
    refresh(s); setTool('inspect', true); speedChanged(1);
  }
  function showScene(sc) {
    $('title').classList.toggle('hidden', sc !== 'title');
    $('hud').classList.toggle('hidden', sc === 'title');
    $('pausedBadge').classList.toggle('hidden', sc !== 'pause');
    World.orbit(sc === 'title');
    if (sc === 'title') World.focus(-34, 22, 46);
    if (sc === 'play' && ui.firstFocus !== S) { ui.firstFocus = S; World.focus(-29, 14, 44); }
    if (sc === 'results' || sc === 'over') showResults();
  }

  // ---------------------------------------------------------------- tools
  function setTool(t, quiet) {
    ui.tool = t; ui.pipeFrom = null; World.clearPreview();
    document.querySelectorAll('.tool').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
    World.setHeatVisible(['survey', 'drill', 'lease'].includes(t) || ui.heat);
    if (!quiet) Audio2.play('tool');
  }
  function cancel() { if (ui.pipeFrom) { ui.pipeFrom = null; World.clearPreview(); } else if (ui.tool !== 'inspect') setTool('inspect'); else select(null); }
  function keys(pressed) {
    TOOLS.forEach(([id, , key]) => { if (pressed(key)) setTool(id); });
    if (pressed('Escape')) { if (S.haggle) closeHaggle(); else cancel(); }
    if (pressed('KeyH')) { ui.heat = !ui.heat; World.setHeatVisible(['survey', 'drill', 'lease'].includes(ui.tool) || ui.heat); toast(ui.heat ? 'Heat maps always on' : 'Heat maps show with the Lease, Survey and Drill tools'); }
    if (pressed('KeyF')) { const order = [1, 2, 4]; const cur = window.game.scene === 'pause' ? 0 : ui.speedNow || 1; hooks.setSpeed(order[(order.indexOf(cur) + 1) % 3]); }
  }
  function toast(text, bad) {
    const d = document.createElement('div'); d.textContent = text; if (bad) d.className = 'bad';
    $('toast').appendChild(d); setTimeout(() => d.remove(), 2600);
    if (bad) Audio2.play('error');
  }
  function result(r, okSound) { if (!r || !r.ok) { toast(r && r.reason || 'Can\'t do that.', true); return false; } if (okSound) Audio2.play(okSound); refresh(S); return true; }

  function endSpec(p) { // what a click would connect a pipe to
    if (p.node) return { spec: { node: p.node.id }, x: p.node.x, z: p.node.z, label: nodeName(p.node) };
    if (p.pipe) return { spec: { pipe: p.pipe.id, x: p.px, z: p.pz }, x: p.px, z: p.pz, label: 'a tee into the pipe' };
    return { spec: { x: p.x, z: p.z }, x: p.x, z: p.z, label: 'a new junction' };
  }
  function nodeName(n) {
    if (n.kind === 'delivery') return Sim.buyerCfg(n.ref).name;
    if (n.kind === 'well') return 'Well ' + wellNo(n.ref);
    return n.kind === 'compressor' ? 'Compressor' : 'Junction';
  }
  const wellNo = id => S.wells.findIndex(w => w.id === id) + 1;
  const pipeSize = () => ui.tool === 'bigpipe' ? 'large' : 'small';

  function hover(cx, cy) {
    const p = Sim && World.pick(S, cx, cy); ui.hover = p;
    const tip = $('tip');
    if (!p) { tip.classList.add('hidden'); World.clearPreview(); return; }
    let html = '', ok = true;
    const blk = p.block !== null ? S.blocks[p.block] : null;
    switch (ui.tool) {
      case 'inspect':
        World.preview({});
        if (p.node) html = `<b>${esc(nodeName(p.node))}</b><br><span class="muted">Click for details</span>`;
        else if (p.pipe) { const f = S.flows.pipes[p.pipe.id] || {}; html = `<b>${p.pipe.size === 'large' ? 'Large' : 'Small'} pipe</b><br>${(f.flow || 0).toFixed(0)} of ${(f.cap || 0).toFixed(0)} TJ/week`; }
        break;
      case 'lease':
        ok = blk && !blk.owned && S.cash >= blk.price;
        World.preview({ kind: 'block', block: p.block, ok });
        if (blk && blk.rival) { ok = false; World.preview({ kind: 'block', block: p.block, ok }); html = `<b>${esc(S.rival.name)}'s lease block</b><br><span class="muted">Your rival got here first</span>`; break; }
        html = !blk ? 'Outside the basin' : blk.owned ? '<b>Your lease block</b>' : `<b>Lease block</b><br>Price ${M(blk.price)}${S.cash < blk.price ? '<br><span class="bad">Not enough cash</span>' : '<br><span class="muted">Click to buy</span>'}`;
        break;
      case 'survey':
        ok = blk && blk.owned && !blk.surveyed && S.cash >= tune.survey_cost;
        World.preview({ kind: 'block', block: p.block, ok });
        html = !blk ? 'Outside the basin' : !blk.owned ? '<b>Not your block</b><br><span class="muted">Buy the lease first</span>' : blk.surveyed ? '<b>Already surveyed</b>' : `<b>Survey this block</b><br>${M(tune.survey_cost)}: reveals a heat map of the gas chance`;
        break;
      case 'drill': {
        const c = Sim.canDrillAt(S, p.x, p.z); ok = c.ok && S.cash >= tune.drill_cost;
        World.preview({ kind: 'drill', x: p.x, z: p.z, ok });
        const chance = blk && blk.surveyed ? Math.round(Sim.surveyChance(p.x, p.z) * 100) + '% (survey)' : 'unknown, not surveyed';
        html = c.ok ? `<b>Drill a well</b><br>Gas chance ${chance}<br>Cost ${M(tune.drill_cost)} · ${tune.drill_weeks} weeks` + (S.cash < tune.drill_cost ? '<br><span class="bad">Not enough cash</span>' : '')
          : `<span class="bad">${esc(c.reason)}</span>`;
        break;
      }
      case 'pipe': case 'bigpipe': {
        const end = endSpec(p);
        if (!ui.pipeFrom) { World.preview({}); html = `<b>Start a ${pipeSize() === 'large' ? 'large' : 'small'} pipe</b> at ${esc(end.label)}<br><span class="muted">Click to start, then click where it ends</span>`; break; }
        const len = Math.hypot(end.x - ui.pipeFrom.x, end.z - ui.pipeFrom.z), cost = Sim.pipeCost(len, pipeSize());
        ok = cost <= S.cash && len > 0.5;
        World.preview({ kind: 'pipe', from: ui.pipeFrom, x: end.x, z: end.z, ok, size: pipeSize() });
        html = `<b>${len.toFixed(1)} km ${pipeSize()} pipe</b> to ${esc(end.label)}<br>Cost ${M(cost)} · carries ${Sim.capacity({ size: pipeSize() })} TJ/week` +
          (len > tune.pressure_free_km ? `<br><span class="warn">Long run: past ${tune.pressure_free_km} km from a well or compressor it carries less</span>` : '') + '<br><span class="muted">Right-click or Esc to stop</span>';
        break;
      }
      case 'compressor': {
        ok = S.cash >= tune.compressor_cost && (!p.node || p.node.kind === 'junction');
        const at = p.node || (p.pipe ? { x: p.px, z: p.pz } : p);
        World.preview({ kind: 'compressor', x: at.x, z: at.z, ok });
        html = `<b>Compressor station</b><br>${M(tune.compressor_cost)} + ${M(tune.compressor_opex)}/week<br><span class="muted">Restores full pipe capacity for ${tune.pressure_free_km} km around it. Best placed on a long pipe.</span>`;
        break;
      }
      case 'remove':
        World.preview({});
        html = p.pipe ? '<b>Remove this pipe</b><br><span class="warn">No refund</span>' : p.node ? 'Click a pipe (not a building) to remove it' : '';
        break;
    }
    if (html) { tip.innerHTML = html; tip.classList.remove('hidden'); tip.style.left = Math.min(innerWidth - 300, cx + 18) + 'px'; tip.style.top = (cy + 16) + 'px'; }
    else tip.classList.add('hidden');
  }

  function click(cx, cy) {
    const p = World.pick(S, cx, cy); if (!p) return;
    switch (ui.tool) {
      case 'inspect':
        if (p.node) select({ type: p.node.kind === 'delivery' ? 'buyer' : p.node.kind === 'well' ? 'well' : 'node', id: p.node.kind === 'delivery' ? p.node.ref : p.node.kind === 'well' ? p.node.ref : p.node.id });
        else if (p.pipe) select({ type: 'pipe', id: p.pipe.id });
        else if (p.block !== null) select({ type: 'block', id: p.block });
        else select(null);
        Audio2.play('click');
        break;
      case 'lease': if (p.block !== null && result(Sim.buyLease(S, p.block), 'build')) { World.sync(S); hover(cx, cy); } break;
      case 'survey': if (p.block !== null && result(Sim.survey(S, p.block), 'news')) { World.sync(S); } break;
      case 'drill': { const r = Sim.drill(S, p.x, p.z); if (result(r, 'build')) { World.sync(S); select({ type: 'well', id: r.well.id }); } break; }
      case 'pipe': case 'bigpipe': {
        const end = endSpec(p);
        if (!ui.pipeFrom) { ui.pipeFrom = end; Audio2.play('tool'); break; }
        const r = Sim.buildPipe(S, ui.pipeFrom.spec, end.spec, pipeSize());
        if (result(r, 'build')) {
          const endNode = Sim.nodeById(S, r.pipe.b);
          ui.pipeFrom = { spec: { node: endNode.id }, x: endNode.x, z: endNode.z, label: nodeName(endNode) };
          if (endNode.kind === 'delivery' || endNode.kind === 'well') { ui.pipeFrom = null; World.clearPreview(); }
          World.sync(S);
        }
        break;
      }
      case 'compressor': {
        const at = p.node ? { node: p.node.id } : p.pipe ? { pipe: p.pipe.id, x: p.px, z: p.pz } : { x: p.x, z: p.z };
        if (result(Sim.buildCompressor(S, at), 'build')) World.sync(S);
        break;
      }
      case 'remove': if (p.pipe && result(Sim.removePipe(S, p.pipe.id), 'build')) World.sync(S); break;
    }
  }
  function select(sel) {
    ui.selected = sel;
    if (!sel) { World.select(null); }
    refreshSelected();
  }

  // ---------------------------------------------------------------- per-frame
  function frame(s, sc, speed, dt) {
    if (!s || sc === 'title' || sc === 'figures') { if (sc === 'figures') placeFigureLabels(); return; }
    ui.speedNow = speed;
    $('weekFill').style.width = Math.round(s.weekProgress * 100) + '%';
    // arrow keys / WASD pan
    const d = typeof down !== 'undefined' ? down : new Set(); let dx = 0, dz = 0;
    if (d.has('ArrowLeft') || d.has('KeyA')) dx -= 1; if (d.has('ArrowRight') || d.has('KeyD')) dx += 1;
    if (d.has('ArrowUp') || d.has('KeyW')) dz += 1; if (d.has('ArrowDown') || d.has('KeyS')) dz -= 1;
    if (dx || dz) World.panBy(dx * dt * 40, dz * dt * 40);
    placeLabels(s);
    if (ui.selected) placeSelection(s);
  }
  function placeLabels(s) {
    const box = $('labels');
    if (!box.children.length) box.innerHTML = s.buyers.map(b => `<div class="label" id="lab-${b.id}"></div>`).join('');
    for (const b of s.buyers) {
      const cfg = Sim.buyerCfg(b.id), el = $('lab-' + b.id);
      const pt = World.project(cfg.x, World.heightAt(cfg.x, cfg.z) + (b.id === 'town' ? 3.2 : 7.4), cfg.z);
      if (!pt.visible) { el.style.display = 'none'; continue; }
      el.style.display = ''; el.style.left = pt.x + 'px'; el.style.top = pt.y + 'px';
      const got = (s.flows.atGate || {})[b.id] || 0, conn = connected(s, b.node);
      const bub = ui.bubbles && ui.bubbles[b.id] && ui.bubbles[b.id].until > performance.now() ? ui.bubbles[b.id] : null;
      const court = (s.rival.courting[b.id] || 0) > s.week;
      const html = (bub ? `<div class="bubble ${bub.tone}">${esc(bub.text)}</div>` : '') + `<b>${esc(cfg.name)}</b><span class="dot" style="background:${conn ? 'var(--good)' : 'var(--muted)'}"></span>${conn ? Math.round(got) + ' TJ/week arriving' : 'Not connected'}` + (court ? `<div class="courtline">${esc(s.rival.name)} courting</div>` : '');
      if (el._h !== html) { el.innerHTML = html; el._h = html; }
    }
  }
  function placeSelection(s) {
    const sel = ui.selected;
    if (sel.type === 'well') { const w = s.wells.find(x => x.id === sel.id); if (w) World.select(w.x, w.z, 1.4); }
    else if (sel.type === 'node') { const n = Sim.nodeById(s, sel.id); if (n) World.select(n.x, n.z, 1.4); }
    else if (sel.type === 'buyer') { const c = Sim.buyerCfg(sel.id); World.select(c.x, c.z, 4.5); }
    else World.select(null);
  }
  /** Is this node joined by pipes to a producing well? */
  function connected(s, nodeId) {
    const adj = {}; for (const p of s.pipes) { (adj[p.a] = adj[p.a] || []).push(p.b); (adj[p.b] = adj[p.b] || []).push(p.a); }
    const seen = new Set([nodeId]), q = [nodeId];
    while (q.length) {
      const u = q.shift(); const n = Sim.nodeById(s, u);
      if (n && n.kind === 'well') { const w = s.wells.find(x => x.id === n.ref); if (w && w.status === 'producing') return true; }
      for (const v of adj[u] || []) if (!seen.has(v)) { seen.add(v); q.push(v); }
    }
    return false;
  }

  // ---------------------------------------------------------------- weekly
  function onWeek(s) {
    const lw = s.lastWeek;
    if (lw) {
      const el = $('cashDelta'); el.textContent = (lw.net >= 0 ? '+' : '') + M(lw.net); el.className = 'delta show ' + (lw.net >= 0 ? 'good' : 'bad');
      clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 1600);
      if (lw.gas > 0) Audio2.play(lw.net >= 0 ? 'cash' : 'loss');
    }
    floatEarnings(s);
    showReactions(s);
    if (s.years.length > (ui.yearsShown || 0)) { ui.yearsShown = s.years.length; if (tune.year_report && !s.over) yearReport(s, s.years[s.years.length - 1]); }
    refresh(s);
  }
  /** Each producing well shows what it earned this week, floating up from the wellhead. */
  function floatEarnings(s) {
    if (document.hidden) return;
    const box = $('floats'); let k = 0;
    for (const w of s.wells) {
      if (w.status !== 'producing' || k > 14) continue;
      const f = s.flows.wells[w.id]; const net = (f ? f.flow : 0) * s.price * 1000 - tune.well_opex;
      const pt = World.project(w.x, World.heightAt(w.x, w.z) + 4.2, w.z); if (!pt.visible) continue;
      const el = document.createElement('div'); el.className = 'float ' + (net >= 0 ? 'good' : 'bad');
      el.textContent = (net >= 0 ? '+' : '') + M(net); el.style.left = pt.x + 'px'; el.style.top = pt.y + 'px';
      box.appendChild(el); setTimeout(() => el.remove(), 1700); k++;
    }
  }
  /** A buyer's latest words, in a bubble over its plant for a few seconds. */
  function showReactions(s) {
    for (const r of s.reactions) {
      if (r.id <= (ui.lastReaction || 0)) continue;
      ui.lastReaction = r.id; ui.bubbles = ui.bubbles || {}; ui.bubbles[r.buyer] = { text: r.text, tone: r.tone, until: performance.now() + 7000 };
      Audio2.play(r.tone === 'good' ? 'deal' : 'counter');
    }
  }
  function yearReport(s, y) {
    hooks.setSpeed(0);
    const row = (k, v, cls) => `<tr><td>${k}</td><td class="n ${cls || ''}">${v}</td></tr>`;
    const grade = y.net > 15e6 ? ['Strong year', 'good'] : y.net > 4e6 ? ['Solid year', 'good'] : y.net > 0 ? ['Thin year', 'warn'] : ['Losing year', 'bad'];
    $('yearBox').innerHTML = `<div class="pad"><span class="verdict ${grade[1]}">${grade[0].toUpperCase()}</span><div class="k" style="margin-top:12px">Year ${y.number} report card</div>
      <div class="value-big ${y.net >= 0 ? '' : 'bad'}" style="font-size:52px">${y.net >= 0 ? '+' : ''}${M(y.net)}</div><div class="muted">profit this year</div>
      <div class="cols"><table>${row('Contract sales', M(y.contract), 'good')}${row('Market sales', M(y.market), 'good')}${row('Shortfall paid', '-' + M(y.shortfall), 'bad')}${row('Running costs', '-' + M(y.opex), 'bad')}${row('Interest', '-' + M(y.interest), 'bad')}</table>
      <table>${row('Gas sold', Math.round(y.gas).toLocaleString() + ' TJ')}${row('Wells drilled', y.wellsDrilled + (y.duds ? ' (' + y.duds + ' duds)' : ''))}${row('Contracts signed', y.contracts)}${row('Short weeks', y.shortWeeks, y.shortWeeks ? 'bad' : '')}${row('Company value', M(y.value))}</table></div>
      <div class="vs"><b>${esc(s.rival.name)}</b>: ${plural(y.rivalBlocks, 'block')}, ${y.rivalWells} producing wells, ${Math.round(y.rivalGas)} TJ/week, ${Math.round(y.rivalContracted)} TJ/week under contract. <b>You</b>: ${plural(s.blocks.filter(b => b.owned).length, 'block')}, ${Math.round(y.youContracted)} TJ/week under contract.</div>
      <p class="muted" style="font-size:13px">${y.number < 5 ? `${5 - y.number} year${5 - y.number > 1 ? 's' : ''} left. Loan still owed: ${M(y.debtEnd)}.` : ''}</p></div>
      <div class="dfoot"><span class="spacer"></span><button class="btn primary big" data-act="closeYear">Next year</button></div>`;
    $('year').classList.remove('hidden'); Audio2.play(y.net >= 0 ? 'pass' : 'loss');
  }
  function refresh(s) {
    if (!s) return; S = s;
    const wk = Math.min(s.week, tune.run_weeks - 1), y = Math.floor(wk / 52) + 1, w = (wk % 52) + 1;
    $('dateTxt').textContent = `Year ${y} · Week ${w}`;
    $('cashTxt').textContent = M(s.cash); $('cashTxt').className = 'v ' + (s.cash < 0 ? 'bad' : '');
    $('debtTxt').textContent = Sim.debt(s) > 0 ? M(Sim.debt(s)) : 'Repaid';
    $('debtTxt').className = 'v ' + (Sim.debt(s) > 0 ? '' : 'good');
    $('priceTxt').textContent = P(s.price) + '/GJ';
    const ph = s.priceHistory, prev = ph[ph.length - 2] ?? s.price, ch = (s.price - prev) / prev;
    $('priceArrow').innerHTML = Math.abs(ch) < 0.005 ? '<span class="muted">steady</span>' : ch > 0 ? `<span class="good">&#9650; ${(ch * 100).toFixed(0)}%</span>` : `<span class="bad">&#9660; ${(-ch * 100).toFixed(0)}%</span>`;
    $('gasTxt').textContent = Math.round(s.flows.total || 0) + ' TJ';
    spark(ph.slice(-40));
    // news and log
    const shown = s.headlines.filter(h => h.shown);
    const hl = shown[shown.length - 1];
    if (hl && hl !== ui.lastHeadline && s.week - hl.shownWeek < 6) { ui.lastHeadline = hl; Audio2.play('news'); }
    $('headline').innerHTML = hl && s.week - hl.shownWeek < 6 ? `<span class="tag">NEWS</span>${esc(hl.text)}` : '';
    if (s.log.length !== ui.lastLog) {
      for (const e of s.log.slice(Math.max(0, ui.lastLog))) {
        if (/^Gas!/.test(e.text)) Audio2.play('gas'); else if (/^Dud/.test(e.text)) Audio2.play('dud'); else if (/walked away/.test(e.text) && !s.haggle) Audio2.play('walk');
      }
      ui.lastLog = s.log.length;
      $('log').innerHTML = s.log.slice(-4).map(e => `<li class="${e.tone}">${esc(e.text)}</li>`).join('');
    }
    // tabs
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
    for (const t of ['buyers', 'accounts', 'wells']) $('tab-' + t).classList.toggle('hidden', t !== ui.tab);
    if (ui.tab === 'buyers') renderBuyers(s); else if (ui.tab === 'accounts') renderAccounts(s); else renderWells(s);
    renderGoals(s);
    refreshSelected();
  }
  function spark(h) {
    const c = $('spark'), g = c.getContext('2d'), w = c.width, ht = c.height;
    g.clearRect(0, 0, w, ht);
    const lo = Math.min(...h, tune.price_base) * 0.9, hi = Math.max(...h, tune.price_base) * 1.05;
    const Y = v => ht - 2 - (v - lo) / (hi - lo) * (ht - 4);
    g.strokeStyle = 'rgba(255,255,255,0.15)'; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(0, Y(tune.price_base)); g.lineTo(w, Y(tune.price_base)); g.stroke(); g.setLineDash([]);
    g.strokeStyle = '#7cc6d8'; g.lineWidth = 1.6; g.beginPath();
    h.forEach((v, i) => { const x = i / Math.max(1, h.length - 1) * (w - 4) + 2; i ? g.lineTo(x, Y(v)) : g.moveTo(x, Y(v)); }); g.stroke();
  }

  function renderBuyers(s) {
    const R = s.rival, rWells = R.wells.filter(w => w.status === 'producing').length, rDrill = R.wells.filter(w => w.status === 'drilling').length;
    const rivalCard = `<div class="card buyer rivalcard"><div class="top"><div class="badge" style="background:#2f8fb3"><svg viewBox="0 0 24 24"><path d="M12 3L6 21M12 3l6 18M8.5 14h7M7.5 18h9M10 9h4" fill="none" stroke="#fff" stroke-width="1.8"/></svg></div><div><div class="name">${esc(R.name)}</div><div class="role">Your rival producer</div></div><span class="status cool">Rival</span></div>
      <div class="bars"><span class="muted">Land</span><span>${plural(s.blocks.filter(b => b.rival).length, 'block')}</span><span class="r">you ${s.blocks.filter(b => b.owned).length}</span>
      <span class="muted">Wells</span><span>${rWells} producing${rDrill ? ', ' + rDrill + ' drilling' : ''}</span><span class="r">you ${s.wells.filter(w => w.status === 'producing').length}</span>
      <span class="muted">Gas</span><span>${Math.round(R.lastWeekGas)} TJ/week</span><span class="r">you ${Math.round(s.flows.total || 0)}</span>
      <span class="muted">Contracts</span><span>${Math.round(R.contracts.filter(c => c.end > s.week).reduce((a, c) => a + c.volume, 0))} TJ/week</span><span class="r">you ${Math.round(s.contracts.filter(c => c.end > s.week).reduce((a, c) => a + c.volume, 0))}</span></div></div>`;
    const html = rivalCard + s.buyers.map(b => {
      const cfg = Sim.buyerCfg(b.id), con = Sim.contracted(s, b.id), rc = Sim.rivalContracted(s, b.id), conn = connected(s, b.node);
      const court = (s.rival.courting[b.id] || 0) > s.week ? s.rival.courting[b.id] - s.week : 0;
      const status = b.cooldown > 0 ? `<span class="status cool">Walked away · ${b.cooldown} wk</span>` : b.open ? '<span class="status open">Open to talks</span>' : '<span class="status closed">Not talking yet</span>';
      const mine = s.contracts.filter(c => c.buyer === b.id && c.end > s.week);
      const can = Sim.canHaggle(s, b.id);
      return `<div class="card buyer">
        <div class="top">${badge(b.id)}<div><div class="name">${esc(cfg.name)}</div><div class="role">${esc(cfg.role)}</div></div>${status}</div>
        <div class="bars">
          <span class="muted">Need</span><div class="bar"><i class="need" style="width:${Math.min(100, (con - rc) / cfg.need * 100)}%"></i><i class="rival" style="left:${Math.min(100, (con - rc) / cfg.need * 100)}%;width:${Math.min(100, rc / cfg.need * 100)}%"></i></div><span class="r">${Math.round(con)} / ${cfg.need} TJ</span>
          <span class="muted">Trust</span><div class="bar"><i class="trust" style="width:${b.trust}%"></i></div><span class="r">${Math.round(b.trust)} / 100</span>
        </div>
        <div class="row"><span class="conn ${conn ? 'good' : 'muted'}">${conn ? 'Your gas reaches them' : 'No pipe to their gate yet'}</span>
          <button class="btn small ${can.ok ? 'primary' : ''}" data-act="haggle" data-buyer="${b.id}" ${can.ok ? '' : `title="${esc(can.reason)}"`}>Haggle</button></div>
        ${mine.length ? `<div class="contracts">${mine.map(c => `<div><span>${c.volume} TJ/wk at ${P(c.price)}</span><span class="${c.short > 0 ? 'warn' : 'muted'}">${c.start > s.week ? 'starts next week' : (c.end - s.week) + ' wk left'}</span></div>`).join('')}</div>` : ''}
        ${court ? `<div class="courting">${esc(s.rival.name)} is courting them: signs in ${court} week${court > 1 ? 's' : ''}</div>` : ''}
        ${rc ? `<div class="muted" style="font-size:12px;margin-top:4px">${esc(s.rival.name)} supplies ${Math.round(rc)} TJ/week here</div>` : ''}
        ${!b.open ? `<div class="muted" style="font-size:12px;margin-top:6px">${esc(cfg.blurb)}</div>` : ''}
      </div>`;
    }).join('') + `<div class="muted" style="font-size:12px;padding:0 4px">Gas not under contract sells automatically at the market price at any gate your pipes reach. Contracts are filled first; any shortfall is paid at the market price.</div>`;
    setHTML('tab-buyers', html);
  }
  function renderAccounts(s) {
    const lw = s.lastWeek || { contract: 0, market: 0, shortfall: 0, opex: 0, interest: 0, net: 0 };
    const v = Sim.companyValue(s);
    const html = `<div class="card acct"><h3>Last week</h3><table>
      <tr><td>Contract sales</td><td class="n good">${M(lw.contract)}</td></tr>
      <tr><td>Market sales</td><td class="n good">${M(lw.market)}</td></tr>
      <tr><td>Shortfall paid</td><td class="n bad">-${M(lw.shortfall)}</td></tr>
      <tr><td>Running costs</td><td class="n bad">-${M(lw.opex)}</td></tr>
      <tr><td>Loan interest</td><td class="n bad">-${M(lw.interest)}</td></tr>
      <tr class="total"><td>Net</td><td class="n ${lw.net >= 0 ? 'good' : 'bad'}">${M(lw.net)}</td></tr></table>
      <div class="legend"><span><i style="background:#f2c230"></i>Cash</span><span><i style="background:#7cc6d8"></i>Market price</span></div>
      <canvas id="chart" width="330" height="130"></canvas></div>
      <div class="card acct"><h3>The bank</h3><table>
      <tr><td>Loan at ${(s.loanRate * 100).toFixed(1)}%</td><td class="n">${M(s.loan)}</td></tr>
      ${s.loan2Taken ? `<tr><td>Second loan at ${(tune.loan2_rate * 100).toFixed(1)}%</td><td class="n">${M(s.loan2Balance)}</td></tr>` : ''}
      <tr><td>Weeks below zero</td><td class="n ${s.weeksNegative ? 'bad' : ''}">${s.weeksNegative} of ${tune.callin_weeks}</td></tr></table>
      <div class="btns"><button class="btn small" data-act="repay">Repay ${M(tune.repay_step)}</button><button class="btn small" data-act="repayAll">Repay all I can</button>
      <button class="btn small" data-act="loan2" ${s.loan2Taken ? 'disabled' : ''}>Second loan ${M(tune.loan2_amount)}</button></div>
      <p class="muted" style="font-size:12px;margin:8px 0 0">Pass mark: the loan fully repaid by the end of Year 5. Four weeks in a row below zero cash and the bank calls it in.</p></div>
      <div class="card acct"><h3>Company value</h3><table>
      <tr><td>Cash</td><td class="n">${M(v.cash)}</td></tr><tr><td>Wells</td><td class="n">${M(v.wells)}</td></tr><tr><td>Pipes and compressors</td><td class="n">${M(v.pipes)}</td></tr>
      <tr><td>Debt</td><td class="n bad">-${M(v.debt)}</td></tr><tr class="total"><td>Company value</td><td class="n">${M(v.total)}</td></tr></table></div>`;
    setHTML('tab-accounts', html);
    chart(s);
  }
  function chart(s) {
    const c = $('chart'); if (!c) return; const g = c.getContext('2d'), w = c.width, h = c.height;
    g.clearRect(0, 0, w, h);
    const cash = s.cashHistory, pr = s.priceHistory, n = Math.max(2, cash.length);
    const lo = Math.min(0, ...cash), hi = Math.max(...cash, 1);
    const X = i => 4 + i / (n - 1) * (w - 8);
    g.strokeStyle = 'rgba(255,255,255,0.08)'; for (let k = 1; k < 5; k++) { const x = 4 + k / 5 * (w - 8); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    const Y0 = v => h - 6 - (v - lo) / (hi - lo) * (h - 12);
    g.strokeStyle = 'rgba(236,106,79,0.5)'; g.beginPath(); g.moveTo(0, Y0(0)); g.lineTo(w, Y0(0)); g.stroke();
    g.lineWidth = 2; g.strokeStyle = '#f2c230'; g.beginPath(); cash.forEach((v, i) => i ? g.lineTo(X(i), Y0(v)) : g.moveTo(X(i), Y0(v))); g.stroke();
    const plo = tune.price_min, phi = Math.max(...pr) * 1.05, Y1 = v => h - 6 - (v - plo) / (phi - plo) * (h - 12);
    g.lineWidth = 1.4; g.strokeStyle = '#7cc6d8'; g.beginPath(); pr.forEach((v, i) => i ? g.lineTo(X(i), Y1(v)) : g.moveTo(X(i), Y1(v))); g.stroke();
  }
  function renderWells(s) {
    if (!s.wells.length) { setHTML('tab-wells', '<div class="card acct muted">No wells yet. Pick the Drill tool and click a hot spot in your lease block.</div>'); return; }
    setHTML('tab-wells', s.wells.map((w, i) => {
      const pot = Sim.wellPotential({ ...w, status: 'producing' }), f = s.flows.wells[w.id];
      const st = w.status === 'drilling' ? `<span class="muted">Drilling · ${w.weeksLeft} wk</span>` : w.status === 'dud' ? '<span class="bad">Dud</span>' : w.status === 'shut' ? '<span class="warn">Shut in</span>'
        : `<span class="${f && f.flow > 0.1 ? 'good' : 'warn'}">${f && f.flow > 0.1 ? Math.round(f.flow) + ' TJ/wk' : 'Not connected'}</span>`;
      const decl = w.initialRate ? Math.round(pot / w.initialRate * 100) : null;
      return `<div class="card wellrow" data-act="focusWell" data-id="${w.id}"><b>Well ${i + 1}</b>${st}<span class="muted" style="font-size:12px">${w.initialRate ? `First flow ${w.initialRate} TJ/wk · now ${decl}% of that` : 'Gas chance ' + Math.round(Sim.surveyChance(w.x, w.z) * 100) + '% (survey)'}</span><span></span></div>`;
    }).join(''));
  }
  function setHTML(id, html) { const el = $(id); if (el._h !== html) { el.innerHTML = html; el._h = html; } }

  function renderGoals(s) {
    const town = s.buyers.find(b => b.id === 'town');
    const goals = [
      ['Pick the Drill tool (key 4) and drill where the heat map in your yellow lease block glows hottest.', s.wells.length > 0],
      ['Lay a pipe from the well to the Corella Creek gate station, the town to the north-west (Pipe tool, key 5).', connected(s, town.node)],
      ['Haggle a contract with the town gas utility (Buyers panel, Haggle).', s.contracts.length > 0],
      ['Grow before Gidgee Energy (blue) takes the land and the buyers: lease, survey, and pipe gas to the fertiliser plant and the power station.', s.contracts.some(c => c.buyer !== 'town')],
      ['Pass mark: repay the bank loan before the end of Year 5. Your score is company value.', Sim.debt(s) <= 0],
    ];
    const firstOpen = goals.findIndex(g => !g[1]);
    const html = `<h3>${firstOpen >= 0 && firstOpen < 3 ? 'First steps' : 'Goals'}</h3><button class="close min" data-act="goals">${ui.goalsMin ? '+' : '&ndash;'}</button>` +
      (ui.goalsMin ? '' : `<ol>${goals.map((g, i) => `<li class="${g[1] ? 'done' : i === firstOpen ? 'now' : ''}">${g[0]}</li>`).join('')}</ol>`);
    setHTML('goals', html);
  }

  function refreshSelected() {
    const box = $('selected'), sel = ui.selected;
    if (!sel || !S) { box.classList.add('hidden'); return; }
    let html = '';
    if (sel.type === 'well') {
      const w = S.wells.find(x => x.id === sel.id); if (!w) return select(null);
      const pot = Sim.wellPotential({ ...w, status: 'producing' }), f = S.flows.wells[w.id] || {};
      const blk = S.blocks[Sim.blockOf(w.x, w.z)];
      const rows = [['Status', w.status === 'drilling' ? `Drilling, ${w.weeksLeft} weeks left` : w.status === 'dud' ? 'Dud (no gas)' : w.status === 'shut' ? 'Shut in' : 'Producing'],
        ['Survey gas chance', blk.surveyed ? Math.round(Sim.surveyChance(w.x, w.z) * 100) + '%' : 'Not surveyed']];
      if (w.initialRate) rows.push(['First flow', w.initialRate + ' TJ/week'], ['Could send now', pot.toFixed(1) + ' TJ/week'], ['Actually sending', (f.flow || 0).toFixed(1) + ' TJ/week'],
        ['Worth at market', M(pot * S.price * 1000) + '/wk'], ['Running cost', M(w.status === 'shut' ? tune.shutin_opex : tune.well_opex) + '/wk']);
      html = `<button class="close" data-act="deselect">&times;</button><h3>Well ${wellNo(w.id)}</h3><div class="grid">${rows.map(r => `<span>${r[0]}</span><span>${r[1]}</span>`).join('')}</div>`;
      if (w.status === 'producing') html += `<button class="btn small" data-act="shut" data-id="${w.id}">Shut in</button> <span class="hint">pause it when the price is below its running cost</span>`;
      if (w.status === 'shut') html += `<button class="btn small primary" data-act="open" data-id="${w.id}">Reopen</button>`;
      if (w.status === 'producing' && (f.flow || 0) < 0.1) html += `<p class="hint warn">Not sending gas: lay a pipe from this well to a buyer's gate, or to your network.</p>`;
      else if (w.status === 'producing' && (f.flow || 0) < pot - 0.5) html += `<p class="hint warn">Held back by pipe capacity. A bigger pipe or a compressor would let more through.</p>`;
    } else if (sel.type === 'pipe') {
      const p = S.pipes.find(x => x.id === sel.id); if (!p) return select(null);
      const f = S.flows.pipes[p.id] || {};
      html = `<button class="close" data-act="deselect">&times;</button><h3>${p.size === 'large' ? 'Large' : 'Small'} pipe</h3><div class="grid">
        <span>Length</span><span>${p.length.toFixed(1)} km</span><span>Carrying</span><span>${(f.flow || 0).toFixed(1)} TJ/week</span>
        <span>Capacity here</span><span>${(f.cap || 0).toFixed(0)} of ${Sim.capacity(p)} TJ/week</span><span>Pressure</span><span class="${f.share < 0.95 ? 'warn' : ''}">${Math.round((f.share || 1) * 100)}%</span></div>
        ${f.share < 0.95 ? '<p class="hint">This stretch is far from a well or compressor, so it carries less. A compressor nearby restores it.</p>' : ''}`;
    } else if (sel.type === 'node') {
      const n = Sim.nodeById(S, sel.id); if (!n) return select(null);
      html = `<button class="close" data-act="deselect">&times;</button><h3>${n.kind === 'compressor' ? 'Compressor station' : 'Pipe junction'}</h3><p class="hint">${n.kind === 'compressor' ? `Running cost ${M(tune.compressor_opex)}/week. Pipes within ${tune.pressure_free_km} km run at full capacity.` : 'Joins pipes together. The Compressor tool can turn it into a compressor station.'}</p>`;
    } else if (sel.type === 'buyer') {
      const cfg = Sim.buyerCfg(sel.id), b = S.buyers.find(x => x.id === sel.id);
      html = `<button class="close" data-act="deselect">&times;</button><h3>${esc(cfg.name)}</h3><p class="hint">${esc(cfg.role)}. ${esc(cfg.blurb)}</p>
        <div class="grid"><span>Buyer need</span><span>${cfg.need} TJ/week</span><span>Under contract</span><span>${Math.round(Sim.contracted(S, b.id))} TJ/week</span><span>Trust</span><span>${Math.round(b.trust)}</span></div>
        <button class="btn small primary" data-act="haggle" data-buyer="${b.id}">Haggle</button>`;
    } else if (sel.type === 'block') {
      const b = S.blocks[sel.id];
      html = `<button class="close" data-act="deselect">&times;</button><h3>Lease block</h3><div class="grid"><span>Owner</span><span>${b.owned ? 'You' : 'Nobody yet'}</span>
        <span>Price</span><span>${b.owned ? 'Bought' : M(b.price)}</span><span>Survey</span><span>${b.surveyed ? 'Done' : 'Not yet'}</span></div>
        ${!b.owned ? `<button class="btn small primary" data-act="buyBlock" data-id="${b.id}">Buy for ${M(b.price)}</button>` : !b.surveyed ? `<button class="btn small primary" data-act="surveyBlock" data-id="${b.id}">Survey for ${M(tune.survey_cost)}</button>` : ''}`;
    }
    box.classList.remove('hidden');
    if (box._h !== html) { box.innerHTML = html; box._h = html; }
  }

  // ---------------------------------------------------------------- actions from buttons
  function act(name, d) {
    switch (name) {
      case 'haggle': openHaggle(d.buyer); break;
      case 'repay': result(Sim.repay(S, tune.repay_step), 'cash'); break;
      case 'repayAll': result(Sim.repay(S, Math.max(0, S.cash)), 'cash'); break;
      case 'loan2': result(Sim.takeLoan2(S), 'cash'); break;
      case 'shut': result(Sim.setShutIn(S, Number(d.id), true), 'click'); Sim.route(S); refresh(S); break;
      case 'open': result(Sim.setShutIn(S, Number(d.id), false), 'click'); Sim.route(S); refresh(S); break;
      case 'deselect': select(null); break;
      case 'goals': ui.goalsMin = !ui.goalsMin; renderGoals(S); break;
      case 'focusWell': { const w = S.wells.find(x => x.id === Number(d.id)); if (w) { World.focus(w.x, w.z); select({ type: 'well', id: w.id }); } break; }
      case 'buyBlock': if (result(Sim.buyLease(S, Number(d.id)), 'build')) World.sync(S); break;
      case 'surveyBlock': if (result(Sim.survey(S, Number(d.id)), 'news')) World.sync(S); break;
      case 'offer': makeOffer(); break;
      case 'acceptCounter': { const r = Sim.acceptCounter(S); if (r.ok) Audio2.play('deal'); renderHaggle(); refresh(S); break; }
      case 'leave': closeHaggle(); break;
      case 'nudge': { const el = $('hgPrice'); el.value = (Number(el.value) + Number(d.by)).toFixed(2); updateHaggle(); break; }
      case 'again': hooks.restart(); break;
      case 'closeYear': $('year').classList.add('hidden'); hooks.setSpeed(ui.lastSpeed || 1); break;
    }
  }

  // ---------------------------------------------------------------- haggling
  function openHaggle(buyerId) {
    const r = Sim.startHaggle(S, buyerId);
    if (!r.ok) { toast(r.reason, true); return; }
    Audio2.play('counter');
    $('haggle').classList.remove('hidden');
    buildHaggle();
  }
  function buildHaggle() {
    const h = S.haggle, cfg = Sim.buyerCfg(h.buyer);
    const free = cfg.need - Sim.contracted(S, h.buyer), maxM = Math.min(24, Sim.monthsLeft(S));
    const ref = Sim.refPrice(S), counter = Sim.haggleCounter(S);
    $('haggleBox').innerHTML = `
      <div class="dhead">${badge(h.buyer)}<div><h2>${esc(cfg.name)}</h2><div class="muted">${esc(cfg.role)} · ${esc(cfg.blurb)}</div></div></div>
      <div class="dbody">
        <div>
          <div class="k">They say</div><div class="speech" id="hgSpeech"></div>
          <div class="patience" id="hgPatience"></div>
          <div class="counterbox"><div><div class="k">Their offer for these terms</div><div class="val" id="hgCounter"></div></div><button class="btn primary" data-act="acceptCounter" id="hgAccept">Accept</button></div>
          <div class="facts">
            <span>Market price now</span><span>${P(S.price)}/GJ</span>
            <span>Average, last ${tune.ref_price_weeks} weeks</span><span>${P(S.priceHistory.slice(-tune.ref_price_weeks).reduce((a, b) => a + b, 0) / Math.min(S.priceHistory.length, tune.ref_price_weeks))}/GJ</span>
            <span>Your gas reaching their gate</span><span class="${connected(S, S.buyers.find(b => b.id === h.buyer).node) ? 'good' : 'bad'}">${connected(S, S.buyers.find(b => b.id === h.buyer).node) ? 'Connected' : 'Not connected yet'}</span>
            <span>Gas you produce now</span><span>${Math.round(S.flows.total || 0)} TJ/week</span>
            <span>Already promised (all buyers)</span><span>${Math.round(S.contracts.filter(c => c.end > S.week).reduce((a, c) => a + c.volume, 0))} TJ/week</span>
            ${(S.rival.courting[h.buyer] || 0) > S.week ? `<span class="warn">${esc(S.rival.name)} is courting them</span><span class="warn">signs in ${S.rival.courting[h.buyer] - S.week} wk</span>` : ''}
            <span>Their trust in you</span><span>${Math.round(S.buyers.find(b => b.id === h.buyer).trust)} / 100</span>
          </div>
        </div>
        <div>
          <div class="field"><div class="row"><span class="k">Weekly volume</span><span class="val" id="hgVolTxt"></span></div>
            <input type="range" id="hgVol" min="5" max="${Math.max(5, free)}" step="5" value="${h.volume}"><div class="sub">They need up to ${Math.round(free)} TJ/week more. Bigger volumes get a slightly lower price.</div></div>
          <div class="field"><div class="row"><span class="k">Length</span><span class="val" id="hgLenTxt"></span></div>
            <input type="range" id="hgLen" min="6" max="${maxM}" step="1" value="${h.months}"><div class="sub">${cfg.lengthSlope > 0 ? 'They pay more for longer deals.' : `They like about ${cfg.prefMonths} months.`} Contracts end with the run.</div></div>
          <div class="field"><div class="row"><span class="k">Your price</span><span class="val" id="hgPriceTxt"></span></div>
            <input type="range" id="hgPrice" min="${(ref * 0.5).toFixed(2)}" max="${(ref * 2).toFixed(2)}" step="0.05" value="${(counter * 1.2).toFixed(2)}">
            <div class="nudge"><button class="btn small" data-act="nudge" data-by="-0.25">-0.25</button><button class="btn small" data-act="nudge" data-by="-0.05">-0.05</button><button class="btn small" data-act="nudge" data-by="0.05">+0.05</button><button class="btn small" data-act="nudge" data-by="0.25">+0.25</button></div>
            <div class="sub" id="hgValue"></div></div>
        </div>
      </div>
      <div class="dfoot"><span class="muted" id="hgFoot">Every offer costs patience. Push past their hidden limit and they walk away for ${tune.walkaway_cooldown_weeks} weeks. Time is paused while you talk.</span><span class="spacer"></span>
        <button class="btn" data-act="leave" id="hgLeave">Leave</button><button class="btn primary" data-act="offer" id="hgOffer">Make offer</button></div>`;
    for (const id of ['hgVol', 'hgLen', 'hgPrice']) $(id).addEventListener('input', updateHaggle);
    renderHaggle();
  }
  function updateHaggle() {
    const h = S.haggle; if (!h || h.done) return;
    Sim.setHaggleTerms(S, Number($('hgVol').value), Number($('hgLen').value));
    renderHaggle();
  }
  function renderHaggle() {
    const h = S.haggle; if (!h) return;
    const price = Number($('hgPrice').value);
    $('hgVolTxt').textContent = h.volume + ' TJ/wk'; $('hgLenTxt').textContent = h.months + ' months';
    $('hgPriceTxt').textContent = P(price) + '/GJ';
    const weeks = Math.round(h.months * Sim.WEEKS_PER_MONTH);
    $('hgValue').textContent = `Worth ${M(price * 1000 * h.volume)} a week, ${M(price * 1000 * h.volume * weeks)} over ${weeks} weeks. ${price > S.price ? 'Above' : 'Below'} today's market price.`;
    const sp = $('hgSpeech'); sp.textContent = h.said; sp.className = 'speech' + (h.walked ? ' walked' : h.signed ? ' signed' : '');
    $('hgPatience').innerHTML = 'Patience ' + Array.from({ length: h.maxPatience }, (_, i) => `<i class="${i < h.patience ? '' : 'gone'}"></i>`).join('');
    $('hgCounter').textContent = h.done ? (h.signed ? 'Signed at ' + P(h.signed.price) : 'No deal') : P(Sim.haggleCounter(S)) + '/GJ';
    const done = h.done;
    for (const id of ['hgVol', 'hgLen', 'hgPrice', 'hgOffer', 'hgAccept']) $(id).disabled = done;
    $('hgLeave').textContent = done ? 'Close' : 'Leave';
    if (h.signed) $('hgFoot').textContent = `Deliveries start next week. Keep ${h.signed.volume} TJ/week flowing to their gate or pay the shortfall at the market price.`;
  }
  function makeOffer() {
    const h = S.haggle; if (!h || h.done) return;
    const r = Sim.offer(S, Number($('hgPrice').value));
    if (r.walked) Audio2.play('walk'); else if (h.signed) Audio2.play('deal'); else Audio2.play('counter');
    renderHaggle(); refresh(S);
  }
  function closeHaggle() { Sim.closeHaggle(S); $('haggle').classList.add('hidden'); refresh(S); }

  // ---------------------------------------------------------------- results
  function showResults() {
    const r = S.result; if (!r) return;
    $('haggle').classList.add('hidden');
    const best = Number(store('wellhead.best') ?? -Infinity);
    const isBest = r.pass && r.value > best;
    if (isBest) store('wellhead.best', String(Math.round(r.value)));
    const v = r.breakdown;
    const verdict = r.why === 'bust' ? '<span class="verdict bad">BUST</span>' : r.pass ? '<span class="verdict good">PASSED</span>' : '<span class="verdict warn">NOT PASSED: LOAN STILL OWED</span>';
    const why = r.why === 'bust' ? `Cash stayed below zero for ${tune.callin_weeks} weeks in a row in Year ${Math.floor(r.week / 52) + 1}, and the bank called in the loan.`
      : r.pass ? 'Five years done and the bank is paid off.' : 'Five years done, but the bank loan was not repaid. Repay it before the end to pass.';
    $('resultsBox').innerHTML = `<div class="pad">${verdict}<div class="k" style="margin-top:14px">Company value</div><div class="value-big">${M(r.value)}</div>
      ${isBest ? '<div class="good" style="margin-top:4px">A new best for this basin.</div>' : isFinite(best) ? `<div class="muted">Best so far ${M(best)}</div>` : ''}
      <p>${why}</p>
      <table><tr><td>Cash</td><td class="n">${M(v.cash)}</td></tr><tr><td>Wells</td><td class="n">${M(v.wells)}</td></tr><tr><td>Pipes and compressors</td><td class="n">${M(v.pipes)}</td></tr><tr><td>Debt</td><td class="n bad">-${M(v.debt)}</td></tr>
      <tr class="total"><td>Company value</td><td class="n">${M(v.total)}</td></tr></table>
      <p class="muted" style="font-size:12px">Wells drilled ${S.wells.length} (${S.wells.filter(w => w.status === 'dud').length} duds) · Contracts signed ${S.contracts.length} · Shortfall weeks ${S.buyers.reduce((a, b) => a + b.shortWeeks, 0)}</p></div>
      <div class="dfoot"><span class="spacer"></span><button class="btn primary big" data-act="again">Play again</button></div>`;
    $('results').classList.remove('hidden');
    Audio2.play(r.why === 'bust' ? 'bust' : r.pass ? 'pass' : 'loss');
  }

  // ---------------------------------------------------------------- the figures scene
  let figs = [];
  function figures(list) { figs = list; $('labels').innerHTML = list.map((f, i) => `<div class="label" id="fig-${i}"><b>${esc(f.name)}</b></div>`).join(''); document.getElementById('hud').classList.remove('hidden'); ['topbar', 'tools', 'side', 'goals', 'feed'].forEach(id => $(id).classList.add('hidden')); }
  function placeFigureLabels() { figs.forEach((f, i) => { const p = World.project(f.x, World.heightAt(f.x, f.z) - 0.5, f.z + 3.2); const el = $('fig-' + i); el.style.left = p.x + 'px'; el.style.top = p.y + 'px'; }); }

  function speedChanged(v) { document.querySelectorAll('.speed button[data-speed]').forEach(b => b.classList.toggle('on', Number(b.dataset.speed) === v)); }
  function muteChanged() { $('muteBtn').classList.toggle('muted', Audio2.muted); }

  window.UI = { init, newRun, showScene, frame, onWeek, refresh, keys, speedChanged, muteChanged, figures,
    get lastSpeed() { return ui.lastSpeed; }, set lastSpeed(v) { ui.lastSpeed = v; }, get tool() { return ui.tool; }, setTool, click, hover };
})();
