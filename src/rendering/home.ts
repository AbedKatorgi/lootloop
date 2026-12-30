// Home screen illustration: a museum rooftop at night. The equipped thief crouches by a glowing skylight
// (the same ice-blue light as the in-game portal), with the city behind and a searchlight in the sky.
// Drawn procedurally in canvas (no image files). Static layers are cached; only the searchlight and the
// thief are redrawn, at most ~30 times a second, and only while Home is visible. Reduced motion: one still frame.
import { drawBag } from './sprites';
import { hash } from './theme';
import type { BagLook, ThiefLook } from './outfits';

const TAU = Math.PI * 2;
const SKY_LIGHT = '205,246,255'; // the portal's ice-blue
const MOON = '#efe6cf';

export interface HomeLayout {
  w: number;
  h: number;
  dpr: number;
  stageTop: number; // free space between the wordmark and the buttons
  stageBottom: number;
}

interface Geo {
  ground: number; // y where the thief and skylight stand
  roofTop: number; // back edge of the roof (the horizon)
  u: number; // thief standing height
  thiefX: number;
  skyX: number; // skylight centre
  skyW: number;
}

function geometry(L: HomeLayout): Geo {
  const stageH = Math.max(80, L.stageBottom - L.stageTop);
  const ground = L.stageBottom - Math.min(26, stageH * 0.08);
  // phones cap at 190 px; tablets grow the hero (up to 320 px) so it is not lost under empty sky
  const u = Math.min(stageH * 0.66, L.w * 0.34, Math.max(190, Math.min(320, L.w * 0.27)));
  const roofTop = ground - Math.max(u * 0.55, stageH * 0.3);
  const skyW = Math.min(L.w * 0.4, u * 1.25);
  // the group spans from the scarf's tip (-0.42u) to the skylight's far edge; centre it
  const reach = u * 0.27;
  const thiefX = L.w * 0.5 - (reach + skyW - u * 0.42) / 2;
  const skyX = thiefX + reach + skyW * 0.5;
  return { ground, roofTop, u, thiefX, skyX, skyW };
}

function layer(L: HomeLayout) {
  const c = document.createElement('canvas');
  c.width = Math.round(L.w * L.dpr);
  c.height = Math.round(L.h * L.dpr);
  const ctx = c.getContext('2d')!;
  ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
  return { c, ctx };
}

/** Sky, stars and moon (behind the searchlight). */
function drawBack(ctx: CanvasRenderingContext2D, L: HomeLayout, g: Geo) {
  const sky = ctx.createLinearGradient(0, 0, 0, g.roofTop);
  sky.addColorStop(0, '#06070c');
  sky.addColorStop(1, '#141a29');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, L.w, L.h);
  // a few stars, only in the upper sky
  for (let i = 0; i < 22; i++) {
    const x = hash(i, 3) * L.w;
    const y = hash(i, 7) * g.roofTop * 0.75;
    ctx.fillStyle = `rgba(239,230,207,${0.18 + hash(i, 11) * 0.4})`;
    ctx.fillRect(x, y, hash(i, 13) > 0.85 ? 2 : 1.2, hash(i, 13) > 0.85 ? 2 : 1.2);
  }
  // moon with a soft halo
  const mx = L.w * 0.8;
  const my = L.stageTop + (g.roofTop - L.stageTop) * 0.28;
  const mr = Math.min(L.w * 0.055, 26);
  const halo = ctx.createRadialGradient(mx, my, mr, mx, my, mr * 4);
  halo.addColorStop(0, 'rgba(239,230,207,0.10)');
  halo.addColorStop(1, 'rgba(239,230,207,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
  ctx.fillStyle = MOON;
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(20,26,41,0.16)'; // two faint craters
  ctx.beginPath();
  ctx.arc(mx - mr * 0.3, my - mr * 0.15, mr * 0.22, 0, TAU);
  ctx.arc(mx + mr * 0.25, my + mr * 0.3, mr * 0.14, 0, TAU);
  ctx.fill();
}

