// Player preferences, stored on this device. Changing one never restarts the run.

import { CONFIG as C } from './config';
import { browserKV } from './storage/records';

export interface Settings {
  reducedMotion: boolean; // no screen shake or flashes, fewer particles, calmer idle animation
  controls: 'swipe' | 'joystick'; // swipe steering (default) or the floating joystick
  sensitivity: number; // swipe / joystick sensitivity multiplier
  leftHanded: boolean; // mirror the HUD so the pause button sits on the left
  dashGesture: 'doubleTap' | 'secondFinger' | 'both';
  muted: boolean;
  sfxVolume: number; // 0..1
  ambienceVolume: number; // 0..1
  ambienceChosen: boolean; // the player moved the ambience slider themselves
  haptics: boolean; // vibration where the device supports it
}

// Storage key kept from the game's earlier name (Greedlock) so existing players keep their data.
const KEY = 'greedlock.settings.v1';

function systemReducedMotion() {
  try {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export const settings: Settings = {
  reducedMotion: systemReducedMotion(),
  controls: C.controlScheme,
  sensitivity: C.controlSensitivity,
  leftHanded: false,
  dashGesture: C.dashGesture,
  muted: false,
  sfxVolume: 0.8,
  ambienceVolume: 0, // off for new players (feedback: the old noise layer sounded like 'shushing'); saved choices are kept
  ambienceChosen: false,
  haptics: true,
};

const OLD_AMBIENCE_DEFAULT = 0.5;
const unit = (v: unknown, d: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, Number(v))) : d);

/** Merge saved JSON into defaults, ignoring anything missing, corrupt or out of range. */
export function parseSettings(raw: string | null, base: Settings): Settings {
  const out = { ...base };
  if (!raw) return out;
  try {
    const s = JSON.parse(raw) as Partial<Settings>;
    if (typeof s.reducedMotion === 'boolean') out.reducedMotion = s.reducedMotion;
    if (s.controls === 'swipe' || s.controls === 'joystick') out.controls = s.controls;
    if (Number.isFinite(s.sensitivity)) out.sensitivity = Math.max(0.5, Math.min(2, Number(s.sensitivity)));
    if (typeof s.leftHanded === 'boolean') out.leftHanded = s.leftHanded;
    if (s.dashGesture === 'doubleTap' || s.dashGesture === 'secondFinger' || s.dashGesture === 'both') out.dashGesture = s.dashGesture;
    if (typeof s.muted === 'boolean') out.muted = s.muted;
    out.sfxVolume = unit(s.sfxVolume, out.sfxVolume);
    // Older saves stored every setting on any change, so a saved 0.5 (the old default) without the
    // "chosen" mark means the player never touched ambience: it follows the new default (off).
    // Any other saved value, or one marked as chosen, is the player's own choice and is kept.
    const amb = unit(s.ambienceVolume, out.ambienceVolume);
    out.ambienceChosen = s.ambienceChosen === true || (Number.isFinite(s.ambienceVolume) && amb !== OLD_AMBIENCE_DEFAULT);
    if (out.ambienceChosen) out.ambienceVolume = amb;
    if (typeof s.haptics === 'boolean') out.haptics = s.haptics;
  } catch {
    /* corrupt: keep defaults */
  }
  return out;
}

Object.assign(settings, parseSettings(browserKV.get(KEY), settings));

export function saveSettings() {
  browserKV.set(KEY, JSON.stringify(settings));
}
