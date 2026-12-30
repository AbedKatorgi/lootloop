// Chooses the next room: a theme from a shuffle bag, then a seeded procedural layout that passes
// static checks and a quick pickup/gate stress run. If nothing passes within the attempt budget, the
// theme's hand-made room is used (always valid). Everything here depends only on the run seed and the
// room number, never on how the player played, so any room can be reproduced from the run seed.

import { CONFIG as C } from '../config';
import { bfs, neighbours } from './grid';
import { LAYOUTS, type LayoutDef } from '../layouts/museums';
import { buildCandidate, checkCandidate, difference, guardBonusFor, layoutStats, mixSeed, mulberry32, THEME_NAMES, type ThemeId } from '../layouts/generator';
import { createRun, isPending, tileOf, walkableSoon, type GameState } from './state';
import { step } from './game';

export interface RoomDef extends LayoutDef {
  seed: number; // room seed (run seed + room number)
  generated: boolean; // false = hand-made fallback
  attempts: number; // candidates tried
}

const ALL_THEMES: ThemeId[] = ['relics', 'royal', 'modern', 'natural', 'vault'];

/** Theme for the next room: every theme once per cycle, never the same twice in a row. */
export function nextTheme(s: GameState): ThemeId {
  if (!s.themeBag.length) {
    const rnd = mulberry32(mixSeed(s.seed, 0x7e3e + s.themeCycle++));
    const order = [...ALL_THEMES];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (order[0] === s.layout?.theme) [order[0], order[1]] = [order[1], order[0]];
    s.themeBag = order;
  }
  return s.themeBag.shift()!;
}

/**
 * Quick dynamic check: with the guard parked, collect `stressPickups` treasures the way a player would
 * (nearest reachable, leaving toward the next), letting each gate slam. Fails if the thief keeps finding
 * nothing reachable without bribing (more than `stressMaxForcedBribes` times) or gets stuck.
 */
export function stressTest(rows: string[], room: number, seed: number): { ok: boolean; picks: number; forced: number } {
  const G = C.mapGen;
  const t = createRun(seed, { layouts: [{ name: 'stress', theme: 'relics', guardBonus: 0, rows }], layoutIndex: 0, skipValidation: true });
  t.room = room;
  t.guard.delay = 1e9;
  const idle = { x: 0, y: 0 };
  const place = (i: number) => {
    const x = (i % t.grid.cols) + 0.5;
    const y = Math.floor(i / t.grid.cols) + 0.5;
    t.thief.x = t.thief.px = x;
    t.thief.y = t.thief.py = y;
  };
  let picks = 0;
  let forced = 0;
  for (let guard = 0; guard < G.stressPickups * 3 && picks < G.stressPickups; guard++) {
    const d = bfs(t.grid, tileOf(t, t.thief), walkableSoon(t));
    const reach = t.treasures.filter((x) => d[x] >= 0);
    if (!reach.length) {
      // nothing reachable: the player would have to bribe out (cheapest gate touching their area)
      if (++forced > G.stressMaxForcedBribes) return { ok: false, picks, forced };
      const gates = [...t.gates.values()].filter((g) => neighbours(t.grid, g.tile).some((n) => d[n] >= 0));
      if (!gates.length) return { ok: false, picks, forced };
      gates.sort((a, b) => a.value - b.value);
      t.gates.delete(gates[0].tile);
      t.navVersion++;
      continue;
    }
    const target = reach.reduce((a, b) => (d[b] < d[a] ? b : a));
    place(target);
    step(t, idle, C.fixedStep);
    if (t.events.some((e) => e.type === 'pickup')) picks++;
    t.events.length = 0;
    // leave the tile toward the next nearest treasure so its gate can slam
    const d2 = bfs(t.grid, target, walkableSoon(t));
    const next = t.treasures.filter((x) => d2[x] >= 0).sort((a, b) => d2[a] - d2[b])[0];
    const toNext = next !== undefined ? bfs(t.grid, next, walkableSoon(t)) : null;
    const exits = neighbours(t.grid, target).filter((n) => t.grid.walls[n] === 0 && !t.gates.has(n) && !isPending(t, n));
    if (!exits.length) return { ok: false, picks, forced };
    exits.sort((a, b) => (toNext ? (toNext[a] < 0 ? 1e9 : toNext[a]) - (toNext[b] < 0 ? 1e9 : toNext[b]) : 0));
    place(exits[0]);
    for (let k = 0; k < Math.ceil(C.gateSlamDelay / C.fixedStep) + 3; k++) step(t, idle, C.fixedStep);
    t.events.length = 0;
  }
  return { ok: picks >= G.stressPickups, picks, forced };
}

/** Build the room for s.room (procedural, else the theme's hand-made fallback). Pure given the seeds. */
export function chooseRoom(s: GameState): RoomDef {
  const G = C.mapGen;
  const theme = nextTheme(s);
  const roomSeed = mixSeed(s.seed, s.room);
  const prev = s.layout?.rows;
  let stressLeft = G.maxStressChecks;
  let attempt = 0;
  for (; attempt < G.maxAttempts && stressLeft > 0; attempt++) {
    const seed = mixSeed(roomSeed, attempt);
    const rows = buildCandidate(seed, s.room, theme);
    if (checkCandidate(rows, s.room).length) continue;
    if (prev && difference(rows, prev) < G.minDifference) continue;
    stressLeft--;
    if (!stressTest(rows, s.room, seed).ok) continue;
    return { name: THEME_NAMES[theme], theme, guardBonus: guardBonusFor(layoutStats(rows)), rows, seed: roomSeed, generated: true, attempts: attempt + 1 };
  }
  const fb = LAYOUTS.find((l) => l.theme === theme) ?? LAYOUTS[0];
  return { ...fb, seed: roomSeed, generated: false, attempts: attempt };
}