/** City, the museum's pediment and cornice, the roof, the skylight and props (in front of the searchlight). */
function drawFront(ctx: CanvasRenderingContext2D, L: HomeLayout, g: Geo) {
  const { roofTop, ground, skyX, skyW, u } = g;
  // distant city: flat blocks with a handful of lit windows
  let x = -10;
  let i = 0;
  while (x < L.w + 10) {
    const bw = 22 + hash(i, 21) * 46;
    const bh = (0.25 + hash(i, 23) * 0.75) * Math.max(30, (roofTop - L.stageTop) * 0.32);
    ctx.fillStyle = hash(i, 29) > 0.5 ? '#0f1320' : '#111627';
    ctx.fillRect(x, roofTop - bh, bw + 1, bh + 2);
    for (let k = 0; k < 3; k++) {
      if (hash(i * 7 + k, 31) > 0.72) {
        ctx.fillStyle = 'rgba(242,193,78,0.55)';
        ctx.fillRect(x + 5 + hash(i * 7 + k, 37) * (bw - 10), roofTop - bh + 6 + hash(i * 7 + k, 41) * (bh - 12), 2.5, 3.5);
      }
    }
    x += bw;
    i++;
  }
  // the museum's own pediment (left), seen from behind: a classical gable against the city
  const pw = L.w * 0.46;
  const px = -L.w * 0.04;
  const ph = Math.min(pw * 0.26, (roofTop - L.stageTop) * 0.5);
  ctx.fillStyle = '#1a1d29';
  ctx.beginPath();
  ctx.moveTo(px, roofTop);
  ctx.lineTo(px + pw / 2, roofTop - ph);
  ctx.lineTo(px + pw, roofTop);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(239,230,207,0.16)'; // moonlit edge
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(px + pw / 2, roofTop - ph);
  ctx.lineTo(px + pw, roofTop);
  ctx.stroke();
  // roof surface: tar, lit faintly by the skylight
  const roof = ctx.createLinearGradient(0, roofTop, 0, L.h);
  roof.addColorStop(0, '#1b1e27');
  roof.addColorStop(0.35, '#13151c');
  roof.addColorStop(1, '#0d0e13');
  ctx.fillStyle = roof;
  ctx.fillRect(0, roofTop, L.w, L.h - roofTop);
  // cornice along the back edge, with dentils
  const ch = Math.max(6, u * 0.06);
  ctx.fillStyle = '#232633';
  ctx.fillRect(0, roofTop - ch * 0.5, L.w, ch);
  ctx.fillStyle = 'rgba(239,230,207,0.12)';
  ctx.fillRect(0, roofTop - ch * 0.5, L.w, 1.2);
  ctx.fillStyle = '#181a24';
  for (let dx = 4; dx < L.w; dx += ch * 1.1) ctx.fillRect(dx, roofTop + ch * 0.5, ch * 0.55, ch * 0.45);
  // light pool on the roof around the skylight
  const pool = ctx.createRadialGradient(skyX, ground, skyW * 0.2, skyX, ground, skyW * 1.3);
  pool.addColorStop(0, `rgba(${SKY_LIGHT},0.16)`);
  pool.addColorStop(1, `rgba(${SKY_LIGHT},0)`);
  ctx.fillStyle = pool;
  ctx.fillRect(skyX - skyW * 1.4, roofTop, skyW * 2.8, L.h - roofTop);
  drawSkylight(ctx, skyX, ground, skyW);
  // a vent pipe (right) and a coil of rope (left): the only props
  const vx = Math.min(L.w - 26, skyX + skyW * 0.9);
  const vh = u * 0.36;
  ctx.fillStyle = '#252935';
  ctx.fillRect(vx - u * 0.05, ground - vh, u * 0.1, vh);
  ctx.fillStyle = '#2e3341';
  ctx.fillRect(vx - u * 0.09, ground - vh - u * 0.05, u * 0.18, u * 0.05);
  ctx.fillStyle = 'rgba(239,230,207,0.10)';
  ctx.fillRect(vx - u * 0.05, ground - vh, 1.2, vh);
  shadowEllipse(ctx, vx, ground, u * 0.12);
  const rx = g.thiefX - u * 0.5;
  ctx.lineWidth = Math.max(2, u * 0.028);
  ctx.strokeStyle = '#9a7442';
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    ctx.ellipse(rx, ground - u * 0.02 - k * u * 0.035, u * 0.12 - k * u * 0.012, u * 0.035, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.beginPath(); // the loose end, over the cornice
  ctx.moveTo(rx - u * 0.1, ground - u * 0.03);
  ctx.quadraticCurveTo(rx - u * 0.35, ground - u * 0.02, rx - u * 0.42, roofTop + ch);
  ctx.stroke();
}

export function shadowEllipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(x, y, rx, rx * 0.16, 0, 0, TAU);
  ctx.fill();
}

