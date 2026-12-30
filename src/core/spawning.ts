// Where treasures and skylights appear. Everything is checked against the CURRENT map,
// treating pending gates (about to slam) as already closed.

import { CONFIG as C } from '../config';
import { bfs, dijkstra, isEdge } from './grid';
import { floorOnly, floorTarget, isPending, rand, tileOf, walkableSoon, type GameState } from './state';

function weightedPick(s: GameState, cands: number[], weight: (i: number) => number): number {
  const total = cands.reduce((a, i) => a + weight(i), 0);
  let roll = rand(s) * total;
  for (const i of cands) {
    roll -= weight(i);
    if (roll <= 0) return i;
  }
  return cands[cands.length - 1];
}

function treasureTileOk(s: GameState, i: number, ignore = -1): boolean {
  if (s.grid.walls[i] || s.gates.has(i) || isPending(s, i)) return false;
  if (s.treasures.some((t) => t === i && t !== ignore)) return false;
  if ((s.sky.phase === 'warn' || s.sky.phase === 'open') && s.sky.tile === i) return false;
  return true;
}

/** Safer = the thief is clearly closer than the guard (or the guard can't get there). */
function isSafer(thiefDist: number, guardDist: number) {
  return thiefDist >= C.treasureSaferMinDistance && (guardDist < 0 || thiefDist + 2 <= guardDist);
}

/**
 * Pick a tile for one treasure: reachable from the thief on the current map, not on or right next
 * to the thief or guard, weighted toward chokepoints, and away from recently used spots.
 * Ordinary treasure can optionally keep a SAFER/RISKIER mix on the floor (config treasureKeepMix, off by default).
 * Legendary treasure has stricter distance rules, extra chokepoint weight and no tight-pocket fallback.
 * Returns -1 (and spawns nothing) if no valid tile exists.
 */
export function chooseTreasureTile(s: GameState, ignore = -1, legendary = false): number {
  const from = tileOf(s, s.thief);
  const dist = bfs(s.grid, from, walkableSoon(s));
  const gd = bfs(s.grid, tileOf(s, s.guard), floorOnly(s));
  const minThief = legendary ? C.legendaryMinThiefDistance : C.treasureMinDistance;
  const minGuard = legendary ? C.legendaryMinGuardDistance : C.treasureMinGuardDistance;
  let cands: number[] = [];
  if (pocketIsFull(s, dist, ignore)) {
    // The thief has walled themselves into a small pocket that already holds a treasure: put this one
    // outside, in the main museum (reachable by bribing out), instead of stacking loot in the pocket.
    for (let i = 0; i < dist.length; i++) {
      if (i === ignore || dist[i] >= 0 || gd[i] < 0 || !treasureTileOk(s, i, ignore)) continue;
      if (gd[i] < minGuard) continue;
      cands.push(i);
    }
    return cands.length ? weightedPick(s, cands, () => 1) : -1;
  }
  for (let i = 0; i < dist.length; i++) {
    if (i === ignore || !treasureTileOk(s, i, ignore)) continue;
    if (dist[i] < minThief) continue; // also excludes unreachable (-1)
    if (gd[i] >= 0 && gd[i] < minGuard) continue;
    cands.push(i);
  }
  if (!legendary) {
    // Prefer a real detour over a spot right beside the thief; relaxed if nothing qualifies.
    const far = cands.filter((i) => dist[i] >= C.treasurePreferredDistance);
    if (far.length) cands = far;
  }
  if (cands.length && !legendary && C.treasureKeepMix) {
    const others = s.treasures.filter((t) => t !== ignore && dist[t] >= 0);
    const floorSafe = others.some((t) => isSafer(dist[t], gd[t]));
    const floorRisky = others.some((t) => !isSafer(dist[t], gd[t]));
    const safe = cands.filter((i) => isSafer(dist[i], gd[i]));
    const risky = cands.filter((i) => !isSafer(dist[i], gd[i]));
    if (!floorSafe && safe.length) cands = safe;
    else if (C.treasureKeepMix === 'both' && !floorRisky && risky.length) cands = risky;
  }
  if (cands.length === 0 && !legendary) {
    // Tight pocket: allow tiles closer to the thief or guard, but still reachable and never underneath either.
    const g = tileOf(s, s.guard);
    for (let i = 0; i < dist.length; i++) if (i !== ignore && dist[i] >= 1 && i !== g && treasureTileOk(s, i, ignore)) cands.push(i);
  }
  if (cands.length === 0) return -1;
  const weight = (i: number) =>
    (s.choke[i] === 2 ? C.treasureChokeWeight : s.choke[i] === 1 ? C.treasureCorridorWeight : C.treasureOpenWeight) *
    (legendary && s.choke[i] > 0 ? C.legendaryChokeBonus : 1) *
    (s.recentSpawns.includes(i) ? C.treasureRecentPenalty : 1);
  return weightedPick(s, cands, weight);
}

