// Optional vibration feedback. Only where the browser supports navigator.vibrate (most Android browsers;
// not iOS Safari). Everything works the same without it.

export const hapticsSupported = (): boolean => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

let enabled = true;
// Vibration only makes sense once the player has touched the screen. Browsers also refuse (and log an
// error) before a tap, so keyboard and mouse players never trigger it.
let touched = false;
export function setHaptics(on: boolean) {
  enabled = on;
}
export function noteTouch() {
  touched = true;
}

export function buzz(pattern: number | number[]) {
  if (!enabled || !touched || !hapticsSupported()) return;
  // Browsers refuse (and log an error) until a real user gesture has happened on the page.
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  if (ua && !ua.hasBeenActive) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* some browsers throw without a recent user gesture */
  }
}

export const HAPTIC = {
  pickup: 10,
  legendary: [20, 30, 20],
  gateSlam: 22,
  bribe: 12,
  guardBreak: 45,
  dash: 8,
  escape: [15, 40, 15, 40, 30],
  caught: [70, 50, 140],
  portalOpening: [12, 60, 12], // optional (Vibration setting): the portal is about to open
  portalOpen: 25,
} as const;
