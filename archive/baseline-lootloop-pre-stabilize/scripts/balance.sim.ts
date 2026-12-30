// Headless balance simulation: a simple guard-dodging bot plays many seeded runs and reports run
// length, rooms reached and invariant violations. It is a rough proxy, NOT a human player:
// use it to spot bugs and compare tuning changes, not to judge fun. Run with `npm run sim`.
import { it } from 'vitest';
import { createRun, step, tileOf, type GameState, type Input } from '../src/core/game';
import { CONFIG as C } from '../src/config';

const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
// Half the bots are greedy-nearest, half avoid treasure the guard would reach first.
let CAUTIOUS = false;
function bfsPrev(s: GameState, start: number, pass: (i: number) => boolean) {
  const g = s.grid;
  const prev = new Int32Array(g.cols * g.rows).fill(-2);
  const q = [start];
  prev[start] = -1;
  while (q.length) {
    const cur = q.shift()!;
    const c = cur % g.cols;
    const r = (cur / g.cols) | 0;
    for (const [dc, dr] of N4) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= g.cols || nr >= g.rows) continue;
      const ni = nr * g.cols + nc;
      if (prev[ni] !== -2 || !pass(ni)) continue;
      prev[ni] = cur;
      q.push(ni);
    }
  }
  return prev;
}

function bot(s: GameState, greed: number): Input {
  const g = s.grid;
  const ti = tileOf(s, s.thief);
  const gx = s.guard.x;
  const gy = s.guard.y;
  const gd = Math.hypot(gx - s.thief.x, gy - s.thief.y);
  const danger = (i: number) => Math.hypot((i % g.cols) + 0.5 - gx, ((i / g.cols) | 0) + 0.5 - gy) < 1.6;
  const prev = bfsPrev(s, ti, (i) => !g.walls[i] && !s.gates.has(i) && !danger(i));
  const wantSky = (s.sky.phase === 'open' || s.sky.phase === 'warn') && s.carried >= greed;
  const targets = wantSky ? [s.sky.tile] : [...s.treasures, ...(s.sky.phase === 'open' && s.carried > 0 ? [s.sky.tile] : [])];
  // Like a cautious player: a treasure the guard is clearly nearer to costs extra in the bot's eyes.
  const guardPrev = bfsPrev(s, tileOf(s, s.guard), (i) => !g.walls[i] && !s.gates.has(i));
  const guardSteps = (t: number) => {
    if (guardPrev[t] === -2) return 1e9;
    let k = 0;
    for (let c = t; guardPrev[c] !== -1; c = guardPrev[c]) k++;
    return k;
  };
  let best = -1;
  let bestLen = 1e9;
  for (const t of targets) {
    if (prev[t] === -2) continue;
    let k = 0;
    let c = t;
    while (prev[c] !== -1 && c !== ti) {
      c = prev[c];
      k++;
    }
    const raw = k;
    if (CAUTIOUS && t !== s.sky.tile && guardSteps(t) <= raw + 1) k += 8;
    if (k < bestLen) {
      bestLen = k;
      best = t;
    }
  }
  if (best >= 0) {
    let c = best;
    let nxt = best;
    while (prev[c] !== -1 && c !== ti) {
      nxt = c;
      c = prev[c];
    }
    const dx = (nxt % g.cols) + 0.5 - s.thief.x;
    const dy = ((nxt / g.cols) | 0) + 0.5 - s.thief.y;
    const d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d, dash: gd < 1.5 };
  }
  const c = ti % g.cols;
  const r = (ti / g.cols) | 0;
  let dir = { x: 0, y: 0 };
  let far = -1;
  for (const [dc, dr] of N4) {
    const nc = c + dc;
    const nr = r + dr;
    if (nc < 0 || nr < 0 || nc >= g.cols || nr >= g.rows) continue;
    const ni = nr * g.cols + nc;
    if (s.gates.has(ni) && s.gates.get(ni)!.value <= s.carried) return { x: dc, y: dr };
    if (g.walls[ni] || s.gates.has(ni)) continue;
    const d = Math.hypot(nc + 0.5 - gx, nr + 0.5 - gy);
    if (d > far) {
      far = d;
      dir = { x: dc, y: dr };
    }
  }
  return { ...dir, dash: gd < 1.3 };
}

it('balance simulation', () => {
  const RUNS = Number(process.env.SIM_RUNS ?? 200);
  const rows: { secs: number; room: number; score: number; greed: number; legendaries: number; cautious: boolean }[] = [];
  const events: Record<string, number> = {};
  let clipTicks = 0;
  let guardIdleStretches = 0;
  for (let n = 1; n <= RUNS; n++) {
    const s = createRun(n * 7919);
    const greed = 6 + (n % 5) * 6; // bots with different appetites: bank at 6, 12, 18, 24, 30
    CAUTIOUS = n % 2 === 0;
    let lastGuardActive = 0;
    for (let k = 0; k < 60 * 600 && !s.caught; k++) {
      step(s, bot(s, greed), C.fixedStep);
      for (const e of s.events) events[e.type] = (events[e.type] ?? 0) + 1;
      s.events.length = 0;
      for (const b of [s.thief, s.guard]) {
        const i = tileOf(s, b);
        if (s.grid.walls[i] || s.gates.has(i)) clipTicks++;
      }
      const g = s.guard;
      if (Math.hypot(g.x - g.px, g.y - g.py) > 1e-4 || g.delay > 0 || g.recoverT > 0 || g.breaking >= 0) lastGuardActive = k;
      if (k - lastGuardActive > 120) {
        guardIdleStretches++;
        lastGuardActive = k;
      }
    }
    rows.push({ secs: Math.round(s.time), room: s.room, score: s.banked, greed, legendaries: s.stats.legendaries, cautious: CAUTIOUS });
  }
  const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const q = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * p)];
  const byGreed: Record<number, number> = {};
  for (const gr of [6, 12, 18, 24, 30]) byGreed[gr] = med(rows.filter((r) => r.greed === gr).map((r) => r.score));
  console.log(
    JSON.stringify(
      {
        runs: RUNS,
        medianSecsCautious: med(rows.filter((r) => r.cautious).map((r) => r.secs)),
        medianSecsGreedyNearest: med(rows.filter((r) => !r.cautious).map((r) => r.secs)),
        runSeconds: { p25: q(rows.map((r) => r.secs), 0.25), median: med(rows.map((r) => r.secs)), p75: q(rows.map((r) => r.secs), 0.75) },
        roomReached: { median: med(rows.map((r) => r.room)), max: Math.max(...rows.map((r) => r.room)) },
        medianScoreByGreed: byGreed,
        invariants: { ticksInsideWallOrGate: clipTicks, guardStuckOver2s: guardIdleStretches },
        legendaryPerRun: +(rows.reduce((a, r) => a + r.legendaries, 0) / RUNS).toFixed(2),
        events,
      },
      null,
      1,
    ),
  );
});
