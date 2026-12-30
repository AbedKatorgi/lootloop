// Shared skill bots for the simulation scripts (playtest, economy). Bots are a PROXY for people: they path
// perfectly but dodge crudely. Use them to compare tunings, never to claim how a human will feel.
import { bfs } from '../src/core/grid';
import { tileOf, type GameState, type Input } from '../src/core/game';

export type Skill = 'novice' | 'ordinary' | 'skilled';
// reaction: seconds between decisions (input held meanwhile). aim: random steering error in radians.
// fear: how much the bot avoids tiles the guard reaches first. greed: carried loot at which it heads for the exit.
// avoid: radius (tiles) around the guard the bot refuses to path through.
export const SKILLS: Record<Skill, { reaction: number; aim: number; fear: number; avoid: number; greed: [number, number]; dashSense: number }> = {
  novice: { reaction: 0.3, aim: 0.35, fear: 0, avoid: 1.0, greed: [4, 14], dashSense: 0.5 },
  ordinary: { reaction: 0.18, aim: 0.2, fear: 4, avoid: 1.5, greed: [8, 24], dashSense: 0.8 },
  skilled: { reaction: 0.1, aim: 0.08, fear: 8, avoid: 1.8, greed: [12, 40], dashSense: 1 },
};

export const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
export const passNow = (s: GameState) => (i: number) => s.grid.walls[i] === 0 && !s.gates.has(i);

export interface BotMem {
  until: number;
  input: Input;
  greed: number;
  rng: () => number;
}

export function decide(s: GameState, sk: (typeof SKILLS)[Skill], m: BotMem): Input {
  const g = s.grid;
  const ti = tileOf(s, s.thief);
  const gi = tileOf(s, s.guard);
  const gd = Math.hypot(s.guard.x - s.thief.x, s.guard.y - s.thief.y);
  const guardDist = bfs(g, gi, passNow(s));
  const awake = s.guard.delay <= 0;
  // Dijkstra-lite: BFS from the thief but tiles the guard reaches no later than us are expensive (fear).
  const near = (i: number) => awake && Math.hypot((i % g.cols) + 0.5 - s.guard.x, ((i / g.cols) | 0) + 0.5 - s.guard.y) < sk.avoid;
  const myDist = bfs(g, ti, (i) => passNow(s)(i) && (i === ti || !near(i)));
  const cost = (t: number) => {
    let c = myDist[t];
    if (awake && sk.fear > 0 && guardDist[t] >= 0 && guardDist[t] <= myDist[t] + 1) c += sk.fear;
    return c;
  };
  const skyUsable = s.sky.phase === 'open' || (s.sky.phase === 'warn' && myDist[s.sky.tile] >= 0);
  const wantSky = skyUsable && s.carried > 0 && (s.carried >= m.greed || (awake && gd < 2.5 && s.sky.phase === 'open'));
  let targets = wantSky ? [s.sky.tile] : [...s.treasures];
  if (!wantSky && s.sky.phase === 'open' && s.carried >= m.greed * 0.6) targets.push(s.sky.tile);
  targets = targets.filter((t) => myDist[t] >= 0);
  let best = -1;
  let bestC = Infinity;
  for (const t of targets) {
    const c = cost(t);
    if (c < bestC) {
      bestC = c;
      best = t;
    }
  }
  let dir: { x: number; y: number };
  if (best >= 0 && best !== ti) {
    // walk back from target along decreasing myDist to find the next tile
    let cur = best;
    for (let guard = 0; guard < 200; guard++) {
      let prev = -1;
      for (const [dc, dr] of N4) {
        const c = (cur % g.cols) + dc;
        const r = ((cur / g.cols) | 0) + dr;
        if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) continue;
        const n = r * g.cols + c;
        if (myDist[n] === myDist[cur] - 1) {
          prev = n;
          break;
        }
      }
      if (prev < 0 || prev === ti) break;
      cur = prev;
    }
    dir = { x: (cur % g.cols) + 0.5 - s.thief.x, y: ((cur / g.cols) | 0) + 0.5 - s.thief.y };
  } else if (best === ti) {
    dir = { x: (ti % g.cols) + 0.5 - s.thief.x, y: ((ti / g.cols) | 0) + 0.5 - s.thief.y };
  } else {
    // nowhere to go: bribe an affordable adjacent gate, else flee
    const c = ti % g.cols;
    const r = (ti / g.cols) | 0;
    let far = -1;
    dir = { x: 0, y: 0 };
    for (const [dc, dr] of N4) {
      const n = (r + dr) * g.cols + c + dc;
      if (c + dc < 0 || r + dr < 0 || c + dc >= g.cols || r + dr >= g.rows) continue;
      const gate = s.gates.get(n);
      if (gate && gate.value <= s.carried) return { x: dc, y: dr };
      if (g.walls[n] || gate) continue;
      const d = Math.hypot(c + dc + 0.5 - s.guard.x, r + dr + 0.5 - s.guard.y);
      if (d > far) {
        far = d;
        dir = { x: dc, y: dr };
      }
    }
  }
  const len = Math.hypot(dir.x, dir.y) || 1;
  const a = Math.atan2(dir.y / len, dir.x / len) + (m.rng() * 2 - 1) * sk.aim;
  const dash = awake && gd < 1.6 && s.thief.dashCd <= 0 && m.rng() < sk.dashSense;
  return { x: Math.cos(a), y: Math.sin(a), dash };
}

export function deathContext(s: GameState, m: BotMem) {
  const g = s.grid;
  const ti = tileOf(s, s.thief);
  const d = bfs(g, ti, passNow(s));
  let pocket = 0;
  for (const v of d) if (v >= 0) pocket++;
  let open = 0;
  for (const [dc, dr] of N4) {
    const c = (ti % g.cols) + dc;
    const r = ((ti / g.cols) | 0) + dr;
    if (c >= 0 && r >= 0 && c < g.cols && r < g.rows && passNow(s)(r * g.cols + c)) open++;
  }
  const headingSky = (s.sky.phase === 'open' || s.sky.phase === 'warn') && s.carried >= m.greed;
  return { pocket, deadEnd: open <= 1, roomAge: s.roomTime, headingSky };
}

export function mulberry(seed: number) {
  let t = seed | 0;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let x = Math.imul(t ^ (t >>> 15), t | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