/** True when the thief's reachable area is small and already holds the allowed number of treasures. */
function pocketIsFull(s: GameState, dist: Int32Array, ignore = -1): boolean {
  let area = 0;
  for (const v of dist) if (v >= 0) area++;
  if (area >= C.treasureSmallPocket) return false;
  const inside = s.treasures.filter((t) => t !== ignore && dist[t] >= 0).length;
  return inside >= C.treasureSmallPocketMax;
}

/** May the next spawn be legendary? (The roll itself happens in spawnTreasure.) */
export function legendaryEligible(s: GameState) {
  return (
    C.legendaryChance > 0 &&
    s.legendaryTile < 0 &&
    s.takenThisRoom >= C.legendaryMinTakenInRoom &&
    s.spawnsSinceLegendary >= C.legendaryMinSpawnGap
  );
}

export function spawnTreasure(s: GameState, forceLegendary = false): number {
  if (s.script) return spawnScripted(s);
  let legendary = forceLegendary || (legendaryEligible(s) && rand(s) < C.legendaryChance);
  let i = legendary ? chooseTreasureTile(s, -1, true) : -1;
  if (i < 0) {
    legendary = false;
    i = chooseTreasureTile(s);
  }
  if (i < 0) return -1;
  s.treasures.push(i);
  s.recentSpawns.push(i);
  if (s.recentSpawns.length > C.treasureRecentMemory) s.recentSpawns.shift();
  if (legendary) {
    s.legendaryTile = i;
    s.spawnsSinceLegendary = 0;
    s.events.push({ type: 'legendarySpawn', tile: i });
  } else s.spawnsSinceLegendary++;
  return i;
}

/** Intro room: the next scripted tile that is free floor (else a normal choice); never legendary. */
function spawnScripted(s: GameState): number {
  const sc = s.script!;
  let i = -1;
  while (sc.tiles.length && i < 0) {
    const t = sc.tiles.shift()!;
    if (s.grid.walls[t] === 0 && !s.gates.has(t) && !isPending(s, t) && !s.treasures.includes(t) && t !== tileOf(s, s.thief)) i = t;
  }
  if (i < 0) i = chooseTreasureTile(s);
  if (i < 0) return -1;
  s.treasures.push(i);
  s.recentSpawns.push(i);
  if (s.recentSpawns.length > C.treasureRecentMemory) s.recentSpawns.shift();
  return i;
}

/**
 * Keep the floor stocked and fair: any treasure the thief can no longer reach (gates moved) is
 * relocated to a reachable tile (a legendary stays legendary if a legendary-worthy tile exists);
 * missing treasures are topped up. If no valid tile exists, the treasure stays where it is.
 * Exception: if the thief has sealed themselves into a small pocket that already holds a treasure, cut-off
 * treasure stays outside (no loot farming inside a tiny walled-off area).
 */
