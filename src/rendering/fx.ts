// Short-lived visual feedback: particles, floating text, screen shake, flashes, dash trail.
// All of it respects reduced motion (no shake or flashes, a third of the particles).
// Positions are in tile units so effects stay put if the view is resized.

import { settings } from '../settings';
import { INK } from './theme';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  life: number;
  size: number;
  color: string;
  gravity: number;
  square: boolean;
}
interface Float {
  x: number;
  y: number;
  text: string;
  color: string;
  born: number;
  big: boolean;
}
interface Ring {
  x: number;
  y: number;
  born: number;
  life: number;
  color: string;
  max: number;
}

const particles: Particle[] = [];
const floats: Float[] = [];
const rings: Ring[] = [];
export const trail: { x: number; y: number; born: number; a: number }[] = [];
let shakeUntil = 0;
let shakeMag = 0;
let flashUntil = 0;
let flashColor = '255,255,255';
const MAX_PARTICLES = 220;

const now = () => performance.now() / 1000;

export function clearEffects() {
  particles.length = 0;
  floats.length = 0;
  rings.length = 0;
  trail.length = 0;
  shakeUntil = 0;
  flashUntil = 0;
}

export function burst(x: number, y: number, n: number, color: string, speed = 2.5, opts: Partial<Particle> = {}) {
  const count = settings.reducedMotion ? Math.ceil(n / 3) : n;
  const t = now();
  for (let k = 0; k < count && particles.length < MAX_PARTICLES; k++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.4 + Math.random() * 0.8);
    particles.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      born: t,
      life: 0.35 + Math.random() * 0.35,
      size: 0.05 + Math.random() * 0.05,
      color,
      gravity: 0,
      square: false,
      ...opts,
    });
  }
}

export function addFloat(x: number, y: number, text: string, color: string = INK.gold, big = false) {
  floats.push({ x, y, text, color, born: now(), big });
}

export function ring(x: number, y: number, color: string, max = 1, life = 0.4) {
  if (settings.reducedMotion) life *= 0.6;
  rings.push({ x, y, born: now(), life, color, max });
}

export function shake(mag: number, dur: number) {
  if (settings.reducedMotion) return;
  shakeMag = Math.max(shakeMag * (now() < shakeUntil ? 1 : 0), mag);
  shakeUntil = Math.max(shakeUntil, now() + dur);
}

export function flash(color: string, dur = 0.12) {
  if (settings.reducedMotion) return;
  flashColor = color;
  flashUntil = now() + dur;
}

/** Current shake offset in CSS px. */
export function shakeOffset(t: number): { x: number; y: number } {
  if (t >= shakeUntil) return { x: 0, y: 0 };
  return { x: (Math.random() - 0.5) * 2 * shakeMag, y: (Math.random() - 0.5) * 2 * shakeMag };
}

/** Draw world-space effects (particles, rings, floats). ctx is already transformed to CSS px. */
export function drawEffects(ctx: CanvasRenderingContext2D, ox: number, oy: number, ts: number, t: number, dt: number) {
  for (let k = particles.length - 1; k >= 0; k--) {
    const p = particles[k];
    const age = t - p.born;
    if (age > p.life) {
      particles.splice(k, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
    p.vx *= 1 - 3 * dt;
    p.vy *= 1 - 3 * dt;
    const f = 1 - age / p.life;
    ctx.globalAlpha = f;
    ctx.fillStyle = p.color;
    const r = p.size * ts * (0.5 + 0.5 * f);
    if (p.square) ctx.fillRect(ox + p.x * ts - r, oy + p.y * ts - r, r * 2, r * 2);
    else {
      ctx.beginPath();
      ctx.arc(ox + p.x * ts, oy + p.y * ts, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (let k = rings.length - 1; k >= 0; k--) {
    const r = rings[k];
    const age = t - r.born;
    if (age > r.life) {
      rings.splice(k, 1);
      continue;
    }
    const f = age / r.life;
    ctx.globalAlpha = 1 - f;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = Math.max(2, ts * 0.08 * (1 - f));
    ctx.beginPath();
    ctx.arc(ox + r.x * ts, oy + r.y * ts, ts * r.max * (0.3 + 0.7 * easeOut(f)), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (let k = floats.length - 1; k >= 0; k--) {
    const f = floats[k];
    const age = t - f.born;
    const life = f.big ? 1.3 : 0.9;
    if (age > life) {
      floats.splice(k, 1);
      continue;
    }
    const rise = settings.reducedMotion ? 0.3 : 0.9;
    const pop = settings.reducedMotion ? 1 : Math.min(1, 0.6 + age * 4);
    ctx.globalAlpha = Math.min(1, 2 * (1 - age / life));
    const size = ts * (f.big ? 0.55 : 0.42) * pop;
    ctx.font = `800 ${Math.round(size)}px Nunito, system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const x = ox + f.x * ts;
    const y = oy + (f.y - easeOut(Math.min(1, age / life)) * rise) * ts;
    ctx.lineWidth = Math.max(3, size * 0.18);
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(f.text, x, y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, x, y);
  }
  ctx.globalAlpha = 1;
}

/** Full-screen flash overlay (skipped in reduced motion). */
export function drawFlash(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  if (t >= flashUntil) return;
  ctx.fillStyle = `rgba(${flashColor},${Math.min(0.35, (flashUntil - t) * 3)})`;
  ctx.fillRect(0, 0, w, h);
}

export const easeOut = (f: number) => 1 - (1 - f) * (1 - f);
