// DOM wiring for input: touch (native touch events, so the browser can't turn a drag into a
// scroll/swipe), mouse (pointer events), and keyboard (WASD / arrows, Space = dash).

import type { Input } from '../core/state';
import { StickGesture } from './gestures';

export class Controls {
  readonly stick = new StickGesture();
  private keys = new Set<string>();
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

    // Mouse: same floating stick, double-click-and-hold dashes like a double-tap.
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
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.releaseAll());
  }

  /** Drop every held input (used on pause, blur, restart). */
  releaseAll() {
    this.stick.reset();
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
    if (this.stick.active) return { ...this.stick.vector(), dash };
    const k = this.keys;
    let x = 0;
    let y = 0;
    if (k.has('arrowleft') || k.has('a')) x -= 1;
    if (k.has('arrowright') || k.has('d')) x += 1;
    if (k.has('arrowup') || k.has('w')) y -= 1;
    if (k.has('arrowdown') || k.has('s')) y += 1;
    const len = Math.hypot(x, y);
    return len > 0 ? { x: x / len, y: y / len, dash } : { x: 0, y: 0, dash };
  }
}
