// App shell: screens, loop, HUD, hints, pause, records. Game rules live in core/.

import { CONFIG as C } from './config';
import { createRun, finalScore, step, stopSteering, type GameEvent, type GameState } from './core/game';
import { centreOf } from './core/state';
import { Controls } from './input/controls';
import { addFloat, clearEffects, computeView, fxForEvent, flipProgress, render, renderFlip, renderTitle, type Flip, type View } from './rendering/renderer';
import { QualityGovernor } from './perf';
import { RetryGuard } from './retry';
import { noteEvent, phoneTestEnabled, report } from './phonetest';
import { saveSettings, settings } from './settings';
import { audio } from './audio/audio';
import { SoundDirector, soundForEvent } from './audio/director';
import { hapticsSupported, noteTouch, setHaptics } from './audio/haptics';
import { browserKV, loadRecords, updateRecords } from './storage/records';

// ── DOM ──────────────────────────────────────────────────────────────────────
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('game');
const ctx = canvas.getContext('2d')!;
const hud = $('hud');
const el = {
  banked: $('hud-banked'),
  carried: $('hud-carried'),
  next: $('hud-next'),
  dash: $('hud-dash'),
  dashFill: $('hud-dash').querySelector('.fill') as HTMLElement,
  dashTxt: $('hud-dash').querySelector('.txt') as HTMLElement,
  hint: $('hint'),
  toast: $('toast'),
  title: $('title'),
  pause: $('pause'),
  over: $('over'),
};

const hintsSeen = new Set<string>(JSON.parse(browserKV.get('greedlock.hints') ?? '[]') as string[]);
function refreshTitle() {
  const r = loadRecords(browserKV);
  $('title-best').textContent =
    r.bestScore > 0 ? `Best ${r.bestScore} · Highest room ${r.highestRoom}${r.mostLegendaries ? ` · ${r.mostLegendaries}★ in a run` : ''}` : '';
}
refreshTitle();

// ── State ────────────────────────────────────────────────────────────────────
type Mode = 'title' | 'playing' | 'paused' | 'over';
let mode: Mode = 'title';
// ?seed=N replays a run exactly (same rooms, themes and spawns for the same inputs).
const seedParam = new URLSearchParams(location.search).get('seed');
const newSeed = () => (seedParam !== null && /^\d+$/.test(seedParam) ? Number(seedParam) >>> 0 : (Math.random() * 2 ** 32) >>> 0);
let state: GameState = createRun(newSeed());
let caughtAt = 0;
let pendingOver: (() => void) | null = null;
const CAUGHT_FREEZE_MS = 550;
// Escape transition (visual only; the simulation is frozen while it plays and input is ignored).
// Loot was already banked by the simulation on the escape tick, exactly once.
let bankSubShown = false;
let shatter: (Flip & { loot: number; bankedFrom: number; label: string; narrow: boolean }) | null = null;
const snapCanvas = document.createElement('canvas');
const nextCanvas = document.createElement('canvas');
let view: View;
const controls = new Controls();
controls.enabled = false;

// Resolution cap. Starts at 2× and steps down automatically if the device can't hold a smooth frame rate.
let dprCap = 2;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const wasHidden = hud.hidden;
  hud.hidden = false;
  const top = hud.getBoundingClientRect().bottom + 6;
  hud.hidden = wasHidden;
  view = computeView(w, h, dpr, C.cols, C.rows, top, 12);
}
window.addEventListener('resize', () => {
  resize();
  checkOrientation();
});
resize();

// Phones held sideways make the board tiny: ask to turn upright and pause meanwhile.
function checkOrientation() {
  const sideways = window.innerWidth > window.innerHeight && window.innerHeight < 520;
  $('rotate').hidden = !sideways;
  if (sideways) pause();
}

const whereText = (room: number, museum: string) => `Room ${room} · ${museum}`;
const helpLines = () =>
  settings.controls === 'swipe'
    ? { move: 'Swipe to run · double-tap to dash', gate: 'Run into a gate and stay to pay it · swipe away to cancel' }
    : { move: 'Drag anywhere to move · lift and re-tap to dash', gate: 'Push into a gate and stay to pay it · let go to cancel' };
