import { describe, expect, it } from 'vitest';
import { CONFIG as C } from '../src/config';
import { LAYOUTS, validateLayout, type LayoutDef } from '../src/layouts/museums';
import { bfs, isEdge, tileAt } from '../src/core/grid';
import {
  createRun,
  finalScore,
  guardSpeed,
  isSoftLocked,
  pickSkylightTile,
  planGuard,
  step,
  tileOf,
  centreOf,
  type GameState,
  type Input,
} from '../src/core/game';
import { revalidateTreasures, chooseTreasureTile } from '../src/core/spawning';
import { StickGesture, defaultStickOptions } from '../src/input/gestures';
import { loadRecords, updateRecords, type KV } from '../src/storage/records';

const DT = C.fixedStep;
const idle: Input = { x: 0, y: 0 };

// ── helpers ──────────────────────────────────────────────────────────────────
const L = (rows: string[], guardBonus = 0): LayoutDef => ({ name: 'test', theme: 'relics', guardBonus, rows });
function room(rows: string[], seed = 1): GameState {
  const s = createRun(seed, { layouts: [L(rows)], layoutIndex: 0, spawnTreasure: false, skipValidation: true });
  freezeGuard(s);
  return s;
}
function freezeGuard(s: GameState) {
  s.guard.delay = 1e9;
  s.guard.x = s.guard.px = -50; // parked off the board unless a test places him
  s.guard.y = s.guard.py = -50;
}
const T = (s: GameState, c: number, r: number) => tileAt(s.grid, c, r);
function put(b: { x: number; y: number; px?: number; py?: number }, c: number, r: number) {
  b.x = c + 0.5;
  b.y = r + 0.5;
  if ('px' in b) {
    b.px = b.x;
    b.py = b.y;
  }
}
function wakeGuard(s: GameState, c: number, r: number) {
  put(s.guard, c, r);
  s.guard.delay = 0;
}
/** Let pending gates finish their slam delay with everyone standing still. */
const settle = (s: GameState) => run(s, C.gateSlamDelay + 2 * DT);

function run(s: GameState, seconds: number, input: Input = idle) {
  const n = Math.round(seconds / DT);
  for (let k = 0; k < n; k++) step(s, input, DT);
}
const types = (s: GameState) => s.events.map((e) => e.type);
const gate = (s: GameState, tile: number, value: number) => {
  s.gates.set(tile, { tile, value, breakT: 0 });
  s.navVersion++;
};
const OPEN_5 = ['.....', '.....', '..T..', '.....', '.....'];

// ── Layouts ──────────────────────────────────────────────────────────────────
describe('museum layouts', () => {
  it.each(LAYOUTS.map((l) => [l.name, l] as const))('%s passes validation', (_, l) => {
    expect(validateLayout(l)).toEqual([]);
  });
  it('five distinct themes', () => {
    expect(new Set(LAYOUTS.map((l) => l.theme)).size).toBe(5);
  });
  it('validation catches a disconnected room', () => {
    const bad = L([...LAYOUTS[0].rows.slice(0, 7), '#########', ...LAYOUTS[0].rows.slice(8)]);
    expect(validateLayout(bad).some((p) => p.includes('unreachable'))).toBe(true);
    expect(() => createRun(1, { layouts: [bad] })).toThrow(/Invalid museum layouts/);
  });
  it('room order never repeats the same room twice in a row', () => {
    const s = createRun(42);
    let prev = s.layoutIndex;
    for (let k = 0; k < 40; k++) {
      s.sky = { phase: 'open', tile: T(s, 0, 0), t: 5 };
      s.grid.walls[T(s, 0, 0)] = 0;
      put(s.thief, 0, 0);
      freezeGuard(s);
      step(s, idle, DT);
      expect(s.layoutIndex).not.toBe(prev);
      prev = s.layoutIndex;
    }
  });
});

// ── Determinism ──────────────────────────────────────────────────────────────
describe('determinism', () => {
  it('same seed + same inputs → identical run', () => {
    const play = () => {
      const s = createRun(1234);
      const inputs: Input[] = [{ x: 1, y: 0 }, { x: 0, y: -1 }, { x: -1, y: 0 }, { x: 0, y: 1, dash: true }];
      for (let k = 0; k < 600 && !s.caught; k++) step(s, inputs[Math.floor(k / 37) % 4], DT);
      return JSON.stringify({ t: s.thief, g: s.guard, tr: s.treasures, gates: [...s.gates.keys()], c: s.carried, sky: s.sky });
    };
    expect(play()).toBe(play());
  });
});

// ── 1. Treasure scoring ──────────────────────────────────────────────────────
describe('treasure scoring', () => {
  function grab(s: GameState, c: number, r: number) {
    s.treasures = [T(s, c, r)];
    put(s.thief, c, r);
    step(s, idle, DT);
    const v = s.pending.at(-1)!.value;
    s.treasures = [];
    put(s.thief, 2, 2);
    step(s, idle, DT);
    return v;
  }
  it('values go 1, 2, 3 … within a room', () => {
    const s = room(OPEN_5);
    expect([grab(s, 0, 0), grab(s, 4, 0), grab(s, 0, 4), grab(s, 4, 4)]).toEqual([1, 2, 3, 4]);
    expect(s.carried).toBe(10);
    expect(s.stats.treasuresStolen).toBe(4);
  });
  it('next value does not reset after a bribe or a guard break', () => {
    const s = room(['T....']);
    s.nextValue = 6;
    gate(s, T(s, 2, 0), 2);
    s.carried = 5;
    for (let k = 0; k < 120 && s.gates.size; k++) step(s, { x: 1, y: 0 }, DT);
    expect(s.gates.size).toBe(0);
    expect(s.nextValue).toBe(6);
    const b = room(['T......']);
    b.nextValue = 6;
    gate(b, T(b, 2, 0), 2);
    wakeGuard(b, 5, 0);
    for (let k = 0; k < 600 && b.gates.size; k++) step(b, idle, DT);
    expect(b.gates.size).toBe(0);
    expect(b.nextValue).toBe(6);
  });
});

