// The static part of a room (floor, walls, display cases, baked light and shadow), drawn once into an
// offscreen canvas per room/size and then blitted every frame. Keeps per-frame cost low on phones.

import type { Grid } from '../core/grid';
import { hash, type Theme } from './theme';

export interface RoomLayer {
  canvas: HTMLCanvasElement;
  pad: number; // CSS px of frame around the board
}

const isWall = (g: Grid, c: number, r: number) => c < 0 || r < 0 || c >= g.cols || r >= g.rows || g.walls[r * g.cols + c] === 1;

export function buildRoomLayer(g: Grid, t: Theme, ts: number, dpr: number): RoomLayer {
  const pad = Math.max(6, Math.round(ts * 0.22));
  const w = g.cols * ts + pad * 2;
  const h = g.rows * ts + pad * 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const X = (c: number) => pad + c * ts;
  const Y = (r: number) => pad + r * ts;

  // Outer frame: thick museum wall with a gilded trim line
  ctx.fillStyle = t.wallFront;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = t.wallTop;
  ctx.fillRect(2, 2, w - 4, h - 4);
  ctx.strokeStyle = t.trim;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(pad - 2.5, pad - 2.5, g.cols * ts + 5, g.rows * ts + 5);
  ctx.globalAlpha = 1;

  // Floor
  for (let r = 0; r < g.rows; r++)
    for (let c = 0; c < g.cols; c++) {
      const i = r * g.cols + c;
      if (g.walls[i]) continue;
      drawFloorTile(ctx, t, X(c), Y(r), ts, c, r, i);
    }

  // Soft shadows cast by walls (light comes from the top-left)
  for (let r = 0; r < g.rows; r++)
    for (let c = 0; c < g.cols; c++) {
      if (isWall(g, c, r)) continue;
      const x = X(c);
      const y = Y(r);
      if (isWall(g, c, r - 1)) {
        const gr = ctx.createLinearGradient(0, y, 0, y + ts * 0.38);
        gr.addColorStop(0, 'rgba(0,0,0,0.45)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gr;
        ctx.fillRect(x, y, ts, ts * 0.38);
      }
      if (isWall(g, c - 1, r)) {
        const gr = ctx.createLinearGradient(x, 0, x + ts * 0.25, 0);
        gr.addColorStop(0, 'rgba(0,0,0,0.3)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gr;
        ctx.fillRect(x, y, ts * 0.25, ts);
      }
    }

  // Walls: top face + a front face where the wall meets floor to the south (stays inside its own tile)
  for (let r = 0; r < g.rows; r++)
    for (let c = 0; c < g.cols; c++) {
      if (!isWall(g, c, r)) continue;
      const x = X(c);
      const y = Y(r);
      const front = !isWall(g, c, r + 1) && r + 1 < g.rows;
      const fh = front ? ts * 0.22 : 0;
      ctx.fillStyle = t.wallTop;
      ctx.fillRect(x, y, ts, ts - fh);
      // gentle bevel highlight on top
      ctx.fillStyle = t.wallTopHi;
      ctx.fillRect(x, y, ts, Math.max(1, ts * 0.06));
      if (front) {
        const gr = ctx.createLinearGradient(0, y + ts - fh, 0, y + ts);
        gr.addColorStop(0, t.wallFront);
        gr.addColorStop(1, shade(t.wallFront, -0.35));
        ctx.fillStyle = gr;
        ctx.fillRect(x, y + ts - fh, ts, fh);
        ctx.fillStyle = t.trim;
        ctx.globalAlpha = 0.5;
        ctx.fillRect(x, y + ts - fh, ts, 1);
        ctx.globalAlpha = 1;
      }
      // rim lines on sides that face floor
      ctx.strokeStyle = t.rim;
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (!isWall(g, c, r - 1)) {
        ctx.moveTo(x, y + 0.5);
        ctx.lineTo(x + ts, y + 0.5);
      }
      if (!isWall(g, c - 1, r)) {
        ctx.moveTo(x + 0.5, y);
        ctx.lineTo(x + 0.5, y + ts - fh);
      }
      if (!isWall(g, c + 1, r)) {
        ctx.moveTo(x + ts - 0.5, y);
        ctx.lineTo(x + ts - 0.5, y + ts - fh);
      }
      ctx.stroke();
    }

  // Display cases on some wall tiles, with a pool of warm exhibition light around them
  for (let r = 0; r < g.rows; r++)
    for (let c = 0; c < g.cols; c++) {
      if (!isWall(g, c, r)) continue;
      const i = r * g.cols + c;
      if (hash(i, 7) > 0.4) continue;
      const x = X(c);
      const y = Y(r);
      const front = !isWall(g, c, r + 1) && r + 1 < g.rows;
      const fh = front ? ts * 0.22 : 0;
      const cx = x + ts / 2;
      const cy = y + (ts - fh) / 2;
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, ts * 1.1);
      glow.addColorStop(0, `rgba(${t.light},0.16)`);
      glow.addColorStop(1, `rgba(${t.light},0)`);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = glow;
      ctx.fillRect(cx - ts * 1.1, cy - ts * 1.1, ts * 2.2, ts * 2.2);
      ctx.globalCompositeOperation = 'source-over';
      drawCase(ctx, t, x, y, ts, ts - fh, i);
    }

  // Baked vignette: rooms fall off into darkness at the edges
  const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.72);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);

  return { canvas, pad };
}

