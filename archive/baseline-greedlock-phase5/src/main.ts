// App shell: screens, loop, HUD, hints, pause, records. Game rules live in core/.

import { CONFIG as C } from './config';
import { createRun, finalScore, step, type GameEvent, type GameState } from './core/game';
import { centreOf } from './core/state';
import { Controls } from './input/controls';
import { addFloat, clearEffects, computeView, fxForEvent, render, renderShatter, renderTitle, type Shatter, type View } from './rendering/renderer';
import { QualityGovernor } from './perf';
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
  room: $('hud-room'),
  sky: $('hud-sky'),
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
let state: GameState = createRun(Date.now());
let overAt = 0;
let caughtAt = 0;
let pendingOver: (() => void) | null = null;
const CAUGHT_FREEZE_MS = 550;
// Escape transition (visual only; the simulation waits while it plays)
let shatter: (Shatter & { loot: number; bankedFrom: number; label: string; narrow: boolean }) | null = null;
const snapCanvas = document.createElement('canvas');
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

function setMode(m: Mode) {
  mode = m;
  el.title.hidden = m !== 'title';
  el.pause.hidden = m !== 'paused';
  el.over.hidden = m !== 'over';
  hud.hidden = m === 'title';
  controls.enabled = m === 'playing';
  if (m !== 'playing') controls.releaseAll();
  // keyboard / screen-reader users land on the main action of each screen
  if (m === 'paused') $('resume-btn').focus({ preventScroll: true });
  else if (m === 'over') $('over-retry').focus({ preventScroll: true });
  else (document.activeElement as HTMLElement | null)?.blur?.();
}

function startRun() {
  state = createRun(Date.now());
  clearEffects();
  shatter = null;
  pendingOver = null;
  el.toast.hidden = true;
  setMode('playing');
  acc = 0;
  director.reset();
  showHint('move', 'Drag anywhere to steer. Grab the gold ◆');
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

controls.onPress = () => {
  if (mode === 'title') startRun();
  else if (mode === 'over' && performance.now() - overAt > C.restartLockout * 1000) startRun();
};
$('pause-btn').addEventListener('click', pause);
$('resume-btn').addEventListener('click', resume);
$('restart-btn').addEventListener('click', startRun);
$('over-retry').addEventListener('click', () => {
  if (performance.now() - overAt > C.restartLockout * 1000) startRun();
});
// Audio may only start after a user gesture (browser autoplay rules).
for (const type of ['pointerdown', 'touchstart', 'keydown'] as const) window.addEventListener(type, () => audio.unlock(), { capture: true, passive: true });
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
  controls.stick.opts.sensitivity = settings.sensitivity;
  controls.stick.opts.gesture = settings.dashGesture;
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
onSetting('set-amb', 'input', (x) => (settings.ambienceVolume = Number(x.value)));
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
}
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
$('set-dash').addEventListener('change', (e) => {
  settings.dashGesture = (e.target as HTMLSelectElement).value as typeof settings.dashGesture;
  saveSettings();
  applySettings();
});
$('title-settings').addEventListener('click', openSettings);
$('pause-settings').addEventListener('click', openSettings);
$('settings-back').addEventListener('click', closeSettings);
applySettings();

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
      showHint('gate', 'Each steal leaves a gate. Push into a gate to bribe it open. It costs its number.');
      break;
    case 'bribe': {
      clearHint('gate');
      const c = centreOf(state, e.tile);
      addFloat(c.x, c.y, `−${e.value}`, '#ff8a95');
      break;
    }
    case 'skylightWarn':
      showHint('skylight', 'Skylight! Reach it while it’s open to bank everything you carry.');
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
      controls.releaseAll();
      break;
    }
  }
}

