// App shell: screens, loop, HUD, hints, pause, records. Game rules live in core/.

import { CONFIG as C } from './config';
import { createRun, finalScore, step, stopSteering, type GameEvent, type GameState } from './core/game';
import { centreOf, tileOf, walkable } from './core/state';
import { bfs } from './core/grid';
import { INTRO_LAYOUT, INTRO_SCRIPT, Intro } from './tutorial/intro';
import { Controls } from './input/controls';
import { addFloat, clearEffects, computeView, setLooks, fxForEvent, flipProgress, render, renderFlip, renderTitle, type Flip, type View } from './rendering/renderer';
import { HomeScene, type HomeLayout } from './rendering/home';
import { CaughtScene } from './rendering/caught';
import { LT, setLettering, type LetterStyle } from './ui/lettering';
import { QualityGovernor } from './perf';
import { RetryGuard } from './retry';
import { DEV_PROGRESS_KEY, PROGRESS_KEY, ProgressStore, endRun as endRunAcct, migrate, onEscape, onPayment, startRun as startRunAcct, type Notice } from './cosmetics/progress';
import { ACHIEVEMENTS, achievementById } from './cosmetics/economy';
import { itemById } from './cosmetics/catalog';
import { createAwards } from './ui/awards';
import { createSaveData } from './ui/savedata';
import { createWardrobe, drawIcon, looksFor } from './ui/wardrobe';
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
// Home: personal best as supporting information; a first-time player gets one line about the first heist instead.
function refreshTitle() {
  const r = loadRecords(browserKV);
  const meta = $('title-best');
  const firstTime = !hintsSeen.has('intro') && !hintsSeen.has('move') && r.runs === 0;
  if (firstTime) meta.textContent = 'Your first heist is a short practice room.';
  else if (r.bestScore > 0) meta.innerHTML = `Best <b>${r.bestScore.toLocaleString()}</b> · Highest room <b>${r.highestRoom}</b>`;
  else meta.textContent = '';
}
refreshTitle();

// ── State ────────────────────────────────────────────────────────────────────
let intro: Intro | null = null; // the first heist is being played
let cueText = ''; // its current cue line
type Mode = 'title' | 'playing' | 'paused' | 'over' | 'done'; // done = first heist finished
let mode: Mode = 'title';
// ?seed=N replays a run exactly (same rooms, themes and spawns for the same inputs).
const seedParam = new URLSearchParams(location.search).get('seed');
const newSeed = () => (seedParam !== null && /^\d+$/.test(seedParam) ? Number(seedParam) >>> 0 : (Math.random() * 2 ** 32) >>> 0);
let state: GameState = createRun(newSeed());
// Cosmetics. ?dev uses a separate development save with test Tokens (never the player's real progress).
// Development shortcuts (test Tokens on a separate save; console hook) exist only on the dev server.
// Production builds replace import.meta.env.DEV with false and drop them.
const devMode = import.meta.env.DEV && new URLSearchParams(location.search).has('dev');
const progressStore = new ProgressStore(browserKV, devMode ? DEV_PROGRESS_KEY : PROGRESS_KEY);
// One-time welcome grant and backfill of achievements proven by older records (both happen once per profile).
// The equipped look is drawn in the game and in the Home illustration.
let homeLooks = looksFor(progressStore.load());
const homeScene = new HomeScene($<HTMLCanvasElement>('home-scene'));
function applyLooks(p = progressStore.load()) {
  homeLooks = looksFor(p);
  setLooks(homeLooks);
  homeScene.invalidate();
}
let homeLayout: HomeLayout | null = null;
function measureHome() {
  const r = $('home-stage').getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  homeLayout = r.height > 0 ? { w: window.innerWidth, h: window.innerHeight, dpr, stageTop: r.top, stageBottom: r.bottom } : null;
}
new ResizeObserver(measureHome).observe($('home-stage'));
const boot = progressStore.apply((p) => migrate(p, loadRecords(browserKV)));
const bootStatus = progressStore.status;
applyLooks();
const refreshTokens = () => {
  const w = progressStore.load().wallet.toLocaleString();
  $('title-tokens').textContent = w;
  $('title-tokens').parentElement!.setAttribute('aria-label', `Wallet: ${w} Tokens`);
};
refreshTokens();
{
  const note = $('title-note');
  const msgs: string[] = [];
  if (bootStatus === 'recovered') msgs.push('Your latest save was damaged, so the previous copy was restored.');
  if (bootStatus === 'corrupt') msgs.push('Your saved progress was damaged and couldn’t be read. A copy was kept aside.');
  if (!boot) msgs.push('Progress can’t be saved in this browser (storage is blocked or full).');
  for (const n of boot?.notices ?? []) {
    if (n.kind === 'welcome') msgs.push(`Welcome gift: ${n.tokens} Tokens for the Wardrobe.`);
    if (n.kind === 'achievement') msgs.push(`Earned from your past runs: ${achievementById(n.id)!.name}${n.tokens ? ` +${n.tokens} Tokens` : ''}${n.item ? ` · ${itemById(n.item)!.name} unlocked` : ''}`);
  }
  note.textContent = msgs.join('\n');
  note.hidden = msgs.length === 0;
}
window.addEventListener('storage', (e) => e.key === progressStore.key && applyLooks());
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
  hud.style.transform = '';
  const top = hud.getBoundingClientRect().bottom + 6;
  hud.hidden = wasHidden;
  const safeB = parseFloat(getComputedStyle(safeProbe).paddingBottom) || 0;
  const bottom = 12 + safeB;
  view = computeView(w, h, dpr, C.cols, C.rows, top, bottom);
  // Tall phones: the board is limited by the screen's width, leaving spare height. Move the HUD and board down
  // together so they sit a little above the middle, instead of a strip of empty floor at the bottom.
  const spare = h - bottom - (view.oy + view.ts * C.rows);
  const shift = spare > 24 ? Math.round(spare * 0.42) : 0;
  if (shift) {
    view = { ...view, oy: view.oy + shift };
    hud.style.transform = `translateY(${shift}px)`;
  }
}
// Reads the phone's safe-area insets (home indicator) as real pixels.
const safeProbe = document.createElement('div');
safeProbe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom,0px)';
document.body.appendChild(safeProbe);
// iPhone home-screen apps report the notch / status-bar insets a moment after start-up, and rotation or the
// browser bars can change them later: re-measure whenever the HUD's size or the viewport changes.
new ResizeObserver(() => resize()).observe(hud, { box: 'border-box' }); // a transform never resizes it: no loop
window.visualViewport?.addEventListener('resize', () => resize());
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
  $('pause-help').innerHTML = `${h.move}<br />${h.gate}`;
}