// ── 4. Gate formation ────────────────────────────────────────────────────────
describe('gate formation', () => {
  it('slams only once the thief has fully left the tile', () => {
    const s = room(OPEN_5);
    s.treasures = [T(s, 2, 0)];
    put(s.thief, 2, 0);
    step(s, idle, DT);
    expect(s.pending.map((p) => p.tile)).toEqual([T(s, 2, 0)]);
    run(s, 2);
    expect(s.gates.size).toBe(0);
    s.thief.y = 1 + C.thiefRadius * 0.5; // still overlapping
    step(s, idle, DT);
    expect(s.gates.size).toBe(0);
    s.thief.y = 1 + C.thiefRadius + 0.01;
    step(s, idle, DT);
    expect(s.gates.size).toBe(0); // clear, but the short slam delay hasn't passed yet
    settle(s);
    expect(s.gates.get(T(s, 2, 0))?.value).toBe(1);
  });
  it('slam delay: stepping back onto the tile resets it', () => {
    const s = room(OPEN_5);
    s.treasures = [T(s, 2, 0)];
    put(s.thief, 2, 0);
    step(s, idle, DT);
    put(s.thief, 2, 2);
    run(s, C.gateSlamDelay * 0.6);
    put(s.thief, 2, 0);
    step(s, idle, DT);
    put(s.thief, 2, 2);
    run(s, C.gateSlamDelay * 0.6);
    expect(s.gates.size).toBe(0);
    settle(s);
    expect(s.gates.size).toBe(1);
  });
  it('diagonal departure across a corner still waits for full clearance', () => {
    const s = room(OPEN_5);
    s.treasures = [T(s, 2, 2)];
    put(s.thief, 2, 2);
    step(s, idle, DT);
    // centre just past the corner (3,3) but the circle still clips the tile corner
    s.thief.x = 3 + 0.2;
    s.thief.y = 3 + 0.2;
    step(s, idle, DT);
    expect(s.gates.size).toBe(0);
    s.thief.x = 3 + 0.24;
    s.thief.y = 3 + 0.24;
    settle(s);
    expect(s.gates.size).toBe(1);
  });
  it('dashing away right after pickup closes the gate behind you, not on you', () => {
    const s = room(['T........']);
    s.treasures = [T(s, 1, 0)];
    put(s.thief, 1, 0);
    step(s, idle, DT);
    run(s, 0.3, { x: 1, y: 0, dash: true });
    expect(s.gates.has(T(s, 1, 0))).toBe(true);
    expect(s.thief.x).toBeGreaterThan(2 + C.thiefRadius);
  });
  it('never closes on the guard', () => {
    const s = room(OPEN_5);
    s.treasures = [T(s, 2, 0)];
    put(s.thief, 2, 0);
    step(s, idle, DT);
    put(s.thief, 0, 4);
    put(s.guard, 2, 0);
    step(s, idle, DT);
    expect(s.gates.size).toBe(0);
    put(s.guard, -50, -50);
    settle(s);
    expect(s.gates.size).toBe(1);
  });
  it('several pending gates close independently', () => {
    const s = room(OPEN_5);
    s.pending.push({ tile: T(s, 0, 0), value: 1, clearT: 1 }, { tile: T(s, 4, 4), value: 2, clearT: 1 });
    put(s.thief, 0, 0);
    step(s, idle, DT);
    expect([...s.gates.keys()]).toEqual([T(s, 4, 4)]);
    put(s.thief, 2, 2);
    settle(s);
    expect(s.gates.size).toBe(2);
  });
});

// ── 5. Gate collision ────────────────────────────────────────────────────────
describe('gate collision', () => {
  it('blocks the thief, even while dashing', () => {
    const s = room(['T....']);
    gate(s, T(s, 2, 0), 99);
    run(s, 0.3, { x: 1, y: 0, dash: true });
    run(s, 1, { x: 1, y: 0 });
    expect(s.thief.x).toBeLessThanOrEqual(2 - C.thiefRadius + 1e-6);
  });
  it('blocks the guard', () => {
    const s = room(['T.....']);
    gate(s, T(s, 2, 0), 1);
    wakeGuard(s, 5, 0);
    run(s, 2);
    expect(s.guard.x).toBeGreaterThanOrEqual(3 + C.guardRadius - 1e-6);
  });
});

