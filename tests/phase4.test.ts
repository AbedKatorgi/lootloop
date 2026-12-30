// Phase 4: audio wiring, haptics fallbacks, settings persistence. (Sound itself is checked by ear.)
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONFIG as C } from '../src/config';
import { AudioEngine, audio } from '../src/audio/audio';
import { SoundDirector, soundForEvent } from '../src/audio/director';
import { buzz, hapticsSupported, noteTouch, setHaptics } from '../src/audio/haptics';
import { createRun, type GameState } from '../src/core/game';
import { parseSettings, settings, type Settings } from '../src/settings';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const quiet = () => {
  const names = ['pickup', 'legendary', 'gateSlam', 'bribe', 'bribeLocked', 'guardStrike', 'guardBreak', 'dash', 'skylightWarn', 'skylightOpen', 'skylightClose', 'countdown', 'escape', 'caught', 'heartbeat', 'uiTap', 'setTension'] as const;
  return Object.fromEntries(names.map((n) => [n, vi.spyOn(audio, n).mockImplementation(() => {})])) as Record<(typeof names)[number], ReturnType<typeof vi.spyOn>>;
};
const run = (): GameState => createRun(1);

describe('audio engine', () => {
  it('does nothing (and never throws) where Web Audio is unavailable', () => {
    const a = new AudioEngine();
    expect(() => {
      a.unlock();
      a.pickup(3);
      a.legendary();
      a.gateSlam();
      a.escape(true);
      a.caught();
      a.heartbeat(1);
      a.setTension(0.5);
      a.applyPrefs();
      a.suspend();
      a.resume();
    }).not.toThrow();
    expect(a.ready).toBe(false);
  });
});

describe('event sounds', () => {
  it('pickup pitch follows steals in the room; legendary gets its own sound', () => {
    const spy = quiet();
    const s = run();
    s.takenThisRoom = 4;
    soundForEvent({ type: 'pickup', tile: 0, value: 4, carried: 10, legendary: false }, s);
    expect(spy.pickup).toHaveBeenCalledWith(4);
    soundForEvent({ type: 'pickup', tile: 0, value: 15, carried: 25, legendary: true }, s);
    expect(spy.legendary).toHaveBeenCalledTimes(1);
  });
  it('maps every spec’d cue', () => {
    const spy = quiet();
    const s = run();
    soundForEvent({ type: 'gateClose', tile: 0, value: 1 }, s);
    soundForEvent({ type: 'bribe', tile: 0, value: 1, contact: 0.3, swipedInto: true }, s);
    soundForEvent({ type: 'guardBreak', tile: 0, value: 1 }, s);
    soundForEvent({ type: 'dash', x: 1, y: 0 }, s);
    soundForEvent({ type: 'skylightWarn', tile: 0 }, s);
    soundForEvent({ type: 'skylightOpen', tile: 0 }, s);
    soundForEvent({ type: 'escape', theme: 'relics', loot: 5, room: 1, fromLayout: 0, skylight: 0, narrow: true, gates: [] }, s);
    soundForEvent({ type: 'caught', carried: 3, room: 1, skylightSteps: null }, s);
    for (const k of ['gateSlam', 'bribe', 'guardBreak', 'dash', 'skylightWarn', 'skylightOpen', 'caught'] as const) expect(spy[k]).toHaveBeenCalledTimes(1);
    expect(spy.escape).toHaveBeenCalledWith(true);
  });
});

describe('continuous cues', () => {
  it('baton strikes repeat while the guard breaks a gate, and stop after', () => {
    const spy = quiet();
    const s = run();
    const d = new SoundDirector();
    s.guard.delay = 0;
    s.guard.x = s.thief.x + 10; // far away: no heartbeat
    s.guard.breaking = 5;
    for (let k = 0; k < 60; k++) d.update(s, 1 / 60, true); // 1 s
    expect(spy.guardStrike).toHaveBeenCalledTimes(3);
    s.guard.breaking = -1;
    for (let k = 0; k < 60; k++) d.update(s, 1 / 60, true);
    expect(spy.guardStrike).toHaveBeenCalledTimes(3);
  });
  it('counts down 3, 2, 1 once each in the last seconds of an open skylight', () => {
    const spy = quiet();
    const s = run();
    const d = new SoundDirector();
    s.sky = { phase: 'open', tile: 0, t: 4.5 };
    for (let k = 0; k < 270; k++) {
      s.sky.t = Math.max(0.001, s.sky.t - 1 / 60);
      d.update(s, 1 / 60, true);
    }
    expect(spy.countdown.mock.calls.map((c: unknown[]) => c[0])).toEqual([3, 2, 1]);
  });
  it('heartbeat only when the guard is awake and close, faster when closer; silent once caught', () => {
    const spy = quiet();
    const s = run();
    const d = new SoundDirector();
    s.guard.delay = 5;
    s.guard.x = s.thief.x + 1;
    s.guard.y = s.thief.y;
    for (let k = 0; k < 120; k++) d.update(s, 1 / 60, true);
    expect(spy.heartbeat).not.toHaveBeenCalled();
    s.guard.delay = 0;
    for (let k = 0; k < 120; k++) d.update(s, 1 / 60, true);
    const near = spy.heartbeat.mock.calls.length;
    expect(near).toBeGreaterThanOrEqual(3);
    spy.heartbeat.mockClear();
    s.guard.x = s.thief.x + 3;
    for (let k = 0; k < 120; k++) d.update(s, 1 / 60, true);
    expect(spy.heartbeat.mock.calls.length).toBeLessThan(near);
    spy.heartbeat.mockClear();
    s.caught = true;
    for (let k = 0; k < 120; k++) d.update(s, 1 / 60, true);
    expect(spy.heartbeat).not.toHaveBeenCalled();
  });
});