// Keyboard users land on each screen's main action; touch users never see a focus ring they didn't ask for.
let keyboardNav = false;
window.addEventListener('keydown', () => (keyboardNav = true), { capture: true });
window.addEventListener('pointerdown', () => (keyboardNav = false), { capture: true });
function setMode(m: Mode) {
  mode = m;
  if (m === 'title' || m === 'over') {
    // Home and Results are opaque: the board is not drawn behind them (cleared once, then left alone).
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0c0b0a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (m === 'title') {
    measureHome();
    homeScene.invalidate();
  }
  el.title.hidden = m !== 'title';
  el.pause.hidden = m !== 'paused';
  if (m === 'paused') $('pause-where').textContent = whereText(state.room, state.layout.name);
  if (m === 'paused') $('run-seed').textContent = `Run seed ${state.seed}${(state.layout as { generated?: boolean }).generated === false ? ' · classic layout' : ''}`;
  el.over.hidden = m !== 'over';
  $('intro-done').hidden = m !== 'done';
  hud.hidden = m === 'title' || m === 'done';
  if (m === 'playing') resize(); // safe-area insets are settled by now (they can arrive late in home-screen apps)
  $('intro-skip').hidden = !intro;
  audio.setAmbienceActive(m === 'playing');
  controls.enabled = m === 'playing' && !shatter; // never during the room flip
  if (m !== 'playing') {
    setCue(''); // intro cues come back on resume
    // Pausing (or losing focus) stops the thief: after resuming, nothing moves until a fresh swipe.
    controls.releaseAll();
    stopSteering(state);
  }
  // keyboard / screen-reader users land on the main action of each screen
  (document.activeElement as HTMLElement | null)?.blur?.();
  if (keyboardNav) {
    if (m === 'paused') $('resume-btn').focus({ preventScroll: true });
    else if (m === 'over') $('over-retry').focus({ preventScroll: true });
    else if (m === 'done') $('intro-go').focus({ preventScroll: true });
    else if (m === 'title') $('title-play').focus({ preventScroll: true });
  }
}

// Reward accounting for the current run (credited and saved at each escape, never again at game over).
let runId = '';
let roomLegends = 0; // legendary pickups in the current room: banked only if the room is escaped
let runNotices: Notice[] = [];
let saveFailed = false;
let runSecs = 0; // active play time of the current run (local pacing statistic)
const runLengths: number[] = []; // phone test: seconds per finished run this session
const frameMs: number[] = []; // phone test: recent frame intervals while playing
function reward(step: Parameters<ProgressStore['apply']>[0]) {
  const out = progressStore.apply(step);
  if (!out) saveFailed = true;
  else runNotices.push(...out.notices);
}
function startRun() {
  retry.hide();
  $('title-note').hidden = true; // boot notices (welcome gift, restored save) are shown on the first visit to Home only
  // Restarting from Pause abandons the run in progress: close its account (nothing more is paid).
  if (runId && !intro && progressStore.load().run?.id === runId) reward((p) => endRunAcct(p, runId, runSecs));
  intro = null;
  setCue('');
  state = createRun(newSeed());
  runSecs = 0;
  runId = `${state.seed}-${Date.now()}`;
  roomLegends = 0;
  runNotices = [];
  saveFailed = false;
  reward((p) => startRunAcct(p, runId));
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

// ── First heist (playable introduction) ─────────────────────────────────────
// A practice room: no records, no Tokens, no awards. Shown once to new players, replayable from Settings,
// skippable at any time. Getting caught simply restarts the room.
function setCue(text: string) {
  if (text === cueText) return;
  cueText = text;
  el.hint.classList.toggle('cue', !!text);
  if (!text) el.hint.classList.remove('top');
  if (text) {
    hintKey = '';
    el.hint.textContent = text;
    el.hint.hidden = false;
  } else el.hint.hidden = true;
}
const needsIntro = () => !hintsSeen.has('intro') && !hintsSeen.has('move') && loadRecords(browserKV).runs === 0;
function markIntroSeen() {
  // The first-run hints for the things the intro taught are not repeated in the first real run.
  for (const k of ['intro', 'move', 'gate', 'skylight']) hintsSeen.add(k);
  browserKV.set('greedlock.hints', JSON.stringify([...hintsSeen]));
}
function startIntro(note = '') {
  retry.hide();
  $('title-note').hidden = true;
  state = createRun(newSeed(), { layouts: [INTRO_LAYOUT], layoutIndex: 0, procedural: false, tutorial: INTRO_SCRIPT });
  state.guard.delay = 1e9; // asleep until the payment lesson is done
  intro = new Intro(settings.controls === 'swipe' ? 'swipe' : 'joystick');
  runNotices = [];
  clearEffects();
  shatter = null;
  pendingOver = null;
  el.toast.hidden = true;
  setMode('playing');
  acc = 0;
  director.reset();
  setCue(intro.cue());
  if (note) {
    toast(note, 'room');
    toastUntil = performance.now() + 2400;
  } else toast('First Heist', 'room', 'A practice room');
}
function introActions(a: { wakeGuard?: boolean }) {
  if (a.wakeGuard) state.guard.delay = 0.6;
}
function finishIntro(loot: number) {
  intro = null;
  setCue('');
  markIntroSeen();
  controls.releaseAll();
  el.toast.hidden = true;
  $('intro-banked').textContent = `You banked ${loot}. That’s the whole game: steal, escape, repeat.`;
  setMode('done');
}
function introGuardSteps(): number {
  if (!intro || !intro.paid || intro.dashed || state.guard.delay > 0) return -1;
  return bfs(state.grid, tileOf(state, state.thief), walkable(state))[tileOf(state, state.guard)];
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
setLettering($('title-play'), 'Play', LT.button);
setLettering($('over-retry'), 'Try again', LT.button);
for (const [id, word] of [['title-wardrobe', 'Wardrobe'], ['title-awards', 'Achievements']]) setLettering($(id).querySelector('.gb-label') as HTMLElement, word, { ...LT.ink, weight: 30 });
// Home: only the Play button starts a run (one press, one run). The rest of the screen is not a play area.
$('title-play').addEventListener('click', () => {
  if (mode === 'title' && !el.title.hidden) (needsIntro() ? startIntro() : startRun());
});
const retry = new RetryGuard();
for (const type of ['touchstart', 'pointerdown'] as const) window.addEventListener(type, () => retry.inputStarted(performance.now()), { capture: true, passive: true });
window.addEventListener('keydown', (e) => !e.repeat && retry.inputStarted(performance.now()), { capture: true });
$('pause-btn').addEventListener('click', pause);
$('resume-btn').addEventListener('click', resume);
$('restart-btn').addEventListener('click', () => (intro ? startIntro() : startRun()));
// Home: back to the title screen (Wardrobe, Awards, Settings). From Pause this abandons the run like
// "Restart run" does: Tokens already credited at escapes stay; the run's account is closed.
function goHome() {
  retry.hide();
  if (runId && !intro && progressStore.load().run?.id === runId) {
    reward((p) => endRunAcct(p, runId, runSecs));
    runLengths.push(Math.round(runSecs));
  }
  intro = null;
  setCue('');
  clearEffects();
  shatter = null;
  pendingOver = null;
  el.toast.hidden = true;
  refreshTitle();
  refreshTokens();
  setMode('title');
}
$('pause-home').addEventListener('click', () => mode === 'paused' && goHome());
$('over-home').addEventListener('click', () => mode === 'over' && retry.allows() && goHome());
$('intro-skip').addEventListener('click', () => {
  markIntroSeen();
  startRun();
});
$('intro-go').addEventListener('click', () => mode === 'done' && startRun());
$('intro-menu').addEventListener('click', () => {
  if (mode !== 'done') return;
  refreshTitle();
  refreshTokens();
  setMode('title');
});
$('intro-replay').addEventListener('click', () => {
  closeSettings();
  startIntro();
});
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
  $('intro-replay-row').hidden = settingsReturn !== 'title'; // never abandons a run in progress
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
const wardrobe = createWardrobe({
  store: progressStore,
  dev: devMode,
  onEquip: (p) => applyLooks(p),
  onClose: () => {
    applyLooks();
    refreshTokens();
    if (wardrobeFrom === 'over') {
      el.over.hidden = false;
      const tryOn = document.getElementById('over-wardrobe');
      if (tryOn) tryOn.hidden = progressStore.load().newItems.length === 0;
      retry.show(performance.now()); // a tap that closed the Wardrobe can't also restart
    } else setMode('title');
  },
});
let wardrobeFrom: 'title' | 'over' = 'title';
$('title-wardrobe').addEventListener('click', () => {
  wardrobeFrom = 'title';
  el.title.hidden = true;
  wardrobe.open();
});
$('over-unlocks').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b || !retry.allows()) return;
  if (b.id === 'over-wardrobe') {
    wardrobeFrom = 'over';
    el.over.hidden = true;
    wardrobe.open();
  } else if (b.classList.contains('pill-more')) openOverSheet();
});
const awards = createAwards({ store: progressStore, onClose: () => setMode('title') });
$('title-awards').addEventListener('click', () => {
  el.title.hidden = true;
  awards.open();
});
createSaveData({
  store: progressStore,
  onReplaced: () => {
    applyLooks();
    refreshTokens();
  },
});
$('pause-settings').addEventListener('click', openSettings);
$('settings-back').addEventListener('click', closeSettings);
applySettings();
refreshHelp();