// ── 6. Bribing ───────────────────────────────────────────────────────────────
describe('bribe', () => {
  function setup(value: number, carried: number) {
    const s = room(['T....']);
    gate(s, T(s, 2, 0), value);
    s.carried = carried;
    put(s.thief, 1, 0);
    return s;
  }
  it('exactly enough loot: costs the gate value after 0.5s of pushing', () => {
    const s = setup(4, 4);
    run(s, C.bribeTime - 0.1, { x: 1, y: 0 });
    expect(s.gates.size).toBe(1);
    run(s, 0.2, { x: 1, y: 0 });
    expect(s.gates.size).toBe(0);
    expect(s.carried).toBe(0);
  });
  it('insufficient loot: locked, nothing deducted, banked loot never used', () => {
    const s = setup(5, 4);
    s.banked = 100;
    run(s, 2, { x: 1, y: 0 });
    expect(s.gates.size).toBe(1);
    expect(s.carried).toBe(4);
    expect(s.banked).toBe(100);
    expect(s.bribe.locked).toBe(true);
    expect(types(s)).toContain('bribeLocked');
  });
  it('stopping mid-push cancels progress', () => {
    const s = setup(1, 5);
    run(s, C.bribeTime * 0.7, { x: 1, y: 0 });
    run(s, 0.05, idle);
    expect(s.bribe.t).toBe(0);
    run(s, C.bribeTime * 0.7, { x: 1, y: 0 });
    expect(s.gates.size).toBe(1);
  });
  it('switching direction cancels progress', () => {
    const s = setup(1, 5);
    run(s, C.bribeTime * 0.7, { x: 1, y: 0 });
    run(s, 0.05, { x: 0, y: 1 });
    expect(s.bribe.tile).toBe(-1);
  });
  it('a brief bump (shorter than the cue) does nothing', () => {
    const s = setup(1, 5);
    run(s, C.bribeCueTime * 0.5, { x: 1, y: 0 });
    run(s, 0.1, { x: -1, y: 0 });
    expect(s.gates.size).toBe(1);
    expect(s.carried).toBe(5);
  });
  it('a dash cancels a bribe in progress', () => {
    const s = setup(1, 5);
    run(s, C.bribeTime * 0.6, { x: 1, y: 0 });
    step(s, { x: -1, y: 0, dash: true }, DT);
    expect(s.bribe.tile).toBe(-1);
  });
  it('pushing into a corner picks the gate on the dominant axis only', () => {
    const s = room(['.#.', '.T.', '...']);
    gate(s, T(s, 2, 1), 1);
    gate(s, T(s, 1, 2), 1);
    s.carried = 5;
    run(s, 0.6, { x: 0.9, y: 0.4 });
    expect(s.gates.has(T(s, 2, 1))).toBe(false);
    expect(s.gates.has(T(s, 1, 2))).toBe(true);
    expect(s.carried).toBe(4);
  });
  it('getting caught mid-bribe charges nothing', () => {
    const s = setup(2, 5);
    run(s, C.bribeTime * 0.5, { x: 1, y: 0 });
    wakeGuard(s, 1, 0);
    step(s, { x: 1, y: 0 }, DT);
    expect(s.caught).toBe(true);
    expect(s.gates.size).toBe(1);
    expect(types(s)).not.toContain('bribe');
  });
});

// ── 7–10. Guard ──────────────────────────────────────────────────────────────
describe('guard pursuit', () => {
  it('takes the shortest path', () => {
    const s = room(['T#.', '.#.', '...']);
    put(s.guard, 2, 0);
    expect(planGuard(s, T(s, 2, 0))).toEqual({ kind: 'move', tile: T(s, 2, 1) });
    expect(planGuard(s, T(s, 1, 2))).toEqual({ kind: 'move', tile: T(s, 0, 2) });
    s.guard.delay = 0;
    run(s, 4);
    expect(s.caught).toBe(true);
  });
  it('equal paths: picks one deterministically and still arrives', () => {
    const a = room(['.....', '.###.', '..T..']);
    wakeGuard(a, 2, 0);
    const b = room(['.....', '.###.', '..T..']);
    wakeGuard(b, 2, 0);
    expect(planGuard(a, T(a, 2, 0))).toEqual(planGuard(b, T(b, 2, 0)));
    run(a, 5);
    expect(a.caught).toBe(true);
  });
  it('re-plans when a new gate appears on his route', () => {
    // Loop: two ways round. Close the one he is heading for; he must turn around.
    const s = room(['.....', '.###.', 'T...G'.replace('G', '.')]);
    wakeGuard(s, 4, 2);
    const first = planGuard(s, T(s, 4, 2));
    expect(first).toEqual({ kind: 'move', tile: T(s, 3, 2) });
    gate(s, T(s, 2, 2), 9);
    expect(planGuard(s, T(s, 4, 2))).toEqual({ kind: 'move', tile: T(s, 4, 1) });
  });
  it('speed: 60% start, rises with carried loot and rooms, capped at 95%', () => {
    const s = room(OPEN_5);
    expect(guardSpeed(s)).toBeCloseTo(C.thiefSpeed * 0.6);
    s.carried = 10;
    expect(guardSpeed(s)).toBeCloseTo(C.thiefSpeed * (0.6 + 10 * C.guardPerLoot));
    s.room = 3;
    expect(guardSpeed(s)).toBeCloseTo(C.thiefSpeed * (0.6 + 10 * C.guardPerLoot + C.guardRoomCurve[2]));
    s.carried = 1000;
    expect(guardSpeed(s)).toBeCloseTo(C.thiefSpeed * 0.95);
    expect(guardSpeed(s)).toBeLessThan(C.thiefSpeed * C.dashSpeedMultiplier);
  });
});