function drawFloorTile(ctx: CanvasRenderingContext2D, t: Theme, x: number, y: number, ts: number, c: number, r: number, i: number) {
  const h1 = hash(i, 1);
  switch (t.floor) {
    case 'checker':
      ctx.fillStyle = (c + r) % 2 ? t.floorA : t.floorB;
      ctx.fillRect(x, y, ts, ts);
      // tiny gold diamond inlay at tile corners
      ctx.fillStyle = 'rgba(200,160,80,0.25)';
      ctx.beginPath();
      ctx.moveTo(x, y - ts * 0.06);
      ctx.lineTo(x + ts * 0.06, y);
      ctx.lineTo(x, y + ts * 0.06);
      ctx.lineTo(x - ts * 0.06, y);
      ctx.fill();
      break;
    case 'parquet': {
      ctx.fillStyle = t.floorA;
      ctx.fillRect(x, y, ts, ts);
      const vertical = (c + r) % 2 === 0;
      ctx.strokeStyle = t.grout;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = 1; k < 4; k++) {
        const o = (ts * k) / 4;
        if (vertical) {
          ctx.moveTo(x + o, y);
          ctx.lineTo(x + o, y + ts);
        } else {
          ctx.moveTo(x, y + o);
          ctx.lineTo(x + ts, y + o);
        }
      }
      ctx.stroke();
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = hash(i, 10 + k) > 0.5 ? t.floorB : 'rgba(255,200,140,0.03)';
        if (vertical) ctx.fillRect(x + (ts * k) / 4 + 1, y, ts / 4 - 1, ts);
        else ctx.fillRect(x, y + (ts * k) / 4 + 1, ts, ts / 4 - 1);
      }
      break;
    }
    case 'concrete':
      ctx.fillStyle = h1 > 0.5 ? t.floorA : t.floorB;
      ctx.fillRect(x, y, ts, ts);
      if (c % 3 === 0) {
        ctx.fillStyle = t.grout;
        ctx.fillRect(x, y, 1, ts);
      }
      if (r % 3 === 0) {
        ctx.fillStyle = t.grout;
        ctx.fillRect(x, y, ts, 1);
      }
      break;
    case 'plate':
      ctx.fillStyle = (c + r) % 2 ? t.floorA : t.floorB;
      ctx.fillRect(x, y, ts, ts);
      ctx.fillStyle = 'rgba(200,220,255,0.06)';
      for (let k = 0; k < 4; k++) {
        const px = x + ts * (k % 2 ? 0.7 : 0.3);
        const py = y + ts * (k < 2 ? 0.3 : 0.7);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(k % 2 ? 0.6 : -0.6);
        ctx.fillRect(-ts * 0.12, -ts * 0.03, ts * 0.24, ts * 0.06);
        ctx.restore();
      }
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      for (const [rx, ry] of [[0.08, 0.08], [0.92, 0.08], [0.08, 0.92], [0.92, 0.92]]) {
        ctx.beginPath();
        ctx.arc(x + ts * rx, y + ts * ry, Math.max(1, ts * 0.025), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    default: // sandstone
      ctx.fillStyle = h1 > 0.5 ? t.floorA : t.floorB;
      ctx.fillRect(x, y, ts, ts);
  }
  // grout lines (not for parquet/concrete, which draw their own)
  if (t.floor === 'sandstone' || t.floor === 'checker' || t.floor === 'plate') {
    ctx.fillStyle = t.grout;
    ctx.fillRect(x, y, ts, 1);
    ctx.fillRect(x, y, 1, ts);
  }
  // subtle marble/stone veins
  if (h1 > 0.45 && t.floor !== 'parquet') {
    ctx.strokeStyle = t.vein;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const a = hash(i, 2) * Math.PI;
    ctx.moveTo(x + ts * 0.15, y + ts * (0.2 + 0.6 * hash(i, 3)));
    ctx.quadraticCurveTo(x + ts * 0.5 + Math.cos(a) * ts * 0.2, y + ts * 0.5 + Math.sin(a) * ts * 0.2, x + ts * 0.85, y + ts * (0.2 + 0.6 * hash(i, 4)));
    ctx.stroke();
  }
}

