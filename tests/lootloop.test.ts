// LootLoop changes: rename safety, skylight pickup thresholds, escape transition accounting,
// procedural rooms. (Older rules stay covered by the other test files.)
import { describe, expect, it } from 'vitest';
import { CONFIG as C } from '../src/config';
import { tileAt } from '../src/core/grid';
import { createRun, skylightPickupsNeeded, step, type GameState, type Input } from '../src/core/game';
import { loadRecords, updateRecords, type KV } from '../src/storage/records';
import type { LayoutDef } from '../src/layouts/museums';

const DT = C.fixedStep;
const L = (rows: string[]): LayoutDef => ({ name: 'test', theme: 'relics', guardBonus: 0, rows });
function room(rows: string[], roomNo = 1): GameState {
  const s = createRun(1, { layouts: [L(rows)], layoutIndex: 0, spawnTreasure: false, skipValidation: true });
  s.room = roomNo;
  s.guard.delay = 1e9;
  s.guard.x = s.guard.px = -50;
  s.guard.y = s.guard.py = -50;
  return s;
}
const T = (s: GameState, c: number, r: number) => tileAt(s.grid, c, r);
function run(s: GameState, seconds: number, input: Input = { x: 0, y: 0 }) {
  for (let k = 0, n = Math.round(seconds / DT); k < n && !s.caught; k++) {
    step(s, input, DT);
    s.events.length = 0;
  }
}
/** Put a treasure under the thief and let the tick collect it. */
function grab(s: GameState, legendary = false) {
  const t = T(s, Math.floor(s.thief.x), Math.floor(s.thief.y));
  s.treasures.push(t);
  if (legendary) s.legendaryTile = t;
  step(s, { x: 0, y: 0 }, DT);
  s.events.length = 0;
}

describe('rename keeps players’ data', () => {
  it('records and settings still use the original storage keys', () => {
    const mem = new Map<string, string>();
    const kv: KV = { get: (k) => mem.get(k) ?? null, set: (k, v) => void mem.set(k, v) };
    updateRecords(kv, { score: 42, room: 3, bestEscape: 20 });
    expect([...mem.keys()]).toContain('greedlock.records.v1');
    expect(loadRecords(kv).bestScore).toBe(42);
  });
});

describe('skylight pickup thresholds', () => {
  it('match the approved table for every room, capped at 10', () => {
    const want = (r: number) => (r <= 2 ? 3 : r <= 4 ? 4 : r <= 6 ? 5 : r <= 8 ? 6 : r <= 11 ? 7 : r <= 14 ? 8 : r <= 17 ? 9 : 10);
    for (let r = 1; r <= 60; r++) expect(skylightPickupsNeeded(r), `room ${r}`).toBe(want(r));
    expect(C.skylightPickupCap).toBe(10);
  });
  it('counts pickups, not value: a legendary is one pickup', () => {
    const s = room(['.....', '..T..', '.....'], 3); // room 3 needs 4
    grab(s);
    grab(s, true);
    grab(s);
    expect(s.takenThisRoom).toBe(3);
    expect(s.sky.phase).toBe('none');
    grab(s);
    expect(s.sky.phase).toBe('warn');
  });
  it('bribes and guard breaks never reduce progress, and the skylight stays active for the room', () => {
    const s = room(['.....', '..T..', '.....'], 5); // needs 5
    for (let k = 0; k < 5; k++) grab(s);
    expect(s.sky.phase).toBe('warn');
    s.gates.clear(); // as if every gate had been bribed or broken
    s.navVersion++;
    run(s, C.skylightWarnTime + C.skylightOpenTime + C.skylightClosedTime + 1);
    expect(s.takenThisRoom).toBe(5);
    expect(['warn', 'open']).toContain(s.sky.phase); // still cycling: warn → open → closed → warn
  });
  it('progress resets in each new room', () => {
    const s = createRun(5);
    s.guard.delay = 1e9;
    s.takenThisRoom = 3;
    s.carried = 6;
    s.sky = { phase: 'open', tile: T(s, Math.floor(s.thief.x), Math.floor(s.thief.y)), t: 3 };
    step(s, { x: 0, y: 0 }, DT);
    expect(s.room).toBe(2);
    expect(s.takenThisRoom).toBe(0);
    expect(s.sky.phase).toBe('none');
  });
  it('timings stay 2 s warning, 6 s open, 8 s closed at every threshold', () => {
    expect([C.skylightWarnTime, C.skylightOpenTime, C.skylightClosedTime]).toEqual([2, 6, 8]);
  });
});

