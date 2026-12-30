// Stabilization pass: restart safety, capture clearing input, swipe timing windows.
import { describe, expect, it } from 'vitest';
import { CONFIG as C } from '../src/config';
import { tileAt } from '../src/core/grid';
import { createRun, step, type Dir, type GameEvent, type GameState, type Input } from '../src/core/game';
import type { LayoutDef } from '../src/layouts/museums';
import { SwipeGesture, defaultSwipeOptions } from '../src/input/gestures';
import { RetryGuard } from '../src/retry';

const DT = C.fixedStep;
const idle: Input = { x: 0, y: 0 };
const U: Dir = { x: 0, y: -1 };
const R: Dir = { x: 1, y: 0 };
const L = (rows: string[]): LayoutDef => ({ name: 'test', theme: 'relics', guardBonus: 0, rows });
function room(rows: string[]): GameState {
  if (!rows.some((r) => r.includes('T'))) {
    const i = rows.findIndex((r) => r.includes('.'));
    rows = rows.map((r, k) => (k === i ? r.replace('.', 'T') : r));
  }
  const s = createRun(1, { layouts: [L(rows)], layoutIndex: 0, spawnTreasure: false, skipValidation: true });
  s.guard.delay = 1e9;
  s.guard.x = s.guard.px = -50;
  s.guard.y = s.guard.py = -50;
  return s;
}
function run(s: GameState, seconds: number, turn?: Dir): GameEvent[] {
  const all: GameEvent[] = [];
  for (let k = 0, n = Math.round(seconds / DT); k < n; k++) {
    step(s, k === 0 && turn ? { x: 0, y: 0, turn } : idle, DT);
    s.treasures.length = 0;
    all.push(...s.events);
    s.events.length = 0;
  }
  return all;
}

// ── 1. Restarts ──────────────────────────────────────────────────────────────
describe('restart safety (results screen)', () => {
  it('a swipe that began before capture cannot press Try again when it lifts over the button', () => {
    const g = new RetryGuard();
    g.inputStarted(1000); // finger down mid-swipe
    // caught at 1100, results appear after the freeze at 1650; the finger lifts over the button at 1700
    g.show(1650);
    expect(g.allows()).toBe(false);
  });
  it('a double-tap split across the capture (second tap during the freeze) cannot restart', () => {
    const g = new RetryGuard();
    g.inputStarted(1000); // tap 1
    g.inputStarted(1200); // tap 2 lands during the 550 ms freeze
    g.show(1650);
    expect(g.allows()).toBe(false);
  });
  it('a fresh tap after the results appear restarts at once (quick intentional retry)', () => {
    const g = new RetryGuard();
    g.show(1650);
    g.inputStarted(1660);
    expect(g.allows()).toBe(true);
  });
  it('nothing restarts while no results are showing, and hiding resets it', () => {
    const g = new RetryGuard();
    g.inputStarted(5);
    expect(g.allows()).toBe(false);
    g.show(10);
    g.inputStarted(20);
    g.hide();
    expect(g.allows()).toBe(false);
  });
});

describe('capture clears gameplay input', () => {
  it('capture during a swipe with a buffered turn and a payment in progress clears all of it; later input does nothing', () => {
    const s = room(['.....', '.#...']);
    s.gates.set(tileAt(s.grid, 3, 0), { tile: tileAt(s.grid, 3, 0), value: 1, breakT: 0 });
    s.navVersion++;
    s.carried = 5;
    s.thief.x = s.thief.px = 1.5;
    s.thief.y = s.thief.py = 0.5;
    run(s, 0.3, R); // pushing into the gate
    expect(s.bribe.tile).toBeGreaterThanOrEqual(0);
    s.steer.wx = 0;
    s.steer.wy = 1;
    s.steer.wt = 0.3; // a turn waiting
    // guard arrives on the thief
    s.guard.x = s.guard.px = s.thief.x;
    s.guard.y = s.guard.py = s.thief.y;
    s.guard.delay = 0;
    s.thiefMoved = true;
    step(s, idle, DT);
    expect(s.caught).toBe(true);
    expect([s.steer.hx, s.steer.hy, s.steer.wt, s.bribe.tile]).toEqual([0, 0, 0, -1]);
    const carried = s.carried;
    const pos = [s.thief.x, s.thief.y];
    step(s, { x: 0, y: 0, turn: U, dash: true }, DT);
    expect([s.thief.x, s.thief.y, s.carried, s.thief.dashT]).toEqual([...pos, carried, 0]);
    expect(s.gates.size).toBe(1);
  });
  it('the gesture recogniser forgets a half-finished double-tap on capture (releaseAll → reset)', () => {
    const g = new SwipeGesture(defaultSwipeOptions());
    g.down(1, 200, 500, 0);
    g.up(1, 0.08); // first tap
    g.reset(); // capture
    g.down(2, 200, 500, 0.15);
    g.up(2, 0.2);
    expect(g.takeDash()).toBe(false);
  });
});

