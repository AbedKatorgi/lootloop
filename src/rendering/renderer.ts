// Composes a frame: cached room layer → skylight → treasure → torch light → gates → characters → effects →
// danger vignette. Reads game state, never changes it. Characters are interpolated between ticks.

import { CONFIG as C } from '../config';
import { colOf, rowOf, type Grid } from '../core/grid';
import { bribeTimeFor } from '../core/difficulty';
import type { GameEvent, GameState } from '../core/state';
import { settings } from '../settings';
import { addFloat as fxFloat, burst, clearEffects as fxClear, drawEffects, drawFlash, easeOut, flash, ring, shake, shakeOffset, trail } from './fx';
import { buildRoomLayer, type RoomLayer } from './room';
import { BAG_LOOKS, CLASSIC, TRAIL_LOOKS, type BagLook, type ThiefLook, type TrailLook } from './outfits';
import { TRAIL_LIFE, drawTrail, drawGate, drawGuard, drawSkylight, drawThief, drawTorchCone, drawTreasure, label } from './sprites';
import { INK, THEMES, type Theme } from './theme';

export interface View {
  ox: number; // board origin, CSS px
  oy: number;
  ts: number; // tile size, CSS px
  w: number; // canvas CSS size
  h: number;
  dpr: number;
}

/** The finger currently on the screen: where it landed and where it is now (CSS pixels). */
export interface StickView {
  kind: 'swipe' | 'joystick';
  active: boolean;
  ox: number;
  oy: number;
  px: number;
  py: number;
}