describe('guard gate breaking', () => {
  it('with no open route: walks to the blocking gate, breaks it in 3s, thief keeps loot, then recovers', () => {
    const s = room(['T......']);
    const g = T(s, 2, 0);
    gate(s, g, 4);
    s.carried = 10;
    s.nextValue = 5;
    wakeGuard(s, 6, 0);
    expect(planGuard(s, T(s, 6, 0))).toEqual({ kind: 'move', tile: T(s, 5, 0) });
    expect(planGuard(s, T(s, 3, 0))).toEqual({ kind: 'break', gate: g });
    let startAt = -1;
    let brokeAt = -1;
    for (let k = 0; k < 600 && brokeAt < 0; k++) {
      step(s, idle, DT);
      for (const e of s.events) {
        if (e.type === 'guardBreakStart' && startAt < 0) startAt = s.time;
        if (e.type === 'guardBreak') brokeAt = s.time;
      }
      s.events.length = 0;
    }
    expect(brokeAt - startAt).toBeGreaterThanOrEqual(C.guardBreakTime - 0.05);
    expect(brokeAt - startAt).toBeLessThan(C.guardBreakTime + 0.6);
    expect(s.gates.has(g)).toBe(false);
    expect(s.carried).toBe(10);
    expect(s.nextValue).toBe(5);
    expect(s.guard.recoverT).toBeGreaterThan(0);
    const gx = s.guard.x;
    run(s, C.guardRecoverTime * 0.5);
    expect(s.guard.x).toBe(gx); // still recovering
  });
  it('picks the gate on the cheapest practical route, not just the first gate on the shortest walk', () => {
    // Thief boxed at the left. Shortest walk (along the top) passes TWO gates; the bottom route is
    // 2 tiles longer but has ONE gate. Breaking two gates costs far more than walking two extra tiles.
    const s = room([
      'T.#.#..',
      '.#####.',
      '.......',
    ]);
    gate(s, T(s, 1, 0), 1); // top route gate A
    gate(s, T(s, 3, 0), 1); // top route gate B (tile (3,0) is floor between walls)
    gate(s, T(s, 0, 1), 1); // bottom route single gate
    s.grid.walls[T(s, 3, 0)] = 0;
    wakeGuard(s, 6, 0);
    let cur = T(s, 6, 0);
    let plan = planGuard(s, cur);
    for (let k = 0; k < 20 && plan.kind === 'move'; k++) {
      cur = plan.tile;
      plan = planGuard(s, cur);
    }
    expect(plan).toEqual({ kind: 'break', gate: T(s, 0, 1) });
  });
  it('if the target gate is bribed away mid-break, he resumes the chase immediately', () => {
    const s = room(['T.....']);
    const g = T(s, 2, 0);
    gate(s, g, 1);
    wakeGuard(s, 3, 0);
    run(s, 1);
    expect(s.guard.breaking).toBe(g);
    s.gates.delete(g);
    s.navVersion++;
    step(s, idle, DT);
    expect(s.guard.breaking).toBe(-1);
    expect(planGuard(s, tileOf(s, s.guard)).kind).toBe('move');
  });
  it('if the thief moves to another pocket mid-break, he switches to the right gate', () => {
    // Thief can be left of gate A or right of gate B; guard sits between them.
    const s = room(['T.....']);
    const A = T(s, 1, 0);
    gate(s, A, 1);
    wakeGuard(s, 3, 0);
    run(s, 0.5);
    expect(planGuard(s, tileOf(s, s.guard)).kind).not.toBe('none');
    put(s.thief, 5, 0);
    gate(s, T(s, 4, 0), 1);
    let cur = tileOf(s, s.guard);
    let p = planGuard(s, cur);
    for (let k = 0; k < 10 && p.kind === 'move'; k++) {
      cur = p.tile;
      p = planGuard(s, cur);
    }
    expect(p).toEqual({ kind: 'break', gate: T(s, 4, 0) });
  });
});

// ── 11. Treasure spawning ────────────────────────────────────────────────────
describe('treasure spawning', () => {
  it('fresh rooms: 3 distinct, reachable, not under or right next to thief or guard', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const s = createRun(seed);
      expect(s.treasures.length).toBe(3);
      expect(new Set(s.treasures).size).toBe(3);
      const d = bfs(s.grid, tileOf(s, s.thief), (i) => s.grid.walls[i] === 0);
      const gd = bfs(s.grid, tileOf(s, s.guard), (i) => s.grid.walls[i] === 0);
      for (const i of s.treasures) {
        expect(d[i]).toBeGreaterThanOrEqual(C.treasureMinDistance);
        expect(gd[i]).toBeGreaterThanOrEqual(C.treasureMinGuardDistance);
      }
    }
  });
  it('relocates treasure that gates have cut off, into the thief’s reachable area', () => {
    const s = room(['T....#....', '#####.####', '..........']);
    s.grid.walls[T(s, 5, 0)] = 1;
    s.treasures = [T(s, 0, 2)]; // below the wall: reachable only via (5,1)
    gate(s, T(s, 5, 1), 3);
    revalidateTreasures(s);
    const reach = bfs(s.grid, tileOf(s, s.thief), (i) => s.grid.walls[i] === 0 && !s.gates.has(i));
    for (const t of s.treasures) expect(reach[t]).toBeGreaterThanOrEqual(0);
    expect(types(s)).toContain('treasureMoved');
  });
  it('no eligible tile: spawns nothing rather than something invalid', () => {
    const s = room(['T.']);
    s.treasures = [];
    expect(chooseTreasureTile(s)).toBe(T(s, 1, 0)); // tight pocket fallback: adjacent is allowed
    s.treasures = [T(s, 1, 0)];
    expect(chooseTreasureTile(s)).toBe(-1);
  });
  it('collecting several quickly keeps the floor stocked and valid', () => {
    const s = createRun(9);
    freezeGuard(s);
    for (let k = 0; k < 8; k++) {
      const t = s.treasures[0];
      const c = centreOf(s, t);
      s.thief.x = c.x;
      s.thief.y = c.y;
      step(s, idle, DT);
    }
    expect(s.treasures.length).toBe(3);
    for (const t of s.treasures) expect(s.gates.has(t) || s.pending.some((p) => p.tile === t)).toBe(false);
  });
});

