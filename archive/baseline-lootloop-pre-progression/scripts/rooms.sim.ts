// Dev report for procedural rooms: fallback rate, attempts, generation time, stress results, sample rooms.
// `npx vitest run -c scripts/vitest.sim.config.ts --silent=false scripts/rooms.sim.ts`
import { it } from 'vitest';
import { createRun } from '../src/core/state';
import { chooseRoom } from '../src/core/rooms';
import { layoutStats } from '../src/layouts/generator';
it('rooms report', () => {
  const times: number[] = [];
  let gen = 0, fb = 0, attempts = 0;
  const fbSeeds: string[] = [];
  const byRoom: Record<number, { walls: number; loops: number; dead: number; cuts: number; n: number }> = {};
  for (let seed = 1; seed <= 400; seed++) {
    const s = createRun(seed);
    for (let room = 2; room <= 25; room++) {
      s.room = room;
      const t0 = performance.now();
      const def = chooseRoom(s);
      times.push(performance.now() - t0);
      s.layout = def;
      attempts += def.attempts;
      if (def.generated) gen++; else { fb++; if (fbSeeds.length < 8) fbSeeds.push(`run ${seed} room ${room}`); }
      const st = layoutStats(def.rows);
      const b = (byRoom[room] ??= { walls: 0, loops: 0, dead: 0, cuts: 0, n: 0 });
      b.walls += st.walls; b.loops += st.loops; b.dead += st.deadEnds; b.cuts += st.cuts; b.n++;
    }
  }
  times.sort((a, b) => a - b);
  const q = (p: number) => times[Math.floor(p * (times.length - 1))].toFixed(1);
  console.log(JSON.stringify({ rooms: gen + fb, generated: gen, fallback: fb, fallbackRate: (fb / (gen + fb) * 100).toFixed(2) + '%', avgAttempts: (attempts / (gen + fb)).toFixed(1), genMs: { median: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1) }, fallbackExamples: fbSeeds }));
  for (const r of [2, 3, 5, 8, 12, 18, 25]) { const b = byRoom[r]; console.log(`room ${r}: walls ${(b.walls / b.n).toFixed(1)} loops ${(b.loops / b.n).toFixed(1)} deadEnds ${(b.dead / b.n).toFixed(2)} chokepoints ${(b.cuts / b.n).toFixed(2)}`); }
  const s = createRun(2027);
  for (const room of [1, 6, 15]) { s.room = room; const d = chooseRoom(s); s.layout = d; console.log(`\nrun 2027 room ${room} (${d.name}):\n${d.rows.join('\n')}`); }
});
