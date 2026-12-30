// Game state shape, room setup and small shared helpers. Pure: no DOM.
// Positions are in tile units: the centre of tile (c, r) is (c + 0.5, r + 0.5).

import { CONFIG as C } from '../config';
import { LAYOUTS, validateLayout, type LayoutDef } from '../layouts/museums';
import { chokeMap, colOf, inBounds, parseLayout, rowOf, tileAt, type Grid } from './grid';
import { spawnTreasure } from './spawning'; // circular but safe: only called at run time

export interface Input {
  x: number; // -1..1
  y: number; // -1..1 (down is positive)
  dash?: boolean; // true on the tick a dash was requested
}

export interface Body {
  x: number;
  y: number;
  px: number; // position at the start of the last tick (for render interpolation + swept capture)
  py: number;
  fx: number; // facing (unit vector)
  fy: number;
}

export interface Thief extends Body {
  vx: number;
  vy: number;
  dashT: number; // time left in the current dash
  dashCd: number; // time until the next dash is allowed
  dashX: number; // locked dash direction
  dashY: number;
}

export interface Guard extends Body {
  delay: number; // start-of-room grace left
  next: number; // tile he's walking to (-1 = none)
  breaking: number; // gate tile he's breaking (-1 = none)
  recoverT: number; // pause left after breaking a gate
  stuckT: number; // how long he's been failing to move while walking
  stalled: boolean; // true when he has no way at all to make progress (used by the fail-safe)
}

export interface Gate {
  tile: number;
  value: number;
  breakT: number; // guard break progress, seconds
}

export interface Pending {
  tile: number;
  value: number;
  clearT: number; // how long the tile has been fully clear of thief and guard
}

export type SkyPhase = 'none' | 'warn' | 'open' | 'closed';

export interface Sky {
  phase: SkyPhase;
  tile: number;
  t: number; // time left in this phase
}

export interface Bribe {
  tile: number; // gate being pushed (-1 = none)
  t: number;
  locked: boolean; // pushing, but can't afford it
}

export interface RunStats {
  treasuresStolen: number;
  legendaries: number;
  escapes: number;
  bestEscape: number; // most loot banked in one escape this run
}

export type GameEvent =
  | { type: 'pickup'; tile: number; value: number; carried: number; legendary: boolean }
  | { type: 'legendarySpawn'; tile: number }
  | { type: 'gateClose'; tile: number; value: number }
  | { type: 'bribe'; tile: number; value: number }
  | { type: 'bribeLocked'; tile: number; value: number }
  | { type: 'dash'; x: number; y: number }
  | { type: 'guardBreakStart'; tile: number }
  | { type: 'guardBreak'; tile: number; value: number }
  | { type: 'treasureMoved'; from: number; to: number }
  | { type: 'failsafe'; tile: number; value: number }
  | { type: 'skylightWarn'; tile: number }
  | { type: 'skylightOpen'; tile: number }
  | { type: 'skylightClose'; tile: number }
  | {
      type: 'escape';
      loot: number;
      room: number;
      fromLayout: number; // layout index of the room just escaped (for the transition)
      skylight: number;
      narrow: boolean;
      gates: { tile: number; value: number }[]; // nearest the skylight first: the shatter chain order
    }
  | { type: 'caught'; carried: number; room: number; skylightSteps: number | null };

export interface GameState {
  layouts: LayoutDef[];
  layoutIndex: number;
  bag: number[]; // upcoming room order (shuffle bag)
  grid: Grid;
  choke: Uint8Array;
  room: number; // 1-based room number in this run
  rngState: number;
  thief: Thief;
  guard: Guard;
  gates: Map<number, Gate>;
  pending: Pending[];
  treasures: number[];
  legendaryTile: number; // tile of the legendary treasure on the floor (-1 = none)
  spawnsSinceLegendary: number;
  recentSpawns: number[];
  carried: number;
  banked: number;
  nextValue: number;
  takenThisRoom: number;
  sky: Sky;
  bribe: Bribe;
  navVersion: number; // bumps whenever gates change, so cached paths know to recompute
  failsafeT: number;
  caught: boolean;
  time: number;
  roomTime: number;
  stats: RunStats;
  events: GameEvent[];
}