// ── 12–13. Skylight ──────────────────────────────────────────────────────────
describe('skylight', () => {
  function grabThree(s: GameState) {
    for (let k = 0; k < 3; k++) {
      const t = s.treasures[0];
      const c = centreOf(s, t);
      s.thief.x = c.x;
      s.thief.y = c.y;
      step(s, idle, DT);
      for (let i = 0; i < s.grid.walls.length; i++) {
        if (s.grid.walls[i] || s.gates.has(i) || s.treasures.includes(i) || s.pending.some((p) => p.tile === i)) continue;
        const cc = centreOf(s, i);
        if (Math.hypot(cc.x - c.x, cc.y - c.y) < 2) continue;
        s.thief.x = cc.x;
        s.thief.y = cc.y;
        break;
      }
      step(s, idle, DT);
    }
  }
  it('not before 3 treasures; then on a reachable, fair, gate-free edge tile', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = createRun(seed);
      freezeGuard(s);
      run(s, 0.5);
      expect(s.sky.phase).toBe('none');
      grabThree(s);
      expect(s.sky.phase).toBe('warn');
      const i = s.sky.tile;
      expect(isEdge(s.grid, i)).toBe(true);
      expect(s.grid.walls[i]).toBe(0);
      expect(s.gates.has(i)).toBe(false);
      expect(s.treasures.includes(i)).toBe(false);
    }
  });
  it('is chosen by real path distance: reachable in time, and in the far part of what is fair', () => {
    const maxSteps = (C.skylightWarnTime + C.skylightOpenTime * C.skylightReachFraction) * C.thiefSpeed;
    for (let seed = 1; seed <= 60; seed++) {
      const s = createRun(seed);
      const tile = pickSkylightTile(s);
      const d = bfs(s.grid, tileOf(s, s.thief), (k) => s.grid.walls[k] === 0 && !s.gates.has(k));
      expect(d[tile]).toBeGreaterThan(0);
      expect(d[tile]).toBeLessThanOrEqual(maxSteps);
      let fair = [...d.keys()].filter((k) => isEdge(s.grid, k) && d[k] > 0 && d[k] <= maxSteps && !s.treasures.includes(k) && k !== tileOf(s, s.guard));
      // when some exits are reached clearly before the guard, the choice is made among those
      const gd = bfs(s.grid, tileOf(s, s.guard), (k) => s.grid.walls[k] === 0 && !s.gates.has(k));
      const ahead = fair.filter((k) => gd[k] < 0 || d[k] + C.skylightThiefLead <= gd[k]);
      if (ahead.length) {
        fair = ahead;
        expect(ahead).toContain(tile);
      }
      const far = Math.max(...fair.map((k) => d[k]));
      expect(d[tile]).toBeGreaterThanOrEqual(far * C.skylightFarFraction);
    }
  });
  it('prefers an exit the thief reaches before the guard, and relaxes that if none exists', () => {
    // Corridor: thief in the middle, guard at the right end. Left-end exits are "ahead"; right-end ones are not.
    const s = room(['.........', 'T........', '.........']);
    s.thief.x = 4.5;
    s.thief.y = 1.5;
    s.guard.x = 8.5;
    s.guard.y = 1.5;
    s.guard.delay = 99;
    const open = (k: number) => s.grid.walls[k] === 0 && !s.gates.has(k);
    const td = bfs(s.grid, tileOf(s, s.thief), open);
    const gd = bfs(s.grid, tileOf(s, s.guard), open);
    for (let k = 0; k < 30; k++) {
      s.sky.tile = -1;
      const tile = pickSkylightTile(s);
      expect(td[tile] + C.skylightThiefLead).toBeLessThanOrEqual(gd[tile]); // the thief gets there clearly first
    }
    // Guard in the thief's only corridor out: no tile is "ahead", so placement still returns a valid exit.
    const t = room(['T.......']);
    t.guard.x = 1.5;
    t.guard.y = 0.5;
    expect(pickSkylightTile(t)).toBeGreaterThan(0);
  });
  it('relaxes the distance preference instead of picking an unreachable tile', () => {
    // Thief sealed in a small pocket at the left edge: only pocket edge tiles qualify.
    const s = room(['.....', 'T....', '.....']);
    gate(s, T(s, 1, 0), 9);
    gate(s, T(s, 1, 1), 9);
    gate(s, T(s, 1, 2), 9);
    const tile = pickSkylightTile(s);
    expect([T(s, 0, 0), T(s, 0, 2)]).toContain(tile);
  });
  it('behind gates only when the thief can afford the bribes', () => {
    const s = room(['T#...', '.#...', '.....']);
    gate(s, T(s, 0, 1), 5); // only exit from the 1-tile pocket at (0,0)
    s.carried = 4;
    expect(pickSkylightTile(s)).toBe(-1);
    s.carried = 5;
    expect(pickSkylightTile(s)).not.toBe(-1);
  });
  it('cycles warn 2s → open 6s → closed 8s → warn elsewhere', () => {
    const s = createRun(3);
    freezeGuard(s);
    grabThree(s);
    const first = s.sky.tile;
    const warnStart = s.time - (C.skylightWarnTime - s.sky.t);
    const at: Record<string, number[]> = {};
    s.events.length = 0;
    for (let k = 0; k < Math.round(30 / DT); k++) {
      step(s, idle, DT);
      for (const e of s.events) (at[e.type] ??= []).push(s.time);
      s.events.length = 0;
    }
    expect(at.skylightOpen[0] - warnStart).toBeCloseTo(C.skylightWarnTime, 1);
    expect(at.skylightClose[0] - at.skylightOpen[0]).toBeCloseTo(C.skylightOpenTime, 1);
    expect(at.skylightWarn[0] - at.skylightClose[0]).toBeCloseTo(C.skylightClosedTime, 1);
    expect(s.sky.tile).not.toBe(first);
  });
});

