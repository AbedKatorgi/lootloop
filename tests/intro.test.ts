// Phase 5: the first-heist introduction room and its lessons.
import { describe, expect, it } from 'vitest';
import { createRun, step, type GameEvent, type GameState } from '../src/core/game';
import { bfs } from '../src/core/grid';
import { tileOf, walkable } from '../src/core/state';
import { validateLayout } from '../src/layouts/museums';
import { INTRO_LAYOUT, INTRO_SCRIPT, INTRO_TREASURES, Intro } from '../src/tutorial/intro';

const DT = 1 / 60;
const newIntro = () => {
  const s = createRun(7, { layouts: [INTRO_LAYOUT], layoutIndex: 0, procedural: false, tutorial: INTRO_SCRIPT });
  s.guard.delay = 1e9;
  return s;
};
/** Hold a direction for a while; returns every event. */
function hold(s: GameState, x: number, y: number, secs: number, intro?: Intro): GameEvent[] {
  const out: GameEvent[] = [];
  for (let k = 0; k < secs / DT; k++) {
    step(s, { x, y }, DT);
    for (const e of s.events) {
      out.push(e);
      if (intro) {
        const a = intro.event(e);
        if (a.wakeGuard) s.guard.delay = 0.6;
      }
    }
    s.events.length = 0;
    if (intro?.tick(DT, s, -1).wakeGuard) s.guard.delay = 0.6;
  }
  return out;
}

describe('first heist room', () => {
  it('is a valid room with one treasure on the floor, in the corridor', () => {
    expect(validateLayout(INTRO_LAYOUT)).toEqual([]);
    const s = newIntro();
    expect(s.treasures).toEqual([INTRO_TREASURES[0]]);
    expect(s.legendaryTile).toBe(-1);
  });
  it('the first gate seals the start area, so the second treasure needs a payment', () => {
    const s = newIntro();
    const intro = new Intro();
    const ev = hold(s, 0, -1, 2.5, intro); // run up through the corridor
    expect(ev.some((e) => e.type === 'pickup')).toBe(true);
    expect(ev.some((e) => e.type === 'gateClose' && e.tile === INTRO_TREASURES[0])).toBe(true);
    expect(s.treasures).toEqual([INTRO_TREASURES[1]]); // stays behind the gate (not relocated)
    const reach = bfs(s.grid, tileOf(s, s.thief), walkable(s));
    expect(reach[INTRO_TREASURES[1]]).toBe(-1);
    expect(intro.step).toBe('guardGates');
    expect(s.guard.delay).toBeGreaterThan(1e8); // still asleep
    intro.tick(4, s, -1);
    expect(intro.step).toBe('pay');
  });
  it('pushing into the gate pays through it; the guard sleeps until the thief is back in the gallery', () => {
    const s = newIntro();
    const intro = new Intro();
    hold(s, 0, -1, 2.5, intro);
    intro.tick(4, s, -1);
    const ev = hold(s, 0, 1, 2.5, intro); // pay, then run down into the start area
    expect(ev.some((e) => e.type === 'bribe')).toBe(true);
    expect(intro.paid).toBe(true);
    expect(intro.step).toBe('collect');
    hold(s, -1, 0, 1.2, intro); // along the bottom row
    hold(s, 0, -1, 0.6, intro); // up the left side through treasure 2
    expect(intro.step).toBe('back');
    expect(s.guard.delay).toBeGreaterThan(1e8); // never wakes while the thief is in the dead-end start area
    for (let k = 0; k < 120 && s.thief.x < 4.45; k++) hold(s, 1, 0, DT, intro); // across to the corridor
    hold(s, 0, -1, 1.8, intro); // up into the gallery
    expect(intro.step).toBe('chase');
    expect(s.guard.delay).toBeLessThan(1);
  });
});

describe('intro lessons', () => {
  const e = (type: string, more = {}) => ({ type, ...more }) as GameEvent;
  it('runs move → grab → gate → guard → pay → chase → escape → done', () => {
    const i = new Intro();
    const s = { thiefMoved: true, gates: new Map([[1, {}]]), pending: [], guard: { delay: 1e9 }, thief: { dashCd: 0 } } as unknown as GameState;
    expect(i.cue()).toMatch(/Swipe up/);
    i.tick(DT, s, -1);
    expect(i.step).toBe('grab');
    i.event(e('pickup'));
    expect(i.step).toBe('gate');
    i.event(e('gateClose'));
    expect(i.cue()).toMatch(/block the guard/);
    i.tick(4, s, -1);
    expect(i.step).toBe('pay');
    i.event(e('bribeCancelled'));
    expect(i.cue()).toMatch(/Keep pushing/);
    i.event(e('bribe'));
    expect(i.step).toBe('collect');
    i.event(e('pickup'));
    expect(i.step).toBe('back');
    expect(i.tick(DT, { ...s, thief: { y: 10, dashCd: 0 } } as unknown as GameState, -1).wakeGuard).toBeUndefined();
    expect(i.tick(DT, { ...s, thief: { y: 6, dashCd: 0 } } as unknown as GameState, -1).wakeGuard).toBe(true);
    expect(i.step).toBe('chase');
    i.tick(DT, s, 3);
    expect(i.cue()).toMatch(/dash/i);
    i.event(e('dash'));
    expect(i.cue()).not.toMatch(/dash/i);
    i.event(e('skylightWarn'));
    expect(i.cue()).toMatch(/way out/);
    expect(i.event(e('escape', { loot: 5 })).complete).toBe(true);
    expect(i.cue()).toBe('');
  });
  it('uses drag wording for the joystick scheme', () => {
    const i = new Intro('joystick');
    expect(i.cue()).toMatch(/Drag/);
  });
});

describe('normal runs are untouched by the intro hook', () => {
  it('has no script, three treasures and the same replay as before', () => {
    const run = () => {
      const s = createRun(4242);
      const trace: number[] = [];
      for (let k = 0; k < 1800; k++) {
        step(s, { x: Math.sin(k / 40), y: Math.cos(k / 55) }, DT);
        s.events.length = 0;
        if (k % 60 === 0) trace.push(s.carried, s.banked, s.treasures.length);
      }
      return { s, trace };
    };
    const a = run();
    expect(a.s.script).toBeNull();
    expect(run().trace).toEqual(a.trace);
    expect(createRun(1).treasures).toHaveLength(3);
  });
});
