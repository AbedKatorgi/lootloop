// Pure swipe + double-tap recogniser. No DOM: feed it touch samples with timestamps (seconds) so it can be
// tested with realistic sequences.
//
// Swipe: once a finger has travelled swipeMinDistance from where it landed (or from where the last swipe
// was recognised), a turn in the dominant direction is emitted. Keep the finger down and swipe another
// way to turn again; lifting changes nothing (the thief keeps running).
//
// Double-tap dash (approved default): two short, still taps (each under tapMaxTime and tapSlop), the second
// landing within doubleTapWindow and doubleTapMaxDistance of the first. The dash fires when the second tap
// lifts (so a tap followed by a quick swipe never dashes) and goes in the thief's current running direction.
// A touch that swiped is never a tap, so swiping fast twice never dashes.
//
// Second-finger dash (optional alternative): touch with another finger while one is down.

import { CONFIG as C } from '../config';
import type { Dir } from '../core/state';

export type DashGesture = 'doubleTap' | 'secondFinger' | 'both';

export interface SwipeOptions {
  minDistance: number;
  flickDistance: number;
  flickSpeed: number;
  axisRatio: number;
  ambiguousMax: number;
  sensitivity: number;
  tapMaxTime: number;
  tapSlop: number;
  doubleTapWindow: number;
  doubleTapMaxDistance: number;
  gesture: DashGesture;
}

export const defaultSwipeOptions = (): SwipeOptions => ({
  minDistance: C.swipeMinDistance,
  flickDistance: C.swipeFlickDistance,
  flickSpeed: C.swipeFlickSpeed,
  axisRatio: C.swipeAxisRatio,
  ambiguousMax: C.swipeAmbiguousMax,
  sensitivity: C.controlSensitivity,
  tapMaxTime: C.tapMaxTime,
  tapSlop: C.tapSlop,
  doubleTapWindow: C.doubleTapWindow,
  doubleTapMaxDistance: C.doubleTapMaxDistance,
  gesture: C.dashGesture,
});

/** Counts for the phone playtest log (what the recogniser decided, not what the game did with it). */
export interface GestureStats {
  touches: number;
  swipes: number; // turns emitted
  taps: number;
  doubleTaps: number;
  nearMissDoubleTaps: number; // a second tap that came a little too late or too far away
  unclear: number; // touches that were neither a tap nor a swipe (short drags, slow presses)
  secondFingerDashes: number;
}

export const emptyGestureStats = (): GestureStats => ({ touches: 0, swipes: 0, taps: 0, doubleTaps: 0, nearMissDoubleTaps: 0, unclear: 0, secondFingerDashes: 0 });

export class SwipeGesture {
  activeId: number | null = null;
  /** Where the current finger landed and where it is now (for the touch marker). */
  sx = 0;
  sy = 0;
  px = 0;
  py = 0;
  private ax = 0; // anchor: start of the swipe being measured
  private ay = 0;
  private at = 0; // time at the anchor
  private st = 0; // time the finger landed
  private maxMove = 0;
  private swiped = false;
  private lastDir: Dir | null = null;
  private dashTouch = false; // this touch landed close enough, soon enough, to be the second tap of a double-tap
  private lastTap: { t: number; x: number; y: number } | null = null;
  private nearMiss = false; // this touch came a little too late / far to complete a double-tap
  private extraFingers = new Set<number>();
  private turns: Dir[] = [];
  private dashQueued = false;
  stats: GestureStats = emptyGestureStats();

  constructor(public opts: SwipeOptions = defaultSwipeOptions()) {}

