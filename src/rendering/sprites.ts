// Characters, treasures, gates and the skylight, drawn procedurally (no image files, so the game stays one
// small HTML file). Coordinates are CSS px; `ts` is the tile size. Every state that matters is shown by
// shape or symbol as well as colour.

import { CONFIG as C } from '../config';
import { settings } from '../settings';
import { INK, type TreasureShape } from './theme';
import { BAG_LOOKS, CLASSIC, type BagLook, type ThiefLook, type TrailLook } from './outfits';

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
  look?: ThiefLook; // costume only; defaults to the classic outfit
  bag?: BagLook; // loot bag only; defaults to the canvas sack
}

/** Bag radius for a carried amount: the same growth rule for every bag (greed you can see). */
export const bagRadius = (u: number, carried: number) => u * (0.1 + 0.11 * Math.min(1, Math.sqrt(carried) / 7));

/** Loot bag centred at (cx, 0) in the thief's rotated frame (x = forward). */
export function drawBag(ctx: CanvasRenderingContext2D, cx: number, r: number, B: BagLook) {
  const lw = 1.5;
  if (B.shape === 'satchel') {
    // leather satchel: rounded box, a flap, a brass clasp
    ctx.fillStyle = B.fill;
    roundRect(ctx, cx - r, -r * 0.95, r * 2, r * 1.9, r * 0.35);
    ctx.fill();
    ctx.lineWidth = lw;
    ctx.strokeStyle = B.stroke;
    ctx.stroke();
    ctx.fillStyle = B.flap ?? B.fill;
    roundRect(ctx, cx - r, -r * 0.95, r * 1.05, r * 1.9, r * 0.3);
    ctx.fill();
    ellipse(ctx, cx + r * 0.05, 0, r * 0.22, r * 0.22, B.accent, B.stroke, 1);
  } else if (B.shape === 'case') {
    // archive document case: square box, paper label, metal corners
    ctx.fillStyle = B.fill;
    roundRect(ctx, cx - r, -r, r * 2, r * 2, r * 0.18);
    ctx.fill();
    ctx.lineWidth = lw;
    ctx.strokeStyle = B.stroke;
    ctx.stroke();
    ctx.fillStyle = B.accent;
    ctx.fillRect(cx - r * 0.55, -r * 0.4, r * 1.1, r * 0.8);
    ctx.fillStyle = B.stroke;
    ctx.fillRect(cx - r * 0.38, -r * 0.08, r * 0.76, r * 0.16);
    ctx.fillStyle = B.flap ?? B.fill;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) ctx.fillRect(cx + sx * r * 0.82 - r * 0.15, sy * r * 0.82 - r * 0.15, r * 0.3, r * 0.3);
  } else if (B.shape === 'pouch') {
    // drawstring pouch: a round bag, the gathered neck toward the thief, a silver crescent
    ellipse(ctx, cx, 0, r, r * 0.92, B.fill, B.stroke, lw);
    ellipse(ctx, cx + r * 0.85, 0, r * 0.22, r * 0.34, B.flap ?? B.fill, B.stroke, 1);
    ctx.fillStyle = B.accent;
    ctx.beginPath();
    ctx.arc(cx - r * 0.1, 0, r * 0.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = B.fill;
    ctx.beginPath();
    ctx.arc(cx - r * 0.25, -r * 0.08, r * 0.33, 0, TAU);
    ctx.fill();
  } else {
    // the canvas sack with a gold coin showing (the original bag)
    ellipse(ctx, cx, 0, r, r * 0.92, B.fill, B.stroke, lw);
    ctx.fillStyle = B.accent;
    ctx.beginPath();
    ctx.arc(cx, 0, r * 0.32, 0, TAU);
    ctx.fill();
  }
}