describe('haptics', () => {
  it('is a no-op where vibration is unsupported (e.g. iOS Safari)', () => {
    vi.stubGlobal('navigator', {});
    expect(hapticsSupported()).toBe(false);
    expect(() => buzz(20)).not.toThrow();
  });
  it('stays silent until the player has touched the screen (keyboard/mouse players never vibrate)', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    setHaptics(true);
    buzz(20);
    expect(vibrate).not.toHaveBeenCalled();
  });
  it('vibrates when supported and enabled, never when switched off', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    noteTouch();
    setHaptics(true);
    buzz(20);
    expect(vibrate).toHaveBeenCalledWith(20);
    setHaptics(false);
    buzz(20);
    expect(vibrate).toHaveBeenCalledTimes(1);
    setHaptics(true);
  });
  it('survives a browser that throws from vibrate()', () => {
    noteTouch();
    vi.stubGlobal('navigator', { vibrate: () => { throw new Error('no gesture'); } });
    expect(() => buzz(10)).not.toThrow();
  });
});

describe('settings persistence', () => {
  const base: Settings = { ...settings, reducedMotion: false, sensitivity: C.controlSensitivity, muted: false, sfxVolume: 0.8, ambienceVolume: 0, ambienceChosen: false, haptics: true };
  it('round-trips every preference', () => {
    const mine: Settings = { reducedMotion: true, controls: 'joystick', sensitivity: 1.4, leftHanded: true, dashGesture: 'both', muted: true, sfxVolume: 0.3, ambienceVolume: 0.2, ambienceChosen: true, haptics: false };
    expect(parseSettings(JSON.stringify(mine), base)).toEqual(mine);
  });
  it('ignores corrupt or out-of-range values', () => {
    expect(parseSettings('{oops', base)).toEqual(base);
    const p = parseSettings(JSON.stringify({ sfxVolume: 7, ambienceVolume: -1, sensitivity: 99, dashGesture: 'triple', muted: 'yes' }), base);
    expect(p.sfxVolume).toBe(1);
    expect(p.ambienceVolume).toBe(0);
    expect(p.sensitivity).toBe(2);
    expect(p.dashGesture).toBe(base.dashGesture);
    expect(p.muted).toBe(false);
  });
  it('loads settings saved before sound existed (Phase 3) with sound defaults', () => {
    const p = parseSettings(JSON.stringify({ reducedMotion: true, sensitivity: 1.2, leftHanded: false, dashGesture: 'doubleTap' }), base);
    expect(p.reducedMotion).toBe(true);
    expect(p.sfxVolume).toBe(0.8);
    expect(p.haptics).toBe(true);
  });
});

describe('ambience default (off for new players, saved choices kept)', () => {
  const base: Settings = { ...settings, ambienceVolume: 0, ambienceChosen: false };
  it('a new player (nothing saved) gets ambience off', () => {
    expect(parseSettings(null, base).ambienceVolume).toBe(0);
  });
  it('an old save holding the untouched old default 0.5 follows the new default (off)', () => {
    const p = parseSettings(JSON.stringify({ sfxVolume: 0.8, ambienceVolume: 0.5, muted: false }), base);
    expect([p.ambienceVolume, p.ambienceChosen]).toEqual([0, false]);
  });
  it('an old save with a value the player set (not 0.5) is kept', () => {
    for (const v of [0.2, 0.75, 1, 0]) {
      const p = parseSettings(JSON.stringify({ ambienceVolume: v }), base);
      expect([p.ambienceVolume, p.ambienceChosen]).toEqual([v, true]);
    }
  });
  it('a 0.5 the player chose with the slider (new save) is kept', () => {
    const p = parseSettings(JSON.stringify({ ambienceVolume: 0.5, ambienceChosen: true }), base);
    expect(p.ambienceVolume).toBe(0.5);
  });
  it('effects volume is independent of ambience', () => {
    const p = parseSettings(JSON.stringify({ sfxVolume: 0.3, ambienceVolume: 0.5 }), base);
    expect([p.sfxVolume, p.ambienceVolume]).toEqual([0.3, 0]);
  });
});

import { QualityGovernor } from '../src/perf';
describe('adaptive quality', () => {
  const feed = (g: QualityGovernor, ms: number, n: number, playing = true) => {
    let changed = 0;
    for (let i = 0; i < n; i++) if (g.sample(ms, playing)) changed++;
    return changed;
  };
  it('keeps full resolution at 60 fps and at a steady 30 fps cap', () => {
    const g = new QualityGovernor();
    feed(g, 16.7, 600);
    feed(g, 33.3, 600);
    expect(g.cap).toBe(2);
  });
  it('steps down 2 → 1.5 → 1 when frames stay under ~25 fps, and never below 1', () => {
    const g = new QualityGovernor();
    expect(feed(g, 55, 180)).toBe(1);
    expect(g.cap).toBe(1.5);
    feed(g, 55, 180);
    expect(g.cap).toBe(1);
    feed(g, 55, 900);
    expect(g.cap).toBe(1);
  });
  it('ignores menus, background tabs and occasional hitches', () => {
    const g = new QualityGovernor();
    feed(g, 60, 900, false); // paused / in menus
    feed(g, 500, 900); // background-tab throttling
    for (let i = 0; i < 900; i++) g.sample(i % 5 === 0 ? 70 : 16.7, true); // 20% hitches
    expect(g.cap).toBe(2);
  });
});