function refreshHelp() {
  const h = helpLines();
  $('title-help').textContent = h.move;
  $('pause-help').innerHTML = `${h.move}<br />${h.gate}`;
}

function setMode(m: Mode) {
  mode = m;
  el.title.hidden = m !== 'title';
  el.pause.hidden = m !== 'paused';
  if (m === 'paused') $('pause-where').textContent = whereText(state.room, state.layout.name);
  if (m === 'paused') $('run-seed').textContent = `Run seed ${state.seed}${(state.layout as { generated?: boolean }).generated === false ? ' · classic layout' : ''}`;
  el.over.hidden = m !== 'over';
  hud.hidden = m === 'title';
  audio.setAmbienceActive(m === 'playing');
  controls.enabled = m === 'playing' && !shatter; // never during the room flip
  if (m !== 'playing') {
    // Pausing (or losing focus) stops the thief: after resuming, nothing moves until a fresh swipe.
    controls.releaseAll();
    stopSteering(state);
  }
  // keyboard / screen-reader users land on the main action of each screen
  if (m === 'paused') $('resume-btn').focus({ preventScroll: true });
  else if (m === 'over') $('over-retry').focus({ preventScroll: true });
  else (document.activeElement as HTMLElement | null)?.blur?.();
}

function startRun() {
  retry.hide();
  state = createRun(newSeed());
  clearEffects();
  shatter = null;
  pendingOver = null;
  el.toast.hidden = true;
  setMode('playing');
  acc = 0;
  director.reset();
  showHint('move', `${helpLines().move}. Grab the gold ◆`);
  toast(state.layout.name, 'room', `Room ${state.room}`);
}

function pause() {
  if (mode === 'playing') setMode('paused');
}
function resume() {
  if (mode === 'paused') {
    setMode('playing');
    last = performance.now();
  }
}

// Gameplay-area taps start a run from the title screen only. On the results screen nothing but the
// "Try again" button restarts (see retry.ts).
controls.onPress = () => {
  if (mode === 'title') startRun();
};
const retry = new RetryGuard();
for (const type of ['touchstart', 'pointerdown'] as const) window.addEventListener(type, () => retry.inputStarted(performance.now()), { capture: true, passive: true });
window.addEventListener('keydown', (e) => !e.repeat && retry.inputStarted(performance.now()), { capture: true });
$('pause-btn').addEventListener('click', pause);
$('resume-btn').addEventListener('click', resume);
$('restart-btn').addEventListener('click', startRun);
$('phonetest-copy').addEventListener('click', () => {
  void navigator.clipboard?.writeText($('phonetest-log').textContent ?? '').then(() => ($('phonetest-copy').textContent = 'Copied'));
});
$('over-retry').addEventListener('click', () => {
  if (mode === 'over' && retry.allows()) startRun();
});
// Audio may only start after a user gesture (browser autoplay rules). Phones only count the END of a touch
// (touchend / pointerup / click); a mouse press or key counts on the way down. Listen to all of them.
for (const type of ['touchend', 'pointerup', 'click', 'pointerdown', 'keydown'] as const) window.addEventListener(type, () => audio.unlock(), { capture: true, passive: true });
window.addEventListener('pointerdown', (e) => e.pointerType === 'touch' && noteTouch(), { capture: true, passive: true });
window.addEventListener('touchstart', () => noteTouch(), { capture: true, passive: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pause();
    audio.suspend();
  } else audio.resume();
  last = performance.now();
});
window.addEventListener('blur', pause);
window.addEventListener('keydown', (e) => {
  if (!$('settings').hidden) {
    if (e.key === 'Escape') closeSettings();
    return;
  }
  if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
    if (mode === 'playing') pause();
    else if (mode === 'paused') resume();
  }
});