// ── 14–17. Escape, capture, progression ──────────────────────────────────────
describe('escape and banking', () => {
  function openSky(s: GameState, c: number, r: number, t = 3) {
    s.sky = { phase: 'open', tile: T(s, c, r), t };
  }
  it('banks carried loot exactly once, clears gates, resets value, starts a harder room', () => {
    const s = room(OPEN_5);
    s.carried = 12;
    s.banked = 5;
    s.nextValue = 5;
    gate(s, T(s, 1, 1), 3);
    openSky(s, 4, 2);
    const before = guardSpeed({ ...s, carried: 0 } as GameState);
    put(s.thief, 4, 2);
    step(s, idle, DT);
    step(s, idle, DT);
    expect(s.banked).toBe(17);
    expect(s.carried).toBe(0);
    expect(s.room).toBe(2);
    expect(s.gates.size).toBe(0);
    expect(s.nextValue).toBe(1);
    expect(s.sky.phase).toBe('none');
    expect(guardSpeed(s)).toBeGreaterThan(before);
    expect(s.events.filter((e) => e.type === 'escape').length).toBe(1);
    expect(s.stats.bestEscape).toBe(12);
  });
  it('no escape through a warning or closed skylight', () => {
    const s = room(OPEN_5);
    s.carried = 4;
    for (const phase of ['warn', 'closed'] as const) {
      s.sky = { phase, tile: T(s, 4, 2), t: 3 };
      put(s.thief, 4, 2);
      step(s, idle, DT);
      expect(s.room).toBe(1);
    }
  });
  it('reaching it on the exact tick it closes: closed wins (no escape)', () => {
    const s = room(OPEN_5);
    s.carried = 4;
    openSky(s, 4, 2, DT * 0.5);
    put(s.thief, 4, 2);
    step(s, idle, DT);
    expect(s.room).toBe(1);
    expect(s.sky.phase).toBe('closed');
  });
  it('standing on the tile as it opens escapes on that tick', () => {
    const s = room(OPEN_5);
    s.carried = 4;
    s.sky = { phase: 'warn', tile: T(s, 4, 2), t: DT * 0.5 };
    put(s.thief, 4, 2);
    step(s, idle, DT);
    expect(s.room).toBe(2);
    expect(s.banked).toBe(4);
  });
  it('escape during a dash counts', () => {
    const s = room(['T........']);
    s.carried = 3;
    openSky(s, 2, 0);
    run(s, 0.25, { x: 1, y: 0, dash: true });
    expect(s.banked).toBe(3);
  });
  it('escape and capture in the same tick: escape wins', () => {
    const s = room(OPEN_5);
    s.carried = 9;
    openSky(s, 4, 2);
    put(s.thief, 4, 2);
    wakeGuard(s, 4, 2);
    s.guard.x += 0.2;
    step(s, idle, DT);
    expect(s.caught).toBe(false);
    expect(s.banked).toBe(9);
  });
  it('narrow escape is flagged when the guard is close, with no bonus', () => {
    const s = room(OPEN_5);
    s.carried = 7;
    openSky(s, 4, 2);
    put(s.thief, 4, 2);
    put(s.guard, 3, 1);
    step(s, idle, DT);
    const e = s.events.find((x) => x.type === 'escape');
    expect(e && e.type === 'escape' && e.narrow).toBe(true);
    expect(s.banked).toBe(7);
  });
});

describe('capture', () => {
  it('loses carried loot, keeps banked loot, happens exactly once', () => {
    const s = room(OPEN_5);
    s.carried = 55;
    s.banked = 9;
    s.sky = { phase: 'open', tile: T(s, 4, 2), t: 3 };
    put(s.thief, 2, 2);
    wakeGuard(s, 2, 2);
    s.guard.x += 0.3;
    step(s, idle, DT);
    step(s, idle, DT);
    expect(s.caught).toBe(true);
    expect(finalScore(s)).toBe(9);
    expect(s.events.filter((e) => e.type === 'caught')).toEqual([{ type: 'caught', carried: 55, room: 1, skylightSteps: 2 }]);
  });
  it('no skylight distance when none was open', () => {
    const s = room(OPEN_5);
    wakeGuard(s, 2, 2);
    step(s, idle, DT);
    expect(s.events.find((x) => x.type === 'caught')).toMatchObject({ skylightSteps: null });
  });
  it('swept test: a dash straight through the guard is still a capture', () => {
    const s = room(['T........']);
    wakeGuard(s, 1, 0);
    s.guard.delay = 1e9; // standing still
    step(s, { x: 1, y: 0, dash: true }, 0.2); // one long tick: the whole dash jumps past him
    expect(s.thief.x - s.guard.x).toBeGreaterThan(C.thiefRadius + C.guardRadius); // ended beyond him…
    expect(s.caught).toBe(true); // …but the swept test still catches it
  });
});

