// Characters, treasures, gates and the skylight, drawn procedurally (no image files, so the game stays one
// small HTML file). Coordinates are CSS px; `ts` is the tile size. Every state that matters is shown by
// shape or symbol as well as colour.

import { CONFIG as C } from '../config';
import { settings } from '../settings';
import { INK, type TreasureShape } from './theme';

const TAU = Math.PI * 2;

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string, stroke?: string, lw = 1) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

export function shadow(ctx: CanvasRenderingContext2D, x: number, y: number, ts: number, scale = 1) {
  ellipse(ctx, x + ts * 0.04, y + ts * 0.16, ts * 0.3 * scale, ts * 0.17 * scale, 'rgba(0,0,0,0.38)');
}

// ── Thief ────────────────────────────────────────────────────────────────────
export interface ThiefPose {
  angle: number; // facing
  speed: number; // 0..1 of normal speed (can exceed during dash)
  dashing: boolean;
  carried: number;
  t: number;
}

export function drawThief(ctx: CanvasRenderingContext2D, x: number, y: number, ts: number, p: ThiefPose) {
  const calm = settings.reducedMotion;
  const moving = p.speed > 0.15;
  shadow(ctx, x, y, ts, 0.95);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(p.angle);
  const breathe = moving || calm ? 1 : 1 + 0.035 * Math.sin(p.t * 3);
  const stretch = p.dashing ? 1.18 : 1;
  ctx.scale(stretch * breathe, breathe / Math.sqrt(stretch));
  const u = ts; // shorthand

  // feet (alternate while running)
  const stride = moving ? Math.sin(p.t * 16) * u * 0.1 * Math.min(1.3, p.speed) : 0;
  ellipse(ctx, stride, -u * 0.13, u * 0.09, u * 0.06, '#0d0e14');
  ellipse(ctx, -stride, u * 0.13, u * 0.09, u * 0.06, '#0d0e14');

  // loot sack on the back grows with what you carry (greed you can see)
  if (p.carried > 0) {
    const r = u * (0.1 + 0.11 * Math.min(1, Math.sqrt(p.carried) / 7));
    ellipse(ctx, -u * 0.22 - r * 0.6, 0, r, r * 0.92, '#8a5a2b', '#3d2510', 1.5);
    ctx.fillStyle = INK.gold;
    ctx.beginPath();
    ctx.arc(-u * 0.22 - r * 0.6, 0, r * 0.32, 0, TAU);
    ctx.fill();
  }

  // scarf tail flowing behind
  const wave = calm ? 0 : Math.sin(p.t * (moving ? 18 : 4)) * u * (moving ? 0.07 : 0.03);
  const len = u * (moving ? 0.48 : 0.3) * (p.dashing ? 1.4 : 1);
  ctx.strokeStyle = INK.scarf;
  ctx.lineCap = 'round';
  ctx.lineWidth = u * 0.09;
  ctx.beginPath();
  ctx.moveTo(-u * 0.05, u * 0.05);
  ctx.quadraticCurveTo(-len * 0.6, u * 0.1 + wave, -len, u * 0.04 - wave);
  ctx.stroke();

  // body, with a cool rim light so the dark outfit still pops off dark floors
  ellipse(ctx, 0, 0, u * 0.25, u * 0.3, INK.thief, '#8fa6d8', Math.max(1.5, u * 0.04));
  ellipse(ctx, u * 0.03, -u * 0.08, u * 0.1, u * 0.07, INK.thiefHi);
  // scarf wrap around the neck
  ctx.lineWidth = u * 0.08;
  ctx.strokeStyle = INK.scarf;
  ctx.beginPath();
  ctx.arc(u * 0.02, 0, u * 0.17, Math.PI * 0.55, Math.PI * 1.45);
  ctx.stroke();
  ctx.strokeStyle = INK.scarfHi;
  ctx.lineWidth = u * 0.025;
  ctx.beginPath();
  ctx.arc(u * 0.02, 0, u * 0.19, Math.PI * 0.75, Math.PI * 1.05);
  ctx.stroke();
  ctx.lineCap = 'butt';

  // head: dark beanie, a sliver of face at the front, masked eyes looking where you're going
  ellipse(ctx, u * 0.06, 0, u * 0.17, u * 0.17, '#1b1c26', '#05060a', 1.2);
  ctx.fillStyle = INK.skin;
  ctx.beginPath();
  ctx.arc(u * 0.06, 0, u * 0.17, -1.0, 1.0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#101118'; // mask band
  ctx.fillRect(u * 0.12, -u * 0.15, u * 0.09, u * 0.3);
  for (const s of [-1, 1]) {
    ellipse(ctx, u * 0.165, s * u * 0.07, u * 0.05, u * 0.042, '#ffffff');
    ellipse(ctx, u * 0.185, s * u * 0.07, u * 0.022, u * 0.022, '#0b0b10');
  }
  ctx.restore();
}

// ── Guard ────────────────────────────────────────────────────────────────────
export interface GuardPose {
  angle: number;
  speed: number; // 0..1
  sleeping: boolean; // start-of-room delay
  breaking: boolean;
  recovering: boolean;
  t: number;
}

export function drawGuard(ctx: CanvasRenderingContext2D, x: number, y: number, ts: number, p: GuardPose) {
  const calm = settings.reducedMotion;
  const moving = p.speed > 0.1 && !p.sleeping;
  const u = ts;
  const jitter = p.breaking && !calm ? Math.sin(p.t * 40) * u * 0.015 : 0;
  shadow(ctx, x, y, ts, 1.15);
  ctx.save();
  ctx.translate(x + jitter, y);
  ctx.rotate(p.angle);
  const lean = moving ? u * 0.05 : p.recovering ? u * 0.07 : 0;

  // legs
  const stride = moving ? Math.sin(p.t * 11) * u * 0.1 : 0;
  ellipse(ctx, stride, -u * 0.15, u * 0.1, u * 0.07, '#0e1424');
  ellipse(ctx, -stride, u * 0.15, u * 0.1, u * 0.07, '#0e1424');

  // body: broad uniform with shoulder boards and a belt
  ellipse(ctx, 0, 0, u * 0.27, u * 0.36, INK.guard, '#9db4e8', Math.max(1.5, u * 0.035));
  ellipse(ctx, -u * 0.02, -u * 0.24, u * 0.09, u * 0.07, INK.guardHi);
  ellipse(ctx, -u * 0.02, u * 0.24, u * 0.09, u * 0.07, INK.guardHi);
  ctx.fillStyle = '#121a2e';
  ctx.fillRect(-u * 0.2, -u * 0.035, u * 0.06, u * 0.07);

  // arms: the left one swings a baton when breaking a gate; the right holds the flashlight
  const swing = p.breaking ? (calm ? 0.5 : 0.5 + 0.5 * Math.sin(p.t * 16)) : 0;
  const lx = u * (0.18 + 0.16 * swing);
  ellipse(ctx, lx, -u * 0.3, u * 0.07, u * 0.07, INK.skin, '#7a5236', 1);
  if (p.breaking) {
    ctx.strokeStyle = '#191919';
    ctx.lineWidth = u * 0.06;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lx, -u * 0.3);
    ctx.lineTo(lx + u * 0.2, -u * 0.22 + swing * u * 0.08);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
  // flashlight
  ctx.fillStyle = '#3a3f4a';
  ctx.fillRect(u * 0.2, u * 0.2, u * 0.22, u * 0.08);
  ellipse(ctx, u * 0.43, u * 0.24, u * 0.03, u * 0.06, INK.torch);
  ellipse(ctx, u * 0.2, u * 0.26, u * 0.07, u * 0.07, INK.skin, '#7a5236', 1);

  // head: peaked cap with a gold badge, face and moustache toward the front
  ctx.translate(lean, 0);
  ellipse(ctx, u * 0.05, 0, u * 0.19, u * 0.19, INK.skin, '#7a5236', 1.2);
  ctx.fillStyle = '#16264a';
  ctx.beginPath();
  ctx.ellipse(u * 0.02, 0, u * 0.17, u * 0.2, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#0c1630'; // brim
  ctx.beginPath();
  ctx.ellipse(u * 0.16, 0, u * 0.07, u * 0.17, 0, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  ellipse(ctx, u * 0.1, 0, u * 0.04, u * 0.04, INK.badge);
  if (!p.sleeping) {
    for (const s of [-1, 1]) {
      ellipse(ctx, u * 0.2, s * u * 0.07, u * 0.032, u * 0.028, '#ffffff');
      ellipse(ctx, u * 0.215, s * u * 0.07, u * 0.016, u * 0.016, '#111');
    }
    // angry brows while chasing
    if (moving || p.breaking) {
      ctx.strokeStyle = '#2a1a10';
      ctx.lineWidth = u * 0.025;
      ctx.beginPath();
      ctx.moveTo(u * 0.17, -u * 0.12);
      ctx.lineTo(u * 0.2, -u * 0.04);
      ctx.moveTo(u * 0.17, u * 0.12);
      ctx.lineTo(u * 0.2, u * 0.04);
      ctx.stroke();
    }
  } else {
    ctx.strokeStyle = '#2a1a10';
    ctx.lineWidth = u * 0.02;
    ctx.beginPath();
    ctx.moveTo(u * 0.2, -u * 0.1);
    ctx.lineTo(u * 0.2, -u * 0.04);
    ctx.moveTo(u * 0.2, u * 0.04);
    ctx.lineTo(u * 0.2, u * 0.1);
    ctx.stroke();
  }
  ctx.fillStyle = '#5a3a22'; // moustache
  ctx.beginPath();
  ctx.ellipse(u * 0.24, 0, u * 0.025, u * 0.08, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  // status marks above his head (upright, not rotated)
  if (p.sleeping) {
    const bob = calm ? 0 : (p.t * 0.8) % 1;
    label(ctx, 'z', x + u * 0.28, y - u * (0.4 + bob * 0.25), u * 0.26, INK.muted, 1 - bob * 0.5);
    label(ctx, 'z', x + u * 0.42, y - u * (0.6 + bob * 0.25), u * 0.2, INK.muted, 0.6 - bob * 0.4);
  } else if (p.recovering) {
    for (let k = 0; k < 3; k++) {
      const a = (calm ? 0 : p.t * 6) + (k * TAU) / 3;
      star(ctx, x + Math.cos(a) * u * 0.22, y - u * 0.42 + Math.sin(a) * u * 0.07, u * 0.06, '#ffe27a');
    }
  } else if (p.breaking && (calm || Math.floor(p.t * 5) % 2 === 0)) {
    label(ctx, '!', x, y - u * 0.58, u * 0.42, '#ff9a3c', 1, true);
  }
}

/** Flashlight cone in front of the guard. */
export function drawTorchCone(ctx: CanvasRenderingContext2D, x: number, y: number, ts: number, angle: number, strength = 1) {
  const len = ts * 2.8;
  const g = ctx.createRadialGradient(x, y, ts * 0.2, x, y, len);
  g.addColorStop(0, `rgba(255,240,190,${0.26 * strength})`);
  g.addColorStop(0.6, `rgba(255,240,190,${0.1 * strength})`);
  g.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x + Math.cos(angle) * ts * 0.35, y + Math.sin(angle) * ts * 0.35);
  ctx.arc(x, y, len, angle - 0.42, angle + 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ── Treasure ─────────────────────────────────────────────────────────────────
export function drawTreasure(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ts: number,
  shape: TreasureShape,
  legendary: boolean,
  t: number,
  seed: number,
  value?: number,
) {
  const calm = settings.reducedMotion;
  const bob = calm ? 0 : Math.sin(t * 3 + seed) * ts * 0.04;
  const k = ts * (legendary ? 0.36 : 0.26);
  // glow pool on the floor
  const pool = ctx.createRadialGradient(x, y + ts * 0.1, 0, x, y + ts * 0.1, ts * (legendary ? 0.95 : 0.6));
  pool.addColorStop(0, legendary ? 'rgba(255,246,214,0.45)' : 'rgba(255,200,70,0.32)');
  pool.addColorStop(1, 'rgba(255,200,70,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = pool;
  ctx.fillRect(x - ts, y - ts, ts * 2, ts * 2);
  ctx.restore();
  ellipse(ctx, x, y + k * 0.85, k * 0.75, k * 0.22, 'rgba(0,0,0,0.35)');

  if (legendary) {
    // slow rotating rays
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.rotate(calm ? 0 : t * 0.7);
    ctx.fillStyle = 'rgba(255,246,214,0.22)';
    for (let a = 0; a < 6; a++) {
      ctx.rotate(TAU / 6);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(k * 1.9, -k * 0.18);
      ctx.lineTo(k * 1.9, k * 0.18);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    drawLegendaryGem(ctx, x, y + bob, k);
    if (value !== undefined) tag(ctx, x, y - ts * 0.62 + bob, String(value), ts);
  } else drawArtifact(ctx, x, y + bob, k, shape);

  // periodic glint
  const cycle = (t + seed * 0.37) % 2.2;
  if (cycle < 0.25 && !calm) star(ctx, x + k * 0.55, y - k * 0.55 + bob, ts * 0.09 * Math.sin((cycle / 0.25) * Math.PI), '#ffffff');
}

function drawArtifact(ctx: CanvasRenderingContext2D, x: number, y: number, k: number, shape: TreasureShape) {
  const gold = ctx.createLinearGradient(x - k, y - k, x + k, y + k);
  gold.addColorStop(0, INK.goldHi);
  gold.addColorStop(0.5, INK.gold);
  gold.addColorStop(1, INK.goldLo);
  ctx.fillStyle = gold;
  ctx.strokeStyle = '#6b4708';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  switch (shape) {
    case 'chalice':
      ctx.moveTo(x - k * 0.75, y - k * 0.7);
      ctx.lineTo(x + k * 0.75, y - k * 0.7);
      ctx.quadraticCurveTo(x + k * 0.7, y + k * 0.05, x + k * 0.12, y + k * 0.2);
      ctx.lineTo(x + k * 0.12, y + k * 0.55);
      ctx.lineTo(x + k * 0.5, y + k * 0.75);
      ctx.lineTo(x - k * 0.5, y + k * 0.75);
      ctx.lineTo(x - k * 0.12, y + k * 0.55);
      ctx.lineTo(x - k * 0.12, y + k * 0.2);
      ctx.quadraticCurveTo(x - k * 0.7, y + k * 0.05, x - k * 0.75, y - k * 0.7);
      ctx.fill();
      ctx.stroke();
      ellipse(ctx, x, y - k * 0.3, k * 0.16, k * 0.16, '#d4243f');
      break;
    case 'crown':
      ctx.moveTo(x - k * 0.85, y + k * 0.55);
      ctx.lineTo(x - k * 0.85, y - k * 0.5);
      ctx.lineTo(x - k * 0.42, y - k * 0.05);
      ctx.lineTo(x, y - k * 0.75);
      ctx.lineTo(x + k * 0.42, y - k * 0.05);
      ctx.lineTo(x + k * 0.85, y - k * 0.5);
      ctx.lineTo(x + k * 0.85, y + k * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ellipse(ctx, x, y + k * 0.25, k * 0.15, k * 0.15, '#d4243f');
      ellipse(ctx, x - k * 0.5, y + k * 0.25, k * 0.11, k * 0.11, '#2fb86a');
      ellipse(ctx, x + k * 0.5, y + k * 0.25, k * 0.11, k * 0.11, '#2f7fe0');
      break;
    case 'gem':
      ctx.moveTo(x, y - k * 0.85);
      ctx.lineTo(x + k * 0.8, y - k * 0.1);
      ctx.lineTo(x, y + k * 0.85);
      ctx.lineTo(x - k * 0.8, y - k * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#4fb4ff';
      ctx.beginPath();
      ctx.moveTo(x, y - k * 0.5);
      ctx.lineTo(x + k * 0.42, y - k * 0.08);
      ctx.lineTo(x, y + k * 0.45);
      ctx.lineTo(x - k * 0.42, y - k * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillRect(x - k * 0.15, y - k * 0.3, k * 0.12, k * 0.12);
      break;
    case 'egg':
      ctx.ellipse(x, y, k * 0.62, k * 0.82, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#2f7fe0';
      ctx.lineWidth = Math.max(1.5, k * 0.14);
      ctx.beginPath();
      ctx.moveTo(x - k * 0.6, y);
      ctx.lineTo(x + k * 0.6, y);
      ctx.stroke();
      ellipse(ctx, x, y, k * 0.13, k * 0.13, '#d4243f');
      break;
    default: // bars
      for (const [dx, dy] of [[-0.45, 0.35], [0.45, 0.35], [0, -0.2]]) {
        ctx.beginPath();
        ctx.moveTo(x + (dx - 0.42) * k, y + (dy + 0.25) * k);
        ctx.lineTo(x + (dx - 0.28) * k, y + (dy - 0.25) * k);
        ctx.lineTo(x + (dx + 0.28) * k, y + (dy - 0.25) * k);
        ctx.lineTo(x + (dx + 0.42) * k, y + (dy + 0.25) * k);
        ctx.closePath();
        ctx.fillStyle = gold;
        ctx.fill();
        ctx.stroke();
      }
  }
}

function drawLegendaryGem(ctx: CanvasRenderingContext2D, x: number, y: number, k: number) {
  // A large brilliant-cut diamond in a gold setting
  ctx.fillStyle = INK.gold;
  ctx.strokeStyle = '#6b4708';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(x, y + k * 0.15, k * 0.95, k * 0.42, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  const g = ctx.createLinearGradient(x - k, y - k, x + k, y + k);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.45, '#d8f4ff');
  g.addColorStop(1, '#8fc9ff');
  ctx.fillStyle = g;
  ctx.strokeStyle = '#5d8fb8';
  ctx.beginPath();
  ctx.moveTo(x - k * 0.75, y - k * 0.25);
  ctx.lineTo(x - k * 0.4, y - k * 0.75);
  ctx.lineTo(x + k * 0.4, y - k * 0.75);
  ctx.lineTo(x + k * 0.75, y - k * 0.25);
  ctx.lineTo(x, y + k * 0.75);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - k * 0.75, y - k * 0.25);
  ctx.lineTo(x + k * 0.75, y - k * 0.25);
  ctx.moveTo(x - k * 0.4, y - k * 0.75);
  ctx.lineTo(x - k * 0.2, y - k * 0.25);
  ctx.lineTo(x, y + k * 0.75);
  ctx.lineTo(x + k * 0.2, y - k * 0.25);
  ctx.lineTo(x + k * 0.4, y - k * 0.75);
  ctx.stroke();
}

// ── Gates ────────────────────────────────────────────────────────────────────
export interface GateLook {
  value: number;
  drop: number; // 0 = shutter up, 1 = fully closed
  affordable: boolean;
  breakFrac: number; // 0..1 damage
  underAttack: boolean;
  pending: boolean;
  t: number;
  seed: number;
}

export function drawGate(ctx: CanvasRenderingContext2D, x: number, y: number, ts: number, g: GateLook) {
  const calm = settings.reducedMotion;
  const post = Math.max(3, ts * 0.1);
  const jx = g.underAttack && !calm ? Math.sin(g.t * 40) * ts * 0.02 : 0;
  ctx.save();
  ctx.translate(jx, 0);
  // housing at the top + posts
  ctx.fillStyle = '#2a2d36';
  ctx.fillRect(x, y, post, ts);
  ctx.fillRect(x + ts - post, y, post, ts);
  ctx.fillStyle = '#1b1d24';
  ctx.fillRect(x, y, ts, ts * 0.12);
  ctx.fillStyle = '#5b606c';
  for (const bx of [x + post / 2, x + ts - post / 2]) {
    ctx.beginPath();
    ctx.arc(bx, y + ts * 0.3, Math.max(1, ts * 0.025), 0, TAU);
    ctx.arc(bx, y + ts * 0.75, Math.max(1, ts * 0.025), 0, TAU);
    ctx.fill();
  }
  // shutter slats
  const sx = x + post;
  const sw = ts - post * 2;
  const sh = (ts - ts * 0.12) * Math.max(0, Math.min(1.06, g.drop));
  const sy = y + ts * 0.12;
  if (sh > 0) {
    const grad = ctx.createLinearGradient(sx, 0, sx + sw, 0);
    grad.addColorStop(0, INK.gateDark);
    grad.addColorStop(0.18, INK.gate);
    grad.addColorStop(0.5, INK.gateHi);
    grad.addColorStop(0.82, INK.gate);
    grad.addColorStop(1, INK.gateDark);
    ctx.fillStyle = grad;
    ctx.globalAlpha = g.pending ? 0.75 : 1;
    ctx.fillRect(sx, sy, sw, sh);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (let k = ts * 0.13; k < sh - 2; k += ts * 0.13) ctx.fillRect(sx, sy + k, sw, Math.max(1, ts * 0.025));
    // hazard stripes on the bottom bar
    const bh = Math.min(sh, ts * 0.1);
    const by = sy + sh - bh;
    ctx.fillStyle = INK.hazard;
    ctx.fillRect(sx, by, sw, bh);
    ctx.save();
    ctx.beginPath();
    ctx.rect(sx, by, sw, bh);
    ctx.clip();
    ctx.fillStyle = '#16161a';
    for (let k = -bh; k < sw + bh; k += bh * 1.6) {
      ctx.beginPath();
      ctx.moveTo(sx + k, by + bh);
      ctx.lineTo(sx + k + bh * 0.8, by + bh);
      ctx.lineTo(sx + k + bh * 1.6, by);
      ctx.lineTo(sx + k + bh * 0.8, by);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  // cracks grow with damage
  if (g.breakFrac > 0) {
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = Math.max(1, ts * 0.03);
    ctx.beginPath();
    const cx = x + ts * (0.35 + 0.3 * ((g.seed * 7) % 10) / 10);
    const cy = y + ts * 0.3;
    const n = 2 + Math.floor(g.breakFrac * 4);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI + 0.3;
      let px = cx;
      let py = cy;
      ctx.moveTo(px, py);
      for (let s = 1; s <= 3; s++) {
        px += Math.cos(a + (s % 2 ? 0.4 : -0.4)) * ts * 0.12 * g.breakFrac;
        py += Math.sin(a + (s % 2 ? 0.4 : -0.4)) * ts * 0.14 * g.breakFrac;
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
    // damage bar above the gate
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(x + 3, y - 7, ts - 6, 5);
    ctx.fillStyle = '#ff9a3c';
    ctx.fillRect(x + 3, y - 7, (ts - 6) * g.breakFrac, 5);
  }
  if (g.underAttack) {
    const pulse = calm ? 1 : 0.5 + 0.5 * Math.sin(g.t * 14);
    ctx.strokeStyle = `rgba(255,154,60,${0.45 + 0.5 * pulse})`;
    ctx.lineWidth = 3;
    ctx.strokeRect(x - 2, y - 2, ts + 4, ts + 4);
  }
  // value badge: gold disc = you can afford it right now
  const r = ts * 0.25;
  const bx = x + ts / 2;
  const by = y + ts * 0.55;
  ctx.globalAlpha = g.pending ? 0.85 : 1;
  ellipse(ctx, bx, by, r, r, g.affordable ? INK.gold : '#3a0d13', g.affordable ? '#fff0a8' : '#ffffff', Math.max(1.5, ts * 0.04));
  label(ctx, String(g.value), bx, by, ts * (g.value >= 100 ? 0.26 : 0.34), g.affordable ? '#2a1a00' : '#ffffff', 1, false);
  ctx.globalAlpha = 1;
  ctx.restore();
}

// ── Skylight ─────────────────────────────────────────────────────────────────
export function drawSkylight(ctx: CanvasRenderingContext2D, x: number, y: number, ts: number, phase: 'warn' | 'open', timeLeft: number, t: number) {
  const calm = settings.reducedMotion;
  const cx = x + ts / 2;
  const cy = y + ts / 2;
  if (phase === 'open') {
    const beam = ctx.createRadialGradient(cx, cy, ts * 0.1, cx, cy, ts * 1.8);
    beam.addColorStop(0, 'rgba(205,246,255,0.65)');
    beam.addColorStop(0.4, 'rgba(205,246,255,0.18)');
    beam.addColorStop(1, 'rgba(205,246,255,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = beam;
    ctx.fillRect(cx - ts * 1.8, cy - ts * 1.8, ts * 3.6, ts * 3.6);
    ctx.restore();
    ctx.fillStyle = INK.sky;
    ctx.fillRect(x + 3, y + 3, ts - 6, ts - 6);
    panes(ctx, x, y, ts, 'rgba(11,58,72,0.45)');
    // rope dropping from above, with an up arrow
    ctx.strokeStyle = '#8a6a3a';
    ctx.lineWidth = Math.max(2, ts * 0.05);
    ctx.beginPath();
    ctx.moveTo(cx + ts * 0.2, y + 3);
    ctx.quadraticCurveTo(cx + ts * 0.32, cy, cx + ts * 0.22, y + ts - 6);
    ctx.stroke();
    label(ctx, '↑', cx - ts * 0.08, cy, ts * 0.5, INK.skyDeep, 1, true);
    // Closing: dark shutters slide in from both sides over the last skylightClosingCue seconds
    const closing = timeLeft < C.skylightClosingCue;
    if (closing) {
      const k = 1 - timeLeft / C.skylightClosingCue; // 0 → 1
      const w = (ts / 2 - 3) * k * 0.85;
      ctx.fillStyle = 'rgba(40,24,10,0.85)';
      ctx.fillRect(x + 3, y + 3, w, ts - 6);
      ctx.fillRect(x + ts - 3 - w, y + 3, w, ts - 6);
      ctx.strokeStyle = INK.gold;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 3 + w, y + 3);
      ctx.lineTo(x + 3 + w, y + ts - 3);
      ctx.moveTo(x + ts - 3 - w, y + 3);
      ctx.lineTo(x + ts - 3 - w, y + ts - 3);
      ctx.stroke();
    }
    // time ring (drains clockwise; amber and blinking while closing)
    const frac = Math.max(0, Math.min(1, timeLeft / C.skylightOpenTime));
    const blinkOff = closing && !calm && Math.floor(t * 5) % 2 === 1;
    ctx.strokeStyle = 'rgba(205,246,255,0.25)';
    ctx.lineWidth = Math.max(3, ts * (closing ? 0.11 : 0.08));
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.62, 0, TAU);
    ctx.stroke();
    if (!blinkOff) {
      ctx.strokeStyle = closing ? INK.gold : INK.sky;
      ctx.beginPath();
      ctx.arc(cx, cy, ts * 0.62, -Math.PI / 2, -Math.PI / 2 + TAU * frac);
      ctx.stroke();
    }
  } else {
    // Warning: the glass gathers light as the opening nears (no numbers on screen)
    const k = Math.max(0, Math.min(1, 1 - timeLeft / C.skylightWarnTime));
    const blink = calm ? true : Math.floor(t * 6) % 2 === 0;
    ctx.fillStyle = `rgba(205,246,255,${0.08 + 0.32 * k})`;
    ctx.fillRect(x + 3, y + 3, ts - 6, ts - 6);
    panes(ctx, x, y, ts, 'rgba(205,246,255,0.35)');
    ctx.setLineDash([ts * 0.15, ts * 0.1]);
    ctx.strokeStyle = blink ? INK.sky : 'rgba(205,246,255,0.4)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 3, y + 3, ts - 6, ts - 6);
    ctx.setLineDash([]);
  }
}

function panes(ctx: CanvasRenderingContext2D, x: number, y: number, ts: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, ts * 0.03);
  ctx.beginPath();
  ctx.moveTo(x + ts / 2, y + 4);
  ctx.lineTo(x + ts / 2, y + ts - 4);
  ctx.moveTo(x + 4, y + ts / 2);
  ctx.lineTo(x + ts - 4, y + ts / 2);
  ctx.stroke();
}

// ── Small helpers ────────────────────────────────────────────────────────────
export function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  if (r <= 0.2) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const rr = k % 2 ? r * 0.3 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

/** Value tag (dark pill) above legendary treasure. */
function tag(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, ts: number) {
  const size = ts * 0.28;
  ctx.font = `900 ${Math.round(size)}px system-ui, -apple-system, sans-serif`;
  const w = ctx.measureText(text).width + size * 0.8;
  const h = size * 1.3;
  ctx.fillStyle = 'rgba(10,10,16,0.85)';
  roundRect(ctx, x - w / 2, y - h / 2, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = INK.gold;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  label(ctx, text, x, y, size, INK.legend, 1, false);
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, alpha = 1, outline = true) {
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = `900 ${Math.round(size)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (outline) {
    ctx.lineWidth = Math.max(2, size * 0.16);
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.strokeText(text, x, y + size * 0.04);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y + size * 0.04);
  ctx.globalAlpha = 1;
}
