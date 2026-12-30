// Phase 2 rules: legendary treasure, treasure mix, difficulty curve, gate slam delay.
import { describe, expect, it } from 'vitest';
import { CONFIG as C } from '../src/config';
import { bfs, tileAt } from '../src/core/grid';
import { bribeTimeFor, createRun, step, tileOf, type GameState, type Input } from '../src/core/game';
import { chooseTreasureTile, legendaryEligible, revalidateTreasures, spawnTreasure } from '../src/core/spawning';
import { guardRatio, roomBonus } from '../src/core/difficulty';
import { floorOnly } from '../src/core/state';
import type { LayoutDef } from '../src/layouts/museums';

const DT = C.fixedStep;
const idle: Input = { x: 0, y: 0 };
const L = (rows: string[]): LayoutDef => ({ name: 'test', theme: 'relics', guardBonus: 0, rows });
function room(rows: string[], seed = 1): GameState {
  const s = createRun(seed, { layouts: [L(rows)], layoutIndex: 0, spawnTreasure: false, skipValidation: true });
  s.guard.delay = 1e9;
  s.guard.x = s.guard.px = -50;
  s.guard.y = s.guard.py = -50;
  return s;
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
const run = (s: GameState, sec: number, input: Input = idle) => {
  for (let k = 0; k < Math.round(sec / DT); k++) step(s, input, DT);
};
const OPEN_7 = Array.from({ length: 7 }, (_, r) => (r === 3 ? '...T...' : '.......'));
const thiefDist = (s: GameState) => bfs(s.grid, tileOf(s, s.thief), floorOnly(s));

describe('legendary treasure', () => {
  it('is worth multiplier × current value; the sequence only advances by 1; the gate keeps the full value', () => {
    const s = room(OPEN_7);
    s.nextValue = 6;
    const tile = T(s, 3, 0);
    s.treasures = [tile];
    s.legendaryTile = tile;
    put(s.thief, 3, 0);
    step(s, idle, DT);
    expect(s.carried).toBe(6 * C.legendaryMultiplier);
    expect(s.nextValue).toBe(7);
    expect(s.legendaryTile).toBe(-1);
    expect(s.stats.legendaries).toBe(1);
    put(s.thief, 3, 3);
    run(s, C.gateSlamDelay + 0.05);
    expect(s.gates.get(tile)?.value).toBe(6 * C.legendaryMultiplier);
  });

  it('bribing a legendary gate costs its full value', () => {
    const s = room(['T.#', '###']);
    s.gates.set(T(s, 1, 0), { tile: T(s, 1, 0), value: 18, breakT: 0 });
    s.navVersion++;
    s.carried = 17;
    run(s, bribeTimeFor(18) + 0.2, { x: 1, y: 0 });
    expect(s.gates.has(T(s, 1, 0))).toBe(true);
    s.carried = 20;
    run(s, bribeTimeFor(18) + 0.03, { x: 1, y: 0 }); // stop right after (a restocked treasure may sit beyond the gate)
    expect(s.gates.has(T(s, 1, 0))).toBe(false);
    expect(s.carried).toBe(2);
  });

  it('is not eligible early in a room, while one is on the floor, or too soon after the last', () => {
    const s = room(OPEN_7);
    s.spawnsSinceLegendary = 99;
    s.takenThisRoom = C.legendaryMinTakenInRoom - 1;
    expect(legendaryEligible(s)).toBe(false);
    s.takenThisRoom = C.legendaryMinTakenInRoom;
    expect(legendaryEligible(s)).toBe(true);
    s.legendaryTile = 5;
    expect(legendaryEligible(s)).toBe(false);
    s.legendaryTile = -1;
    s.spawnsSinceLegendary = C.legendaryMinSpawnGap - 1;
    expect(legendaryEligible(s)).toBe(false);
  });

  it('spawns away from both thief and guard', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = room(OPEN_7, seed);
      put(s.guard, 0, 0);
      const i = spawnTreasure(s, true);
      expect(i).toBe(s.legendaryTile);
      expect(thiefDist(s)[i]).toBeGreaterThanOrEqual(C.legendaryMinThiefDistance);
      expect(bfs(s.grid, tileOf(s, s.guard), floorOnly(s))[i]).toBeGreaterThanOrEqual(C.legendaryMinGuardDistance);
    }
  });

  it('falls back to an ordinary treasure when no legendary-worthy tile exists', () => {
    const s = room(['.T..']); // nothing ≥ 3 steps from the thief
    const i = spawnTreasure(s, true);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(s.legendaryTile).toBe(-1);
  });

  it('stays legendary when relocated because gates cut it off', () => {
    const s = room(OPEN_7);
    const t = T(s, 6, 6);
    s.treasures = [t];
    s.legendaryTile = t;
    for (const [c, r] of [[5, 6], [6, 5], [5, 5]]) s.gates.set(T(s, c, r), { tile: T(s, c, r), value: 50, breakT: 0 });
    s.navVersion++;
    revalidateTreasures(s);
    expect(s.legendaryTile).not.toBe(t);
    expect(s.treasures).toContain(s.legendaryTile);
    expect(thiefDist(s)[s.legendaryTile]).toBeGreaterThanOrEqual(0);
  });

  it('appears at roughly the configured rate in real runs', () => {
    let spawns = 0;
    let legendaries = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const s = createRun(seed);
      for (let k = 0; k < 40; k++) {
        if (s.legendaryTile >= 0) s.treasures = s.treasures.filter((t) => t !== s.legendaryTile);
        s.legendaryTile = -1;
        s.takenThisRoom++;
        const before = s.stats.legendaries;
        const i = spawnTreasure(s);
        if (i < 0) break;
        spawns++;
        if (s.legendaryTile === i) legendaries++;
        void before;
        s.treasures = s.treasures.filter((t) => t !== i || t === s.legendaryTile);
      }
    }
    const rate = legendaries / spawns;
    // gap rule + chance: well below the raw chance, but present
    expect(rate).toBeGreaterThan(0.03);
    expect(rate).toBeLessThan(C.legendaryChance);
  });
});