// ── 18. Soft-locks ───────────────────────────────────────────────────────────
describe('soft-lock protection', () => {
  it('a thief who walls themselves in with no loot is not frozen: the guard breaks in', () => {
    const s = room(['T.......', '........']);
    gate(s, T(s, 1, 0), 3);
    gate(s, T(s, 0, 1), 3);
    s.carried = 0;
    wakeGuard(s, 7, 1);
    run(s, 15);
    expect(s.caught).toBe(true);
  });
  it('fail-safe: if nobody can ever reach the thief, the cheapest bounding gate opens after the delay, for free', () => {
    // Guard sealed away by walls (impossible in validated layouts, so this simulates a future bug).
    const s = room(['T...#...']);
    gate(s, T(s, 1, 0), 7);
    gate(s, T(s, 2, 0), 2);
    s.carried = 1;
    s.banked = 4;
    s.nextValue = 3;
    wakeGuard(s, 7, 0);
    run(s, 0.2);
    expect(isSoftLocked(s)).toEqual({ locked: true, cheapestGate: T(s, 1, 0) });
    run(s, C.failsafeDelay - 0.5);
    expect(s.gates.has(T(s, 1, 0))).toBe(true);
    run(s, 0.6);
    expect(s.gates.has(T(s, 1, 0))).toBe(false);
    expect(s.carried).toBe(1);
    expect(s.banked).toBe(4);
    expect(s.nextValue).toBe(3);
  });
  it('fail-safe stays off whenever the guard can reach the thief', () => {
    const s = room(['T.......']);
    gate(s, T(s, 1, 0), 7);
    wakeGuard(s, 7, 0);
    run(s, 0.5);
    expect(isSoftLocked(s).locked).toBe(false);
  });
  it('random bots never freeze a run on the real layouts', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = createRun(seed);
      let x = 0;
      let y = 0;
      let lastChange = 0;
      for (let k = 0; k < 60 * 120 && !s.caught; k++) {
        if (k % 25 === 0) {
          const a = Math.floor((Math.sin(seed * 999 + k) * 0.5 + 0.5) * 4);
          [x, y] = [[1, 0], [-1, 0], [0, 1], [0, -1]][a];
        }
        const before = s.carried + s.banked + s.gates.size + s.room;
        step(s, { x, y, dash: k % 300 === 0 }, DT);
        if (s.carried + s.banked + s.gates.size + s.room !== before || s.caught) lastChange = k;
        expect(k - lastChange).toBeLessThan(60 * 40); // something always happens within 40s
      }
    }
  });
});

// ── 19. Dash ─────────────────────────────────────────────────────────────────
describe('dash', () => {
  it('moves 2.5× speed for 0.2s in the current direction, then cools down for 4s', () => {
    const s = room(['T..............']);
    run(s, 0.2, { x: 1, y: 0 }); // reach full speed
    const x0 = s.thief.x;
    step(s, { x: 1, y: 0, dash: true }, DT);
    run(s, C.dashDuration - DT, { x: 1, y: 0 });
    const expected = C.thiefSpeed * C.dashSpeedMultiplier * C.dashDuration;
    expect(s.thief.x - x0).toBeCloseTo(expected, 1);
    expect(types(s).filter((t) => t === 'dash').length).toBe(1);
    step(s, { x: -1, y: 0, dash: true }, DT); // on cooldown: ignored
    expect(types(s).filter((t) => t === 'dash').length).toBe(1);
    run(s, C.dashCooldown, { x: 0, y: 0 });
    step(s, { x: -1, y: 0, dash: true }, DT);
    expect(types(s).filter((t) => t === 'dash').length).toBe(2);
  });
  it('needs an established direction; a dash with none spends no cooldown', () => {
    const s = room(['..T..']);
    step(s, { x: 0, y: 0, dash: true }, DT);
    expect(s.thief.dashCd).toBe(0);
    expect(types(s)).not.toContain('dash');
  });
  it('uses current velocity if the stick is momentarily neutral', () => {
    const s = room(['T........']);
    run(s, 0.2, { x: 1, y: 0 });
    step(s, { x: 0, y: 0, dash: true }, DT);
    expect(s.thief.dashT).toBeGreaterThan(0);
    expect(s.thief.dashX).toBeCloseTo(1);
  });
  it('cannot pass through walls', () => {
    const s = room(['T.#......']);
    run(s, 0.4, { x: 1, y: 0, dash: true });
    expect(s.thief.x).toBeLessThanOrEqual(2 - C.thiefRadius + 1e-6);
  });
});

// ── Movement feel ────────────────────────────────────────────────────────────
describe('movement', () => {
  it('reaches full speed fast and stops almost instantly', () => {
    const s = room(['T..............']);
    run(s, C.thiefAccelTime + DT, { x: 1, y: 0 });
    expect(Math.hypot(s.thief.vx, s.thief.vy)).toBeCloseTo(C.thiefSpeed, 1);
    run(s, C.thiefStopTime + DT, idle);
    expect(Math.hypot(s.thief.vx, s.thief.vy)).toBeLessThan(0.01);
  });
  it('slides round a corner into a corridor when slightly off-centre', () => {
    const s = room(['##.##', 'T....', '#####']);
    run(s, 0.3, { x: 1, y: 0 });
    run(s, 1.0, { x: 0, y: -1 });
    expect(s.thief.y).toBeLessThan(1);
  });
});