  down(id: number, x: number, y: number, t: number) {
    if (this.activeId !== null) {
      this.extraFingers.add(id);
      if (this.opts.gesture !== 'doubleTap') {
        this.dashQueued = true;
        this.stats.secondFingerDashes++;
      }
      return;
    }
    this.stats.touches++;
    this.activeId = id;
    this.sx = this.px = this.ax = x;
    this.sy = this.py = this.ay = y;
    this.st = this.at = t;
    this.maxMove = 0;
    this.swiped = false;
    this.lastDir = null;
    this.dashTouch = false;
    this.nearMiss = false;
    const tap = this.lastTap;
    if (tap && this.opts.gesture !== 'secondFinger') {
      const dt = t - tap.t;
      const dist = Math.hypot(x - tap.x, y - tap.y);
      if (dt <= this.opts.doubleTapWindow && dist <= this.opts.doubleTapMaxDistance) {
        this.dashTouch = true;
        this.lastTap = null;
        return;
      }
      if (dt <= this.opts.doubleTapWindow * 1.8 && dist <= this.opts.doubleTapMaxDistance * 1.8) this.nearMiss = true;
    }
    this.lastTap = null;
  }

  /** A swipe from the anchor to (x, y) at time t? Long enough, or a short movement made fast (a flick). */
  private isSwipe(x: number, y: number, t: number, lifting = false) {
    const dx = Math.abs(x - this.ax);
    const dy = Math.abs(y - this.ay);
    const d = Math.hypot(dx, dy) * this.opts.sensitivity;
    // Nearly diagonal: keep watching while the finger is down, so the direction isn't a coin toss.
    const ambiguous = Math.max(dx, dy) < this.opts.axisRatio * Math.min(dx, dy);
    if (ambiguous && !lifting && d < this.opts.ambiguousMax) return false;
    if (d >= this.opts.minDistance) return true;
    const secs = Math.max(t - this.at, 1 / 120);
    return d >= this.opts.flickDistance && d / secs >= this.opts.flickSpeed;
  }

  private emit(x: number, y: number, t: number) {
    const dx = x - this.ax;
    const dy = y - this.ay;
    const dir: Dir = Math.abs(dx) >= Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
    this.ax = x;
    this.ay = y;
    this.at = t;
    this.swiped = true;
    if (this.lastDir && this.lastDir.x === dir.x && this.lastDir.y === dir.y) return; // still the same swipe
    this.lastDir = dir;
    this.turns.push(dir);
    this.stats.swipes++;
  }

  move(id: number, x: number, y: number, t: number) {
    if (id !== this.activeId) return;
    this.px = x;
    this.py = y;
    this.maxMove = Math.max(this.maxMove, Math.hypot(x - this.sx, y - this.sy));
    if (this.isSwipe(x, y, t)) this.emit(x, y, t);
  }

  up(id: number, t: number) {
    if (this.extraFingers.delete(id)) return;
    if (id !== this.activeId) return;
    this.activeId = null;
    // A quick flick that lifted before reaching the full swipe distance still turns.
    if (!this.swiped && !this.dashTouch && this.isSwipe(this.px, this.py, t, true)) this.emit(this.px, this.py, t);
    if (this.swiped) return;
    const isTap = t - this.st <= this.opts.tapMaxTime && this.maxMove <= this.opts.tapSlop;
    if (!isTap) {
      this.stats.unclear++;
      return;
    }
    this.stats.taps++;
    if (this.dashTouch) {
      this.dashQueued = true; // second tap confirmed
      this.stats.doubleTaps++;
      return; // and it can't start another double-tap
    }
    if (this.nearMiss) this.stats.nearMissDoubleTaps++;
    this.lastTap = { t, x: this.sx, y: this.sy };
  }

  /** The OS took the touch away (notification, gesture, call): never turn it into a tap or a dash. */
  cancel(id: number) {
    this.extraFingers.delete(id);
    if (id !== this.activeId) return;
    this.activeId = null;
    this.lastTap = null;
  }

  /** Forget everything, including fingers still down: they must lift and touch again to count. */
  reset() {
    this.activeId = null;
    this.lastTap = null;
    this.extraFingers.clear();
    this.turns = [];
    this.dashQueued = false;
  }

  get active() {
    return this.activeId !== null;
  }

  /** Next swipe direction, one per call (oldest first). */
  takeTurn(): Dir | undefined {
    return this.turns.shift();
  }

  /** Returns true once per queued dash. */
  takeDash(): boolean {
    const d = this.dashQueued;
    this.dashQueued = false;
    return d;
  }
}