/** A glass display case with a muted, theme-specific exhibit inside. */
function drawCase(ctx: CanvasRenderingContext2D, t: Theme, x: number, y: number, ts: number, h: number, i: number) {
  const m = ts * 0.14;
  const cw = ts - m * 2;
  const ch = h - m * 2;
  if (cw < 6 || ch < 6) return;
  // plinth
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(x + m + 2, y + m + 2, cw, ch);
  ctx.fillStyle = shade(t.wallTop, -0.25);
  ctx.fillRect(x + m, y + m, cw, ch);
  const col = t.exhibits[Math.floor(hash(i, 9) * t.exhibits.length)];
  const cx = x + ts / 2;
  const cy = y + m + ch / 2;
  const s = Math.min(cw, ch) * 0.32;
  ctx.fillStyle = col;
  ctx.strokeStyle = shade(col, -0.35);
  ctx.lineWidth = 1;
  const kind = Math.floor(hash(i, 11) * 3);
  ctx.beginPath();
  switch (t.treasure) {
    case 'chalice': // relics: amphora, bust, tablet
      if (kind === 0) {
        ctx.ellipse(cx, cy + s * 0.15, s * 0.6, s * 0.75, 0, 0, Math.PI * 2);
        ctx.rect(cx - s * 0.22, cy - s * 0.95, s * 0.44, s * 0.4);
      } else if (kind === 1) {
        ctx.arc(cx, cy - s * 0.3, s * 0.45, 0, Math.PI * 2);
        ctx.rect(cx - s * 0.6, cy + s * 0.15, s * 1.2, s * 0.6);
      } else ctx.rect(cx - s * 0.55, cy - s * 0.8, s * 1.1, s * 1.6);
      break;
    case 'crown': // royal: portrait, armour, orb
      if (kind === 0) {
        ctx.rect(cx - s * 0.8, cy - s * 0.9, s * 1.6, s * 1.8);
      } else if (kind === 1) {
        ctx.ellipse(cx, cy, s * 0.7, s * 0.85, 0, 0, Math.PI * 2);
      } else ctx.arc(cx, cy, s * 0.6, 0, Math.PI * 2);
      break;
    case 'gem': // modern: sphere, cube, canvas
      if (kind === 0) ctx.arc(cx, cy, s * 0.7, 0, Math.PI * 2);
      else if (kind === 1) {
        ctx.moveTo(cx, cy - s * 0.85);
        ctx.lineTo(cx + s * 0.8, cy + s * 0.7);
        ctx.lineTo(cx - s * 0.8, cy + s * 0.7);
        ctx.closePath();
      } else ctx.rect(cx - s * 0.8, cy - s * 0.6, s * 1.6, s * 1.2);
      break;
    case 'egg': // natural history: skull, fern, mineral
      if (kind === 0) {
        ctx.ellipse(cx, cy - s * 0.1, s * 0.65, s * 0.55, 0, 0, Math.PI * 2);
        ctx.rect(cx - s * 0.35, cy + s * 0.3, s * 0.7, s * 0.45);
      } else if (kind === 1) {
        for (let k = -2; k <= 2; k++) ctx.ellipse(cx + k * s * 0.28, cy, s * 0.14, s * 0.7, k * 0.3, 0, Math.PI * 2);
      } else {
        ctx.moveTo(cx - s * 0.7, cy + s * 0.6);
        ctx.lineTo(cx - s * 0.3, cy - s * 0.8);
        ctx.lineTo(cx + s * 0.5, cy - s * 0.4);
        ctx.lineTo(cx + s * 0.7, cy + s * 0.6);
        ctx.closePath();
      }
      break;
    default: // vault: safe door, deposit boxes
      if (kind === 0) {
        ctx.arc(cx, cy, s * 0.75, 0, Math.PI * 2);
      } else {
        for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) ctx.rect(cx - s * 0.8 + a * s * 0.85, cy - s * 0.8 + b * s * 0.85, s * 0.75, s * 0.75);
      }
  }
  ctx.fill();
  ctx.stroke();
  // glass: frame + diagonal reflection
  ctx.strokeStyle = 'rgba(220,240,255,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + m + 0.5, y + m + 0.5, cw - 1, ch - 1);
  ctx.fillStyle = 'rgba(220,240,255,0.07)';
  ctx.fillRect(x + m, y + m, cw, ch);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.moveTo(x + m + cw * 0.15, y + m + ch * 0.55);
  ctx.lineTo(x + m + cw * 0.55, y + m + ch * 0.15);
  ctx.stroke();
}

/** Lighten (amt > 0) or darken (amt < 0) a #rrggbb colour. */
export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}