// ── Settings (never restarts the run) ───────────────────────────────────────
let settingsReturn: Mode = 'title';
function applySettings() {
  controls.scheme = settings.controls;
  controls.swipe.opts.sensitivity = controls.joystick.opts.sensitivity = settings.sensitivity;
  controls.swipe.opts.gesture = controls.joystick.opts.gesture = settings.dashGesture;
  $<HTMLSelectElement>('set-controls').value = settings.controls;
  document.body.classList.toggle('left-handed', settings.leftHanded);
  document.body.classList.toggle('calm', settings.reducedMotion);
  const rm = $<HTMLInputElement>('set-motion');
  const sens = $<HTMLInputElement>('set-sens');
  const lh = $<HTMLInputElement>('set-left');
  const dg = $<HTMLSelectElement>('set-dash');
  rm.checked = settings.reducedMotion;
  sens.value = String(settings.sensitivity);
  $('set-sens-val').textContent = `${settings.sensitivity.toFixed(1)}×`;
  lh.checked = settings.leftHanded;
  dg.value = settings.dashGesture;
  audio.prefs = { muted: settings.muted, sfxVolume: settings.sfxVolume, ambienceVolume: settings.ambienceVolume };
  audio.applyPrefs();
  setHaptics(settings.haptics);
  $<HTMLInputElement>('set-mute').checked = settings.muted;
  $<HTMLInputElement>('set-sfx').value = String(settings.sfxVolume);
  $<HTMLInputElement>('set-amb').value = String(settings.ambienceVolume);
  $('set-sfx-val').textContent = `${Math.round(settings.sfxVolume * 100)}%`;
  $('set-amb-val').textContent = `${Math.round(settings.ambienceVolume * 100)}%`;
  $<HTMLInputElement>('set-haptics').checked = settings.haptics;
  $('haptics-row').hidden = !hapticsSupported();
  $('pause-mute').textContent = settings.muted ? 'Sound: off' : 'Sound: on';
  $('pause-mute').setAttribute('aria-pressed', String(!settings.muted));
}
function onSetting(id: string, ev: 'input' | 'change', apply: (el: HTMLInputElement) => void) {
  $(id).addEventListener(ev, (e) => {
    apply(e.target as HTMLInputElement);
    saveSettings();
    applySettings();
  });
}
onSetting('set-mute', 'change', (x) => (settings.muted = x.checked));
onSetting('set-sfx', 'input', (x) => (settings.sfxVolume = Number(x.value)));
onSetting('set-amb', 'input', (x) => {
  settings.ambienceVolume = Number(x.value);
  settings.ambienceChosen = true;
});
onSetting('set-haptics', 'change', (x) => (settings.haptics = x.checked));
$('set-sfx').addEventListener('change', () => audio.pickup(3)); // preview the effects level
$('pause-mute').addEventListener('click', () => {
  settings.muted = !settings.muted;
  saveSettings();
  applySettings();
});
function openSettings() {
  settingsReturn = mode === 'paused' ? 'paused' : 'title';
  el.title.hidden = true;
  el.pause.hidden = true;
  $('settings').hidden = false;
  $('set-motion').focus({ preventScroll: true });
  updateScrollCue();
}
// Make it obvious when the settings panel has more rows below (short phones).
const settingsPanel = document.querySelector('#settings .panel') as HTMLElement;
function updateScrollCue() {
  const more = settingsPanel.scrollTop + settingsPanel.clientHeight < settingsPanel.scrollHeight - 2;
  settingsPanel.classList.toggle('more', more);
  $('scroll-cue').hidden = !more;
}
settingsPanel.addEventListener('scroll', updateScrollCue, { passive: true });
window.addEventListener('resize', () => !$('settings').hidden && updateScrollCue());
function closeSettings() {
  $('settings').hidden = true;
  setMode(settingsReturn);
}
$('set-motion').addEventListener('change', (e) => {
  settings.reducedMotion = (e.target as HTMLInputElement).checked;
  saveSettings();
  applySettings();
});
$('set-sens').addEventListener('input', (e) => {
  settings.sensitivity = Number((e.target as HTMLInputElement).value);
  saveSettings();
  applySettings();
});
$('set-left').addEventListener('change', (e) => {
  settings.leftHanded = (e.target as HTMLInputElement).checked;
  saveSettings();
  applySettings();
});
$('set-controls').addEventListener('change', (e) => {
  settings.controls = (e.target as HTMLSelectElement).value as typeof settings.controls;
  saveSettings();
  applySettings();
  stopSteering(state);
  refreshHelp();
});
$('set-dash').addEventListener('change', (e) => {
  settings.dashGesture = (e.target as HTMLSelectElement).value as typeof settings.dashGesture;
  saveSettings();
  applySettings();
});
// Sound check: plays a chime from inside the tap (unlocking audio if needed) and says what the phone reports.
function soundStatus() {
  const st = audio.state;
  const why =
    st === 'running' ? (settings.muted ? 'Working, but “Mute all sound” is on' : settings.sfxVolume === 0 ? 'Working, but Sound effects volume is 0' : 'Working. No chime? Check the phone volume / silent switch')
    : st === 'none' ? 'This browser has no Web Audio'
    : st === 'interrupted' ? 'Paused by the phone (call or another app). Tap Test again'
    : 'Blocked by the browser (state: ' + st + '). Tap Test again';
  $('sound-status').textContent = why;
}
$('sound-test').addEventListener('click', () => {
  audio.unlock();
  audio.testChime();
  setTimeout(soundStatus, 250);
});
$('title-settings').addEventListener('click', openSettings);
$('pause-settings').addEventListener('click', openSettings);
$('settings-back').addEventListener('click', closeSettings);
applySettings();
refreshHelp();