function startShatter(e: Extract<GameEvent, { type: 'escape' }>) {
  // The canvas still shows the last frame of the escaped room: keep it as the backdrop.
  snapCanvas.width = canvas.width;
  snapCanvas.height = canvas.height;
  snapCanvas.getContext('2d')!.drawImage(canvas, 0, 0);
  const tiles = e.gates.map((g) => g.tile);
  const total = C.escapeTransitionTime;
  const fadeStart = total * 0.65;
  const stagger = tiles.length > 1 ? Math.min(C.escapeShatterStagger, (fadeStart * 0.8) / tiles.length) : 0;
  shatter = {
    snap: snapCanvas,
    tiles,
    cols: state.grid.cols,
    sky: e.skylight,
    elapsed: 0,
    stagger,
    fadeStart,
    total,
    loot: e.loot,
    bankedFrom: state.banked - e.loot,
    narrow: e.narrow,
    label: `Room ${state.room} · ${state.layouts[state.layoutIndex].name}`,
  };
  tiles.forEach((_, n) => audio.shatter(0.08 + n * stagger, n));
  controls.releaseAll();
}

function endRun(carried: number, room: number, steps: number | null) {
  overAt = performance.now();
  const score = finalScore(state);
  const { records, newBest } = updateRecords(browserKV, {
    score,
    room,
    bestEscape: state.stats.bestEscape,
    stolen: state.stats.treasuresStolen,
    legendaries: state.stats.legendaries,
  });
  let verdict = carried > 0 ? `Caught carrying ${carried}.` : 'Caught empty-handed.';
  if (steps !== null) verdict += ` The skylight was ${steps} step${steps === 1 ? '' : 's'} away.`;
  $('over-verdict').textContent = verdict;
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
  refreshTitle();
  setMode('over');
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
  if (shatter) {
    // count the banked total up while the gates shatter
    const f = Math.min(1, shatter.elapsed / shatter.fadeStart);
    setText(el.banked, String(Math.round(shatter.bankedFrom + shatter.loot * f)));
  } else setText(el.banked, String(state.banked));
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
  const roomText = `Room ${state.room} · ${state.layouts[state.layoutIndex].name}`;
  if (shown.get(el.room) !== roomText) el.room.title = roomText;
  setText(el.room, roomText);
  const sky = state.sky;
  let skyText = '';
  let skyClass = 'idle';
  if (sky.phase === 'none') skyText = `Skylight: ${Math.max(0, C.skylightAfterTreasures - state.takenThisRoom)} more`;
  else if (sky.phase === 'warn') {
    skyText = `⚠ Skylight in ${Math.ceil(sky.t)}`;
    skyClass = 'warn';
  } else if (sky.phase === 'open') {
    skyText = `↑ OPEN ${sky.t.toFixed(1)}s`;
    skyClass = 'open';
  } else skyText = `Next skylight ${Math.ceil(sky.t + C.skylightWarnTime)}s`;
  setText(el.sky, skyText);
  setClass(el.sky, `chip sky ${skyClass}`);
  const cd = state.thief.dashCd;
  const fill = `${Math.round((1 - cd / C.dashCooldown) * 100)}%`;
  if (el.dashFill.style.width !== fill) el.dashFill.style.width = fill;
  setText(el.dashTxt, cd > 0 ? `DASH ${cd.toFixed(1)}` : 'DASH');
  setClass(el.dash, cd > 0 ? 'chip dash cooling' : 'chip dash');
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
    const f = Math.min(1, shatter.elapsed / shatter.fadeStart);
    const shown = Math.round(shatter.loot * f);
    if (el.toast.hidden || shatter.elapsed < shatter.fadeStart)
      toast(shatter.narrow ? `NARROW ESCAPE!  +${shown}` : `+${shown} banked`, shatter.narrow ? 'narrow' : '', shatter.label);
    if (shatter.elapsed >= shatter.total) {
      shatter = null;
      acc = 0;
      toastUntil = now + 700;
    }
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
  const st = controls.stick;
  const draw = () =>
    render(ctx, state, view, { active: st.active && mode === 'playing' && !shatter, ox: st.ox, oy: st.oy, px: st.px, py: st.py }, now / 1000, alpha);
  const r0 = performance.now();
  if (mode === 'title') renderTitle(ctx, state, view, now / 1000);
  else if (shatter) renderShatter(ctx, view, shatter, draw);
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
