// Results illustration: the moment of capture. Inside a dark gallery, the guard's flashlight lands on the thief,
// who throws their hands up; the loot bag hits the floor and the coins roll toward the guard's boots.
// The frame behind the thief is empty (that was the painting). Plays once in about a second, then holds
// still and stops drawing. Reduced motion: the final frame only.
import { drawBag } from './sprites';
import { drawSideHead, limb, shade, shadowEllipse } from './home';
import { INK } from './theme';
import type { BagLook, ThiefLook } from './outfits';

const TAU = Math.PI * 2;
const ease = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

export interface CaughtShot {
  look: ThiefLook;
  bag: BagLook;
  lost: number; // loot dropped (sets how many coins spill)
  seed: number; // coin layout
}

function rand(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function frame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, empty: boolean) {
  ctx.fillStyle = '#8a6420';
  ctx.fillRect(x - 5, y - 5, w + 10, h + 10);
  ctx.fillStyle = '#c99a3c';
  ctx.fillRect(x - 5, y - 5, w + 10, 2);
  ctx.fillStyle = empty ? '#2a2024' : '#1b2a2e';
  ctx.fillRect(x, y, w, h);
  if (empty) {
    // a pale patch where the painting used to hang, and the hook
    ctx.strokeStyle = 'rgba(244,236,216,0.12)';
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
    ctx.setLineDash([]);
  } else {
    // a little landscape: hills and a sun
    ctx.fillStyle = '#2f4a3c';
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.quadraticCurveTo(x + w * 0.3, y + h * 0.45, x + w * 0.6, y + h * 0.7);
    ctx.quadraticCurveTo(x + w * 0.8, y + h * 0.55, x + w, y + h * 0.65);
    ctx.lineTo(x + w, y + h);
    ctx.fill();
    ctx.fillStyle = '#c98a4a';
    ctx.beginPath();
    ctx.arc(x + w * 0.72, y + h * 0.3, h * 0.1, 0, TAU);
    ctx.fill();
  }
}