// ── Hints (first run only) ───────────────────────────────────────────────────
let hintKey = '';
let hintUntil = 0;
function showHint(key: string, text: string) {
  if (hintsSeen.has(key)) return;
  hintsSeen.add(key);
  browserKV.set('greedlock.hints', JSON.stringify([...hintsSeen]));
  hintKey = key;
  el.hint.textContent = text;
  el.hint.hidden = false;
  hintUntil = performance.now() + C.hintDuration * 1000;
}
function clearHint(key: string) {
  if (hintKey === key) {
    el.hint.hidden = true;
    hintKey = '';
  }
}

let toastUntil = 0;
function toast(text: string, kind = '', sub = '') {
  el.toast.textContent = text;
  if (sub) {
    const small = document.createElement('small');
    small.textContent = sub;
    el.toast.append(small);
  }
  el.toast.className = `toast ${kind}`;
  el.toast.hidden = false;
  toastUntil = performance.now() + 1200;
}

// ── Events → UI ──────────────────────────────────────────────────────────────
function handle(e: GameEvent) {
  noteEvent(e, state);
  fxForEvent(e, state);
  soundForEvent(e, state);
  switch (e.type) {
    case 'pickup': {
      clearHint('move');
      const c = centreOf(state, e.tile);
      addFloat(c.x, c.y - 0.3, `+${e.value}`, e.legendary ? '#fff6d6' : undefined, e.legendary);
      if (e.legendary) toast(`LEGENDARY  +${e.value}`, 'legend', `Its gate will cost ${e.value}`);
      break;
    }
    case 'legendarySpawn':
      showHint('legendary', 'A legendary treasure! Worth 3× — but its gate costs just as much.');
      break;
    case 'gateClose':
      showHint('gate', `Each steal leaves a gate. ${helpLines().gate}. It costs its number.`);
      break;
    case 'bribe': {
      clearHint('gate');
      const c = centreOf(state, e.tile);
      addFloat(c.x, c.y, `−${e.value}`, '#ff8a95');
      break;
    }
    case 'skylightWarn':
      // Brief and only at the moment it matters: the portal itself shows open / closing on the board.
      if (!hintsSeen.has('skylight')) showHint('skylight', 'Portal! Reach it while it’s open to bank everything you carry. Shutters mean it’s closing.');
      else toast('Portal opening', 'portal');
      break;
    case 'escape':
      clearHint('skylight');
      startShatter(e);
      break;
    case 'failsafe': {
      const c = centreOf(state, e.tile);
      addFloat(c.x, c.y, 'unlocked', '#cdf6ff');
      break;
    }
    case 'caught': {
      // brief freeze-frame on the impact, then straight to the result
      const args = [e.carried, e.room, e.skylightSteps] as const;
      caughtAt = performance.now();
      pendingOver = () => endRun(...args);
      // Drop every pending swipe, turn, tap, dash and payment at once; ignore input during the freeze.
      controls.releaseAll();
      controls.enabled = false;
      break;
    }
  }
}