describe('treasure mix', () => {
  it("option 'both': adds a riskier pickup when everything on the floor is safe, and vice versa", () => {
    const saved = C.treasureKeepMix;
    (C as { treasureKeepMix: unknown }).treasureKeepMix = 'both';
    // Long corridor: thief at col 1, guard at col 10.
    const s = room(['.T...............']);
    put(s.guard, 16, 0);
    const safer = (i: number) => {
      const d = (i % s.grid.cols) - 1;
      return d >= C.treasureSaferMinDistance && d + 2 <= 16 - (i % s.grid.cols);
    };
    s.treasures = [T(s, 6, 0)]; // safer
    for (let k = 0; k < 20; k++) expect(safer(chooseTreasureTile(s))).toBe(false);
    s.treasures = [T(s, 14, 0)]; // riskier
    for (let k = 0; k < 20; k++) expect(safer(chooseTreasureTile(s))).toBe(true);
    (C as { treasureKeepMix: unknown }).treasureKeepMix = saved;
  });
  it('is off by default (placement is chokepoint-weighted instead)', () => {
    expect(C.treasureKeepMix).toBe(false);
  });
});

describe('difficulty curve', () => {
  it('room bonus never drops and its growth slows down', () => {
    let prev = -1;
    let prevStep = Infinity;
    for (let r = 1; r <= 20; r++) {
      const b = roomBonus(r);
      expect(b).toBeGreaterThanOrEqual(prev);
      if (r > 1) {
        const stepUp = b - prev;
        expect(stepUp).toBeLessThanOrEqual(prevStep + 1e-9);
        prevStep = stepUp;
      }
      prev = b;
    }
    expect(roomBonus(1)).toBe(0);
  });
  it('the guard stays slower than the thief even deep into a run', () => {
    const s = createRun(1);
    s.room = 50;
    s.carried = 500;
    expect(guardRatio(s)).toBeLessThanOrEqual(C.guardMaxRatio);
    expect(guardRatio(s)).toBeLessThan(1);
  });
  it('room 1 gives a longer start delay than later rooms', () => {
    const s = createRun(1);
    expect(s.guard.delay).toBe(C.guardStartDelayFirstRoom);
    expect(C.guardStartDelayFirstRoom).toBeGreaterThan(C.guardStartDelay);
  });
});