// ── Hints (first run only) ───────────────────────────────────────────────────
let hintKey = '';
let hintUntil = 0;
function showHint(key: string, text: string) {
  if (intro || hintsSeen.has(key)) return; // the intro shows its own cues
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
  if (intro) {
    const a = intro.event(e);
    introActions(a);
    if (a.complete) {
      finishIntro(e.type === 'escape' ? e.loot : 0);
      return;
    }
  }
  switch (e.type) {
    case 'pickup': {
      clearHint('move');
      const c = centreOf(state, e.tile);
      addFloat(c.x, c.y - 0.3, `+${e.value}`, e.legendary ? '#fff6d6' : undefined, e.legendary);
      if (e.legendary) {
        roomLegends++;
        toast(`LEGENDARY  +${e.value}`, 'legend', `Its gate will cost ${e.value}`);
      }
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
      if (!intro) reward((p) => onPayment(p, runId));
      const c = centreOf(state, e.tile);
      addFloat(c.x, c.y, `−${e.value}`, '#ff8a95');
      break;
    }
    case 'skylightWarn':
      // Brief and only at the moment it matters: the portal itself shows open / closing on the board.
      if (!hintsSeen.has('skylight')) showHint('skylight', 'Portal! Reach it while it’s open to bank everything you carry. Shutters mean it’s closing.');
      else toast('Portal opening', 'portal');
      break;
    case 'escape': {
      clearHint('skylight');
      // the simulation has already banked the loot and moved to the next room
      const info = { runId, index: state.stats.escapes, loot: e.loot, theme: e.theme, legends: roomLegends, room: state.room };
      reward((p) => onEscape(p, info));
      roomLegends = 0;
      startShatter(e);
      break;
    }
    case 'failsafe': {
      const c = centreOf(state, e.tile);
      addFloat(c.x, c.y, 'unlocked', '#cdf6ff');
      break;
    }
    case 'caught': {
      if (intro) {
        caughtAt = performance.now();
        pendingOver = () => startIntro('Caught! Whatever you carry is lost. Try again.');
        controls.releaseAll();
        controls.enabled = false;
        break;
      }
      roomLegends = 0; // legendaries in a room you were caught in never count
      reward((p) => endRunAcct(p, runId, runSecs));
      runLengths.push(Math.round(runSecs));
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

const svgIcon = (id: string, cls = 'i') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}" /></svg>`;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

const TOKENS_NONE: LetterStyle = { ...LT.gold, fill: '#6f675a', top: '#8e8573', outline: '#1a1714' };
const caughtScene = new CaughtScene($<HTMLCanvasElement>('caught-scene'), $('over-head'));
new ResizeObserver(() => mode === 'over' && caughtScene.resize()).observe($('caught-scene'));
const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
// One line of what happened, written for the situation (never the same motivational slogan).
function bustedLine(lost: number, room: number, steps: number | null, best: boolean) {
  const museum = state.layout.name;
  if (best) return `Your best heist yet: room ${room}, ${museum}.`;
  if (lost > 0 && typeof steps === 'number' && steps <= 10) return steps <= 3 ? `${NUMBER_WORDS[steps][0].toUpperCase()}${NUMBER_WORDS[steps].slice(1)} step${steps === 1 ? '' : 's'} from the portal. So close.` : `The portal was ${NUMBER_WORDS[steps]} steps away. Room ${room}, ${museum}.`;
  if (lost === 0) return `Caught empty-handed in ${museum}, room ${room}.`;
  return `Nabbed with the goods in ${museum}, room ${room}.`;
}
// Big numbers tick up in the display lettering (about half a second); reduced motion shows the final value.
const counting = new Map<HTMLElement, number>();
function countUp(el: HTMLElement, to: number, style: LetterStyle, prefix: string, label: string) {
  cancelAnimationFrame(counting.get(el) ?? 0);
  const final = () => setLettering(el, `${prefix}${to.toLocaleString()}`, style, `${label}: ${prefix}${to.toLocaleString()}`);
  if (settings.reducedMotion || to === 0) return final();
  const t0 = performance.now() + 250;
  let shown = -1;
  const tick = (now: number) => {
    const k = Math.max(0, Math.min(1, (now - t0) / 550));
    const v = Math.round(to * (1 - Math.pow(1 - k, 3)));
    if (v !== shown) {
      shown = v;
      setLettering(el, `${prefix}${v.toLocaleString()}`, style, `${label}: ${prefix}${to.toLocaleString()}`);
    }
    if (k < 1) counting.set(el, requestAnimationFrame(tick));
  };
  tick(performance.now());
}

// Results: the busted scene, then banked score, loot lost, Tokens, and optional details.
function endRun(carried: number, room: number, steps: number | null) {
  const score = finalScore(state);
  const before = loadRecords(browserKV);
  const { records, newBest } = updateRecords(browserKV, {
    score,
    room,
    bestEscape: state.stats.bestEscape,
    stolen: state.stats.treasuresStolen,
    legendaries: state.stats.legendaries,
  });
  const best = newBest.score && score > 0;
  setLettering($('over-head'), best ? 'New best!' : 'Busted!', best ? LT.best : LT.busted);
  $('over-line').textContent = bustedLine(carried, room, steps, best);
  countUp($('over-score'), score, LT.score, '', 'Banked');
  $('over-lost').textContent = carried.toLocaleString();
  $('over-lost-line').classList.toggle('none', carried === 0);
  caughtScene.play({ look: homeLooks.outfit, bag: homeLooks.bag, lost: carried, seed: state.seed }, performance.now());
  // Personal-best comparison only when it says something (no "Best 0").
  const pb = $('over-pb');
  const later = before.runs > 0; // on a first run everything is a record, so only the score is mentioned
  const others = [
    newBest.room && later && `highest room (${room})`,
    newBest.escape && later && `biggest escape (${state.stats.bestEscape})`,
    newBest.legendaries && later && `most legendaries (${state.stats.legendaries})`,
  ].filter(Boolean) as string[];
  let pbHtml = '';
  if (newBest.score && score > 0) pbHtml = `${svgIcon('star')}${before.bestScore > 0 ? `New best · previous ${before.bestScore.toLocaleString()}` : 'First personal best'}`;
  else if (others.length) pbHtml = `${svgIcon('star')}New record: ${others.join(', ')}`;
  else if (records.bestScore > 0 && score > 0) pbHtml = score === records.bestScore ? 'Matches your best' : `Best ${records.bestScore.toLocaleString()} · ${(records.bestScore - score).toLocaleString()} to beat it`;
  pb.innerHTML = pbHtml;
  pb.hidden = !pbHtml;
  pb.classList.toggle('record', (newBest.score && score > 0) || others.length > 0);
  if (newBest.score) audio.newBest();
  // Run details (collapsed): the secondary statistics.
  const rec = (on: boolean) => (on && later ? ` <span class="sr">(new record)</span>${svgIcon('star', 'i rec')}` : '');
  const rows: [string, string][] = [
    ['Treasures stolen', state.stats.treasuresStolen.toLocaleString()],
    ['Escapes', state.stats.escapes.toLocaleString()],
    ['Highest room this run', `${room}${rec(newBest.room)}`],
  ];
  if (state.stats.bestEscape) rows.push(['Biggest escape', `${state.stats.bestEscape.toLocaleString()}${rec(newBest.escape)}`]);
  if (state.stats.legendaries) rows.push(['Legendary treasures', `${state.stats.legendaries}${rec(newBest.legendaries)}`]);
  if (records.bestScore > 0) rows.push(['Personal best', records.bestScore.toLocaleString()]);
  $('over-detail').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  closeOverSheet(false);
  el.hint.hidden = true;
  if (phoneTestEnabled) {
    $('phonetest').hidden = false;
    $('phonetest-log').textContent = report(controls.swipe.stats, settings.controls, navigator.userAgent, `${innerWidth}×${innerHeight} @${devicePixelRatio}x`, phoneExtra());
  }
  showRewards(score, carried, before.runs);
  refreshTitle();
  refreshTokens();
  setMode('over');
  const sc = $('over').querySelector('.results-scroll') as HTMLElement;
  sc.scrollTop = 0;
  fitPills();
  requestAnimationFrame(() => fadeIfMore(sc));
  retry.show(performance.now());
}

// Phone test: the numbers the economy model can't get from bots (real run length, real frame rate).
function phoneExtra(): string[] {
  const q = (xs: number[], f: number) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(f * xs.length))] : 0);
  const p = progressStore.load();
  return [
    `Run lengths this session (s): ${runLengths.join(', ') || '—'}`,
    `Frame interval while playing: median ${q(frameMs, 0.5).toFixed(1)} ms · 95th ${q(frameMs, 0.95).toFixed(1)} ms · slowest ${q(frameMs, 1).toFixed(0)} ms · render cap ${dprCap}x`,
    `Lifetime on this device: ${Math.round(p.play.secs / 60)} min over ${p.play.runs} runs · ${p.earned.runs} Tokens from runs${p.play.secs ? ` (${((p.earned.runs / p.play.secs) * 60).toFixed(1)}/min)` : ''}`,
  ];
}

