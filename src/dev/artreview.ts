// Phase 2 review page (artreview.html, dev server only; not part of the game build).
import { parseLayout } from '../core/grid';
import { LAYOUTS } from '../layouts/museums';
import { buildRoomLayer } from '../rendering/room';
import { drawGate, drawGuard, drawThief, drawTreasure, drawTorchCone } from '../rendering/sprites';
import { THEMES, INK, type ThemeId } from '../rendering/theme';
import { ALL_LOOKS, BAG_LOOKS, TRAIL_LOOKS, colourDistance, contrast, type ThiefLook } from '../rendering/outfits';
import { CATALOG } from '../cosmetics/catalog';
import { drawTrail, type TrailPoint } from '../rendering/sprites';
import { settings } from '../settings';

const NAMES: Record<string, string> = Object.fromEntries(CATALOG.map((i) => [i.id, `${i.name}${i.price ? ` · ${i.price}` : i.prestige ? ' · prestige' : ' · free'}`]));
const THEME_IDS: ThemeId[] = ['relics', 'royal', 'modern', 'natural', 'vault'];
const dpr = Math.min(2, window.devicePixelRatio || 1);
let ts = 37;
let frozen = false;
settings.reducedMotion = false;

// A 4×3-tile window of each museum's room with the most floor, for the backdrop.
const rooms = THEME_IDS.map((id) => {
  const def = LAYOUTS.find((l) => l.theme === id)!;
  const { grid } = parseLayout(def.rows);
  let best = { c: 0, r: 0, n: -1 };
  for (let r = 1; r + 3 <= grid.rows; r++)
    for (let c = 0; c + 4 <= grid.cols; c++) {
      let n = 0;
      for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) n += grid.walls[(r + y) * grid.cols + c + x] ? 0 : 1;
      if (n > best.n) best = { c, r, n };
    }
  const floor: number[] = [];
  for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) if (!grid.walls[(best.r + y) * grid.cols + best.c + x]) floor.push(y * 4 + x);
  return { id, grid, win: best, floor, layer: null as ReturnType<typeof buildRoomLayer> | null, layerTs: 0 };
});

