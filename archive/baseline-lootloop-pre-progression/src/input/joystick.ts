// Pure floating-joystick + dash-gesture recogniser (the alternative control scheme, chosen in Settings). No DOM: feed it touch samples with timestamps
// (seconds) so it can be tested with realistic sequences.
//
// Floating stick: the stick origin is wherever the thumb first lands; the drag vector is the
// movement direction; past stickRadius the origin trails the thumb; lifting stops movement.
//
// Double-tap dash (approved default): while steering, lift the thumb and put it down again within
// doubleTapWindow seconds and doubleTapMaxDistance pixels of where it lifted. The new touch carries
// on steering in the same direction (the old stick origin is restored), and one dash is queued.
// Plain taps never dash: the lifted touch must have been steering (past the dead zone, for at least
// doubleTapMinSteer seconds), so tap-tap with no direction does nothing.
//
// Second-finger dash (optional alternative): tap with another finger while steering.

import { CONFIG as C } from '../config';

export interface StickOptions {
  deadZone: number;
  radius: number;
  analog: boolean;
  sensitivity: number;
  gesture: 'doubleTap' | 'secondFinger' | 'both';
  tapWindow: number;
  tapMaxDistance: number;
  minSteer: number;
}

export const defaultStickOptions = (): StickOptions => ({
  deadZone: C.stickDeadZone,
  radius: C.stickRadius,
  analog: C.stickAnalog,
  sensitivity: C.controlSensitivity,
  gesture: C.dashGesture,
  tapWindow: C.joystickRetapWindow,
  tapMaxDistance: C.joystickRetapMaxDistance,
  minSteer: C.joystickRetapMinSteer,
});

interface Release {
  t: number;
  x: number;
  y: number;
  ox: number;
  oy: number;
}

export class JoystickGesture {
  activeId: number | null = null;
  ox = 0;
  oy = 0;
  px = 0;
  py = 0;
  private steerSince: number | null = null;
  private lastRelease: Release | null = null;
  private extraFingers = new Set<number>();
  private dashQueued = false;

  constructor(public opts: StickOptions = defaultStickOptions()) {}

  /** Drag vector length in "effective" pixels (after sensitivity). */
  private dragLen() {
    return Math.hypot(this.px - this.ox, this.py - this.oy) * this.opts.sensitivity;
  }

  private steering() {
    return this.activeId !== null && this.dragLen() >= this.opts.deadZone;
  }

  down(id: number, x: number, y: number, t: number) {
    if (this.activeId !== null) {
      // Another finger while steering.
      this.extraFingers.add(id);
      if (this.opts.gesture !== 'doubleTap' && this.steering()) this.dashQueued = true;
      return;
    }
    this.activeId = id;
    const r = this.lastRelease;
    this.lastRelease = null;
    if (
      this.opts.gesture !== 'secondFinger' &&
      r &&
      t - r.t <= this.opts.tapWindow &&
      Math.hypot(x - r.x, y - r.y) <= this.opts.tapMaxDistance
    ) {
      // Re-tap: keep steering the same way and dash.
      this.ox = x - (r.x - r.ox);
      this.oy = y - (r.y - r.oy);
      this.px = x;
      this.py = y;
      this.steerSince = t;
      this.dashQueued = true;
      return;
    }
    this.ox = this.px = x;
    this.oy = this.py = y;
    this.steerSince = null;
  }

  move(id: number, x: number, y: number, t: number) {
    if (id !== this.activeId) return;
    this.px = x;
    this.py = y;
    const dx = this.px - this.ox;
    const dy = this.py - this.oy;
    const len = Math.hypot(dx, dy);
    const maxRaw = this.opts.radius / this.opts.sensitivity;
    if (len > maxRaw) {
      this.ox = this.px - (dx / len) * maxRaw;
      this.oy = this.py - (dy / len) * maxRaw;
    }
    if (this.steering()) {
      if (this.steerSince === null) this.steerSince = t;
    } else {
      this.steerSince = null;
    }
  }

  up(id: number, t: number) {
    if (this.extraFingers.delete(id)) return;
    if (id !== this.activeId) return;
    const steered = this.steering() && this.steerSince !== null && t - this.steerSince >= this.opts.minSteer;
    this.lastRelease = steered ? { t, x: this.px, y: this.py, ox: this.ox, oy: this.oy } : null;
    this.activeId = null;
    this.steerSince = null;
  }

  /** The OS took the touch away (notification, gesture, call): stop, and never turn it into a dash. */
  cancel(id: number) {
    this.extraFingers.delete(id);
    if (id !== this.activeId) return;
    this.activeId = null;
    this.steerSince = null;
    this.lastRelease = null;
  }

  reset() {
    this.activeId = null;
    this.steerSince = null;
    this.lastRelease = null;
    this.extraFingers.clear();
    this.dashQueued = false;
  }

  get active() {
    return this.activeId !== null;
  }

  vector(): { x: number; y: number } {
    if (this.activeId === null) return { x: 0, y: 0 };
    const dx = this.px - this.ox;
    const dy = this.py - this.oy;
    const raw = Math.hypot(dx, dy);
    const len = raw * this.opts.sensitivity;
    if (len < this.opts.deadZone || raw === 0) return { x: 0, y: 0 };
    const mag = this.opts.analog ? Math.min(1, (len - this.opts.deadZone) / (this.opts.radius - this.opts.deadZone)) : 1;
    return { x: (dx / raw) * mag, y: (dy / raw) * mag };
  }

  /** Returns true once per queued dash. */
  takeDash(): boolean {
    const d = this.dashQueued;
    this.dashQueued = false;
    return d;
  }
}