// Tokens: heist earnings (credited at each escape) and one-time achievement rewards are kept apart, so an
// achievement never looks like converted loot. Each unlock appears once; the wallet is shown quietly.
function showRewards(score: number, lost: number, earlierRuns: number) {
  const runT = runNotices.reduce((a, n) => a + (n.kind === 'escape' ? n.tokens : 0), 0);
  const achs = runNotices.filter((n): n is Extract<Notice, { kind: 'achievement' }> => n.kind === 'achievement');
  const achT = achs.reduce((a, n) => a + n.tokens, 0);
  const total = runT + achT;
  const p = progressStore.load();
  countUp($('over-tok-total'), total, total ? LT.gold : TOKENS_NONE, '+', 'Tokens earned');
  $('over-tok-wallet').textContent = p.wallet.toLocaleString();
  const esc = state.stats.escapes;
  // Where they came from, in one line; mixed sources are itemised below.
  $('over-tok-src').textContent =
    total === 0 ? 'None this time' : achT === 0 ? `From ${plural(esc, 'escape')}` : runT === 0 ? 'Achievement rewards' : 'From this run';
  // One card, one screen: the total, then a row of small badges (escapes, achievements, a new outfit).
  // A single achievement needs no badge: its name and description take the card's caption instead.
  const list = $('over-unlocks');
  list.innerHTML = '';
  const sheetList = $('over-sheet-ach');
  sheetList.innerHTML = '';
  const solo = runT === 0 && achs.length === 1 && !achs[0].item;
  if (solo) {
    const a = achievementById(achs[0].id)!;
    $('over-tok-title').textContent = a.name;
    $('over-tok-src').textContent = a.desc;
  } else $('over-tok-title').textContent = 'Tokens';
  const pill = (icon: HTMLElement | string, name: string, amt: string, title = '') => {
    const li = document.createElement('li');
    li.className = 'pill';
    if (typeof icon === 'string') li.insertAdjacentHTML('beforeend', icon);
    else li.append(icon);
    li.insertAdjacentHTML('beforeend', `<span class="pn"></span>${amt ? `<b>${amt}</b>` : ''}`);
    li.querySelector('.pn')!.textContent = name;
    if (title) li.title = title;
    list.appendChild(li);
    return li;
  };
  if (!solo) {
    if (runT > 0 && achs.length) pill(svgIcon('coin'), plural(esc, 'escape'), `+${runT.toLocaleString()}`);
    achs.forEach((n) => {
      const a = achievementById(n.id)!;
      let icon: HTMLElement | string = svgIcon('medal');
      if (n.item) {
        const cv = document.createElement('canvas');
        cv.className = 'pi';
        cv.setAttribute('aria-hidden', 'true');
        drawIcon(cv, itemById(n.item)!, 24);
        icon = cv;
      }
      pill(icon, a.name, achs.length > 1 || runT > 0 ? `+${n.tokens.toLocaleString()}` : '', a.desc);
    });
    const li = document.createElement('li');
    li.innerHTML = `<button type="button" class="pill pill-more" hidden></button>`;
    list.appendChild(li);
  }
  if (p.newItems.length) {
    const li = document.createElement('li');
    li.innerHTML = `<button type="button" id="over-wardrobe" class="pill pill-btn">${svgIcon('hanger')}Try it on</button>`;
    list.appendChild(li);
  }
  list.hidden = list.children.length === 0;
  // The details sheet keeps every achievement with its description.
  for (const n of achs) {
    const a = achievementById(n.id)!;
    const li = document.createElement('li');
    li.innerHTML = `${svgIcon('medal')}<span><b></b><small></small></span><em>+${n.tokens.toLocaleString()}</em>`;
    li.querySelector('b')!.textContent = a.name;
    li.querySelector('small')!.textContent = n.item ? `${a.desc} · New outfit: ${itemById(n.item)!.name}` : a.desc;
    sheetList.appendChild(li);
  }
  sheetList.hidden = !achs.length;
  if (achs.length) audio.award(0.6);
  // Contextual guidance only: banking is explained after an early loss with nothing banked.
  const tip = $('over-tok-hint');
  tip.textContent = saveFailed
    ? 'Couldn’t save on this device: some progress from this run may not have been kept.'
    : score === 0 && lost > 0 && earlierRuns < 5
      ? 'Loot only counts once you escape through the open portal.'
      : '';
  tip.classList.toggle('warn', saveFailed);
  tip.hidden = !tip.textContent;
  // Otherwise, the closest achievement still in reach (progress kept across runs only).
  const next = $('over-next');
  next.hidden = true;
  if (!achs.length && !tip.textContent) {
    let best: { name: string; a: number; b: number } | null = null;
    const st = { life: p.life, run: null, lastEscapeHadLegend: false };
    for (const a of ACHIEVEMENTS) {
      if (p.ach.includes(a.id) || !a.progress || a.item) continue;
      const [x, y] = a.progress(st);
      if (!best || x / y > best.a / best.b) best = { name: a.name, a: x, b: y };
    }
    if (best && best.a > 0) {
      next.textContent = `Next: ${best.name}, ${best.a.toLocaleString()} of ${best.b.toLocaleString()}`;
      next.hidden = false;
    }
  }
}
// A scroll area that has more below fades its bottom edge, so the cut-off is clearly "scroll for more".
function fadeIfMore(sc: HTMLElement) {
  sc.classList.toggle('more', sc.scrollTop + sc.clientHeight < sc.scrollHeight - 4);
}
{
  const sc = $('over').querySelector('.results-scroll') as HTMLElement;
  sc.addEventListener('scroll', () => fadeIfMore(sc), { passive: true });
  new ResizeObserver(() => fadeIfMore(sc)).observe(sc);
}
// Badges get at most two rows: the ones that don't fit fold into "+N more" (which opens the details sheet).
function fitPills() {
  const list = $('over-unlocks');
  if (list.hidden || el.over.hidden) return;
  const pills = Array.from(list.querySelectorAll<HTMLElement>('li.pill'));
  const more = list.querySelector<HTMLButtonElement>('.pill-more');
  pills.forEach((p) => (p.hidden = false));
  if (more) more.hidden = true;
  const over = () => list.scrollHeight > list.clientHeight + 1;
  if (!more || !over()) return;
  more.hidden = false;
  for (let k = pills.length - 1; k >= 1 && over(); k--) {
    pills[k].hidden = true;
    more.textContent = `+${pills.length - k} more`;
  }
}
new ResizeObserver(() => fitPills()).observe($('over-unlocks'));
// Run details: a sheet over Results, so the main screen never needs scrolling.
function openOverSheet() {
  $('over-sheet').hidden = false;
  $('over-sheet-close').focus({ preventScroll: true });
}
function closeOverSheet(fromTap = true) {
  if ($('over-sheet').hidden) return;
  $('over-sheet').hidden = true;
  if (fromTap) {
    retry.show(performance.now()); // the tap that closed the sheet can't also press Try again
    if (keyboardNav) $('over-details').focus({ preventScroll: true });
  }
}
$('over-details').addEventListener('click', () => retry.allows() && openOverSheet());
$('over-sheet-close').addEventListener('click', () => closeOverSheet());
$('over-sheet').addEventListener('click', (e) => e.target === $('over-sheet') && closeOverSheet());
$('over-sheet').addEventListener('keydown', (e) => e.key === 'Escape' && closeOverSheet());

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
    if (!intro && !pendingOver) runSecs += dt;
    if (phoneTestEnabled) {
      frameMs.push(dt * 1000);
      if (frameMs.length > 1800) frameMs.shift();
    }
    acc += dt;
    while (acc >= C.fixedStep && mode === 'playing' && !shatter) {
      step(state, controls.read(), C.fixedStep);
      acc -= C.fixedStep;
      for (const e of state.events) handle(e);
      state.events.length = 0;
    }
  }
  if (intro && mode === 'playing' && !shatter && !pendingOver) {
    introActions(intro.tick(dt, state, introGuardSteps()));
    setCue(intro.cue());
    // Keep the cue off the thief (and an awake guard): it covers about four rows at the top or the bottom.
    const rows = state.grid.rows;
    const cost = (y: number, top: boolean) => (top ? y < 4.5 : y > rows - 4.5);
    const awake = state.guard.delay <= 0;
    const penalty = (top: boolean) => (cost(state.thief.y, top) ? 2 : 0) + (awake && cost(state.guard.y, top) ? 1 : 0);
    el.hint.classList.toggle('top', penalty(true) < penalty(false));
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
  if (mode === 'title') {
    // Home illustration only while Home itself is showing (not behind the Wardrobe, Awards or Settings).
    if (!el.title.hidden && homeLayout) homeScene.draw(homeLayout, homeLooks.outfit, homeLooks.bag, now, settings.reducedMotion);
  } else if (mode === 'over') {
    // Results: only its own illustration, which stops drawing once it has settled.
    if (!el.over.hidden) caughtScene.draw(now, settings.reducedMotion);
  } else if (mode === 'done') renderTitle(ctx, state, view, now / 1000);
  else if (shatter) renderFlip(ctx, view, shatter, draw);
  else draw();
  renderTimes.push(performance.now() - r0);
  if (renderTimes.length > 240) renderTimes.shift();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
checkOrientation();

// Debug hook for automated playtesting: open with ?debug
if (import.meta.env.DEV && new URLSearchParams(location.search).has('debug')) {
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
    progress: progressStore,
    get dprCap() {
      return dprCap;
    },
    start: startRun,
    startIntro,
    get intro() {
      return intro;
    },
    pause,
    resume,
  };
}

// Published build on GitHub Pages: keep a copy for offline play and allow "Add to Home Screen".
// Skipped in development and where sw.js is not served (opened as a file, the Claude artifact).
if (!import.meta.env.DEV && 'serviceWorker' in navigator && location.hostname.endsWith('github.io')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
