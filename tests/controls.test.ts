// Swipe steering, double-tap dash and automatic gate payment (LootLoop controls update).
import { describe, expect, it } from 'vitest';
import { CONFIG as C } from '../src/config';
import { tileAt } from '../src/core/grid';
import { bribeTimeFor, createRun, step, stopSteering, type Dir, type GameEvent, type GameState, type Input } from '../src/core/game';
import type { LayoutDef } from '../src/layouts/museums';
import { SwipeGesture, defaultSwipeOptions } from '../src/input/gestures';
import { JoystickGesture, defaultStickOptions } from '../src/input/joystick';

const DT = C.fixedStep;
const R: Dir = { x: 1, y: 0 };
const Lf: Dir = { x: -1, y: 0 };
const U: Dir = { x: 0, y: -1 };
const idle: Input = { x: 0, y: 0 };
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
const T = (s: GameState, c: number, r: number) => tileAt(s.grid, c, r);
function at(s: GameState, x: number, y: number) {
  s.thief.x = s.thief.px = x;
  s.thief.y = s.thief.py = y;
  s.thief.vx = s.thief.vy = 0;
}
function gate(s: GameState, c: number, r: number, value: number) {
  s.gates.set(T(s, c, r), { tile: T(s, c, r), value, breakT: 0 });
  s.navVersion++;
}
/** Run for `seconds`; `turn` (if any) is sent on the first tick only, like a swipe. Returns every event. */
function run(s: GameState, seconds: number, turn?: Dir, every?: (s: GameState) => void): GameEvent[] {
  const all: GameEvent[] = [];
  for (let k = 0, n = Math.round(seconds / DT); k < n && !s.caught; k++) {
    step(s, k === 0 && turn ? { x: 0, y: 0, turn } : idle, DT);
    s.treasures.length = 0; // these tests count loot exactly: no restocked treasure to run over
    s.legendaryTile = -1;
    all.push(...s.events);
    s.events.length = 0;
    every?.(s);
  }
  return all;
}
const tileOfThief = (s: GameState) => [Math.floor(s.thief.x), Math.floor(s.thief.y)];

