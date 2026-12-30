// Seeded procedural museum rooms (9 × 15), built from designed pieces, never from random wall noise.
//
// Every hand-made room follows the same structure, and so do generated ones:
//   • "pillars" can stand on tiles with odd column AND odd row (a 4 × 7 lattice);
//   • a wall piece joins two neighbouring pillars through the tile between them, or joins an edge pillar
//     to the outer wall;
//   • tiles with even column AND even row are always floor.
// Wall pieces are only added if they don't close a loop of walls (union-find, the outer wall counts as one
// piece). That guarantees all floor stays connected; floor loops (alternative routes) come from the gaps.
//
// Building blocks: display case (3-wide), wall run (5-wide corridor wall), spine (vertical gallery wall),
// L-corner, T-junction, edge stub (a chokepoint against the outer wall) and open halls (pillars left out).
// Each museum theme weights these differently, so themes keep a recognisable character.
//
// Difficulty grows gradually with the room number: more wall, fewer loops, a few dead ends and
// chokepoints later on. Corridors are always one full tile wide and the arena never shrinks.

import { CONFIG as C } from '../config';
import { bfs, chokeMap, isEdge, parseLayout } from '../core/grid';
import type { LayoutDef } from './museums';

export type ThemeId = LayoutDef['theme'];

export const THEME_NAMES: Record<ThemeId, string> = {
  relics: 'Ancient Relics',
  royal: 'Royal Collection',
  modern: 'Modern Art',
  natural: 'Natural History',
  vault: 'The Grand Vault',
};

type Block = 'case' | 'run' | 'spine' | 'corner' | 'tee' | 'stub';
interface Flavour {
  weights: Record<Block, number>;
  symmetry: number; // chance of a mirrored (left/right) room
  halls: [number, number]; // min/max open halls (pillars left out)
}
const FLAVOURS: Record<ThemeId, Flavour> = {
  relics: { weights: { case: 3, run: 2, spine: 2, corner: 2, tee: 1, stub: 1 }, symmetry: 0.8, halls: [0, 1] },
  royal: { weights: { case: 4, run: 1, spine: 1, corner: 1, tee: 1, stub: 1 }, symmetry: 0.9, halls: [1, 2] },
  modern: { weights: { case: 1, run: 3, spine: 2, corner: 1, tee: 1, stub: 2 }, symmetry: 0.7, halls: [0, 2] },
  natural: { weights: { case: 1, run: 2, spine: 2, corner: 3, tee: 2, stub: 1 }, symmetry: 0.5, halls: [0, 1] },
  vault: { weights: { case: 2, run: 1, spine: 1, corner: 1, tee: 2, stub: 3 }, symmetry: 1, halls: [0, 1] },
};

export interface Profile {
  walls: [number, number]; // total wall tiles
  minLoops: number; // independent alternative routes (cyclomatic number of the floor graph)
  maxDeadEnds: number;
  maxCuts: number; // tiles that split the room in two if blocked (true chokepoints)
}

/** Difficulty profile for a room number: gentle in room 1, settles at the "late" profile by room ~12. */
export function profileFor(room: number): Profile {
  const G = C.mapGen;
  const c = Math.max(0, Math.min(1, (room - 1) / (G.fullComplexityRoom - 1)));
  const lerp = (a: number, b: number) => Math.round(a + (b - a) * c);
  return {
    walls: [lerp(G.wallsIntro[0], G.wallsLate[0]), lerp(G.wallsIntro[1], G.wallsLate[1])],
    minLoops: lerp(G.minLoopsIntro, G.minLoopsLate),
    maxDeadEnds: lerp(0, G.maxDeadEndsLate),
    maxCuts: lerp(0, G.maxCutsLate),
  };
}