function startShatter(e: Extract<GameEvent, { type: 'escape' }>) {
  // The canvas still shows the last frame of the escaped room: it becomes the front of the panel.
  snapCanvas.width = canvas.width;
  snapCanvas.height = canvas.height;
  snapCanvas.getContext('2d')!.drawImage(canvas, 0, 0);
  clearEffects(); // old-room rings and particles must not appear on the new room's face
  const calm = settings.reducedMotion;
  shatter = {
    snap: snapCanvas,
    next: nextCanvas,
    nextReady: false,
    sky: e.skylight,
    cols: state.grid.cols,
    rows: state.grid.rows,
    elapsed: 0,
    hold: C.escapeBankHold,
    turn: calm ? C.escapeCalmFadeTime : C.escapeFlipTime,
    calm,
    loot: e.loot,
    bankedFrom: state.banked - e.loot,
    narrow: e.narrow,
    label: `Room ${state.room} · ${state.layout.name}`,
  };
  audio.roomFlip(C.escapeBankHold);
  // The reward line shows the FINAL amount at once and stays put for the whole transition (no count-up that
  // could vanish before reaching the real number). Halfway through, the new room's name joins it.
  toast(`+${e.loot} banked`, e.narrow ? 'narrow bank' : 'bank', e.narrow ? 'Narrow escape!' : '');
  toastUntil = Infinity;
  bankSubShown = false;
  // No input during the transition, and a finger or key held from the old room doesn't carry over:
  // the player needs a fresh touch in the new room.
  controls.releaseAll();
  controls.enabled = false;
}

function finishShatter(now: number) {
  shatter = null;
  acc = 0;
  controls.releaseAll();
  controls.enabled = mode === 'playing';
  toast(state.layout.name, 'room', `Room ${state.room}`);
  toastUntil = now + 1400;
}

function endRun(carried: number, room: number, steps: number | null) {
  const score = finalScore(state);
  const { records, newBest } = updateRecords(browserKV, {
    score,
    room,
    bestEscape: state.stats.bestEscape,
    stolen: state.stats.treasuresStolen,
    legendaries: state.stats.legendaries,
  });
  let verdict = carried > 0 ? `Caught carrying ${carried}.` : 'Caught empty-handed.';
  if (steps !== null) verdict += ` The portal was ${steps} step${steps === 1 ? '' : 's'} away.`;
  $('over-verdict').textContent = verdict;
  $('over-where').textContent = whereText(room, state.layout.name);
  $('over-score').textContent = String(score);
  $('over-best').textContent = String(records.bestScore);
  $('over-lost').textContent = String(carried);
  $('over-room').textContent = String(room);
  $('over-stolen').textContent = String(state.stats.treasuresStolen);
  $('over-legend').textContent = String(state.stats.legendaries);
  $('over-escape').textContent = String(state.stats.bestEscape);
  const lines: string[] = [];
  if (newBest.score) {
    lines.push('New best score!');
    audio.newBest();
  }
  if (newBest.room) lines.push(`New highest room: ${room}`);
  if (newBest.escape) lines.push(`Biggest single escape: ${state.stats.bestEscape}`);
  if (newBest.legendaries) lines.push(`Most legendaries in a run: ${state.stats.legendaries}`);
  const rec = $('over-records');
  rec.textContent = lines.join(' · ');
  rec.hidden = lines.length === 0;
  el.hint.hidden = true;
  if (phoneTestEnabled) {
    $('phonetest').hidden = false;
    $('phonetest-log').textContent = report(controls.swipe.stats, settings.controls, navigator.userAgent, `${innerWidth}×${innerHeight} @${devicePixelRatio}x`);
  }
  refreshTitle();
  setMode('over');
  retry.show(performance.now());
}

