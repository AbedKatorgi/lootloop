// DOM wiring for input: touch (native touch events, so the browser can't turn a swipe into a
// scroll or a back gesture), mouse (pointer events, drag to swipe, double-click to dash), and keyboard
// (WASD / arrows turn like a swipe, Space = dash).

import type { Dir, Input } from '../core/state';
import { SwipeGesture } from './gestures';
import { JoystickGesture } from './joystick';

export type Scheme = 'swipe' | 'joystick';

const KEY_DIRS: Record<string, Dir> = {
  arrowleft: { x: -1, y: 0 }, a: { x: -1, y: 0 },
  arrowright: { x: 1, y: 0 }, d: { x: 1, y: 0 },
  arrowup: { x: 0, y: -1 }, w: { x: 0, y: -1 },
  arrowdown: { x: 0, y: 1 }, s: { x: 0, y: 1 },
};

export class Controls {
  readonly swipe = new SwipeGesture();
  readonly joystick = new JoystickGesture();
  private _scheme: Scheme = 'swipe';
  private keyTurns: Dir[] = [];
  private keys = new Set<string>(); // held keys (joystick scheme only)
  private keyDash = false;
  private mouseDown = false;
  enabled = true; // false while paused / on menus: taps still call onPress
  override: Input | null = null; // automated play (debug)
  onPress: ((e: Event) => void) | null = null;

  constructor() {
    const nonPassive = { passive: false } as AddEventListenerOptions;
    const now = () => performance.now() / 1000;
    const onUi = (e: Event) => (e.target as HTMLElement | null)?.closest?.('button, input, select, label, [data-ui]');

    window.addEventListener(
      'touchstart',
      (e: TouchEvent) => {
        if (onUi(e)) return; // let buttons and sliders work normally
        e.preventDefault();
        this.onPress?.(e);
        if (!this.enabled) return;
        for (const t of Array.from(e.changedTouches)) this.stick.down(t.identifier, t.clientX, t.clientY, now());
      },
      nonPassive,
    );
    window.addEventListener(
      'touchmove',
      (e: TouchEvent) => {
        if (onUi(e)) return;
        e.preventDefault();
        for (const t of Array.from(e.changedTouches)) this.stick.move(t.identifier, t.clientX, t.clientY, now());
      },
      nonPassive,
    );
    window.addEventListener('touchend', (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) this.stick.up(t.identifier, now());
    });
    window.addEventListener('touchcancel', (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) this.stick.cancel(t.identifier);
    });
    window.addEventListener('gesturestart', (e) => e.preventDefault(), nonPassive); // iOS pinch-zoom

    // Mouse: drag to swipe, double-click to dash (same recogniser as touch).
    window.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.pointerType === 'touch' || onUi(e)) return;
      this.onPress?.(e);
      if (!this.enabled) return;
      this.mouseDown = true;
      this.stick.down(-1, e.clientX, e.clientY, now());
      e.preventDefault();
    });
    window.addEventListener('pointermove', (e: PointerEvent) => {
      if (e.pointerType === 'touch' || !this.mouseDown) return;
      this.stick.move(-1, e.clientX, e.clientY, now());
    });
    const mouseUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || !this.mouseDown) return;
      this.mouseDown = false;
      if (e.type === 'pointercancel') this.stick.cancel(-1);
      else this.stick.up(-1, now());
    };
    window.addEventListener('pointerup', mouseUp);
    window.addEventListener('pointercancel', mouseUp);

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (e.key.startsWith('Arrow') || k === ' ' || 'wasd'.includes(k)) {
        if (!onUi(e)) e.preventDefault();
      }
      if (e.repeat) return;
      // Start/retry only on keys that mean "go" — not Tab, Escape or keys typed into menus.
      const go = k === 'enter' || k === ' ' || e.key.startsWith('Arrow') || 'wasd'.includes(k);
      if (go && k.length > 0 && !onUi(e)) this.onPress?.(e);
      if (!this.enabled) return;
      if (k === ' ') this.keyDash = true;
      const d = KEY_DIRS[k];
      if (d) this.keyTurns.push(d);
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.releaseAll());
  }

  /** Drop every held input (used on pause, blur, restart). */
  releaseAll() {
    this.swipe.reset();
    this.joystick.reset();
    this.keyTurns = [];
    this.keys.clear();
    this.keyDash = false;
    this.mouseDown = false;
  }

  /** Read the input for one simulation tick. Dash requests are consumed. */
  read(): Input {
    if (this.override) {
      const o = this.override;
      if (o.dash) this.override = { ...o, dash: false };
      return o;
    }
    const dash = this.stick.takeDash() || this.keyDash;
    this.keyDash = false;
    if (this._scheme === 'joystick') {
      // Old scheme: the thief moves only while a thumb (or key) is held; letting go stops.
      this.keyTurns = [];
      if (this.joystick.active) return { ...this.joystick.vector(), dash, direct: true };
      const k = this.keys;
      let x = 0;
      let y = 0;
      if (k.has('arrowleft') || k.has('a')) x -= 1;
      if (k.has('arrowright') || k.has('d')) x += 1;
      if (k.has('arrowup') || k.has('w')) y -= 1;
      if (k.has('arrowdown') || k.has('s')) y += 1;
      const len = Math.hypot(x, y);
      return len > 0 ? { x: x / len, y: y / len, dash, direct: true } : { x: 0, y: 0, dash, direct: true };
    }
    const turn = this.swipe.takeTurn() ?? this.keyTurns.shift();
    return turn ? { x: 0, y: 0, dash, turn } : { x: 0, y: 0, dash };
  }

  get scheme() {
    return this._scheme;
  }
  set scheme(v: Scheme) {
    if (v === this._scheme) return;
    this._scheme = v;
    this.releaseAll();
  }

  /** The recogniser for the current scheme (touch and mouse go to it). */
  get stick(): SwipeGesture | JoystickGesture {
    return this._scheme === 'swipe' ? this.swipe : this.joystick;
  }

  /** What to draw under the finger: swipe trail or joystick ring. */
  marker() {
    if (this._scheme === 'swipe') {
      const g = this.swipe;
      return { kind: 'swipe' as const, active: g.active, ox: g.sx, oy: g.sy, px: g.px, py: g.py };
    }
    const g = this.joystick;
    return { kind: 'joystick' as const, active: g.active, ox: g.ox, oy: g.oy, px: g.px, py: g.py };
  }
}
