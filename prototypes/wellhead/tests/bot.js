// PROTOTYPE - NOT FOR PRODUCTION
// Question: Is choosing between a safe contract and a risky market price, while stretching your pipeline network, tense and fun for 30 minutes?
// Date: 2026-12-11
// A simple scripted player used by the tests to check the economy is winnable but not free.
// style: 'careful' drills only good surveyed spots and contracts some gas; 'reckless' drills blind
// and over-promises; 'idle' does nothing at all.
const Sim = require('../sim.js');
const T = k => globalThis.CONFIG[k].value;

function bestSpot(s, blockId, blind) {
  const b = Sim.blockBounds(blockId); let best = null;
  for (let x = b.x0 + 1; x < b.x1; x += 1.5) for (let z = b.z0 + 1; z < b.z1; z += 1.5) {
    if (!Sim.canDrillAt(s, x, z).ok) continue;
    const c = blind ? 0.5 : Sim.surveyChance(x, z);
    if (!best || c > best.c) best = { x, z, c };
  }
  return best;
}
function nearestNode(s, x, z, skip) {
  let best = null;
  for (const n of s.nodes) {
    if (n.id === skip) continue;
    if (n.kind === 'well' && !s.pipes.some(p => p.a === n.id || p.b === n.id)) continue;
    if (n.kind === 'delivery' && !['town', 'fert', 'power'].includes(n.ref)) continue;
    const d = Math.hypot(n.x - x, n.z - z);
    if (!best || d < best.d) best = { n, d };
  }
  return best && best.n;
}
function play(seed, style) {
  const s = Sim.createGame(seed);
  const town = s.buyers.find(b => b.id === 'town');
  let lastAct = -99;
  while (!s.over) {
    if (style !== 'idle' && s.week - lastAct >= 3) {
      lastAct = s.week;
      const owned = s.blocks.filter(b => b.owned);
      // drill
      const reserve = style === 'careful' ? 4e6 : 0;
      if (s.cash > T('drill_cost') + reserve && (style !== 'careful' || s.week < 190)) {
        let pick = null;
        for (const b of owned) { if (style === 'careful' && !b.surveyed) continue; const sp = bestSpot(s, b.id, style !== 'careful'); if (sp && (!pick || sp.c > pick.c)) pick = sp; }
        if (pick && (style !== 'careful' || pick.c > 0.4)) {
          const r = Sim.drill(s, pick.x, pick.z);
          if (r.ok) {
            const n = nearestNode(s, pick.x, pick.z, r.well.node) ;
            const target = s.pipes.length === 0 ? Sim.nodeById(s, town.node) : n;
            Sim.buildPipe(s, { node: r.well.node }, { node: target.id }, 'small');
          }
        } else if (style === 'careful') {
          // buy and survey the cheapest unowned neighbour
          const adj = b => owned.some(o => Math.abs(o.id % 6 - b.id % 6) + Math.abs(Math.floor(o.id / 6) - Math.floor(b.id / 6)) === 1);
          const cand = owned.length >= 5 ? null : s.blocks.filter(b => !b.owned && adj(b)).sort((a, b) => b.price - a.price)[0];
          if (cand && s.cash > cand.price + T('survey_cost') + reserve) { Sim.buyLease(s, cand.id); Sim.survey(s, cand.id); }
        }
      }
      // contracts
      for (const b of s.buyers) {
        if (!Sim.canHaggle(s, b.id).ok) continue;
        const prod = (s.flows.total || 0) - s.contracts.filter(c => c.end > s.week).reduce((a, c) => a + c.volume, 0);
        const want = style === 'reckless' ? 60 : Math.floor(prod * 0.6 / 5) * 5;
        if (want < 5) continue;
        // connect delivery point if needed
        const dn = Sim.nodeById(s, b.node);
        if (!s.pipes.some(p => p.a === dn.id || p.b === dn.id)) {
          const n = nearestNode(s, dn.x, dn.z, dn.id);
          if (n && s.cash > Sim.pipeCost(Math.hypot(n.x - dn.x, n.z - dn.z), 'small') + 2e6) Sim.buildPipe(s, { node: n.id }, { node: dn.id }, 'small'); else continue;
        }
        Sim.startHaggle(s, b.id); Sim.setHaggleTerms(s, want, 12);
        const c0 = Sim.haggleCounter(s);
        Sim.offer(s, c0 * 1.25); if (s.haggle && !s.haggle.done) Sim.offer(s, Sim.haggleCounter(s) * 1.05);
        if (s.haggle && !s.haggle.done) Sim.acceptCounter(s);
        Sim.closeHaggle(s);
      }
      if (style === 'careful') for (const w of s.wells) {
        const pot = Sim.wellPotential({ ...w, status: 'producing' });
        if (w.status === 'producing' && pot * s.price * 1000 < T('well_opex')) Sim.setShutIn(s, w.id, true);
        else if (w.status === 'shut' && pot * s.price * 1000 > T('well_opex') * 1.3) Sim.setShutIn(s, w.id, false);
      }
      if (style === 'careful' && (s.cash > 12e6 || (s.week > 190 && s.cash > 0.3e6))) Sim.repay(s, s.week > 190 ? s.cash - 0.3e6 : s.cash - 8e6);
    }
    Sim.weekly(s);
  }
  if (style === 'careful' && !s.result.pass) {
    // cannot repay after the end; this branch is for reporting only
  }
  return s;
}
module.exports = { play };