export function revalidateTreasures(s: GameState) {
  const from = tileOf(s, s.thief);
  const dist = bfs(s.grid, from, walkableSoon(s));
  for (let k = 0; k < s.treasures.length; k++) {
    const t = s.treasures[k];
    if (dist[t] >= 0 && !s.gates.has(t)) continue;
    if (s.script && !s.gates.has(t)) continue; // intro: treasure behind a gate stays put (that's the lesson)
    // A small sealed pocket keeps at most treasureSmallPocketMax treasures: the rest stay outside.
    if (!s.gates.has(t) && pocketIsFull(s, dist, t)) continue;
    const wasLegendary = t === s.legendaryTile;
    let to = wasLegendary ? chooseTreasureTile(s, t, true) : -1;
    if (to < 0) to = chooseTreasureTile(s, t);
    if (to < 0) continue;
    s.treasures[k] = to;
    if (wasLegendary) s.legendaryTile = to;
    s.events.push({ type: 'treasureMoved', from: t, to });
  }
  while (s.treasures.length < floorTarget(s)) if (spawnTreasure(s) < 0) break;
}

/**
 * Choose an edge tile for the next skylight. In order of preference:
 *  1. reachable without bribes, close enough to make in warn + part of the open window, preferably one the
 *     thief reaches at least skylightThiefLead steps before the guard, and far-ish
 *     (≥ skylightFarFraction of the farthest such tile, by real path distance);
 *  2. any reachable edge tile, nearest first (distance preference relaxed);
 *  3. an edge tile behind gates the thief can afford to bribe with carried loot, cheapest first.
 * Never: a wall, gate, pending gate, treasure, the thief's or guard's tile, or the last skylight tile.
 * Returns -1 if nothing qualifies (the caller retries shortly).
 */
export function pickSkylightTile(s: GameState): number {
  const from = tileOf(s, s.thief);
  const guardTile = tileOf(s, s.guard);
  const ok = (i: number) =>
    isEdge(s.grid, i) &&
    s.grid.walls[i] === 0 &&
    !s.gates.has(i) &&
    !isPending(s, i) &&
    !s.treasures.includes(i) &&
    i !== from &&
    i !== guardTile &&
    i !== s.sky.tile;
  const dist = bfs(s.grid, from, walkableSoon(s));
  const reachable: number[] = [];
  for (let i = 0; i < dist.length; i++) if (ok(i) && dist[i] > 0) reachable.push(i);

  const maxSteps = (C.skylightWarnTime + C.skylightOpenTime * C.skylightReachFraction) * C.thiefSpeed;
  let fair = reachable.filter((i) => dist[i] <= maxSteps);
  // Prefer exits the thief reaches clearly before the guard, so the escape run doesn't start with the guard
  // already standing between you and the way out. Relaxed if no such tile exists.
  if (C.skylightThiefLead >= 0 && fair.length) {
    const gDist = bfs(s.grid, guardTile, walkableSoon(s));
    const ahead = fair.filter((i) => gDist[i] < 0 || dist[i] + C.skylightThiefLead <= gDist[i]);
    if (ahead.length) fair = ahead;
  }
  if (fair.length) {
    const far = Math.max(...fair.map((i) => dist[i]));
    const preferred = fair.filter((i) => dist[i] >= far * C.skylightFarFraction);
    return preferred[Math.floor(rand(s) * preferred.length)];
  }
  if (reachable.length) return reachable.reduce((a, b) => (dist[b] < dist[a] ? b : a));

  // Behind gates: only if the thief can afford every bribe on the cheapest route.
  const cost = dijkstra(s.grid, from, (i) => (s.grid.walls[i] ? Infinity : s.gates.get(i)?.value ?? 0));
  let bestTile = -1;
  for (let i = 0; i < cost.length; i++) {
    if (!ok(i) || cost[i] > s.carried) continue;
    if (bestTile < 0 || cost[i] < cost[bestTile]) bestTile = i;
  }
  return bestTile;
}

/** Real step distance from the thief to tile i (through gates only if no open route exists). */
export function stepsFromThief(s: GameState, target: number): number {
  const from = tileOf(s, s.thief);
  const d = bfs(s.grid, from, (i) => s.grid.walls[i] === 0 && !s.gates.has(i))[target];
  if (d >= 0) return d;
  return bfs(s.grid, from, floorOnly(s))[target];
}