/** The thief standing, hands going up (0 = down, 1 = up), facing right. */
function drawThiefUp(ctx: CanvasRenderingContext2D, x: number, g: number, u: number, L: ThiefLook, up: number, hop: number) {
  const P = (dx: number, dy: number): [number, number] => [x + dx * u, g - (dy + hop) * u];
  const dark = '#0b0c12';
  shadowEllipse(ctx, x, g, u * 0.2 * (1 - hop * 2));
  if (L.tail === 'cape') {
    ctx.fillStyle = L.lining ?? L.body;
    ctx.beginPath();
    ctx.moveTo(...P(-0.02, 0.8));
    ctx.quadraticCurveTo(...P(-0.24, 0.6), ...P(-0.2, 0.18 + 0.1 * (1 - (L.capeLen ?? 1))));
    ctx.lineTo(...P(0.02, 0.3));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = L.signal;
    ctx.lineWidth = Math.max(2, u * 0.022);
    ctx.stroke();
  }
  // legs and shoes
  limb(ctx, [...P(-0.03, 0.42), ...P(-0.08, 0.04)], u * 0.1, shade(L.body, -0.25));
  limb(ctx, [...P(0.03, 0.42), ...P(0.08, 0.04)], u * 0.1, L.body);
  ctx.fillStyle = dark;
  for (const [fx, d] of [[-0.06, 1], [0.11, 1]] as const) {
    ctx.beginPath();
    ctx.ellipse(...P(fx, 0.02), u * 0.065 * d, u * 0.028, 0, 0, TAU);
    ctx.fill();
  }
  if (L.tail === 'tails') limb(ctx, [...P(-0.1, 0.48), ...P(-0.16, 0.3)], u * 0.06, L.lining ?? L.body);
  // back arm
  const hand = (sx: number, dir: number): number[] => {
    const down = [sx + dir * 0.04, 0.5, sx + dir * 0.06, 0.36];
    const upP = [sx + dir * 0.1, 0.95, sx + dir * 0.07, 1.12];
    const k = ease(up);
    return [down[0] + (upP[0] - down[0]) * k, down[1] + (upP[1] - down[1]) * k, down[2] + (upP[2] - down[2]) * k, down[3] + (upP[3] - down[3]) * k];
  };
  const back = hand(-0.05, -1);
  limb(ctx, [...P(-0.05, 0.74), ...P(back[0], back[1]), ...P(back[2], back[3])], u * 0.07, shade(L.body, -0.2));
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.arc(...P(back[2], back[3]), u * 0.042, 0, TAU);
  ctx.fill();
  // torso, leaning back in surprise
  ctx.save();
  ctx.translate(...P(0, 0.6));
  ctx.rotate(-0.14 * ease(up));
  ctx.fillStyle = L.body;
  ctx.beginPath();
  ctx.moveTo(-u * 0.12, -u * 0.13);
  ctx.quadraticCurveTo(-u * 0.13, -u * 0.19, -u * 0.06, -u * 0.19);
  ctx.lineTo(u * 0.07, -u * 0.19);
  ctx.quadraticCurveTo(u * 0.14, -u * 0.19, u * 0.13, -u * 0.12);
  ctx.lineTo(u * 0.1, u * 0.16);
  ctx.quadraticCurveTo(u * 0.09, u * 0.2, u * 0.04, u * 0.2);
  ctx.lineTo(-u * 0.05, u * 0.2);
  ctx.quadraticCurveTo(-u * 0.1, u * 0.2, -u * 0.1, u * 0.15);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = shade(L.rim, -0.35);
  ctx.lineWidth = Math.max(1, u * 0.01);
  ctx.stroke();
  ctx.fillStyle = L.bodyHi;
  ctx.beginPath();
  ctx.ellipse(u * 0.02, -u * 0.12, u * 0.08, u * 0.04, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = shade(L.body, -0.35); // belt
  ctx.fillRect(-u * 0.1, u * 0.1, u * 0.2, u * 0.035);
  ctx.restore();
  // scarf: wrap and a limp tail
  const [nx, ny] = P(0.03, 0.78);
  if (L.tail !== 'cape') {
    ctx.strokeStyle = L.signal;
    ctx.lineWidth = u * 0.05;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(nx - u * 0.04, ny);
    ctx.quadraticCurveTo(nx - u * 0.16, ny + u * 0.06, nx - u * 0.17, ny + u * 0.22);
    ctx.stroke();
    if (L.tail === 'striped' && L.stripe) {
      ctx.setLineDash([u * 0.04, u * 0.05]);
      ctx.strokeStyle = L.stripe;
      ctx.lineCap = 'butt';
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  limb(ctx, [nx - u * 0.08, ny + u * 0.01, nx + u * 0.07, ny - u * 0.01], u * 0.055, L.signal);
  const [hx, hy] = P(0.05, 0.92);
  drawSideHead(ctx, hx, hy, u * 0.105, L);
  // an "o" of a mouth and a sweat drop
  ctx.fillStyle = '#5a2b1f';
  ctx.beginPath();
  ctx.ellipse(hx + u * 0.085, hy + u * 0.05, u * 0.016, u * 0.022, 0, 0, TAU);
  ctx.fill();
  if (up > 0.6) {
    const d = clamp01((up - 0.6) / 0.4);
    ctx.fillStyle = `rgba(160,220,255,${0.9 * d})`;
    const sx = hx - u * 0.13;
    const sy = hy - u * 0.12 + (1 - d) * u * 0.03;
    ctx.beginPath();
    ctx.moveTo(sx, sy - u * 0.05);
    ctx.quadraticCurveTo(sx + u * 0.03, sy, sx, sy + u * 0.02);
    ctx.quadraticCurveTo(sx - u * 0.03, sy, sx, sy - u * 0.05);
    ctx.fill();
  }
  // front arm
  const front = hand(0.05, 1);
  limb(ctx, [...P(0.05, 0.74), ...P(front[0], front[1]), ...P(front[2], front[3])], u * 0.07, shade(L.body, 0.08));
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.arc(...P(front[2], front[3]), u * 0.045, 0, TAU);
  ctx.fill();
}

/** The night guard, facing left: torch in one hand, the other held up. Moustache included. */
function drawGuard(ctx: CanvasRenderingContext2D, x: number, g: number, u: number, torchTip: [number, number]) {
  const P = (dx: number, dy: number): [number, number] => [x + dx * u, g - dy * u];
  const navy = INK.guard;
  const navyHi = INK.guardHi;
  const dark = '#0b0c12';
  shadowEllipse(ctx, x, g, u * 0.24);
  limb(ctx, [...P(0.05, 0.42), ...P(0.07, 0.04)], u * 0.12, shade(navy, -0.3));
  limb(ctx, [...P(-0.03, 0.42), ...P(-0.05, 0.04)], u * 0.12, navy);
  ctx.fillStyle = dark;
  for (const fx of [0.03, -0.1]) {
    ctx.beginPath();
    ctx.ellipse(...P(fx, 0.025), u * 0.08, u * 0.03, 0, 0, TAU);
    ctx.fill();
  }
  // raised hand ("stop right there")
  limb(ctx, [...P(0.08, 0.76), ...P(0.22, 0.86), ...P(0.24, 1.02)], u * 0.08, shade(navy, -0.2));
  ctx.fillStyle = '#e7b98f';
  const [px, py] = P(0.24, 1.08);
  ctx.beginPath();
  ctx.ellipse(px, py, u * 0.045, u * 0.05, 0, 0, TAU);
  ctx.fill();
  for (let f = -1; f <= 2; f++) limb(ctx, [px + f * u * 0.02, py - u * 0.02, px + f * u * 0.024, py - u * 0.085], u * 0.018, '#e7b98f');
  limb(ctx, [px - u * 0.035, py, px - u * 0.075, py - u * 0.03], u * 0.02, '#e7b98f');
  // body: a big coat, belt and brass buttons
  ctx.fillStyle = navy;
  ctx.beginPath();
  ctx.ellipse(...P(0.01, 0.6), u * 0.17, u * 0.24, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = navyHi;
  ctx.beginPath();
  ctx.ellipse(...P(-0.04, 0.72), u * 0.08, u * 0.06, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#121a2e';
  ctx.fillRect(...P(-0.16, 0.47), u * 0.33, u * 0.05);
  ctx.fillStyle = INK.badge;
  for (const k of [0.56, 0.66, 0.76]) {
    ctx.beginPath();
    ctx.arc(...P(-0.13, k), u * 0.014, 0, TAU);
    ctx.fill();
  }
  // torch arm, pointing at the thief
  const [tx, ty] = torchTip;
  const [sx, sy] = P(-0.06, 0.74);
  const hx = sx + (tx - sx) * 0.72;
  const hy = sy + (ty - sy) * 0.72;
  limb(ctx, [sx, sy, hx, hy], u * 0.08, navy);
  limb(ctx, [hx, hy, tx, ty], u * 0.055, '#6d7484');
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(tx, ty, u * 0.032, 0, TAU);
  ctx.fill();
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.arc(hx, hy, u * 0.04, 0, TAU);
  ctx.fill();
  // head: face, cap with visor and badge, stern brow, moustache
  const [cx, cy] = P(-0.02, 0.93);
  const r = u * 0.11;
  ctx.fillStyle = '#e7b98f';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#d9a67c';
  ctx.beginPath();
  ctx.arc(cx - r * 0.95, cy + r * 0.05, r * 0.2, 0, TAU); // nose
  ctx.fill();
  ctx.fillStyle = navy;
  ctx.fillRect(cx - r * 0.95, cy - r * 1.35, r * 1.95, r * 0.75);
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.55, r * 1.02, Math.PI, 0);
  ctx.fill();
  limb(ctx, [cx - r * 0.7, cy - r * 0.5, cx - r * 1.45, cy - r * 0.42], r * 0.22, '#0d1426'); // visor
  ctx.fillStyle = INK.badge;
  ctx.beginPath();
  ctx.arc(cx - r * 0.5, cy - r * 0.95, r * 0.16, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#1b1210';
  ctx.beginPath();
  ctx.arc(cx - r * 0.55, cy - r * 0.08, r * 0.09, 0, TAU); // eye
  ctx.fill();
  limb(ctx, [cx - r * 0.78, cy - r * 0.36, cx - r * 0.3, cy - r * 0.22], r * 0.1, '#3b2418'); // brow
  ctx.fillStyle = '#4a2c1c'; // moustache
  ctx.beginPath();
  ctx.moveTo(cx - r * 1.0, cy + r * 0.22);
  ctx.quadraticCurveTo(cx - r * 0.6, cy + r * 0.05, cx - r * 0.25, cy + r * 0.3);
  ctx.quadraticCurveTo(cx - r * 0.55, cy + r * 0.55, cx - r * 0.75, cy + r * 0.38);
  ctx.quadraticCurveTo(cx - r * 1.0, cy + r * 0.55, cx - r * 1.2, cy + r * 0.42);
  ctx.closePath();
  ctx.fill();
}

interface Coin {
  tx: number; // landing x (in u from the bag)
  delay: number; // ms
  flat: boolean;
  hop: number;
}

export class CaughtScene {
  private start = 0;
  private shot: CaughtShot | null = null;
  private coins: Coin[] = [];
  private done = false;
  private w = 0;
  private h = 0;
  private dpr = 1;

  private reserve = 0; // px at the top kept clear for the headline

  constructor(private canvas: HTMLCanvasElement, private headline?: HTMLElement) {}

  play(shot: CaughtShot, now: number) {
    this.shot = shot;
    this.start = now;
    this.done = false;
    const rnd = rand(shot.seed);
    const n = shot.lost > 0 ? Math.max(3, Math.min(16, Math.round(Math.sqrt(shot.lost) * 1.3))) : 0;
    this.coins = Array.from({ length: n }, (_, i) => ({ tx: 0.08 + rnd() * 0.75 + i * 0.012, delay: 380 + i * 42 + rnd() * 40, flat: rnd() > 0.3, hop: 0.12 + rnd() * 0.2 }));
    this.resize();
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    const hb = this.headline?.getBoundingClientRect(); // the h2 box (its lettering animates; the box doesn't)
    this.reserve = hb && hb.height ? hb.bottom - r.top : r.height * 0.25;
    this.done = false;
  }

  /** Draw the current frame; returns false once the animation has settled (nothing more to draw). */
  draw(now: number, calm: boolean): boolean {
    if (!this.shot || this.done) return false;
    if (this.w === 0) this.resize(); // the screen was still hidden when play() was called
    if (this.w === 0) return true;
    const t = calm ? 5000 : now - this.start;
    const { w, h } = this;
    const S = this.shot;
    const ctx = this.canvas.getContext('2d')!;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const floor = h * 0.9;
    const u = Math.max(40, Math.min((floor - this.reserve - 4) / 1.18, h * 0.6, w * 0.36));
    const thiefX = w * 0.32;
    const guardX = Math.min(w * 0.8, thiefX + u * 1.35);
    // wall, rail, floor
    const wall = ctx.createLinearGradient(0, 0, 0, floor);
    wall.addColorStop(0, '#120e11');
    wall.addColorStop(1, '#221a1e');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, w, floor);
    ctx.fillStyle = '#19131a';
    ctx.fillRect(0, floor - u * 0.3, w, u * 0.3);
    ctx.fillStyle = 'rgba(244,236,216,0.07)';
    ctx.fillRect(0, floor - u * 0.3, w, 1.5);
    ctx.fillStyle = '#0f0c0c';
    ctx.fillRect(0, floor, w, h - floor);
    ctx.fillStyle = 'rgba(244,236,216,0.06)';
    ctx.fillRect(0, floor, w, 1.5);
    // paintings: the empty frame is behind the thief
    const fh = u * 0.5;
    frame(ctx, thiefX - u * 0.28, floor - u * 1.28, u * 0.56, fh, true);
    frame(ctx, guardX + u * 0.32, floor - u * 1.22, u * 0.46, fh * 0.85, false);
    frame(ctx, thiefX - u * 1.25, floor - u * 1.2, u * 0.4, fh * 0.8, false);
    // the flashlight swings onto the thief
    const swing = calm ? 1 : ease(t / 380);
    const tip: [number, number] = [guardX - u * 0.4, floor - u * 0.71];
    const aimX = thiefX + u * 0.05;
    const aimY = floor - u * (0.75 + (1 - swing) * 1.4);
    const spot = clamp01((t - 200) / 220);
    if (spot > 0) {
      // lit wall behind the thief
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const sp = ctx.createRadialGradient(aimX, aimY, u * 0.1, aimX, aimY, u * 0.75);
      sp.addColorStop(0, `rgba(255,236,170,${0.24 * spot})`);
      sp.addColorStop(1, 'rgba(255,236,170,0)');
      ctx.fillStyle = sp;
      ctx.fillRect(aimX - u, aimY - u, u * 2, u * 2);
      ctx.restore();
    }
    // bag and coins
    const bagX = thiefX + u * 0.26;
    const fall = calm ? 1 : ease((t - 260) / 200);
    ctx.save();
    ctx.translate(bagX, floor - u * 0.09 - (1 - fall) * u * 0.45);
    ctx.rotate(0.9 * fall);
    drawBag(ctx, 0, u * (S.lost > 0 ? 0.11 : 0.08), S.bag);
    ctx.restore();
    for (const c of this.coins) {
      const k = calm ? 1 : clamp01((t - c.delay) / 420);
      if (k <= 0) continue;
      const x = bagX + u * 0.1 + c.tx * u * k;
      const arc = Math.sin(Math.PI * Math.min(1, k * 1.25)) * c.hop * u;
      const bounce = k > 0.8 ? Math.sin(((k - 0.8) / 0.2) * Math.PI) * u * 0.03 : 0;
      const y = floor - u * 0.03 - arc - bounce;
      ctx.fillStyle = '#a8761a';
      ctx.beginPath();
      if (c.flat && k >= 1) ctx.ellipse(x, y + u * 0.012, u * 0.038, u * 0.014, 0, 0, TAU);
      else ctx.ellipse(x, y, u * 0.03, u * 0.034, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = INK.gold;
      ctx.beginPath();
      if (c.flat && k >= 1) ctx.ellipse(x, y + u * 0.008, u * 0.034, u * 0.011, 0, 0, TAU);
      else ctx.ellipse(x - u * 0.004, y, u * 0.024, u * 0.03, 0, 0, TAU);
      ctx.fill();
    }
    // the thief (hop and hands up) and the guard
    const up = calm ? 1 : ease((t - 220) / 260);
    const hop = calm ? 0 : Math.max(0, Math.sin(clamp01((t - 220) / 300) * Math.PI)) * 0.06;
    drawThiefUp(ctx, thiefX, floor, u, S.look, up, hop);
    drawGuard(ctx, guardX, floor, u, tip);
    // torch beam over everything
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const ang = Math.atan2(aimY - tip[1], aimX - tip[0]);
    const len = Math.hypot(aimX - tip[0], aimY - tip[1]) * 1.25;
    const spread = 0.2;
    const beam = ctx.createLinearGradient(tip[0], tip[1], tip[0] + Math.cos(ang) * len, tip[1] + Math.sin(ang) * len);
    beam.addColorStop(0, 'rgba(255,240,190,0.28)');
    beam.addColorStop(1, 'rgba(255,240,190,0.04)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(tip[0], tip[1]);
    ctx.lineTo(tip[0] + Math.cos(ang - spread) * len, tip[1] + Math.sin(ang - spread) * len);
    ctx.lineTo(tip[0] + Math.cos(ang + spread) * len, tip[1] + Math.sin(ang + spread) * len);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // vignette, and a fade into the page below
    const vg = ctx.createRadialGradient(w * 0.5, h * 0.55, h * 0.3, w * 0.5, h * 0.55, Math.max(w, h) * 0.8);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
    const fade = ctx.createLinearGradient(0, h * 0.86, 0, h);
    fade.addColorStop(0, 'rgba(12,11,10,0)');
    fade.addColorStop(1, 'rgba(12,11,10,1)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, h * 0.86, w, h * 0.14);
    if (calm || t > 1600) this.done = true;
    return !this.done;
  }
}