// ── 2. Swipe timing windows (measured, reported in DEVLOG) ───────────────────
describe('turn timing window at a junction', () => {
  /** Running right along row 1; opening upward at column 4. Swipe up when the thief is `offset` tiles from
   *  the opening's centre (negative = before it). Did the thief end up in the opening? */
  function attempt(offset: number) {
    const s = room(['####.####', '.........', '#########']);
    s.thief.x = s.thief.px = 4.5 + offset;
    s.thief.y = s.thief.py = 1.5;
    s.steer.hx = 1;
    s.thief.vx = C.thiefSpeed;
    s.thiefMoved = true;
    run(s, 1.2, U);
    return Math.floor(s.thief.y) === 0 && Math.floor(s.thief.x) === 4;
  }
  const earlyLimit = -(C.thiefSpeed * C.turnBufferTime + C.cornerTolerance); // ≈ -1.81 tiles
  it.each([-1.7, -1.2, -0.6, -0.2, 0, 0.2, 0.3])('swipe at %f tiles from the opening turns', (off) => {
    expect(attempt(off)).toBe(true);
  });
  it.each([-2.3, 0.45, 0.8])('swipe at %f tiles (too early / too late) does not turn — and never fires later', (off) => {
    expect(attempt(off)).toBe(false);
  });
  it('documented window: early ≈ 1.8 tiles (0.43 s) before, late ≈ 0.34 tiles (0.08 s) after the centre', () => {
    expect(earlyLimit).toBeCloseTo(-1.81, 1);
    expect(C.cornerTolerance / C.thiefSpeed).toBeCloseTo(0.081, 2);
  });
  it('a buffered turn cannot fire at a later junction (second opening 2.5 tiles further)', () => {
    const s = room(['##.##.###', '.........', '#########']);
    s.thief.x = s.thief.px = 2.95; // just past the first opening's window
    s.thief.y = s.thief.py = 1.5;
    s.steer.hx = 1;
    s.thief.vx = C.thiefSpeed;
    run(s, 1.5, U);
    expect(Math.floor(s.thief.y)).toBe(1); // didn't take the column-5 opening 0.6 s later
  });
  it('narrow T-junction from a 1-wide corridor: up, down and reverse all work', () => {
    for (const [d, want] of [[U, [4, 0]], [{ x: 0, y: 1 }, [4, 2]], [{ x: -1, y: 0 }, [0, 1]]] as const) {
      const s = room(['####.####', '.........', '####.####']);
      s.thief.x = s.thief.px = 3.9;
      s.thief.y = s.thief.py = 1.5;
      s.steer.hx = 1;
      s.thief.vx = C.thiefSpeed;
      run(s, 1.5, d);
      expect([Math.floor(s.thief.x), Math.floor(s.thief.y)]).toEqual(want);
    }
  });
  it('double-tap right after a swipe dashes in the new direction', () => {
    const g = new SwipeGesture(defaultSwipeOptions());
    g.down(1, 200, 500, 0);
    for (let k = 1; k <= 4; k++) g.move(1, 200, 500 - k * 8, k / 60);
    g.up(1, 0.07);
    g.down(2, 200, 470, 0.12);
    g.up(2, 0.17);
    g.down(3, 202, 472, 0.25);
    g.up(3, 0.3);
    expect(g.takeTurn()).toEqual(U);
    expect(g.takeDash()).toBe(true);
  });
  it('an interrupted gesture (touchcancel mid-swipe before the threshold) makes no turn and no tap', () => {
    const g = new SwipeGesture(defaultSwipeOptions());
    g.down(1, 200, 500, 0);
    g.move(1, 200, 494, 0.05);
    g.cancel(1);
    g.down(2, 200, 500, 0.1);
    g.up(2, 0.15);
    expect(g.takeTurn()).toBeUndefined();
    expect(g.takeDash()).toBe(false);
  });
});