export function computeView(w: number, h: number, dpr: number, cols: number, rows: number, topPad: number, bottomPad: number): View {
  const side = 10;
  const ts = Math.floor(Math.min((w - side * 2) / cols, (h - topPad - bottomPad) / rows));
  const bw = ts * cols;
  // Board sits right under the HUD; any spare height goes below it (where first-run hints appear).
  return { ts, w, h, dpr, ox: Math.round((w - bw) / 2), oy: Math.round(topPad + ts * 0.1) };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// The thief's costume (drawing only; never touches the simulation).
let thiefLook: ThiefLook = CLASSIC;
let bagLook: BagLook = BAG_LOOKS[0];
let trailLook: TrailLook = TRAIL_LOOKS[0];
/** Equip the thief's outfit, bag and trail for drawing (cosmetic only). */
export function setLooks(l: { outfit: ThiefLook; bag: BagLook; trail: TrailLook }) {
  thiefLook = l.outfit;
  bagLook = l.bag;
  trailLook = l.trail;
}
export const themeOf = (s: GameState): Theme => THEMES[s.layout.theme];

// ── Room layer cache ─────────────────────────────────────────────────────────
let layer: RoomLayer | null = null;
let layerKey: { grid: Grid; theme: Theme; ts: number; dpr: number } | null = null;
function roomLayer(s: GameState, v: View): RoomLayer {
  const theme = themeOf(s);
  if (!layer || !layerKey || layerKey.grid !== s.grid || layerKey.theme !== theme || layerKey.ts !== v.ts || layerKey.dpr !== v.dpr) {
    layer = buildRoomLayer(s.grid, theme, v.ts, v.dpr);
    layerKey = { grid: s.grid, theme, ts: v.ts, dpr: v.dpr };
  }
  return layer;
}

// Gate slam animation: remember when each gate first appeared.
const gateBorn = new Map<number, number>();
let lastFrame = 0;

export function clearEffects() {
  fxClear();
  gateBorn.clear();
}

/** Floating text in tile units. */
export function addFloat(x: number, y: number, text: string, color: string = INK.gold, big = false) {
  fxFloat(x, y, text, color, big);
}

/** Visual reactions to game events (particles, shake, flashes). Sounds come in Phase 4. */
export function fxForEvent(e: GameEvent, s: GameState) {
  const cx = (i: number) => colOf(s.grid, i) + 0.5;
  const cy = (i: number) => rowOf(s.grid, i) + 0.5;
  switch (e.type) {
    case 'pickup':
      burst(cx(e.tile), cy(e.tile), e.legendary ? 26 : 12, e.legendary ? INK.legend : INK.gold, e.legendary ? 3.5 : 2.4);
      ring(cx(e.tile), cy(e.tile), e.legendary ? INK.legend : INK.gold, e.legendary ? 1.4 : 0.8, 0.35);
      if (e.legendary) flash('255,240,200', 0.14);
      break;
    case 'gateClose':
      burst(cx(e.tile), rowOf(s.grid, e.tile) + 0.95, 8, '#c9b9a0', 1.6, { gravity: 2, square: true });
      burst(cx(e.tile), rowOf(s.grid, e.tile) + 0.9, 5, '#ffd27a', 2.4);
      shake(2.5, 0.12);
      break;
    case 'bribe':
      burst(cx(e.tile), cy(e.tile), 14, INK.gold, 2.8);
      ring(cx(e.tile), cy(e.tile), INK.gold, 0.9, 0.3);
      break;
    case 'dash':
      ring(s.thief.x, s.thief.y, INK.scarfHi, 0.7, 0.25);
      break;
    case 'guardBreak':
      burst(cx(e.tile), cy(e.tile), 18, INK.gate, 3.2, { square: true, gravity: 3 });
      shake(4, 0.18);
      break;
    case 'skylightOpen':
      ring(cx(e.tile), cy(e.tile), INK.sky, 1.6, 0.6);
      break;
    case 'caught':
      ring(s.thief.x, s.thief.y, '#ffffff', 1.5, 0.45);
      burst(s.thief.x, s.thief.y, 16, '#ffffff', 3);
      shake(6, 0.3);
      flash('255,80,90', 0.18);
      break;
  }
}

// ── Main frame ───────────────────────────────────────────────────────────────
export function render(
  ctx: CanvasRenderingContext2D,
  s: GameState,
  v: View,
  stick: StickView,
  now: number,
  alpha: number, // 0..1 progress between the last two ticks
) {
  const dt = Math.min(0.05, Math.max(0, now - lastFrame));
  lastFrame = now;
  const { ts } = v;
  ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
  ctx.fillStyle = INK.bg;
  ctx.fillRect(0, 0, v.w, v.h);
  const sh = shakeOffset(now);
  const ox = v.ox + sh.x;
  const oy = v.oy + sh.y;
  const g = s.grid;
  const theme = themeOf(s);
  const X = (c: number) => ox + c * ts;
  const Y = (r: number) => oy + r * ts;

  const rl = roomLayer(s, v);
  ctx.drawImage(rl.canvas, ox - rl.pad, oy - rl.pad, rl.canvas.width / v.dpr, rl.canvas.height / v.dpr);

  if (s.sky.phase === 'warn' || s.sky.phase === 'open') drawSkylight(ctx, X(colOf(g, s.sky.tile)), Y(rowOf(g, s.sky.tile)), ts, s.sky.phase, s.sky.t, now);

  for (const i of s.treasures) {
    const legendary = i === s.legendaryTile;
    drawTreasure(ctx, X(colOf(g, i)) + ts / 2, Y(rowOf(g, i)) + ts / 2, ts, theme.treasure, legendary, now, i, legendary ? s.nextValue * C.legendaryMultiplier : undefined);
  }

  // Guard position + torch light (light goes under the gates and characters)
  const gx = ox + lerp(s.guard.px, s.guard.x, alpha) * ts;
  const gy = oy + lerp(s.guard.py, s.guard.y, alpha) * ts;
  const ga = Math.atan2(s.guard.fy, s.guard.fx);
  const sleeping = s.guard.delay > 0;
  drawTorchCone(ctx, gx, gy, ts, ga, sleeping ? 0.4 : 1);

  // Gates
  for (const k of [...gateBorn.keys()]) if (!s.gates.has(k)) gateBorn.delete(k);
  for (const p of s.pending) {
    const wob = settings.reducedMotion ? 0 : Math.sin(now * 20) * 0.02;
    drawGate(ctx, X(colOf(g, p.tile)), Y(rowOf(g, p.tile)), ts, {
      value: p.value,
      drop: 0.22 + wob,
      affordable: false,
      breakFrac: 0,
      underAttack: false,
      pending: true,
      t: now,
      seed: p.tile,
    });
  }
  for (const gate of s.gates.values()) {
    if (!gateBorn.has(gate.tile)) gateBorn.set(gate.tile, now);
    const age = now - gateBorn.get(gate.tile)!;
    let drop = 1;
    if (!settings.reducedMotion && age < 0.22) {
      const f = age / 0.14;
      drop = f < 1 ? 0.22 + 0.78 * f * f : 1 - 0.06 * Math.sin(((age - 0.14) / 0.08) * Math.PI);
    }
    drawGate(ctx, X(colOf(g, gate.tile)), Y(rowOf(g, gate.tile)), ts, {
      value: gate.value,
      drop,
      affordable: s.carried >= gate.value,
      breakFrac: Math.min(1, gate.breakT / C.guardBreakTime),
      underAttack: s.guard.breaking === gate.tile,
      pending: false,
      t: now,
      seed: gate.tile,
    });
  }

  drawBribe(ctx, s, X, Y, ts);

  // Characters, lower one drawn last so overlaps look right
  const tx = ox + lerp(s.thief.px, s.thief.x, alpha) * ts;
  const ty = oy + lerp(s.thief.py, s.thief.y, alpha) * ts;
  // trail points are kept relative to the board so screen shake doesn't smear them
  if (s.thief.dashT > 0) trail.push({ x: tx - ox, y: ty - oy, born: now, a: Math.atan2(s.thief.fy, s.thief.fx) });
  while (trail.length && now - trail[0].born > TRAIL_LIFE) trail.shift();
  if (trail.length) {
    ctx.save();
    ctx.translate(ox, oy);
    drawTrail(ctx, trail, now, ts, trailLook);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  const guardMoving = Math.hypot(s.guard.x - s.guard.px, s.guard.y - s.guard.py) > 1e-4;
  const drawT = () =>
    drawThief(ctx, tx, ty, ts, {
      angle: Math.atan2(s.thief.fy, s.thief.fx),
      speed: Math.hypot(s.thief.vx, s.thief.vy) / C.thiefSpeed,
      dashing: s.thief.dashT > 0,
      carried: s.carried,
      t: now,
      look: thiefLook,
      bag: bagLook,
    });
  const drawG = () =>
    drawGuard(ctx, gx, gy, ts, {
      angle: ga,
      speed: guardMoving ? 1 : 0,
      sleeping,
      breaking: s.guard.breaking >= 0,
      recovering: s.guard.recoverT > 0,
      t: now,
    });
  if (gy > ty) {
    drawT();
    drawG();
  } else {
    drawG();
    drawT();
  }
  // dash readiness ring + carried number
  const cdFrac = 1 - s.thief.dashCd / C.dashCooldown;
  ctx.strokeStyle = cdFrac >= 1 ? 'rgba(143,225,255,0.65)' : 'rgba(143,225,255,0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(tx, ty, ts * 0.42, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cdFrac);
  ctx.stroke();
  if (s.carried > 0) label(ctx, String(s.carried), tx, ty - ts * 0.66, ts * 0.3, INK.gold);

  // A remembered (queued) turn: a solid, outlined arrow on that side of the thief until the opening
  // arrives or the turn expires. Shape + position, never colour alone; it fades as it expires.
  if (s.steer.wt > 0) {
    const a = Math.atan2(s.steer.wy, s.steer.wx);
    const k = Math.min(1, s.steer.wt / C.turnBufferTime);
    const base = ts * 0.5;
    const tip = ts * 0.9;
    const half = ts * 0.26;
    const px = (r: number, off: number) => tx + Math.cos(a) * r + Math.cos(a + Math.PI / 2) * off;
    const py = (r: number, off: number) => ty + Math.sin(a) * r + Math.sin(a + Math.PI / 2) * off;
    ctx.globalAlpha = 0.45 + 0.55 * k;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.lineWidth = Math.max(1.5, ts * 0.05);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(px(tip, 0), py(tip, 0));
    ctx.lineTo(px(base, half), py(base, half));
    ctx.lineTo(px(base, -half), py(base, -half));
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Skylight direction arrow when it's far away
  if (s.sky.phase === 'warn' || s.sky.phase === 'open') {
    const sx = X(colOf(g, s.sky.tile)) + ts / 2;
    const sy = Y(rowOf(g, s.sky.tile)) + ts / 2;
    if (Math.hypot(sx - tx, sy - ty) > ts * 2.5) {
      const a = Math.atan2(sy - ty, sx - tx);
      const r0 = ts * 0.78;
      const closing = s.sky.phase === 'open' && s.sky.t < C.skylightClosingCue;
      ctx.fillStyle = closing ? INK.gold : INK.sky;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(tx + Math.cos(a) * (r0 + ts * 0.24), ty + Math.sin(a) * (r0 + ts * 0.24));
      ctx.lineTo(tx + Math.cos(a + 0.35) * r0, ty + Math.sin(a + 0.35) * r0);
      ctx.lineTo(tx + Math.cos(a - 0.35) * r0, ty + Math.sin(a - 0.35) * r0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  drawEffects(ctx, ox, oy, ts, now, dt);

  // Danger vignette: edges warm to red as the guard closes in (a slow heartbeat unless reduced motion)
  if (!sleeping && !s.caught) {
    const d = Math.hypot(s.thief.x - s.guard.x, s.thief.y - s.guard.y);
    if (d < 3.5) {
      let a = Math.pow(1 - d / 3.5, 1.5) * 0.5;
      if (!settings.reducedMotion) a *= 0.8 + 0.2 * Math.sin(now * 7.5);
      const vg = ctx.createRadialGradient(v.w / 2, v.h / 2, Math.min(v.w, v.h) * 0.35, v.w / 2, v.h / 2, Math.max(v.w, v.h) * 0.7);
      vg.addColorStop(0, `rgba(${INK.danger},0)`);
      vg.addColorStop(1, `rgba(${INK.danger},${a})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, v.w, v.h);
    }
  }
  drawFlash(ctx, v.w, v.h, now);

  if (stick.active && stick.kind === 'joystick') {
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(stick.ox, stick.oy, C.stickRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.arc(stick.px, stick.py, 14, 0, Math.PI * 2);
    ctx.fill();
  }
  // Swipe mode draws nothing under the finger: the thief's movement is the feedback.
}

function drawBribe(ctx: CanvasRenderingContext2D, s: GameState, X: (c: number) => number, Y: (r: number) => number, ts: number) {
  if (s.bribe.tile < 0) return;
  const g = s.grid;
  const cx = X(colOf(g, s.bribe.tile)) + ts / 2;
  const cy = Y(rowOf(g, s.bribe.tile)) + ts / 2;
  const rad = ts * 0.5;
  const gate = s.gates.get(s.bribe.tile);
  ctx.lineWidth = Math.max(3, ts * 0.09);
  if (s.bribe.locked) {
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();
    label(ctx, `need ${gate?.value ?? ''}`, cx, cy - ts * 0.8, ts * 0.3, INK.muted);
  } else if (s.bribe.t < C.bribeCueTime) {
    ctx.strokeStyle = 'rgba(255,210,94,0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - ts / 2 + 1, cy - ts / 2 + 1, ts - 2, ts - 2);
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = INK.gold;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, s.bribe.t / bribeTimeFor(gate?.value ?? 1)));
    ctx.stroke();
    // exact cost, large, on the side away from the room edge so it's never clipped
    const ly = cy - ts * 0.85 < ts * 0.5 ? cy + ts * 0.9 : cy - ts * 0.85;
    label(ctx, `−${gate?.value ?? ''}`, cx, ly, ts * 0.46, INK.gold, 1, true);
  }
}

// ── Title background: the museum at night, a torch beam sweeping the room ────
export function renderTitle(ctx: CanvasRenderingContext2D, s: GameState, v: View, now: number) {
  const { ts, ox, oy } = v;
  ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
  ctx.fillStyle = INK.bg;
  ctx.fillRect(0, 0, v.w, v.h);
  const rl = roomLayer(s, v);
  ctx.drawImage(rl.canvas, ox - rl.pad, oy - rl.pad, rl.canvas.width / v.dpr, rl.canvas.height / v.dpr);
  const theme = themeOf(s);
  for (const i of s.treasures) drawTreasure(ctx, ox + (colOf(s.grid, i) + 0.5) * ts, oy + (rowOf(s.grid, i) + 0.5) * ts, ts, theme.treasure, false, now, i);
  const a = settings.reducedMotion ? 0.9 : now * 0.5;
  const gx = ox + s.guard.x * ts;
  const gy = oy + s.guard.y * ts;
  drawTorchCone(ctx, gx, gy, ts, a, 1.2);
  drawGuard(ctx, gx, gy, ts, { angle: a, speed: 0, sleeping: false, breaking: false, recovering: false, t: now });
}

// ── Escape transition ────────────────────────────────────────────────────────
// Drawn over a snapshot of the room just escaped: a burst of light from the skylight, each gate shatters in
// turn (nearest the skylight first), then the next room fades in. The simulation is paused meanwhile.
/**
 * Escape transition: the whole room turns over as ONE panel to reveal the next museum.
 * Timeline: hold (loot banked, light from the skylight) → flip (old room front, new room back).
 * Reduced motion: a short, calm cross-fade instead of the flip.
 */
export interface Flip {
  snap: HTMLCanvasElement; // last frame of the escaped room
  next: HTMLCanvasElement; // first frame of the new room (captured once, when the flip starts)
  nextReady: boolean;
  sky: number; // skylight tile in the old room
  cols: number;
  rows: number;
  elapsed: number;
  hold: number; // seconds before the turn starts
  turn: number; // seconds the turn (or calm fade) takes
  calm: boolean;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** 0 → 1 progress of the turn itself (0 during the hold). */
export const flipProgress = (f: Flip) => Math.max(0, Math.min(1, (f.elapsed - f.hold) / f.turn));

export function renderFlip(ctx: CanvasRenderingContext2D, v: View, f: Flip, drawNext: () => void) {
  const { ts, ox, oy, dpr } = v;
  if (!f.nextReady && f.elapsed >= f.hold) {
    // Render the new room once, off to the side, to use as the back of the panel.
    drawNext();
    f.next.width = ctx.canvas.width;
    f.next.height = ctx.canvas.height;
    f.next.getContext('2d')!.drawImage(ctx.canvas, 0, 0);
    f.nextReady = true;
  }
  const p = flipProgress(f);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // board panel in device pixels (with a little frame margin)
  const pad = ts * 0.45;
  const bx = (ox - pad) * dpr;
  const by = (oy - pad) * dpr;
  const bw = (f.cols * ts + pad * 2) * dpr;
  const bh = (f.rows * ts + pad * 2) * dpr;

  if (p <= 0) {
    ctx.drawImage(f.snap, 0, 0);
  } else if (f.calm) {
    ctx.drawImage(f.snap, 0, 0);
    ctx.globalAlpha = p;
    ctx.drawImage(f.next, 0, 0);
    ctx.globalAlpha = 1;
  } else {
    const a = easeInOut(p) * Math.PI; // 0 → π
    const front = a < Math.PI / 2;
    const src = front ? f.snap : f.next;
    // Everything outside the panel (backdrop) stays put; the panel area turns.
    ctx.drawImage(f.snap, 0, 0);
    ctx.fillStyle = '#07080d';
    ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
    const sx = Math.abs(Math.cos(a)); // horizontal squash
    const lift = 1 + 0.06 * Math.sin(a); // panel rises toward the viewer mid-turn
    const cx = bx + bw / 2;
    const cy = by + bh / 2;
    const w = bw * sx * lift;
    const h = bh * lift;
    if (w > 1) {
      ctx.save();
      ctx.setTransform(sx * lift, 0, 0, lift, cx - (bw / 2) * sx * lift, cy - (bh / 2) * lift);
      ctx.drawImage(src, bx, by, bw, bh, 0, 0, bw, bh);
      // shading darkens the panel as it turns edge-on, plus a moving highlight
      ctx.fillStyle = `rgba(0,0,0,${0.55 * Math.sin(a)})`;
      ctx.fillRect(0, 0, bw, bh);
      ctx.restore();
      ctx.strokeStyle = `rgba(255,207,74,${0.25 + 0.45 * Math.sin(a)})`;
      ctx.lineWidth = 2 * dpr;
      ctx.strokeRect(cx - w / 2, cy - h / 2, w, h);
    }
  }
  // light from the skylight while the loot is banked
  if (p < 0.5) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sp = { x: ox + (f.sky % f.cols) * ts + ts / 2, y: oy + Math.floor(f.sky / f.cols) * ts + ts / 2 };
    const k = Math.min(1, f.elapsed / Math.max(0.01, f.hold));
    const lr = ts * (1 + 4 * easeOut(k));
    const fade = 1 - p * 2;
    const glow = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, lr);
    glow.addColorStop(0, `rgba(205,246,255,${(f.calm ? 0.25 : 0.45) * fade})`);
    glow.addColorStop(1, 'rgba(205,246,255,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = glow;
    ctx.fillRect(sp.x - lr, sp.y - lr, lr * 2, lr * 2);
    ctx.restore();
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
