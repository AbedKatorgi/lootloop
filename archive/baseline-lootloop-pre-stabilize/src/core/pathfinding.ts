// Guard route planning on the tile grid. Movement itself is continuous (see game.ts).
//
// Two distance fields are computed FROM the thief's tile and cached until either the thief changes
// tile or a gate appears/disappears (navVersion), so nothing is recomputed per rendered frame:
//   open      — BFS steps over floor without gates. If the guard's tile has a value, he just walks it.
//   practical — weighted shortest path that may pass gates, each costing the time to break it
//               (expressed in tiles the guard could have walked). Used only when no open route exists:
//               he walks the cheapest route and breaks the first gate on it. That gate is by
//               construction the one that opens the shortest practical route, not an arbitrary one.

import { CONFIG as C } from '../config';
import { bfs, colOf, dijkstra, DIRS, inBounds, rowOf, tileAt } from './grid';
import { guardSpeed } from './difficulty';
import { tileOf, walkable, type GameState } from './state';

export type GuardPlan =
  | { kind: 'chase' } // same tile as the thief: go straight for them
  | { kind: 'move'; tile: number } // walk to this neighbouring tile
  | { kind: 'break'; gate: number } // stand here and break this adjacent gate
  | { kind: 'none' }; // no route exists even through gates (only in invalid test layouts)

interface Nav {
  key: string;
  open: Int32Array;
  practical: Float64Array;
}
const cache = new WeakMap<GameState, Nav>();

export function getNav(s: GameState): Nav {
  const target = tileOf(s, s.thief);
  const key = `${target}:${s.navVersion}:${s.layoutIndex}:${s.room}`;
  const hit = cache.get(s);
  if (hit && hit.key === key) return hit;
  const breakCost = 1 + (C.guardBreakTime + C.guardRecoverTime) * guardSpeed(s);
  const nav: Nav = {
    key,
    open: bfs(s.grid, target, walkable(s)),
    practical: dijkstra(s.grid, target, (i) => (s.grid.walls[i] ? Infinity : s.gates.has(i) ? breakCost : 1)),
  };
  cache.set(s, nav);
  return nav;
}

/** Decide the guard's next move from tile `from`. Pure apart from the cache. */
export function planGuard(s: GameState, from: number): GuardPlan {
  const target = tileOf(s, s.thief);
  if (from === target) return { kind: 'chase' };
  const g = s.grid;
  const nav = getNav(s);

  // Neighbours of `cur` ordered best-first by `score` (lower is better); ties keep walking the way he faces.
  const best = (cur: number, score: (n: number) => number): number => {
    let bestN = -1;
    let bestScore = Infinity;
    let bestFacing = -Infinity;
    const c = colOf(g, cur);
    const r = rowOf(g, cur);
    for (const [dc, dr] of DIRS) {
      if (!inBounds(g, c + dc, r + dr)) continue;
      const n = tileAt(g, c + dc, r + dr);
      const sc = score(n);
      if (!Number.isFinite(sc)) continue;
      const facing = dc * s.guard.fx + dr * s.guard.fy;
      if (sc < bestScore - 1e-9 || (Math.abs(sc - bestScore) <= 1e-9 && facing > bestFacing)) {
        bestScore = sc;
        bestFacing = facing;
        bestN = n;
      }
    }
    return bestN;
  };

  if (nav.open[from] > 0) {
    const n = best(from, (i) => (nav.open[i] >= 0 && nav.open[i] === nav.open[from] - 1 ? 0 : Infinity));
    if (n >= 0) return { kind: 'move', tile: n };
  }

  if (!Number.isFinite(nav.practical[from])) return { kind: 'none' };
  let cur = from;
  let firstStep = -1;
  for (let guardLoops = 0; cur !== target && guardLoops < g.cols * g.rows; guardLoops++) {
    const here = nav.practical[cur];
    const n = best(cur, (i) => (nav.practical[i] < here - 1e-9 ? nav.practical[i] : Infinity));
    if (n < 0) break;
    if (s.gates.has(n)) return cur === from ? { kind: 'break', gate: n } : { kind: 'move', tile: firstStep };
    if (firstStep < 0) firstStep = n;
    cur = n;
  }
  return firstStep >= 0 ? { kind: 'move', tile: firstStep } : { kind: 'chase' };
}