describe('escape accounting', () => {
  it('banks exactly once and resets carried, next value and gates', () => {
    const s = createRun(9);
    s.guard.delay = 1e9;
    s.carried = 26;
    s.banked = 10;
    s.nextValue = 7;
    s.takenThisRoom = 6;
    s.sky = { phase: 'open', tile: T(s, Math.floor(s.thief.x), Math.floor(s.thief.y)), t: 3 };
    let escapes = 0;
    for (let k = 0; k < 120; k++) {
      step(s, { x: 0, y: 0 }, DT);
      escapes += s.events.filter((e) => e.type === 'escape').length;
      s.events.length = 0;
    }
    expect(escapes).toBe(1);
    expect([s.banked, s.carried, s.nextValue, s.gates.size, s.room]).toEqual([36, 0, 1, 0, 2]);
  });
});

import { LAYOUTS } from '../src/layouts/museums';
import { buildCandidate, checkCandidate, layoutStats } from '../src/layouts/generator';
import { chooseRoom, stressTest } from '../src/core/rooms';
import { createRun as newRun } from '../src/core/state';

/** Escape the current room instantly (guard parked). */
function escapeNow(s: GameState) {
  const t = T(s, Math.floor(s.thief.x), Math.floor(s.thief.y));
  s.sky = { phase: 'open', tile: t, t: 5 };
  s.guard.delay = 1e9;
  step(s, { x: 0, y: 0 }, DT);
  s.events.length = 0;
}

describe('procedural rooms', () => {
  it('normal runs generate their rooms; the same run seed always gives the same rooms and themes', () => {
    const a = createRun(777);
    const b = createRun(777);
    expect(a.procedural).toBe(true);
    const seq = (s: GameState) => {
      const out: string[] = [];
      for (let k = 0; k < 12; k++) {
        out.push(s.layout.theme + ':' + s.layout.rows.join(''));
        escapeNow(s);
      }
      return out;
    };
    expect(seq(a)).toEqual(seq(b));
  });
  it('themes cycle through all five and never repeat back to back', () => {
    const s = createRun(4242);
    const themes: string[] = [];
    for (let k = 0; k < 25; k++) {
      themes.push(s.layout.theme);
      escapeNow(s);
    }
    for (let k = 1; k < themes.length; k++) expect(themes[k]).not.toBe(themes[k - 1]);
    expect(new Set(themes.slice(0, 5)).size).toBe(5);
  });
  it('every generated room in 300 runs × 20 rooms passes validation (or falls back to a hand-made room)', () => {
    let generated = 0;
    let fallback = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const s = createRun(seed * 104729);
      for (let k = 0; k < 20; k++) {
        const def = s.layout as typeof s.layout & { generated: boolean };
        if (def.generated) {
          generated++;
          expect(checkCandidate(def.rows, s.room), `seed ${seed} room ${s.room}`).toEqual([]);
        } else {
          fallback++;
          expect(LAYOUTS.some((l) => l.rows.join() === def.rows.join())).toBe(true);
        }
        escapeNow(s);
      }
    }
    expect(fallback / (generated + fallback)).toBeLessThan(0.02);
  }, 60_000);
  it('generation is quick and bounded: p99 under 25 ms, worst case under 120 ms', () => {
    const times: number[] = [];
    for (let seed = 1; seed <= 150; seed++) {
      const s = newRun(seed);
      for (let k = 0; k < 10; k++) {
        s.room++;
        const t0 = performance.now();
        chooseRoom(s);
        times.push(performance.now() - t0);
      }
    }
    times.sort((a, b) => a - b);
    expect(times[Math.floor(times.length * 0.99)]).toBeLessThan(25);
    expect(times[times.length - 1]).toBeLessThan(120);
  }, 60_000);
  it('falls back to a valid hand-made room when no candidate can pass', () => {
    const saved = C.mapGen.maxAttempts;
    (C.mapGen as { maxAttempts: number }).maxAttempts = 0;
    try {
      const s = createRun(99);
      expect((s.layout as { generated?: boolean }).generated).toBe(false);
      expect(LAYOUTS.some((l) => l.rows.join() === s.layout.rows.join())).toBe(true);
    } finally {
      (C.mapGen as { maxAttempts: number }).maxAttempts = saved;
    }
  });
  it('the first rooms are gentle (no dead ends or chokepoints); later rooms ramp up but keep 1-wide corridors and the 9×15 arena', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const s = createRun(seed * 31);
      const first = layoutStats(s.layout.rows);
      expect(first.deadEnds).toBe(0);
      expect(first.cuts).toBe(0);
      expect(s.grid.cols * s.grid.rows).toBe(135);
    }
    const lateWalls: number[] = [];
    for (let seed = 1; seed <= 100; seed++) lateWalls.push(layoutStats(buildCandidate(seed, 15, 'relics')).walls);
    const early = layoutStats(buildCandidate(1, 1, 'relics')).walls;
    expect(lateWalls.reduce((a, b) => a + b, 0) / lateWalls.length).toBeGreaterThan(early);
  });
  it('stress test: generated rooms support 12 pickups with at most one forced bribe', () => {
    let ok = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const rows = buildCandidate(seed * 13, 18, 'natural');
      if (checkCandidate(rows, 18).length) continue;
      const r = stressTest(rows, 18, seed);
      if (r.ok) ok++;
    }
    expect(ok).toBeGreaterThan(50); // most candidates pass; failures are simply not used
  });
});