export function drawThief(ctx: CanvasRenderingContext2D, x: number, y: number, ts: number, p: ThiefPose) {
  const L = p.look ?? CLASSIC;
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

  // loot bag on the back grows with what you carry (greed you can see)
  if (p.carried > 0) {
    const r = bagRadius(u, p.carried);
    drawBag(ctx, -u * 0.22 - r * 0.6, r, p.bag ?? BAG_LOOKS[0]);
  }

  // the tail flowing behind: scarf, coat tails or cape (the bright "signal" colour)
  const wave = calm ? 0 : Math.sin(p.t * (moving ? 18 : 4)) * u * (moving ? 0.07 : 0.03);
  const len = u * (moving ? 0.48 : 0.3) * (p.dashing ? 1.4 : 1);
  ctx.lineCap = 'round';
  if (L.tail === 'cape') {
    // theatre cape: a fan behind the shoulders, coloured inside, bright edge; flutters while running
    const reach = u * (moving ? 0.44 : 0.34) * (p.dashing ? 1.25 : 1) * (L.capeLen ?? 1);
    const flap = wave * 0.8;
    ctx.beginPath();
    ctx.moveTo(-u * 0.02, -u * 0.24);
    ctx.quadraticCurveTo(-reach * 0.55, -u * 0.3 - flap, -reach, -u * 0.12 + flap);
    ctx.quadraticCurveTo(-reach * 0.86, 0, -reach, u * 0.12 - flap);
    ctx.quadraticCurveTo(-reach * 0.55, u * 0.3 + flap, -u * 0.02, u * 0.24);
    ctx.closePath();
    ctx.fillStyle = L.lining ?? L.body;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, u * (L.ermine ? 0.08 : 0.055));
    ctx.strokeStyle = L.signal;
    ctx.stroke();
    if (L.ermine) {
      ctx.fillStyle = '#111';
      for (const k of [-0.18, 0, 0.18]) ctx.fillRect(-reach * 0.93 - u * 0.012, u * k - u * 0.012, u * 0.024, u * 0.024);
    }
  } else if (L.tail === 'tails') {
    // tailcoat: two short coat tails behind, then a silk scarf end between them
    ctx.lineWidth = u * 0.1;
    ctx.strokeStyle = L.lining ?? L.body;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-u * 0.12, s * u * 0.1);
      ctx.quadraticCurveTo(-u * 0.3, s * u * 0.13 + wave * 0.4, -u * 0.4, s * u * 0.08 + wave * 0.6);
      ctx.stroke();
    }
    if (L.capeStars && L.metal) for (const s of [-1, 1]) star(ctx, -u * 0.34, s * u * 0.1 + wave * 0.5, u * 0.035, L.metal);
    ctx.strokeStyle = L.signal;
    ctx.lineWidth = u * 0.08;
    ctx.beginPath();
    ctx.moveTo(-u * 0.05, u * 0.05);
    ctx.quadraticCurveTo(-len * 0.6, u * 0.1 + wave, -len, u * 0.04 - wave);
    ctx.stroke();
  } else {
    ctx.strokeStyle = L.signal;
    ctx.lineWidth = u * 0.09;
    ctx.beginPath();
    ctx.moveTo(-u * 0.05, u * 0.05);
    ctx.quadraticCurveTo(-len * 0.6, u * 0.1 + wave, -len, u * 0.04 - wave);
    ctx.stroke();
    if (L.tail === 'striped' && L.stripe) {
      // a long scarf with cream bands: same path, dashed over the top
      ctx.setLineDash([u * 0.06, u * 0.08]);
      ctx.strokeStyle = L.stripe;
      ctx.lineWidth = u * 0.09;
      ctx.lineCap = 'butt';
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineCap = 'round';
    }
  }

  // body, with a light rim so the outfit still pops off dark floors
  ellipse(ctx, 0, 0, u * 0.25, u * 0.3, L.body, L.rim, Math.max(1.5, u * 0.04));
  ellipse(ctx, u * 0.03, -u * 0.08, u * 0.1, u * 0.07, L.bodyHi);
  bodyDetail(ctx, u, L);
  // scarf wrap around the neck
  ctx.lineWidth = u * 0.08;
  ctx.strokeStyle = L.signal;
  ctx.beginPath();
  ctx.arc(u * 0.02, 0, u * 0.17, Math.PI * 0.55, Math.PI * 1.45);
  ctx.stroke();
  ctx.strokeStyle = L.tail === 'striped' && L.stripe ? L.stripe : L.signalHi;
  ctx.lineWidth = u * 0.025;
  ctx.beginPath();
  ctx.arc(u * 0.02, 0, u * 0.19, Math.PI * 0.75, Math.PI * 1.05);
  ctx.stroke();
  ctx.lineCap = 'butt';

  drawHead(ctx, u, L);
  ctx.restore();
}