// ── Gestures (realistic touch sequences, times in seconds, px in CSS pixels) ──
describe('touch gestures', () => {
  const g = () => new StickGesture(defaultStickOptions());
  function steer(st: StickGesture, id: number, t0: number, fromX: number, toX: number) {
    st.down(id, fromX, 500, t0);
    for (let k = 1; k <= 6; k++) st.move(id, fromX + ((toX - fromX) * k) / 6, 500 + k * 0.3, t0 + k * 0.016);
  }
  it('drag steers; release stops', () => {
    const st = g();
    steer(st, 1, 0, 200, 260);
    expect(st.vector().x).toBeCloseTo(1, 1);
    st.up(1, 0.2);
    expect(st.vector()).toEqual({ x: 0, y: 0 });
  });
  it('steer → lift → quick re-tap near the same spot = one dash, steering continues the same way', () => {
    const st = g();
    steer(st, 1, 0, 200, 260);
    st.up(1, 0.3);
    st.down(2, 262, 503, 0.42);
    expect(st.takeDash()).toBe(true);
    expect(st.takeDash()).toBe(false);
    expect(st.vector().x).toBeGreaterThan(0.9);
  });
  it('two plain taps (no steering) never dash', () => {
    const st = g();
    st.down(1, 200, 500, 0);
    st.up(1, 0.08);
    st.down(2, 202, 501, 0.2);
    expect(st.takeDash()).toBe(false);
  });
  it('a re-tap that is too slow or too far away does not dash', () => {
    const st = g();
    steer(st, 1, 0, 200, 260);
    st.up(1, 0.3);
    st.down(2, 262, 500, 0.3 + C.doubleTapWindow + 0.05);
    expect(st.takeDash()).toBe(false);
    st.up(2, 0.7);
    steer(st, 3, 1, 200, 260);
    st.up(3, 1.3);
    st.down(4, 262 + C.doubleTapMaxDistance + 20, 500, 1.4);
    expect(st.takeDash()).toBe(false);
  });
  it('a flick shorter than the minimum steer time does not arm a dash', () => {
    const st = g();
    st.down(1, 200, 500, 0);
    st.move(1, 240, 500, 0.02);
    st.up(1, 0.03);
    st.down(2, 240, 500, 0.1);
    expect(st.takeDash()).toBe(false);
  });
  it('touchcancel never turns into a dash', () => {
    const st = g();
    steer(st, 1, 0, 200, 260);
    st.cancel(1);
    st.down(2, 260, 500, 0.35);
    expect(st.takeDash()).toBe(false);
  });
  it('second-finger option: a tap with another finger while steering dashes; the stick keeps working', () => {
    const st = new StickGesture({ ...defaultStickOptions(), gesture: 'secondFinger' });
    steer(st, 1, 0, 200, 260);
    st.down(2, 100, 300, 0.3);
    expect(st.takeDash()).toBe(true);
    st.up(2, 0.35);
    expect(st.vector().x).toBeCloseTo(1, 1);
    // and double-tap is off in this mode
    st.up(1, 0.4);
    st.down(3, 260, 500, 0.45);
    expect(st.takeDash()).toBe(false);
  });
  it('sensitivity scales the drag needed', () => {
    const lo = new StickGesture({ ...defaultStickOptions(), sensitivity: 0.5 });
    lo.down(1, 200, 500, 0);
    lo.move(1, 210, 500, 0.02); // 10px × 0.5 = 5 < dead zone
    expect(lo.vector()).toEqual({ x: 0, y: 0 });
    const hi = new StickGesture({ ...defaultStickOptions(), sensitivity: 2 });
    hi.down(1, 200, 500, 0);
    hi.move(1, 205, 500, 0.02); // 5px × 2 = 10 > dead zone
    expect(hi.vector().x).toBeCloseTo(1);
  });
});

// ── 20. Records ──────────────────────────────────────────────────────────────
describe('local records', () => {
  const mem = (): KV & { data: Map<string, string> } => {
    const data = new Map<string, string>();
    return { data, get: (k) => data.get(k) ?? null, set: (k, v) => void data.set(k, v) };
  };
  it('persists best score, highest room and best single escape', () => {
    const kv = mem();
    expect(loadRecords(kv)).toEqual({ bestScore: 0, highestRoom: 0, bestEscape: 0, mostStolen: 0, mostLegendaries: 0, runs: 0 });
    let r = updateRecords(kv, { score: 30, room: 3, bestEscape: 18, stolen: 9, legendaries: 1 });
    expect(r.newBest.score).toBe(true);
    expect(r.newBest.legendaries).toBe(false); // first run: no "new record" fanfare for everything
    r = updateRecords(kv, { score: 12, room: 5, bestEscape: 6, stolen: 4, legendaries: 2 });
    expect(r.newBest).toEqual({ score: false, room: true, escape: false, legendaries: true });
    expect(loadRecords(kv)).toEqual({ bestScore: 30, highestRoom: 5, bestEscape: 18, mostStolen: 9, mostLegendaries: 2, runs: 2 });
  });
  it('loads records saved by Phase 1 (missing new fields default to 0)', () => {
    const kv = mem();
    kv.set('greedlock.records.v1', JSON.stringify({ bestScore: 50, highestRoom: 4, bestEscape: 20 }));
    expect(loadRecords(kv)).toEqual({ bestScore: 50, highestRoom: 4, bestEscape: 20, mostStolen: 0, mostLegendaries: 0, runs: 0 });
  });
  it('survives corrupt storage and imports the old best score', () => {
    const kv = mem();
    kv.set('greedlock.records.v1', '{not json');
    kv.set('greedlock.best', '44');
    expect(loadRecords(kv).bestScore).toBe(44);
  });
});