// ── RNG (mulberry32, deterministic for a given seed) ─────────────────────────
export function rand(s: GameState): number {
  s.rngState = (s.rngState + 0x6d2b79f5) | 0;
  let t = s.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ── Helpers ──────────────────────────────────────────────────────────────────
export const tileOfPos = (s: GameState, x: number, y: number) =>
  tileAt(s.grid, Math.min(s.grid.cols - 1, Math.max(0, Math.floor(x))), Math.min(s.grid.rows - 1, Math.max(0, Math.floor(y))));
export const tileOf = (s: GameState, b: { x: number; y: number }) => tileOfPos(s, b.x, b.y);
export const centreOf = (s: GameState, i: number) => ({ x: colOf(s.grid, i) + 0.5, y: rowOf(s.grid, i) + 0.5 });
export const isPending = (s: GameState, i: number) => s.pending.some((p) => p.tile === i);
export const layoutOf = (s: GameState) => s.layouts[s.layoutIndex];

export function isBlocked(s: GameState, c: number, r: number): boolean {
  if (!inBounds(s.grid, c, r)) return true;
  const i = tileAt(s.grid, c, r);
  return s.grid.walls[i] === 1 || s.gates.has(i);
}

/** Passable for anyone right now: floor without a gate. */
export const walkable = (s: GameState) => (i: number) => s.grid.walls[i] === 0 && !s.gates.has(i);
/** Passable once pending gates have closed (the thief's real future map). */
export const walkableSoon = (s: GameState) => (i: number) => s.grid.walls[i] === 0 && !s.gates.has(i) && !isPending(s, i);
export const floorOnly = (s: GameState) => (i: number) => s.grid.walls[i] === 0;

export function setGates(s: GameState, mutate: () => void) {
  mutate();
  s.navVersion++;
}

// ── Run / room setup ─────────────────────────────────────────────────────────
export interface RunOptions {
  layouts?: LayoutDef[];
  layoutIndex?: number; // force the first room
  spawnTreasure?: boolean; // tests can turn off automatic spawning
  skipValidation?: boolean; // tests with deliberately odd layouts
}

/** Next room from a shuffle bag: every layout once per cycle, never the same room twice in a row. */
export function nextLayoutIndex(s: GameState): number {
  const n = s.layouts.length;
  if (n === 1) return 0;
  if (s.bag.length === 0) {
    const order = [...Array(n).keys()];
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rand(s) * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (order[0] === s.layoutIndex) [order[0], order[1]] = [order[1], order[0]];
    s.bag = order;
  }
  return s.bag.shift()!;
}

export function createRun(seed: number, opts: RunOptions = {}): GameState {
  const layouts = opts.layouts ?? LAYOUTS;
  if (!opts.skipValidation) {
    const problems = layouts.flatMap(validateLayout);
    if (problems.length) throw new Error(`Invalid museum layouts:\n${problems.join('\n')}`);
  }
  const s = {
    layouts,
    layoutIndex: -1,
    bag: [],
    room: 1,
    rngState: seed | 0,
    carried: 0,
    banked: 0,
    caught: false,
    time: 0,
    navVersion: 0,
    stats: { treasuresStolen: 0, legendaries: 0, escapes: 0, bestEscape: 0 },
    events: [],
  } as unknown as GameState;
  const first = opts.layoutIndex ?? nextLayoutIndex(s);
  if (opts.layoutIndex !== undefined) s.bag = [];
  loadRoom(s, first, opts.spawnTreasure ?? true);
  return s;
}

export function loadRoom(s: GameState, layoutIndex: number, spawn = true) {
  const def = s.layouts[layoutIndex % s.layouts.length];
  const { grid, start } = parseLayout(def.rows);
  s.layoutIndex = layoutIndex % s.layouts.length;
  s.grid = grid;
  s.choke = chokeMap(grid);
  const sc = { x: colOf(grid, start) + 0.5, y: rowOf(grid, start) + 0.5 };
  s.thief = { x: sc.x, y: sc.y, px: sc.x, py: sc.y, fx: 0, fy: -1, vx: 0, vy: 0, dashT: 0, dashCd: s.thief?.dashCd ?? 0, dashX: 0, dashY: 0 };

  // Guard starts on the floor tile farthest (in steps) from the thief.
  const q = [start];
  const d = new Int32Array(grid.walls.length).fill(-1);
  d[start] = 0;
  while (q.length) {
    const cur = q.shift()!;
    const c = colOf(grid, cur);
    const r = rowOf(grid, cur);
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!inBounds(grid, c + dc, r + dr)) continue;
      const ni = tileAt(grid, c + dc, r + dr);
      if (grid.walls[ni] || d[ni] >= 0) continue;
      d[ni] = d[cur] + 1;
      q.push(ni);
    }
  }
  let far = start;
  for (let i = 0; i < d.length; i++) if (d[i] > d[far]) far = i;
  const gc = { x: colOf(grid, far) + 0.5, y: rowOf(grid, far) + 0.5 };
  s.guard = { x: gc.x, y: gc.y, px: gc.x, py: gc.y, fx: 0, fy: 1, delay: s.room <= 1 ? C.guardStartDelayFirstRoom : C.guardStartDelay, next: -1, breaking: -1, recoverT: 0, stuckT: 0, stalled: false };

  s.gates = new Map();
  s.navVersion++;
  s.pending = [];
  s.treasures = [];
  s.legendaryTile = -1;
  s.spawnsSinceLegendary = 0;
  s.recentSpawns = [];
  s.nextValue = 1;
  s.takenThisRoom = 0;
  s.sky = { phase: 'none', tile: -1, t: 0 };
  s.bribe = { tile: -1, t: 0, locked: false };
  s.failsafeT = 0;
  s.roomTime = 0;
  if (spawn) for (let k = 0; k < C.treasureOnFloor; k++) spawnTreasure(s);
}