export function mulberry32(seed: number) {
  let t = seed | 0;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let x = Math.imul(t ^ (t >>> 15), t | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mix two integers into a well-spread 32-bit seed. */
export function mixSeed(a: number, b: number): number {
  let h = (a ^ Math.imul(b + 0x9e3779b9, 0x85ebca6b)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

const COLS = 9;
const ROWS = 15;
const BORDER = -1;

/** Build one candidate (no validation). Deterministic for (seed, room, theme). */
export function buildCandidate(seed: number, room: number, theme: ThemeId): string[] {
  const rnd = mulberry32(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
  const fl = FLAVOURS[theme];
  const prof = profileFor(room);
  const intro = room <= C.mapGen.introRooms;
  const symmetric = intro || rnd() < fl.symmetry;
  const target = prof.walls[0] + Math.floor(rnd() * (prof.walls[1] - prof.walls[0] + 1));

  const wall = new Uint8Array(COLS * ROWS);
  const at = (c: number, r: number) => r * COLS + c;
  const pillarCols = [1, 3, 5, 7];
  const pillarRows = [1, 3, 5, 7, 9, 11, 13];
  const mirrorC = (c: number) => COLS - 1 - c;

  // Open halls: leave a pillar (and maybe its neighbour) out. Never on the thief's start row.
  const present = new Set<number>();
  for (const c of pillarCols) for (const r of pillarRows) present.add(at(c, r));
  const halls = fl.halls[0] + Math.floor(rnd() * (fl.halls[1] - fl.halls[0] + 1)) + (intro ? 1 : 0);
  for (let h = 0; h < halls; h++) {
    const c = pick(pillarCols);
    const r = pick(pillarRows.slice(1, -1));
    const drop = [at(c, r)];
    if (rnd() < 0.5 && c + 2 <= 7) drop.push(at(c + 2, r));
    for (const p of drop) {
      present.delete(p);
      if (symmetric) present.delete(at(mirrorC(p % COLS), Math.floor(p / COLS)));
    }
  }
  for (const p of present) wall[p] = 1;

  // Union-find over pillars + the outer wall, so wall pieces never enclose floor.
  const parent = new Map<number, number>();
  const find = (x: number): number => {
    let p = parent.get(x) ?? x;
    if (p !== x) {
      p = find(p);
      parent.set(x, p);
    }
    return p;
  };
  const union = (a: number, b: number) => parent.set(find(a), find(b));

  // A wall piece: the tile between pillar a and pillar/border b.
  interface Piece {
    tile: number;
    a: number;
    b: number;
  }
  const pieceBetween = (c1: number, r1: number, c2: number, r2: number): Piece | null => {
    const a = at(c1, r1);
    if (!present.has(a)) return null;
    if (c2 < 1 || c2 > 7 || r2 < 1 || r2 > 13) {
      // toward the outer wall
      const tc = c2 < 1 ? 0 : c2 > 7 ? COLS - 1 : c1;
      const tr = r2 < 1 ? 0 : r2 > 13 ? ROWS - 1 : r1;
      return { tile: at(tc, tr), a, b: BORDER };
    }
    const b = at(c2, r2);
    if (!present.has(b)) return null;
    return { tile: at((c1 + c2) / 2, (r1 + r2) / 2), a, b };
  };
  const mirrorPiece = (p: Piece): Piece => {
    const m = (i: number) => (i === BORDER ? BORDER : at(mirrorC(i % COLS), Math.floor(i / COLS)));
    return { tile: m(p.tile), a: m(p.a), b: m(p.b) };
  };
  let wallCount = present.size;
  const tryAdd = (pieces: (Piece | null)[]): boolean => {
    const list = pieces.filter((p): p is Piece => p !== null);
    if (!list.length) return false;
    const all = symmetric ? [...list, ...list.map(mirrorPiece)] : list;
    // de-duplicate (self-mirrored pieces in the centre column)
    const uniq = all.filter((p, k) => all.findIndex((q) => q.tile === p.tile) === k && !wall[p.tile]);
    if (!uniq.length) return false;
    // Check the whole group against cycles before committing anything.
    const snapshot = new Map(parent);
    for (const p of uniq) {
      if (find(p.a) === find(p.b)) {
        parent.clear();
        for (const [k, v] of snapshot) parent.set(k, v);
        return false;
      }
      union(p.a, p.b);
    }
    // Never wall the thief's start or the tiles right beside it.
    if (uniq.some((p) => p.tile === at(4, 14) || p.tile === at(3, 14) || p.tile === at(5, 14))) {
      parent.clear();
      for (const [k, v] of snapshot) parent.set(k, v);
      return false;
    }
    for (const p of uniq) wall[p.tile] = 1;
    // Keep the piece only if the room stays within this room's dead-end and chokepoint limits.
    const g = { cols: COLS, rows: ROWS, walls: wall };
    if (countDeadEnds(g) > prof.maxDeadEnds || countCuts(g) > prof.maxCuts) {
      for (const p of uniq) wall[p.tile] = 0;
      parent.clear();
      for (const [k, v] of snapshot) parent.set(k, v);
      return false;
    }
    wallCount += uniq.length;
    return true;
  };

  const blocks = Object.entries(fl.weights) as [Block, number][];
  const total = blocks.reduce((a, [, w]) => a + w, 0);
  const chooseBlock = (): Block => {
    let x = rnd() * total;
    for (const [b, w] of blocks) {
      x -= w;
      if (x <= 0) return b;
    }
    return 'case';
  };
  const H = (c: number, r: number, dir: 1 | -1) => pieceBetween(c, r, c + 2 * dir, r);
  const V = (c: number, r: number, dir: 1 | -1) => pieceBetween(c, r, c, r + 2 * dir);

  for (let tries = 0; tries < 300 && wallCount < target; tries++) {
    const c = symmetric ? pick([1, 3]) : pick(pillarCols);
    const r = pick(pillarRows);
    const dx: 1 | -1 = rnd() < 0.5 ? 1 : -1;
    const dy: 1 | -1 = rnd() < 0.5 ? 1 : -1;
    switch (chooseBlock()) {
      case 'case':
        tryAdd([H(c, r, dx)]);
        break;
      case 'run':
        tryAdd([H(c, r, 1), H(c + 2, r, 1)]);
        break;
      case 'spine':
        tryAdd(rnd() < 0.5 ? [V(c, r, dy)] : [V(c, r, 1), V(c, r + 2, 1)]);
        break;
      case 'corner':
        tryAdd([H(c, r, dx), V(c, r, dy)]);
        break;
      case 'tee':
        tryAdd([H(c, r, 1), H(c, r, -1), V(c, r, dy)]);
        break;
      case 'stub': {
        // join an edge pillar to the outer wall (side walls only: top/bottom rows stay open for skylights)
        const side = rnd() < 0.5 ? 1 : 7;
        tryAdd([pieceBetween(side, r, side === 1 ? -1 : 9, r)]);
        break;
      }
    }
  }

  const rows: string[] = [];
  for (let r = 0; r < ROWS; r++) {
    let line = '';
    for (let c = 0; c < COLS; c++) line += c === 4 && r === ROWS - 1 ? 'T' : wall[at(c, r)] ? '#' : '.';
    rows.push(line);
  }
  return rows;
}

function countDeadEnds(g: { cols: number; rows: number; walls: Uint8Array }): number {
  let n = 0;
  for (let i = 0; i < g.walls.length; i++) {
    if (g.walls[i]) continue;
    const c = i % g.cols;
    const r = (i / g.cols) | 0;
    let deg = 0;
    if (c > 0 && !g.walls[i - 1]) deg++;
    if (c < g.cols - 1 && !g.walls[i + 1]) deg++;
    if (r > 0 && !g.walls[i - g.cols]) deg++;
    if (r < g.rows - 1 && !g.walls[i + g.cols]) deg++;
    if (deg <= 1) n++;
  }
  return n;
}
function countCuts(g: { cols: number; rows: number; walls: Uint8Array }): number {
  const m = chokeMap(g);
  let n = 0;
  for (const v of m) if (v === 2) n++;
  return n;
}

export interface LayoutStats {
  floor: number;
  walls: number;
  loops: number;
  deadEnds: number;
  cuts: number;
  corridors: number;
  edgeFloor: number;
  edgeTop: number; // edge floor tiles in the top half (skylight spots far from the start)
  guardDist: number; // steps from the thief's start to the guard's start (the farthest tile)
  startExits: number;
  connected: boolean;
}

export function layoutStats(rows: string[]): LayoutStats {
  const { grid, start } = parseLayout(rows);
  const n = grid.walls.length;
  const open = (i: number) => grid.walls[i] === 0;
  let floor = 0;
  let edges = 0;
  let deadEnds = 0;
  let edgeFloor = 0;
  let edgeTop = 0;
  const degree = (i: number) => {
    const c = i % grid.cols;
    const r = (i / grid.cols) | 0;
    let deg = 0;
    for (const [dc, dr] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ]) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= grid.cols || nr >= grid.rows) continue;
      if (open(nr * grid.cols + nc)) deg++;
    }
    return deg;
  };
  for (let i = 0; i < n; i++) {
    if (!open(i)) continue;
    floor++;
    if (isEdge(grid, i)) {
      edgeFloor++;
      if (i / grid.cols < grid.rows / 2) edgeTop++;
    }
    const deg = degree(i);
    edges += deg;
    if (deg <= 1) deadEnds++;
  }
  const choke = chokeMap(grid);
  let cuts = 0;
  let corridors = 0;
  for (let i = 0; i < n; i++) {
    if (choke[i] === 2) cuts++;
    if (choke[i] === 1) corridors++;
  }
  const d = bfs(grid, start, open);
  let far = 0;
  let reached = 0;
  for (const v of d) {
    if (v >= 0) reached++;
    far = Math.max(far, v);
  }
  return {
    floor,
    walls: n - floor,
    loops: edges / 2 - floor + 1,
    deadEnds,
    cuts,
    corridors,
    edgeFloor,
    edgeTop,
    guardDist: far,
    startExits: degree(start),
    connected: reached === floor,
  };
}

/** Static checks for one candidate against its room's profile. Returns problems (empty = valid). */
export function checkCandidate(rows: string[], room: number): string[] {
  const st = layoutStats(rows);
  const p = profileFor(room);
  const G = C.mapGen;
  const out: string[] = [];
  if (!st.connected) out.push('floor not connected');
  if (st.walls < p.walls[0] - 2 || st.walls > p.walls[1] + 2) out.push(`walls ${st.walls} outside ${p.walls}`);
  if (st.loops < p.minLoops) out.push(`loops ${st.loops} < ${p.minLoops}`);
  if (st.deadEnds > p.maxDeadEnds) out.push(`dead ends ${st.deadEnds} > ${p.maxDeadEnds}`);
  if (st.cuts > p.maxCuts) out.push(`chokepoints ${st.cuts} > ${p.maxCuts}`);
  if (st.guardDist < G.minGuardStartSteps) out.push(`guard starts ${st.guardDist} steps away`);
  if (st.edgeFloor < G.minEdgeFloor || st.edgeTop < G.minEdgeTop) out.push(`too few skylight spots (${st.edgeFloor}, top ${st.edgeTop})`);
  if (st.startExits < 2) out.push('thief starts in a dead end');
  return out;
}

/** Tiles that differ between two rooms (to avoid near-repeats back to back). */
export function difference(a: string[], b: string[]): number {
  let d = 0;
  for (let r = 0; r < a.length; r++) for (let c = 0; c < a[r].length; c++) if ((a[r][c] === '#') !== (b[r]?.[c] === '#')) d++;
  return d;
}

/** Guard speed adjustment from openness, like the hand-made rooms (open rooms: a touch faster guard). */
export function guardBonusFor(st: LayoutStats): number {
  return Math.max(-0.02, Math.min(0.02, (st.loops - 12) * 0.002));
}