// ── Swipe recogniser (realistic 60 Hz touch samples, CSS pixels) ────────────
describe('swipe recogniser', () => {
  function swipe(g: SwipeGesture, id: number, x0: number, y0: number, x1: number, y1: number, t0: number, secs = 0.12) {
    g.down(id, x0, y0, t0);
    const n = Math.max(1, Math.round(secs * 60));
    for (let k = 1; k <= n; k++) g.move(id, x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, t0 + k / 60);
    g.up(id, t0 + n / 60);
    return t0 + n / 60;
  }
  function tap(g: SwipeGesture, id: number, x: number, y: number, t0: number, wobble = 0, secs = 0.08) {
    g.down(id, x, y, t0);
    g.move(id, x + wobble, y - wobble / 2, t0 + secs / 2);
    g.up(id, t0 + secs);
    return t0 + secs;
  }
  const turns = (g: SwipeGesture) => {
    const out: Dir[] = [];
    for (let d = g.takeTurn(); d; d = g.takeTurn()) out.push(d);
    return out;
  };
  const sw = () => new SwipeGesture(defaultSwipeOptions());

  it('a swipe emits exactly one turn in its direction, and is never also a tap', () => {
    const g = sw();
    swipe(g, 1, 200, 500, 260, 505, 0);
    expect(turns(g)).toEqual([R]);
    expect(g.stats.taps).toBe(0);
    tap(g, 2, 260, 505, 0.25);
    expect(g.takeDash()).toBe(false); // swipe + tap is not a double-tap
  });
  it('tiny finger movement never turns', () => {
    const g = sw();
    swipe(g, 1, 200, 500, 209, 505, 0, 0.25); // ~10 px, slowly (a wobble, not a flick)
    expect(turns(g)).toEqual([]);
  });
  it('diagonal swipes go to the dominant axis', () => {
    const g = sw();
    swipe(g, 1, 200, 500, 224, 466, 0); // up-right, mostly up
    swipe(g, 2, 200, 500, 240, 472, 1); // up-right, mostly right
    expect(turns(g)).toEqual([{ x: 0, y: -1 }, R]);
  });
  it('a near-diagonal swipe waits for more travel instead of guessing from the first pixels', () => {
    const g = sw();
    // starts almost exactly diagonal, then bends clearly upward
    g.down(1, 200, 500, 0);
    const pts = [[6, -6], [12, -12], [15, -18], [17, -26], [18, -36]];
    pts.forEach(([dx, dy], k) => g.move(1, 200 + dx, 500 + dy, (k + 1) / 60));
    g.up(1, 0.1);
    expect(turns(g)).toEqual([{ x: 0, y: -1 }]);
  });
  it('keeping the finger down: a long drag is one turn; an L-shaped drag is two', () => {
    const g = sw();
    swipe(g, 1, 100, 500, 300, 500, 0, 0.3);
    expect(turns(g)).toEqual([R]);
    g.down(2, 100, 500, 1);
    for (let k = 1; k <= 10; k++) g.move(2, 100 + k * 5, 500, 1 + k / 60);
    for (let k = 1; k <= 10; k++) g.move(2, 150, 500 - k * 5, 1.2 + k / 60);
    g.up(2, 1.4);
    expect(turns(g)).toEqual([R, U]);
  });
  it('double-tap dashes once, when the second tap lifts; a wobbly tap still counts', () => {
    const g = sw();
    const t = tap(g, 1, 200, 500, 0, 6);
    g.down(2, 210, 505, t + 0.15);
    expect(g.takeDash()).toBe(false); // not on touch-down…
    g.up(2, t + 0.22);
    expect(g.takeDash()).toBe(true); // …on lift
    expect(g.takeDash()).toBe(false);
    expect(g.stats.doubleTaps).toBe(1);
  });
  it('three taps make one dash, not two', () => {
    const g = sw();
    let t = tap(g, 1, 200, 500, 0);
    t = tap(g, 2, 200, 500, t + 0.12);
    tap(g, 3, 200, 500, t + 0.12);
    let dashes = 0;
    while (g.takeDash()) dashes++;
    expect(dashes).toBe(1);
  });
  it('a tap followed quickly by a swipe never dashes', () => {
    const g = sw();
    const t = tap(g, 1, 200, 500, 0);
    swipe(g, 2, 200, 500, 200, 440, t + 0.1);
    expect(g.takeDash()).toBe(false);
    expect(turns(g)).toEqual([U]);
  });
  it('slow or far second taps do not dash (and are logged as near misses)', () => {
    const g = sw();
    let t = tap(g, 1, 200, 500, 0);
    t = tap(g, 2, 200, 500, t + 0.4);
    expect(g.takeDash()).toBe(false);
    t = tap(g, 3, 330, 500, t + 1); // fresh first tap
    tap(g, 4, 200, 500, t + 0.1); // 130 px away
    expect(g.takeDash()).toBe(false);
    expect(g.stats.nearMissDoubleTaps).toBeGreaterThanOrEqual(1);
  });
  it('a quick short flick turns (even if it lifts before the full swipe distance); the same distance slowly does not', () => {
    const g = sw();
    g.down(1, 200, 500, 0);
    g.move(1, 206, 500, 0.012);
    g.move(1, 212, 501, 0.022);
    g.up(1, 0.025); // 12 px in 25 ms
    expect(turns(g)).toEqual([R]);
    g.down(2, 200, 500, 1);
    for (let k = 1; k <= 12; k++) g.move(2, 200 + k, 500, 1 + k / 60);
    g.up(2, 1.25); // 12 px in 200 ms
    expect(turns(g)).toEqual([]);
  });
  it('a normal swipe is recognised while the finger is still moving (about 16 px in)', () => {
    const g = sw();
    g.down(1, 200, 500, 0);
    let at = -1;
    for (let k = 1; k <= 10; k++) {
      g.move(1, 200, 500 - k * 4, k / 60); // 240 px/s, a relaxed swipe
      if (at < 0 && g.takeTurn()) at = k * 4;
    }
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThanOrEqual(16);
  });
  it('a long press is not a tap', () => {
    const g = sw();
    const t = tap(g, 1, 200, 500, 0, 0, 0.5);
    tap(g, 2, 200, 500, t + 0.1);
    expect(g.takeDash()).toBe(false);
  });
  it('touch cancel and reset forget tap history (no stale dash after pause or a room flip)', () => {
    const g = sw();
    const t = tap(g, 1, 200, 500, 0);
    g.reset();
    tap(g, 2, 200, 500, t + 0.1);
    expect(g.takeDash()).toBe(false);
    const g2 = sw();
    g2.down(1, 200, 500, 0);
    g2.cancel(1);
    tap(g2, 2, 200, 500, 0.1);
    expect(g2.takeDash()).toBe(false);
  });
  it('a finger held through a reset is ignored until it lifts and touches again', () => {
    const g = sw();
    g.down(1, 200, 500, 0);
    g.reset();
    for (let k = 1; k <= 10; k++) g.move(1, 200 + k * 8, 500, k / 60);
    expect(turns(g)).toEqual([]);
  });
  it('second-finger option: a second finger dashes; double-tap is then off', () => {
    const g = new SwipeGesture({ ...defaultSwipeOptions(), gesture: 'secondFinger' });
    g.down(1, 200, 500, 0);
    g.down(2, 80, 300, 0.1);
    expect(g.takeDash()).toBe(true);
    g.up(2, 0.15);
    g.up(1, 0.2);
    let t = tap(g, 3, 200, 500, 1);
    tap(g, 4, 200, 500, t + 0.1);
    expect(g.takeDash()).toBe(false);
  });
  it('the joystick alternative still works (drag steers, lift & re-tap dashes)', () => {
    const j = new JoystickGesture(defaultStickOptions());
    j.down(1, 200, 600, 0);
    for (let k = 1; k <= 30; k++) j.move(1, 200, 600 - k * 2, k / 60);
    expect(j.vector().y).toBeLessThan(-0.9);
    j.up(1, 0.5);
    expect(j.vector()).toEqual({ x: 0, y: 0 });
    j.down(2, 200, 545, 0.6);
    expect(j.takeDash()).toBe(true);
  });
});