/** Head in the rotated frame: hat or hair, a sliver of face at the front, mask and eyes looking ahead. */
function drawHead(ctx: CanvasRenderingContext2D, u: number, L: ThiefLook) {
  const hat = L.head === 'bowler' || L.head === 'tophat';
  const hr = L.head === 'hood' || L.head === 'crown' ? u * 0.18 : u * 0.17;
  if (hat) ellipse(ctx, u * 0.04, 0, u * 0.205, u * 0.205, L.cap, '#05060a', 1.2); // brim all round
  else ellipse(ctx, u * 0.06, 0, hr, hr, L.cap, '#05060a', 1.2);
  const hooded = L.head === 'hood' || L.head === 'crown';
  ctx.fillStyle = INK.skin;
  ctx.beginPath();
  ctx.arc(u * 0.06, 0, u * 0.17, hooded ? -0.85 : -1.0, hooded ? 0.85 : 1.0);
  ctx.closePath();
  ctx.fill();
  if (hat) {
    // the crown of the hat, set back from the face, with its ribbon
    const cr = L.head === 'tophat' ? u * 0.13 : u * 0.12;
    ellipse(ctx, -u * 0.005, 0, cr, cr, L.cap, '#05060a', 1);
    if (L.band) {
      ctx.strokeStyle = L.band;
      ctx.lineWidth = u * (L.head === 'tophat' ? 0.04 : 0.03);
      ctx.beginPath();
      ctx.arc(-u * 0.005, 0, cr - u * 0.02, 0, TAU);
      ctx.stroke();
    }
    if (L.head === 'tophat') ellipse(ctx, -u * 0.03, -u * 0.04, u * 0.05, u * 0.03, 'rgba(255,255,255,0.18)');
  } else if (L.band) {
    // beanie band (Classic Caper), headband (Insider) or hood edge (Midnight)
    ctx.strokeStyle = L.band;
    ctx.lineWidth = u * (L.head === 'band' ? 0.06 : 0.035);
    ctx.beginPath();
    if (L.head === 'band') ctx.arc(u * 0.06, 0, u * 0.15, Math.PI * 0.5, Math.PI * 1.5);
    else if (hooded) ctx.arc(u * 0.06, 0, u * 0.165, -0.95, 0.95);
    else ctx.arc(u * 0.06, 0, u * 0.12, Math.PI * 0.6, Math.PI * 1.4);
    ctx.stroke();
  }
  if (L.head === 'hair') {
    // a side parting
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = Math.max(1, u * 0.02);
    ctx.beginPath();
    ctx.moveTo(-u * 0.08, -u * 0.05);
    ctx.lineTo(u * 0.1, -u * 0.07);
    ctx.stroke();
  } else if (L.head === 'beret') {
    ellipse(ctx, u * 0.0, u * 0.03, u * 0.17, u * 0.15, L.cap, '#05060a', 1);
    ellipse(ctx, -u * 0.01, u * 0.03, u * 0.025, u * 0.025, '#05060a');
  }
  ctx.fillStyle = L.mask; // mask band
  ctx.fillRect(u * 0.12, -u * 0.15, u * 0.09, u * 0.3);
  for (const s of [-1, 1]) {
    ellipse(ctx, u * 0.165, s * u * 0.07, u * 0.05, u * 0.042, '#ffffff');
    ellipse(ctx, u * 0.185, s * u * 0.07, u * 0.022, u * 0.022, '#0b0b10');
  }
  if (L.detail === 'spectacles' && L.metal) {
    ctx.strokeStyle = L.metal;
    ctx.lineWidth = Math.max(1, u * 0.02);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(u * 0.17, s * u * 0.07, u * 0.062, 0, TAU);
      ctx.stroke();
    }
  }
  if (L.head === 'crown' && L.metal) {
    // a small silver crown on the hood, points facing back, one violet stone
    ctx.fillStyle = L.metal;
    ctx.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = Math.PI * 0.62 + (k / 4) * Math.PI * 0.76;
      const ca = Math.cos(a), sa = Math.sin(a);
      ctx.moveTo(u * 0.02 + ca * u * 0.08, sa * u * 0.08);
      ctx.lineTo(u * 0.02 + ca * u * 0.17, sa * u * 0.17);
      ctx.lineTo(u * 0.02 + Math.cos(a + 0.25) * u * 0.08, Math.sin(a + 0.25) * u * 0.08);
    }
    ctx.fill();
    ctx.strokeStyle = L.metal;
    ctx.lineWidth = u * 0.035;
    ctx.beginPath();
    ctx.arc(u * 0.02, 0, u * 0.085, Math.PI * 0.55, Math.PI * 1.45);
    ctx.stroke();
    ellipse(ctx, -u * 0.07, 0, u * 0.025, u * 0.025, '#9b6bff');
  }
  if (L.detail === 'apronStraps' && L.metal) {
    // restorer's loupe pushed up on the headband: a small brass ring with a glint
    ellipse(ctx, u * 0.02, -u * 0.15, u * 0.05, u * 0.05, '#bfe6ff', L.metal, Math.max(1, u * 0.025));
  }
}

