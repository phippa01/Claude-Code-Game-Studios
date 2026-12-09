// Vitest: how a starter mine performs over fifteen minutes at three fleet sizes. The numbers
// are printed with BALANCE=1 for tuning data/config.json; the assertions are the floor a
// retune must keep: the mine pays for itself and the fleet size matters.
// Design: design/game-brief.md (3D pit: matching trucks to the shovel).
import { describe, expect, it } from 'vitest';
import config from '../../data/config.json';
import { newPit, starterMine, stepPit, stripRatio, upkeep } from '../../src/pit/sim';
import type { Pit, PitCfg } from '../../src/pit/sim';

const cfg = Object.fromEntries(Object.entries(config).filter(([, v]) => typeof v === 'object').map(([k, v]) => [k, (v as { value: number }).value])) as unknown as PitCfg;
const MINUTES = 15;

function play(trucks: number): { p: Pit; rows: string[] } {
  const p = newPit(cfg, config.seed);
  starterMine(p, cfg, trucks);
  const rows: string[] = [];
  for (let s = 1; s <= MINUTES * 60; s++) {
    for (let i = 0; i < 60; i++) { stepPit(p, cfg, 1 / 60); p.events.length = 0; }
    if (s % 150 === 0) {
      rows.push(`  ${String(s).padStart(4)}s cash $${Math.round(p.money / 1000)}k · ore ${p.moved.ore} waste ${p.moved.waste} shipped ${p.shipped} · contract ${p.order + 1} · strip ${stripRatio(p).toFixed(1)} · shovel busy ${p.shovels.map(x => Math.round(x.util * 100) + '%').join(',')} (${p.shovels[0].st}${p.shovels[0].note ? ': ' + p.shovels[0].note : ''}) · pit ${Math.min(...p.h)} dump +${Math.max(...p.h)}`);
    }
  }
  return { p, rows };
}

describe('a starter mine over fifteen minutes', () => {
  const few = play(2), some = play(3), many = play(6);
  if (process.env.BALANCE) {
    for (const [n, r] of [[2, few], [3, some], [6, many]] as const) console.log(`${n} trucks, running costs $${upkeep(r.p, cfg) * 60}/min\n${r.rows.join('\n')}`);
  }

  it('ends with more cash than it started the run with, at three trucks', () => {
    expect(some.p.money).toBeGreaterThan(cfg.pit_start_money - cfg.cost_shovel - 3 * cfg.cost_haul_truck);
  });

  it('moves more ground with more trucks, until the shovel is the limit', () => {
    const moved = (r: { p: Pit }): number => r.p.moved.ore + r.p.moved.waste;
    expect(moved(some)).toBeGreaterThan(moved(few));
    expect(moved(many)).toBeGreaterThanOrEqual(moved(some));
    expect(many.p.shovels[0].util).toBeGreaterThan(few.p.shovels[0].util);
  });
});