import { roomBonus } from '../src/core/difficulty';
describe('difficulty coordination', () => {
  it('room-based guard speed rises gradually, then plateaus (no endless speed-up); the 95% cap holds', () => {
    for (let r = 2; r <= 40; r++) expect(roomBonus(r) - roomBonus(r - 1)).toBeLessThanOrEqual(0.026);
    expect(roomBonus(14)).toBe(C.guardRoomBonusMax);
    expect(roomBonus(60)).toBe(C.guardRoomBonusMax);
    expect(C.guardMaxRatio).toBe(0.95);
    expect([C.dashSpeedMultiplier, C.dashDuration, C.dashCooldown, C.skylightOpenTime]).toEqual([2.5, 0.2, 4, 6]);
  });
});

import { chooseTreasureTile } from '../src/core/spawning';
import { bfs as bfs2 } from '../src/core/grid';
describe('treasure clustering fixes', () => {
  it('new treasure prefers a spot at least 4 steps from the thief when one exists', () => {
    const s = room(['.........', '.........', '....T....', '.........', '.........']);
    for (let k = 0; k < 40; k++) {
      const t = chooseTreasureTile(s);
      const d = bfs2(s.grid, T(s, 4, 2), (i) => s.grid.walls[i] === 0)[t];
      expect(d).toBeGreaterThanOrEqual(C.treasurePreferredDistance);
    }
  });
  it('a thief sealed in a small pocket gets at most one treasure inside it; the rest stay outside', () => {
    // pocket of 3 tiles at the left, sealed by gates; the guard has the rest of the room
    const s = room(['T..#.....', '...#.....', '...#.....']);
    for (const r of [0, 1, 2]) {
      s.gates.set(T(s, 3, r), { tile: T(s, 3, r), value: 9, breakT: 0 });
      s.grid.walls[T(s, 3, r)] = 0;
    }
    s.navVersion++;
    s.guard.x = 7.5;
    s.guard.y = 1.5;
    s.treasures = [T(s, 2, 2)]; // one already inside
    const t = chooseTreasureTile(s);
    expect(t % 9).toBeGreaterThan(3); // placed outside the pocket
  });
});