// ── Continuous steering in the simulation ────────────────────────────────────
describe('swipe steering', () => {
  it('one swipe keeps the thief running after the finger lifts; a wall stops them', () => {
    const s = room(['T....']);
    run(s, 0.3, R);
    expect(s.thief.x).toBeGreaterThan(1.5);
    run(s, 1.5);
    expect(s.thief.x).toBeCloseTo(5 - C.thiefRadius, 2);
    expect(Math.abs(s.thief.vx)).toBeLessThan(0.01);
  });
  it('reversal is immediate', () => {
    const s = room(['.......']);
    at(s, 3.5, 0.5);
    run(s, 0.3, R);
    const x = s.thief.x;
    run(s, 4 * DT, Lf);
    expect(s.thief.vx).toBeLessThan(0); // already heading back within 4 frames
    expect(s.thief.x).toBeLessThan(x + 0.12);
    run(s, 0.2);
    expect(s.thief.x).toBeLessThan(x);
  });
  it('an early turn waits, the thief keeps going, and the turn happens at the opening', () => {
    const s = room(['#.###', '.....']);
    at(s, 0.5, 1.5);
    run(s, 2 * DT, R);
    const ev = run(s, 1, U);
    const [c, r] = tileOfThief(s);
    expect([c, r]).toEqual([1, 0]);
    expect(ev.some((e) => e.type === 'turn' && e.how === 'buffered')).toBe(true);
  });
  it('forgiving corner: a slightly late swipe (just past the opening) still turns', () => {
    const s = room(['#.###', '.....']);
    at(s, 1.78, 1.5); // 0.28 past the opening's centre
    s.steer.hx = 1;
    s.thief.vx = C.thiefSpeed;
    run(s, 0.6, U);
    expect(tileOfThief(s)).toEqual([1, 0]);
    expect(s.thief.x).toBeCloseTo(1.5, 1);
  });
  it('corners are smooth: constant running speed through the turn, no burst and no slowdown', () => {
    const s = room(['#.###', '.....', '#.###', '#.###']);
    at(s, 0.5, 1.5);
    run(s, 0.1, R); // up to speed
    const steps: number[] = [];
    let prev = { x: s.thief.x, y: s.thief.y };
    run(s, 0.5, { x: 0, y: 1 }, (st) => {
      steps.push((Math.abs(st.thief.x - prev.x) + Math.abs(st.thief.y - prev.y)) / DT); // path length (the corner tick is an L)
      prev = { x: st.thief.x, y: st.thief.y };
    });
    expect(tileOfThief(s)[0]).toBe(1);
    const moving = steps.slice(0, 20); // the corner and a bit after (before the dead end)
    expect(Math.max(...moving)).toBeLessThan(C.thiefSpeed * 1.02);
    expect(Math.min(...moving)).toBeGreaterThan(C.thiefSpeed * 0.9);
  });
  it('reversal keeps full speed the other way at once', () => {
    const s = room(['.......']);
    at(s, 3.5, 0.5);
    run(s, 0.3, R);
    run(s, DT, Lf);
    expect(s.thief.vx).toBeLessThan(-C.thiefSpeed * 0.9);
  });
  it('a swipe far too late does not turn; the buffered turn expires instead of firing later', () => {
    const s = room(['#.###', '.....']);
    at(s, 1.95, 1.5);
    s.steer.hx = 1;
    s.thief.vx = C.thiefSpeed;
    const ev = run(s, 1, U);
    expect(tileOfThief(s)[1]).toBe(1);
    expect(ev.some((e) => e.type === 'turn' && e.how === 'expired')).toBe(true);
  });
  it('an old swipe cannot cause a turn much later', () => {
    const s = room(['######.##', '.........']);
    at(s, 0.5, 1.5);
    run(s, 2 * DT, R);
    run(s, 3, U); // opening is ~1.4 s away: far beyond the buffer
    expect(tileOfThief(s)[1]).toBe(1);
  });
  it('a remembered turn never steers into a gate; it waits for a real opening', () => {
    const s = room(['#G.##', '.....'.replace('G', '.')]);
    const rows = ['#..##', '.....'];
    const t = room(rows);
    gate(t, 1, 0, 2);
    t.carried = 5;
    at(t, 1.1, 1.5);
    t.steer.hx = 1;
    t.thief.vx = C.thiefSpeed;
    run(t, 0.8, U);
    expect(tileOfThief(t)).toEqual([2, 0]);
    expect(t.carried).toBe(5);
    expect(t.gates.has(T(t, 1, 0))).toBe(true);
    void s;
  });
  it('a fresh swipe straight into an adjacent gate does push into it (and pays)', () => {
    const s = room(['.#.', '...']);
    gate(s, 0, 0, 2);
    s.carried = 5;
    at(s, 0.5, 1.5);
    const ev = run(s, 0.6, U);
    expect(ev.filter((e) => e.type === 'bribe').length).toBe(1);
    expect(s.carried).toBe(3);
  });
  it('dash goes the running direction; with no direction yet it is ignored and costs no cooldown', () => {
    const s = room(['.........']);
    at(s, 0.5, 0.5);
    step(s, { x: 0, y: 0, dash: true }, DT);
    expect(s.thief.dashCd).toBe(0);
    run(s, 0.2, R);
    step(s, { x: 0, y: 0, dash: true }, DT);
    expect(s.thief.dashX).toBe(1);
    expect(s.thief.dashCd).toBeGreaterThan(3.9);
  });
});