/** One small costume detail on the shoulders/back (the head covers the front of the body). */
function bodyDetail(ctx: CanvasRenderingContext2D, u: number, L: ThiefLook) {
  const m = L.metal ?? INK.gold;
  if (L.detail === 'brassButtons') {
    // brass buttons on both shoulders (the scarf wrap covers the middle of the back)
    for (const s of [-1, 1]) ellipse(ctx, -u * 0.06, s * u * 0.235, u * 0.032, u * 0.032, m);
  } else if (L.detail === 'apronStraps') {
    ctx.strokeStyle = '#d8c49a';
    ctx.lineWidth = u * 0.05;
    ctx.beginPath();
    // apron straps crossing on the back, outside the scarf wrap
    ctx.moveTo(-u * 0.23, -u * 0.1);
    ctx.lineTo(-u * 0.08, u * 0.27);
    ctx.moveTo(-u * 0.23, u * 0.1);
    ctx.lineTo(-u * 0.08, -u * 0.27);
    ctx.stroke();
  } else if (L.detail === 'crescentPin') {
    ctx.fillStyle = m;
    ctx.beginPath();
    ctx.arc(-u * 0.02, u * 0.22, u * 0.05, 0, TAU);
    ctx.fill();
    ctx.fillStyle = L.body;
    ctx.beginPath();
    ctx.arc(-u * 0.0, u * 0.205, u * 0.042, 0, TAU);
    ctx.fill();
  } else if (L.detail === 'pinstripe') {
    // fine stripes across the shoulders and a brass watch chain on one side
    ctx.strokeStyle = 'rgba(255,240,220,0.28)';
    ctx.lineWidth = Math.max(0.75, u * 0.012);
    ctx.beginPath();
    for (const k of [-0.18, -0.1, 0.1, 0.18]) {
      ctx.moveTo(-u * 0.2, u * k);
      ctx.lineTo(u * 0.1, u * k * 1.15);
    }
    ctx.stroke();
    ctx.strokeStyle = m;
    ctx.lineWidth = Math.max(1, u * 0.02);
    ctx.beginPath();
    ctx.arc(-u * 0.02, u * 0.19, u * 0.07, Math.PI * 0.2, Math.PI * 0.9);
    ctx.stroke();
  } else if (L.detail === 'lapels') {
    // black satin lapels on both shoulders
    ctx.fillStyle = m;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(u * 0.16, s * u * 0.06);
      ctx.lineTo(u * 0.02, s * u * 0.29);
      ctx.lineTo(-u * 0.04, s * u * 0.2);
      ctx.closePath();
      ctx.fill();
    }
  } else if (L.detail === 'lanyard') {
    // staff lanyard: a cord over one shoulder and a white pass
    ctx.strokeStyle = L.signal;
    ctx.lineWidth = Math.max(1, u * 0.025);
    ctx.beginPath();
    ctx.moveTo(u * 0.02, -u * 0.17);
    ctx.lineTo(-u * 0.12, -u * 0.22);
    ctx.stroke();
    ctx.fillStyle = m;
    ctx.fillRect(-u * 0.2, -u * 0.27, u * 0.1, u * 0.07);
  } else if (L.detail === 'keyring') {
    // a ring of museum keys at the hip
    ctx.strokeStyle = m;
    ctx.lineWidth = Math.max(1, u * 0.02);
    ctx.beginPath();
    ctx.arc(-u * 0.05, -u * 0.25, u * 0.045, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = Math.max(1, u * 0.025);
    ctx.beginPath();
    for (const a of [-2.2, -1.6, -1.0]) {
      ctx.moveTo(-u * 0.05 + Math.cos(a) * u * 0.045, -u * 0.25 + Math.sin(a) * u * 0.045);
      ctx.lineTo(-u * 0.05 + Math.cos(a) * u * 0.11, -u * 0.25 + Math.sin(a) * u * 0.11);
    }
    ctx.stroke();
  } else if (L.detail === 'stripe') {
    // tracksuit stripes down both sides
    ctx.strokeStyle = m;
    ctx.lineWidth = Math.max(1, u * 0.03);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(0, 0, u * 0.21, u * 0.26, 0, s > 0 ? Math.PI * 0.3 : Math.PI * 1.3, s > 0 ? Math.PI * 0.7 : Math.PI * 1.7);
      ctx.stroke();
    }
  }
}