/** A glass hip-roof skylight lit from the gallery below. */
function drawSkylight(ctx: CanvasRenderingContext2D, cx: number, ground: number, w: number) {
  const curbH = w * 0.1;
  const glassH = w * 0.3;
  const top = ground - curbH - glassH;
  const inset = w * 0.2;
  // upward glow
  const glow = ctx.createRadialGradient(cx, top + glassH * 0.6, w * 0.1, cx, top, w * 0.95);
  glow.addColorStop(0, `rgba(${SKY_LIGHT},0.20)`);
  glow.addColorStop(1, `rgba(${SKY_LIGHT},0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(cx - w, top - w * 0.8, w * 2, w * 1.4);
  // curb
  ctx.fillStyle = '#2a2e3b';
  ctx.fillRect(cx - w / 2, ground - curbH, w, curbH);
  ctx.fillStyle = 'rgba(239,230,207,0.12)';
  ctx.fillRect(cx - w / 2, ground - curbH, w, 1.2);
  // glass
  const glass = ctx.createLinearGradient(0, top, 0, ground - curbH);
  glass.addColorStop(0, `rgba(${SKY_LIGHT},0.30)`);
  glass.addColorStop(1, `rgba(${SKY_LIGHT},0.62)`);
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(cx - w / 2 + 2, ground - curbH);
  ctx.lineTo(cx - w / 2 + inset, top);
  ctx.lineTo(cx + w / 2 - inset, top);
  ctx.lineTo(cx + w / 2 - 2, ground - curbH);
  ctx.closePath();
  ctx.fill();
  // frame and mullions
  ctx.strokeStyle = '#1c2029';
  ctx.lineWidth = Math.max(2, w * 0.022);
  ctx.stroke();
  for (let k = 1; k < 4; k++) {
    const f = k / 4;
    ctx.beginPath();
    ctx.moveTo(cx - w / 2 + 2 + (w - 4) * f, ground - curbH);
    ctx.lineTo(cx - w / 2 + inset + (w - 2 * inset) * f, top);
    ctx.stroke();
  }
  // one glint on the glass
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx + w * 0.12, top + glassH * 0.2);
  ctx.lineTo(cx + w * 0.2, top + glassH * 0.7);
  ctx.stroke();
  shadowEllipse(ctx, cx, ground, w * 0.55);
  ctx.fillStyle = '#2a2e3b'; // curb drawn again over the shadow edge
  ctx.fillRect(cx - w / 2, ground - curbH, w, curbH * 0.9);
}

/** Searchlight beam from behind the city, sweeping slowly. */
function drawBeam(ctx: CanvasRenderingContext2D, L: HomeLayout, g: Geo, angle: number) {
  const ox = L.w * 0.14;
  const oy = g.roofTop;
  const len = L.h * 1.3;
  const spread = 0.07;
  const grad = ctx.createLinearGradient(ox, oy, ox + Math.cos(angle) * len, oy + Math.sin(angle) * len);
  grad.addColorStop(0, 'rgba(239,230,207,0.07)');
  grad.addColorStop(1, 'rgba(239,230,207,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ox + Math.cos(angle - spread) * len, oy + Math.sin(angle - spread) * len);
  ctx.lineTo(ox + Math.cos(angle + spread) * len, oy + Math.sin(angle + spread) * len);
  ctx.closePath();
  ctx.fill();
}

export const limb = (ctx: CanvasRenderingContext2D, pts: number[], w: number, color: string) => {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let k = 2; k < pts.length; k += 2) ctx.lineTo(pts[k], pts[k + 1]);
  ctx.stroke();
};

/**
 * The thief in side view, crouched and facing right, one hand on the skylight.
 * Uses the equipped outfit's colours, head style and tail, and the equipped bag.
 * `lift` (0..1) raises the bag on the shoulder (the occasional "adjust the bag" motion).
 */
export function drawCrouchedThief(ctx: CanvasRenderingContext2D, x: number, g: number, u: number, L: ThiefLook, B: BagLook, lift: number) {
  const P = (dx: number, dy: number): [number, number] => [x + dx * u, g - dy * u];
  const dark = '#0b0c12';
  shadowEllipse(ctx, x, g, u * 0.34);
  // back leg, kneeling
  limb(ctx, [...P(-0.04, 0.31), ...P(-0.15, 0.04), ...P(-0.33, 0.03)], u * 0.11, shade(L.body, -0.25));
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(...P(-0.36, 0.03), u * 0.06, u * 0.03, 0, 0, TAU);
  ctx.fill();
  // cape or coat tails go behind everything on the body
  const [sx, sy] = P(0.02, 0.62); // shoulders
  if (L.tail === 'cape') {
    const len = 0.3 * (L.capeLen ?? 1);
    ctx.fillStyle = L.lining ?? L.body;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(...P(-0.32, 0.5), ...P(-0.36 - len * 0.3, 0.62 - len - 0.12));
    ctx.lineTo(...P(-0.08, 0.2));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = L.signal;
    ctx.lineWidth = Math.max(2, u * (L.ermine ? 0.04 : 0.025));
    ctx.stroke();
  } else if (L.tail === 'tails') {
    limb(ctx, [...P(-0.1, 0.34), ...P(-0.24, 0.22), ...P(-0.3, 0.16)], u * 0.06, L.lining ?? L.body);
  }
  // torso, leaning toward the skylight
  ctx.save();
  ctx.translate(...P(-0.01, 0.47));
  ctx.rotate(0.38);
  ctx.fillStyle = L.body;
  ctx.beginPath();
  ctx.ellipse(0, 0, u * 0.13, u * 0.2, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = L.rim;
  ctx.lineWidth = Math.max(1.5, u * 0.016);
  ctx.stroke();
  ctx.fillStyle = L.bodyHi;
  ctx.beginPath();
  ctx.ellipse(-u * 0.02, -u * 0.1, u * 0.07, u * 0.05, 0, 0, TAU);
  ctx.fill();
  if (L.metal && (L.detail === 'brassButtons' || L.detail === 'lapels')) {
    ctx.fillStyle = L.metal;
    for (const k of [-0.06, 0.02, 0.1]) {
      ctx.beginPath();
      ctx.arc(u * 0.1, u * k, u * 0.014, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
  // loot bag on the back, with its strap
  const r = u * 0.12;
  const [bx, by] = P(-0.17, 0.53 + 0.03 * lift);
  limb(ctx, [bx + r * 0.3, by - r * 0.7, sx + u * 0.03, sy + u * 0.02], Math.max(2, u * 0.025), B.stroke);
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(-Math.PI / 2 - 0.25 + 0.1 * lift);
  drawBag(ctx, 0, r, B);
  ctx.restore();
  // front leg: foot planted, knee up
  limb(ctx, [...P(0.0, 0.32), ...P(0.17, 0.3), ...P(0.17, 0.04)], u * 0.11, L.body);
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(...P(0.21, 0.03), u * 0.075, u * 0.032, 0, 0, TAU);
  ctx.fill();
  // arm reaching for the skylight frame
  limb(ctx, [sx + u * 0.04, sy + u * 0.03, ...P(0.23, 0.42), ...P(0.34, 0.27)], u * 0.075, shade(L.body, 0.08));
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.arc(...P(0.35, 0.27), u * 0.04, 0, TAU);
  ctx.fill();
  // scarf: wrap and a tail lifted by the wind
  const [nx, ny] = P(0.1, 0.65);
  if (L.tail !== 'cape') {
    const wind = lift * u * 0.03;
    ctx.strokeStyle = L.signal;
    ctx.lineWidth = u * 0.055;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(nx - u * 0.02, ny);
    ctx.quadraticCurveTo(nx - u * 0.25, ny - u * 0.06 - wind, nx - u * 0.42, ny + u * 0.02 - wind);
    ctx.stroke();
    if (L.tail === 'striped' && L.stripe) {
      ctx.setLineDash([u * 0.04, u * 0.05]);
      ctx.strokeStyle = L.stripe;
      ctx.lineCap = 'butt';
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  limb(ctx, [nx - u * 0.07, ny + u * 0.01, nx + u * 0.07, ny - u * 0.01], u * 0.06, L.signal);
  drawSideHead(ctx, ...P(0.15, 0.76), u * 0.105, L);
}

export function drawSideHead(ctx: CanvasRenderingContext2D, hx: number, hy: number, r: number, L: ThiefLook) {
  const hooded = L.head === 'hood' || L.head === 'crown';
  if (hooded) {
    ctx.fillStyle = L.cap;
    ctx.beginPath();
    ctx.ellipse(hx - r * 0.25, hy + r * 0.05, r * 1.3, r * 1.22, 0, 0, TAU);
    ctx.fill();
  }
  // head: cap colour at the back, face at the front
  ctx.fillStyle = L.head === 'hair' ? L.cap : '#e7b98f';
  ctx.beginPath();
  ctx.arc(hx, hy, r, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(hx, hy, r, 0, TAU);
  ctx.clip();
  ctx.fillStyle = '#e7b98f';
  ctx.fillRect(hx + r * 0.05, hy - r, r * 2, r * 2);
  ctx.fillStyle = L.mask; // mask band across the eyes
  ctx.fillRect(hx - r * 0.2, hy - r * 0.32, r * 1.4, r * 0.42);
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(hx + r * 0.62, hy - r * 0.12, r * 0.17, r * 0.13, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#0b0b10';
  ctx.beginPath();
  ctx.arc(hx + r * 0.7, hy - r * 0.12, r * 0.07, 0, TAU);
  ctx.fill();
  if (L.detail === 'spectacles' && L.metal) {
    ctx.strokeStyle = L.metal;
    ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.beginPath();
    ctx.arc(hx + r * 0.66, hy - r * 0.12, r * 0.24, 0, TAU);
    ctx.stroke();
  }
  // head styles
  ctx.fillStyle = L.cap;
  switch (L.head) {
    case 'beanie':
    case 'band':
    case 'hair': {
      ctx.beginPath();
      ctx.arc(hx - r * 0.05, hy - r * 0.08, r * 1.04, Math.PI * 1.02, Math.PI * 2.0);
      ctx.closePath();
      ctx.fill();
      if (L.head === 'hair') {
        ctx.beginPath();
        ctx.arc(hx - r * 0.35, hy + r * 0.1, r * 0.75, 0, TAU);
        ctx.fill();
      }
      if (L.band) limb(ctx, [hx - r * 1.05, hy - r * (L.head === 'band' ? 0.38 : 0.12), hx + r * 0.98, hy - r * (L.head === 'band' ? 0.42 : 0.16)], r * (L.head === 'band' ? 0.28 : 0.22), L.band);
      break;
    }
    case 'bowler':
    case 'tophat': {
      const tall = L.head === 'tophat';
      if (tall) ctx.fillRect(hx - r * 0.72, hy - r * 2.05, r * 1.44, r * 1.45);
      else {
        ctx.beginPath();
        ctx.arc(hx, hy - r * 0.55, r * 0.78, Math.PI, 0);
        ctx.fill();
      }
      limb(ctx, [hx - r * 1.15, hy - r * 0.55, hx + r * 1.15, hy - r * 0.6], r * 0.2, L.cap); // brim
      if (L.band) limb(ctx, [hx - r * 0.72, hy - r * 0.8, hx + r * 0.72, hy - r * 0.82], r * 0.2, L.band);
      break;
    }
    case 'beret': {
      ctx.beginPath();
      ctx.ellipse(hx - r * 0.15, hy - r * 0.72, r * 1.15, r * 0.4, -0.15, 0, TAU);
      ctx.fill();
      break;
    }
    case 'hood':
    case 'crown': {
      if (L.band) {
        ctx.strokeStyle = L.band;
        ctx.lineWidth = r * 0.18;
        ctx.beginPath();
        ctx.arc(hx - r * 0.25, hy + r * 0.05, r * 1.22, -1.2, 0.9);
        ctx.stroke();
      }
      if (L.head === 'crown' && L.metal) {
        ctx.fillStyle = L.metal;
        const cy = hy - r * 1.1;
        ctx.beginPath();
        ctx.moveTo(hx - r * 0.6, cy + r * 0.25);
        for (let k = 0; k <= 4; k++) {
          ctx.lineTo(hx - r * 0.6 + k * r * 0.3, cy - (k % 2 === 0 ? r * 0.35 : r * 0.05));
        }
        ctx.lineTo(hx + r * 0.6, cy + r * 0.25);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#9b6bff';
        ctx.beginPath();
        ctx.arc(hx, cy + r * 0.08, r * 0.1, 0, TAU);
        ctx.fill();
      }
      break;
    }
  }
  if (L.detail === 'apronStraps' && L.metal) {
    ctx.strokeStyle = L.metal;
    ctx.lineWidth = Math.max(1, r * 0.1);
    ctx.beginPath();
    ctx.arc(hx + r * 0.2, hy - r * 0.95, r * 0.22, 0, TAU);
    ctx.stroke();
  }
}

/** Lighten (amt > 0) or darken (amt < 0) a #rrggbb colour. */
export function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.round(Math.max(0, Math.min(255, amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

export class HomeScene {
  private back: HTMLCanvasElement | null = null;
  private front: HTMLCanvasElement | null = null;
  private key = '';
  private lastDraw = -1e9;
  private stillDrawn = false;

  constructor(private canvas: HTMLCanvasElement) {}

  /** Forget cached layers (size changed or a new outfit was equipped). */
  invalidate() {
    this.key = '';
    this.stillDrawn = false;
  }

  /** Draw if needed. `calm`: reduced motion (one still frame). */
  draw(L: HomeLayout, look: ThiefLook, bag: BagLook, nowMs: number, calm: boolean) {
    const key = `${L.w}x${L.h}@${L.dpr}:${L.stageTop | 0}-${L.stageBottom | 0}`;
    if (key !== this.key) {
      this.key = key;
      this.stillDrawn = false;
      this.canvas.width = Math.round(L.w * L.dpr);
      this.canvas.height = Math.round(L.h * L.dpr);
      const g = geometry(L);
      const b = layer(L);
      drawBack(b.ctx, L, g);
      const f = layer(L);
      drawFront(f.ctx, L, g);
      this.back = b.c;
      this.front = f.c;
    }
    if (calm && this.stillDrawn) return;
    if (!calm && nowMs - this.lastDraw < 33) return; // ~30 fps is plenty for slow motion
    this.lastDraw = nowMs;
    const t = calm ? 0 : nowMs / 1000;
    const g = geometry(L);
    const ctx = this.canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.back!, 0, 0);
    ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    drawBeam(ctx, L, g, -Math.PI / 2 + 0.32 + 0.22 * Math.sin((t * TAU) / 18));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.front!, 0, 0);
    ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    // every 7 s the thief hitches the bag up on the shoulder (0.7 s)
    const p = t % 7;
    const lift = !calm && p > 6.3 ? Math.sin(((p - 6.3) / 0.7) * Math.PI) : 0;
    drawCrouchedThief(ctx, g.thiefX, g.ground, g.u, look, bag, lift);
    this.stillDrawn = true;
  }
}