// ── Automatic gate payment ───────────────────────────────────────────────────
describe('automatic gate payment', () => {
  function setup(value: number, carried: number) {
    const s = room(['.....']);
    gate(s, 3, 0, value);
    s.carried = carried;
    at(s, 1.5, 0.5);
    return s;
  }
  /** Seconds from first contact to the payment (or null if none within `max`). */
  function timeToPay(s: GameState, max = 2) {
    let contactAt = -1;
    let paidAt = -1;
    let k = 0;
    run(s, max, R, (st) => {
      k++;
      if (contactAt < 0 && st.bribe.tile >= 0) contactAt = k;
      if (paidAt < 0 && !st.gates.size) paidAt = k;
    });
    return paidAt < 0 ? null : (paidAt - contactAt + 1) * DT;
  }
  it.each([
    [1, 0.3], [3, 0.3], [4, 0.5], [7, 0.5], [8, 0.7], [14, 0.7], [15, 0.9], [60, 0.9],
  ])('cost %i is paid after %f s of contact', (value, secs) => {
    expect(bribeTimeFor(value)).toBe(secs);
    const s = setup(value, 100);
    const t = timeToPay(s)!;
    expect(t).toBeGreaterThan(secs - 2 * DT);
    expect(t).toBeLessThan(secs + 2 * DT);
    expect(s.carried).toBe(100 - value);
  });
  it('payment charges the exact value once, keeps the thief running, and leaves treasure progress alone', () => {
    const s = room(['......']);
    gate(s, 3, 0, 4);
    s.carried = 9;
    s.banked = 50;
    s.nextValue = 6;
    s.takenThisRoom = 2;
    at(s, 1.5, 0.5);
    const ev = run(s, 2, R);
    expect(ev.filter((e) => e.type === 'bribe').length).toBe(1);
    expect(s.carried).toBe(5);
    expect(s.banked).toBe(50);
    expect([s.nextValue, s.takenThisRoom]).toEqual([6, 2]);
    expect(s.thief.x).toBeGreaterThan(5); // carried on through
  });
  it('swiping away just before completion cancels, even toward a wall; nothing is spent', () => {
    const s = setup(5, 9);
    run(s, 0.25, R);
    run(s, bribeTimeFor(5) - 2 * DT); // in contact, almost done
    expect(s.bribe.t).toBeGreaterThan(0.4);
    const ev = run(s, 1, U); // up = out of the room: blocked
    expect(ev.some((e) => e.type === 'bribeCancelled')).toBe(true);
    expect(ev.some((e) => e.type === 'bribe')).toBe(false);
    expect(s.carried).toBe(9);
    expect(s.gates.size).toBe(1);
    expect(s.steer.hx).toBe(0); // let go of the gate
  });
  it('leaving and coming back starts from zero', () => {
    const s = setup(5, 9);
    run(s, 0.25, R);
    run(s, 0.4);
    run(s, 0.15, Lf);
    expect(s.bribe.tile).toBe(-1);
    const t = timeToPay(s)!;
    expect(t).toBeGreaterThan(bribeTimeFor(5) - 2 * DT);
  });
  it('can’t afford it: stays blocked, one locked notice, nothing spent', () => {
    const s = setup(9, 4);
    s.banked = 100;
    const ev = run(s, 3, R);
    expect(ev.filter((e) => e.type === 'bribeLocked').length).toBe(1);
    expect([s.carried, s.banked, s.gates.size]).toEqual([4, 100, 1]);
  });
  it('running past a gate beside the corridor never starts a payment', () => {
    const s = room(['..#..', '.....']);
    gate(s, 2, 0, 1);
    s.carried = 9;
    at(s, 0.5, 1.5);
    let touched = false;
    run(s, 1.5, R, (st) => (touched ||= st.bribe.tile >= 0));
    expect(touched).toBe(false);
    expect(s.carried).toBe(9);
  });
  it('two gates side by side: only the one straight ahead builds progress', () => {
    const s = room(['.....', '.....']);
    gate(s, 3, 0, 1);
    gate(s, 3, 1, 1);
    s.carried = 9;
    at(s, 1.5, 0.5);
    run(s, 0.3, R);
    expect(s.bribe.tile).toBe(T(s, 3, 0));
    run(s, 0.4);
    expect(s.gates.has(T(s, 3, 1))).toBe(true);
    expect(s.carried).toBe(8);
  });
  it('dashing into a gate neither skips nor speeds up the payment, and charges once', () => {
    const s = room(['.......']);
    gate(s, 5, 0, 2);
    s.carried = 9;
    at(s, 0.5, 0.5);
    run(s, 2 * DT, R);
    step(s, { x: 0, y: 0, dash: true }, DT);
    s.events.length = 0;
    let contactAt = -1;
    let paidAt = -1;
    let k = 0;
    const ev = run(s, 2, undefined, (st) => {
      k++;
      if (contactAt < 0 && st.bribe.tile >= 0) contactAt = k;
      if (paidAt < 0 && !st.gates.size) paidAt = k;
    });
    expect((paidAt - contactAt + 1) * DT).toBeGreaterThan(bribeTimeFor(2) - 2 * DT);
    expect(ev.filter((e) => e.type === 'bribe').length).toBe(1);
    expect(s.carried).toBe(7);
  });
  it('if the guard breaks the gate first, the payment is cancelled with no charge', () => {
    const s = room(['....']);
    gate(s, 1, 0, 9); // needs 0.7 s
    s.gates.get(T(s, 1, 0))!.breakT = C.guardBreakTime - 0.2;
    s.carried = 20;
    at(s, 0.5, 0.5);
    s.guard.x = s.guard.px = 2.5;
    s.guard.y = s.guard.py = 0.5;
    s.guard.delay = 0;
    s.thiefMoved = true;
    const ev = run(s, 0.6, R);
    expect(ev.some((e) => e.type === 'guardBreak')).toBe(true);
    expect(ev.some((e) => e.type === 'bribe')).toBe(false);
    expect(s.carried).toBe(20);
  });
  it('pausing mid-payment (or losing focus) drops the progress; resuming spends nothing', () => {
    const s = setup(5, 9);
    run(s, 0.25, R);
    run(s, 0.3);
    stopSteering(s); // what pause / blur does
    run(s, 2);
    expect(s.carried).toBe(9);
    expect(s.bribe.tile).toBe(-1);
  });
});