// ── HUD ──────────────────────────────────────────────────────────────────────
// Only touch the DOM when a value actually changes (cheaper on phones than rewriting every frame).
const shown = new Map<HTMLElement, string>();
function setText(node: HTMLElement, text: string) {
  if (shown.get(node) === text) return;
  shown.set(node, text);
  node.textContent = text;
}
const classes = new Map<HTMLElement, string>();
function setClass(node: HTMLElement, cls: string) {
  if (classes.get(node) === cls) return;
  classes.set(node, cls);
  node.className = cls;
}
function updateHud() {
  setText(el.banked, String(state.banked)); // already final: banking happened once, on the escape tick
  const carriedText = String(state.carried);
  if (el.carried.textContent !== carriedText) {
    el.carried.textContent = carriedText;
    if (!settings.reducedMotion) {
      el.carried.classList.remove('bump');
      void el.carried.offsetWidth; // restart the CSS animation
      el.carried.classList.add('bump');
    }
  }
  el.carried.parentElement!.classList.toggle('loaded', state.carried > 0);
  setText(el.next, `+${state.nextValue}`);
  // Museum name, room number, pickup progress and skylight timing are deliberately NOT shown here:
  // the room name appears in the room flip, pause and results; the skylight is read on the board itself.
  const cd = state.thief.dashCd;
  const fill = `${Math.round((1 - cd / C.dashCooldown) * 100)}%`;
  if (el.dashFill.style.width !== fill) el.dashFill.style.width = fill;
  setText(el.dashTxt, cd > 0 ? 'DASH' : 'DASH ✓');
  setClass(el.dash, cd > 0 ? 'chip dash cooling' : 'chip dash ready');
}

// ── Loop ─────────────────────────────────────────────────────────────────────
let last = performance.now();
let acc = 0;
const renderTimes: number[] = []; // debug: recent render cost in ms
const director = new SoundDirector();
const quality = new QualityGovernor();
function frame(now: number) {
  if (quality.sample(now - last, mode === 'playing' && !document.hidden)) {
    dprCap = quality.cap;
    resize();
  }
  const dt = Math.min(C.maxFrameTime, (now - last) / 1000);
  last = now;
  if (mode === 'playing' && shatter) {
    shatter.elapsed += dt;
    const p = flipProgress(shatter);
    if (p >= 0.5 && !bankSubShown) {
      bankSubShown = true;
      toast(`+${shatter.loot} banked`, shatter.narrow ? 'narrow bank' : 'bank', shatter.label);
      toastUntil = Infinity;
    }
    if (shatter.elapsed >= shatter.hold + shatter.turn) finishShatter(now);
  } else if (mode === 'playing') {
    acc += dt;
    while (acc >= C.fixedStep && mode === 'playing' && !shatter) {
      step(state, controls.read(), C.fixedStep);
      acc -= C.fixedStep;
      for (const e of state.events) handle(e);
      state.events.length = 0;
    }
  }
  director.update(state, dt, mode === 'playing' && !shatter && !pendingOver);
  if (pendingOver && now - caughtAt > CAUGHT_FREEZE_MS) {
    const f = pendingOver;
    pendingOver = null;
    f();
  }
  if (hintKey && now > hintUntil) clearHint(hintKey);
  if (!el.toast.hidden && now > toastUntil) el.toast.hidden = true;
  updateHud();
  const alpha = mode === 'playing' && !shatter ? acc / C.fixedStep : 1;
  const mk = controls.marker();
  mk.active = mk.active && mode === 'playing' && !shatter;
  const draw = () => render(ctx, state, view, mk, now / 1000, alpha);
  const r0 = performance.now();
  if (mode === 'title') renderTitle(ctx, state, view, now / 1000);
  else if (shatter) renderFlip(ctx, view, shatter, draw);
  else draw();
  renderTimes.push(performance.now() - r0);
  if (renderTimes.length > 240) renderTimes.shift();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
checkOrientation();

// Debug hook for automated playtesting: open with ?debug
if (new URLSearchParams(location.search).has('debug')) {
  (window as unknown as Record<string, unknown>).__gl = {
    get state() {
      return state;
    },
    get mode() {
      return mode;
    },
    controls,
    renderTimes,
    audio,
    get dprCap() {
      return dprCap;
    },
    start: startRun,
    pause,
    resume,
  };
}