// ── Dash trail ───────────────────────────────────────────────────────────────
export interface TrailPoint {
  x: number;
  y: number;
  born: number;
  a: number;
}
export const TRAIL_LIFE = 0.2;

/** The equipped dash trail, drawn under the characters. Reduced motion: half the marks, fainter, fewer accents. */
export function drawTrail(ctx: CanvasRenderingContext2D, pts: TrailPoint[], now: number, ts: number, T: TrailLook) {
  const calm = settings.reducedMotion;
  const k0 = calm ? 0.6 : 1;
  for (let k = 0; k < pts.length; k++) {
    if (calm && k % 2 === 1) continue;
    const p = pts[k];
    const life = 1 - (now - p.born) / TRAIL_LIFE;
    if (life <= 0) continue;
    if (T.kind === 'clean') {
      ctx.globalAlpha = 0.35 * life * k0;
      ctx.fillStyle = T.color;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, ts * 0.26, ts * 0.22, p.a, 0, TAU);
      ctx.fill();
    } else if (T.kind === 'blueprint') {
      // drafting outline of the thief plus a short measuring tick: outline only, never a solid shape
      ctx.globalAlpha = 0.55 * life * k0;
      ctx.strokeStyle = T.color;
      ctx.lineWidth = Math.max(1, ts * 0.03);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, ts * 0.25, ts * 0.21, p.a, 0, TAU);
      ctx.stroke();
      if (!calm && k % 3 === 0) {
        const nx = -Math.sin(p.a), ny = Math.cos(p.a);
        ctx.beginPath();
        ctx.moveTo(p.x + nx * ts * 0.3, p.y + ny * ts * 0.3);
        ctx.lineTo(p.x + nx * ts * 0.42, p.y + ny * ts * 0.42);
        ctx.stroke();
      }
    } else if (T.kind === 'moon') {
      ctx.globalAlpha = 0.22 * life * k0;
      ctx.fillStyle = '#8f9bd6';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, ts * 0.22, ts * 0.19, p.a, 0, TAU);
      ctx.fill();
      if (k % (calm ? 4 : 2) === 0) {
        ctx.globalAlpha = 0.8 * life * k0;
        ctx.fillStyle = T.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, ts * 0.09, 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.arc(p.x + ts * 0.04, p.y - ts * 0.03, ts * 0.075, 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      }
    }
  }
  if (T.kind === 'stitch' && pts.length > 1) {
    // a running stitch along the dash path, with small cross stitches
    const life = Math.max(0, 1 - (now - pts[0].born) / TRAIL_LIFE);
    ctx.globalAlpha = (0.4 + 0.45 * life) * k0;
    ctx.strokeStyle = T.color;
    ctx.lineWidth = Math.max(1.5, ts * 0.06);
    ctx.setLineDash([ts * 0.14, ts * 0.1]);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.setLineDash([]);
    {
      ctx.lineWidth = Math.max(1, ts * 0.035);
      for (let k = 0; k < pts.length; k += calm ? 6 : 3) {
        const p = pts[k], c = ts * 0.08;
        ctx.beginPath();
        ctx.moveTo(p.x - c, p.y - c);
        ctx.lineTo(p.x + c, p.y + c);
        ctx.moveTo(p.x + c, p.y - c);
        ctx.lineTo(p.x - c, p.y + c);
        ctx.stroke();
      }
    }
  }
  ctx.globalAlpha = 1;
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
  ctx.font = `800 ${Math.round(size)}px Nunito, system-ui, -apple-system, sans-serif`;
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
  ctx.font = `800 ${Math.round(size)}px Nunito, system-ui, -apple-system, sans-serif`;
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
