// Phase 5: spec §17 edge cases that had no explicit test yet.
import { describe, expect, it } from 'vitest';
import { CONFIG as C } from '../src/config';
import { tileAt } from '../src/core/grid';
import { bribeTimeFor, createRun, step, type GameState, type Input } from '../src/core/game';
import type { LayoutDef } from '../src/layouts/museums';

const DT = C.fixedStep;
const L = (rows: string[]): LayoutDef => ({ name: 'test', theme: 'relics', guardBonus: 0, rows });
function room(rows: string[]): GameState {
  const s = createRun(1, { layouts: [L(rows)], layoutIndex: 0, spawnTreasure: false, skipValidation: true });
  s.guard.delay = 1e9;
  s.guard.x = s.guard.px = -50;
  s.guard.y = s.guard.py = -50;
  return s;
}
const T = (s: GameState, c: number, r: number) => tileAt(s.grid, c, r);
function put(b: { x: number; y: number; px: number; py: number }, c: number, r: number) {
  b.x = b.px = c + 0.5;
  b.y = b.py = r + 0.5;
}
const gate = (s: GameState, tile: number, value: number) => {
  s.gates.set(tile, { tile, value, breakT: 0 });
  s.navVersion++;
};
function run(s: GameState, seconds: number, input: Input = { x: 0, y: 0 }, onTick?: () => void) {
  for (let k = 0, n = Math.round(seconds / DT); k < n && !s.caught; k++) {
    step(s, input, DT);
    onTick?.();
    s.events.length = 0; // the game loop drains events every tick
  }
}

describe('spec §17 edge cases', () => {
  it('escaping in the middle of a bribe banks everything and charges nothing', () => {
    const s = room(['T.', '..', '..']);
    gate(s, T(s, 1, 0), 3);
    s.carried = 7;
    s.takenThisRoom = 3;
    s.sky = { phase: 'warn', tile: T(s, 0, 0), t: bribeTimeFor(3) * 0.5 };
    let bribed = false;
    let escapes = 0;
    let atEscape: number[] = [];
    run(s, bribeTimeFor(3) * 1.5, { x: 1, y: 0 }, () => {
      for (const e of s.events) {
        if (e.type === 'bribe') bribed = true;
        if (e.type === 'escape') {
          escapes++;
          atEscape = [e.loot, s.banked, s.carried, s.bribe.tile];
        }
      }
    });
    expect(escapes).toBe(1);
    expect(bribed).toBe(false);
    // loot banked in full, nothing carried over, bribe progress reset by the new room
    expect(atEscape).toEqual([7, 7, 0, -1]);
  });

  it('when recovery ends and the route is still gated, the guard breaks the next gate (no recovery loop)', () => {
    // guard on the right, two gates between him and the thief
    const s = room(['T.....']);
    gate(s, T(s, 2, 0), 4);
    gate(s, T(s, 3, 0), 9);
    put(s.guard, 5, 0);
    s.guard.delay = 0;
    s.carried = 2; // can't afford either gate
    let breaks = 0;
    run(s, 2 * (C.guardBreakTime + C.guardRecoverTime) + 4, { x: 0, y: 0 }, () => {
      for (const e of s.events) if (e.type === 'guardBreak') breaks++;
    });
    expect(breaks).toBe(2);
    expect(s.caught).toBe(true);
  });

  it('a gate that cuts the route during the warning does not move the skylight', () => {
    const s = room(['.....', 'T....', '.....']);
    s.takenThisRoom = 3;
    s.sky = { phase: 'warn', tile: T(s, 4, 1), t: 1 };
    run(s, 0.5);
    gate(s, T(s, 2, 0), 5);
    gate(s, T(s, 2, 1), 5);
    gate(s, T(s, 2, 2), 5);
    run(s, 0.6); // warning ends → opens
    expect(s.sky.phase).toBe('open');
    expect(s.sky.tile).toBe(T(s, 4, 1)); // stable through warn and open, as the spec requires
  });

  it('rapid restarts always start from a clean state', () => {
    for (let k = 0; k < 20; k++) {
      const s = createRun(1000 + k);
      expect([s.banked, s.carried, s.room, s.gates.size, s.pending.length, s.nextValue]).toEqual([0, 0, 1, 0, 0, 1]);
      expect(s.caught).toBe(false);
      expect(s.treasures.length).toBe(C.treasureOnFloor);
      expect(s.sky.phase).toBe('none');
    }
  });
});