// ── Room entry ───────────────────────────────────────────────────────────────
describe('fresh start in every room', () => {
  it('after an escape: no heading, no buffered turn, no payment in progress, and the guard waits for the first swipe', () => {
    const s = createRun(5);
    s.guard.delay = 1e9;
    s.carried = 3;
    s.steer.hx = 1;
    s.steer.wx = 0;
    s.steer.wy = -1;
    s.steer.wt = 0.3;
    const tile = T(s, Math.floor(s.thief.x), Math.floor(s.thief.y));
    s.sky = { phase: 'open', tile, t: 5 };
    step(s, idle, DT);
    s.events.length = 0;
    expect(s.room).toBe(2);
    expect([s.steer.hx, s.steer.hy, s.steer.wt, s.bribe.tile, s.thiefMoved]).toEqual([0, 0, 0, -1, false]);
    const g = { x: s.guard.x, y: s.guard.y, delay: s.guard.delay };
    run(s, 5); // player hasn't touched yet: guard stays put, grace not used up
    expect([s.guard.x, s.guard.y, s.guard.delay]).toEqual([g.x, g.y, g.delay]);
    expect(s.thief.x).toBe(s.thief.px);
    run(s, 0.1, U);
    expect(s.thiefMoved).toBe(true);
    expect(s.guard.delay).toBeLessThan(g.delay);
  });
});