function sizeCanvas(cv: HTMLCanvasElement, w: number, h: number) {
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  cv.style.width = `${w}px`;
  cv.style.height = `${h}px`;
  const ctx = cv.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

const LABEL_W = 230;
function drawGrid(now: number) {
  const cw = ts * 4, ch = ts * 3, gap = 8;
  const cv = document.getElementById('grid') as HTMLCanvasElement;
  const ctx = sizeCanvas(cv, LABEL_W + THEME_IDS.length * (cw + gap), 22 + ALL_LOOKS.length * (ch + gap));
  ctx.fillStyle = '#9aa3ba';
  ctx.font = '12px system-ui';
  THEME_IDS.forEach((id, k) => ctx.fillText(id, LABEL_W + k * (cw + gap), 14));
  ALL_LOOKS.forEach((look, row) => {
    const y0 = 22 + row * (ch + gap);
    ctx.fillStyle = '#e9ecf5';
    ctx.font = '13px system-ui';
    ctx.fillText(NAMES[look.id] ?? look.id, 0, y0 + ch / 2 + 4);
    rooms.forEach((rm, k) => {
      const x0 = LABEL_W + k * (cw + gap);
      if (!rm.layer || rm.layerTs !== ts) {
        rm.layer = buildRoomLayer(rm.grid, THEMES[rm.id], ts, dpr);
        rm.layerTs = ts;
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0, cw, ch);
      ctx.clip();
      const ox = x0 - rm.win.c * ts, oy = y0 - rm.win.r * ts;
      ctx.drawImage(rm.layer.canvas, ox - rm.layer.pad, oy - rm.layer.pad, rm.layer.canvas.width / dpr, rm.layer.canvas.height / dpr);
      const at = (c: number, r: number) => ({ x: x0 + c * ts, y: y0 + r * ts });
      const th = at(1.7, 1.6), gd = at(3.4, 2.45), tr = at(0.5, 0.5), gt = at(2.5, 0.5);
      drawGate(ctx, gt.x, gt.y, ts, { value: 6, drop: 1, affordable: true, breakFrac: 0, underAttack: false, pending: false, t: now, seed: 3 });
      drawTreasure(ctx, tr.x, tr.y, ts, THEMES[rm.id].treasure, false, now, 5);
      const ga = Math.atan2(th.y - gd.y, th.x - gd.x);
      drawTorchCone(ctx, gd.x, gd.y, ts, ga, 1);
      drawGuard(ctx, gd.x, gd.y, ts, { angle: ga, speed: 1, sleeping: false, breaking: false, recovering: false, t: now });
      drawThief(ctx, th.x, th.y, ts, { angle: Math.PI * 0.15, speed: 1, dashing: false, carried: 12, t: now, look });
      ctx.restore();
    });
  });
}

const trails: { x: number; y: number; born: number }[][] = ALL_LOOKS.map(() => []);
function drawPoses(now: number) {
  const cw = ts * 2.2, ch = ts * 1.6;
  const cv = document.getElementById('poses') as HTMLCanvasElement;
  const ctx = sizeCanvas(cv, LABEL_W + 4 * cw, ALL_LOOKS.length * ch);
  ALL_LOOKS.forEach((look, row) => {
    const y = row * ch + ch / 2;
    ctx.fillStyle = THEMES.relics.floorA;
    ctx.fillRect(LABEL_W, row * ch, 4 * cw, ch - 4);
    ctx.fillStyle = '#e9ecf5';
    ctx.font = '13px system-ui';
    ctx.fillText(NAMES[look.id] ?? look.id, 0, y + 4);
    drawThief(ctx, LABEL_W + cw * 0.5, y, ts, { angle: Math.PI / 2, speed: 0, dashing: false, carried: 0, t: now, look });
    drawThief(ctx, LABEL_W + cw * 1.5, y, ts, { angle: 0, speed: 1, dashing: false, carried: 0, t: now, look });
    // dash: same trail the game draws (default trail, INK.scarf ellipses for 0.2 s)
    const dx = LABEL_W + cw * 2.2 + ((now * 1.6) % 1) * cw * 0.7;
    const tr = trails[row];
    if (!frozen) tr.push({ x: dx, y, born: now });
    for (let k = tr.length - 1; k >= 0; k--) {
      const age = now - tr[k].born;
      if (age > 0.2 || tr[k].x > dx) { tr.splice(k, 1); continue; }
      ctx.globalAlpha = 0.35 * (1 - age / 0.2);
      ctx.fillStyle = INK.scarf;
      ctx.beginPath();
      ctx.ellipse(tr[k].x, tr[k].y, ts * 0.26, ts * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawThief(ctx, dx, y, ts, { angle: 0, speed: 2.5, dashing: true, carried: 0, t: now, look });
    drawThief(ctx, LABEL_W + cw * 3.5, y, ts, { angle: -Math.PI / 4, speed: 1, dashing: false, carried: 40, t: now, look });
  });
}

function drawKit(now: number) {
  const cw = ts * 4, ch = ts * 2, gap = 8;
  const rows = [...BAG_LOOKS.map((b) => ({ kind: 'bag' as const, id: b.id })), ...TRAIL_LOOKS.map((t) => ({ kind: 'trail' as const, id: t.id }))];
  const cv = document.getElementById('kit') as HTMLCanvasElement;
  const ctx = sizeCanvas(cv, LABEL_W + THEME_IDS.length * (cw + gap), rows.length * (ch + gap));
  rows.forEach((row, k) => {
    const y0 = k * (ch + gap);
    ctx.fillStyle = '#e9ecf5';
    ctx.font = '13px system-ui';
    ctx.fillText(NAMES[row.id] ?? row.id, 0, y0 + ch / 2 + 4);
    rooms.forEach((rm, j) => {
      const x0 = LABEL_W + j * (cw + gap);
      if (!rm.layer || rm.layerTs !== ts) {
        rm.layer = buildRoomLayer(rm.grid, THEMES[rm.id], ts, dpr);
        rm.layerTs = ts;
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0, cw, ch);
      ctx.clip();
      const ox = x0 - rm.win.c * ts, oy = y0 - rm.win.r * ts;
      ctx.drawImage(rm.layer.canvas, ox - rm.layer.pad, oy - rm.layer.pad, rm.layer.canvas.width / dpr, rm.layer.canvas.height / dpr);
      const y = y0 + ch / 2;
      if (row.kind === 'bag') {
        drawThief(ctx, x0 + cw * 0.3, y, ts, { angle: 0, speed: 1, dashing: false, carried: 8, t: now, bag: BAG_LOOKS.find((b) => b.id === row.id) });
        drawThief(ctx, x0 + cw * 0.72, y, ts, { angle: Math.PI, speed: 1, dashing: false, carried: 60, t: now, bag: BAG_LOOKS.find((b) => b.id === row.id) });
      } else {
        const pts: TrailPoint[] = [];
        const head = x0 + cw * 0.78;
        for (let q = 0; q < 12; q++) pts.push({ x: head - (12 - q) * ts * 0.17, y, born: now - 0.015 * (12 - q), a: 0 });
        drawTrail(ctx, pts, now, ts, TRAIL_LOOKS.find((t) => t.id === row.id)!);
        drawGuard(ctx, x0 + ts * 0.5, y0 + ts * 0.5, ts, { angle: Math.PI, speed: 0, sleeping: false, breaking: false, recovering: false, t: now });
        drawThief(ctx, head, y, ts, { angle: 0, speed: 2.5, dashing: true, carried: 0, t: now });
      }
      ctx.restore();
    });
  });
}

function drawLarge(now: number) {
  const big = 90, cw = 170;
  const cv = document.getElementById('large') as HTMLCanvasElement;
  const ctx = sizeCanvas(cv, 5 * cw, Math.ceil(ALL_LOOKS.length / 5) * 170);
  ALL_LOOKS.forEach((look, k) => {
    const x = (k % 5) * cw + cw / 2, y0 = Math.floor(k / 5) * 170;
    ctx.fillStyle = '#141622';
    ctx.beginPath();
    ctx.roundRect((k % 5) * cw + 6, y0, cw - 12, 160, 14);
    ctx.fill();
    drawThief(ctx, x, y0 + 70, big, { angle: -Math.PI / 2 + 0.5, speed: 0, dashing: false, carried: 0, t: now, look });
    ctx.fillStyle = '#e9ecf5';
    ctx.font = '13px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText((NAMES[look.id] ?? look.id).split(' · ')[0], x, y0 + 148);
    ctx.textAlign = 'left';
  });
}

function bench(look: ThiefLook) {
  const cv = document.createElement('canvas');
  cv.width = 200;
  cv.height = 200;
  const ctx = cv.getContext('2d')!;
  const N = 4000;
  const t0 = performance.now();
  for (let i = 0; i < N; i++) drawThief(ctx, 100, 100, 41, { angle: i * 0.01, speed: 1, dashing: false, carried: 10, t: i / 60, look });
  ctx.getImageData(0, 0, 1, 1); // flush
  return ((performance.now() - t0) / N) * 1000;
}

function metrics() {
  const floors = THEME_IDS.flatMap((id) => [THEMES[id].floorA, THEMES[id].floorB]);
  bench(ALL_LOOKS[0]); // warm up
  const base = bench(ALL_LOOKS[0]);
  const classicGuard = colourDistance(ALL_LOOKS[0].body, INK.guard);
  const rows = ALL_LOOKS.map((l) => {
    const sig = Math.min(...floors.map((f) => contrast(l.signal, f)));
    const rim = Math.min(...floors.map((f) => contrast(l.rim, f)));
    const guard = colourDistance(l.body, INK.guard);
    const us = bench(l);
    return `<tr><td>${NAMES[l.id]}</td><td class="${sig >= 4.5 ? 'ok' : 'bad'}">${sig.toFixed(1)}:1</td><td class="${rim >= 3 ? 'ok' : 'bad'}">${rim.toFixed(1)}:1</td><td class="${guard >= classicGuard - 0.5 ? 'ok' : 'bad'}">${guard.toFixed(0)}</td><td>${us.toFixed(1)} µs (${((us / base) * 100).toFixed(0)}%)</td></tr>`;
  });
  // bags (carrying 40) and a full 12-point dash trail, per frame
  const cv = document.createElement('canvas');
  cv.width = cv.height = 200;
  const c2 = cv.getContext('2d')!;
  const time = (f: () => void) => {
    const t0 = performance.now();
    for (let i = 0; i < 4000; i++) f();
    c2.getImageData(0, 0, 1, 1);
    return ((performance.now() - t0) / 4000) * 1000;
  };
  const pts: TrailPoint[] = Array.from({ length: 12 }, (_, q) => ({ x: 20 + q * 7, y: 100, born: -0.015 * (12 - q), a: 0 }));
  const kit = [
    ...BAG_LOOKS.map((b) => `<tr><td>Bag: ${NAMES[b.id]}</td><td colspan="3"></td><td>${time(() => drawThief(c2, 100, 100, 41, { angle: 0, speed: 1, dashing: false, carried: 40, t: 0, bag: b })).toFixed(1)} µs (thief + bag)</td></tr>`),
    ...TRAIL_LOOKS.map((t) => `<tr><td>Trail: ${NAMES[t.id]}</td><td colspan="3"></td><td>${time(() => drawTrail(c2, pts, 0, 41, t)).toFixed(1)} µs (dash frames only)</td></tr>`),
  ];
  rows.push(...kit);
  (document.getElementById('metrics') as HTMLTableElement).innerHTML =
    '<tr><th>Outfit</th><th>Tail vs floors (≥ 4.5)</th><th>Rim vs floors (≥ 3)</th><th>Body vs guard uniform (≥ Classic)</th><th>Draw cost</th></tr>' + rows.join('');
}

const sizes = document.getElementById('sizes')!;
for (const [label, v] of [['360 px phone · 37 px tile', 37], ['390 px · 41 px', 41], ['430 px · 45 px', 45]] as const) {
  const b = document.createElement('button');
  b.textContent = label;
  b.setAttribute('aria-pressed', String(v === ts));
  b.onclick = () => {
    ts = v;
    sizes.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  };
  sizes.appendChild(b);
}
const toggle = (id: string, f: (on: boolean) => void) => {
  const b = document.getElementById(id)!;
  b.onclick = () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(on));
    f(on);
  };
};
toggle('motion', (on) => (settings.reducedMotion = on));
toggle('freeze', (on) => (frozen = on));

let still = 0;
function frame(ms: number) {
  const now = frozen ? still : (still = ms / 1000);
  drawGrid(now);
  drawPoses(now);
  drawKit(now);
  drawLarge(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
setTimeout(metrics, 300);
