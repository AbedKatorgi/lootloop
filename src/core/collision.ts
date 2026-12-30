// Circle-vs-tile collision. Walls, gates and the room edge are solid squares.
// Circles slide along faces and round corners; they can never squeeze diagonally
// between two blocked tiles that touch at a corner (the gap is zero width).

import { colOf, rowOf } from './grid';
import { isBlocked, type Body, type GameState } from './state';

function resolve(s: GameState, b: Body, radius: number) {
  const c0 = Math.floor(b.x - radius);
  const c1 = Math.floor(b.x + radius);
  const r0 = Math.floor(b.y - radius);
  const r1 = Math.floor(b.y + radius);
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if (!isBlocked(s, c, r)) continue;
      const px = Math.max(c, Math.min(b.x, c + 1));
      const py = Math.max(r, Math.min(b.y, r + 1));
      const dx = b.x - px;
      const dy = b.y - py;
      const d2 = dx * dx + dy * dy;
      if (d2 >= radius * radius) continue;
      if (d2 > 1e-12) {
        const d = Math.sqrt(d2);
        b.x += (dx / d) * (radius - d);
        b.y += (dy / d) * (radius - d);
      } else {
        // Centre inside the box (only possible if a gate closed on someone — guarded against): push out the shallow way.
        const left = b.x - c;
        const right = c + 1 - b.x;
        const up = b.y - r;
        const down = r + 1 - b.y;
        const m = Math.min(left, right, up, down);
        if (m === left) b.x = c - radius;
        else if (m === right) b.x = c + 1 + radius;
        else if (m === up) b.y = r - radius;
        else b.y = r + 1 + radius;
      }
    }
  }
}

/** Move a circle by (dx, dy) with sub-steps no longer than half its radius, so fast moves (dash) can't tunnel. */
export function moveBody(s: GameState, b: Body, dx: number, dy: number, radius: number) {
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(dist / (radius * 0.5)));
  for (let k = 0; k < steps; k++) {
    b.x += dx / steps;
    resolve(s, b, radius);
    b.y += dy / steps;
    resolve(s, b, radius);
  }
}

/** Does a circle overlap tile i at all? */
export function circleOverlapsTile(s: GameState, b: { x: number; y: number }, radius: number, i: number): boolean {
  const c = colOf(s.grid, i);
  const r = rowOf(s.grid, i);
  const px = Math.max(c, Math.min(b.x, c + 1));
  const py = Math.max(r, Math.min(b.y, r + 1));
  return (b.x - px) ** 2 + (b.y - py) ** 2 < radius * radius;
}

/**
 * Closest distance between two bodies during the last tick, assuming each moved in a straight line
 * from (px,py) to (x,y) over the same interval. Used for capture so neither a dash nor a fast guard
 * can pass through the other between ticks.
 */
export function closestApproach(a: Body, b: Body): number {
  const rx = a.px - b.px;
  const ry = a.py - b.py;
  const vx = a.x - a.px - (b.x - b.px);
  const vy = a.y - a.py - (b.y - b.py);
  const vv = vx * vx + vy * vy;
  const t = vv > 1e-12 ? Math.max(0, Math.min(1, -(rx * vx + ry * vy) / vv)) : 1;
  return Math.hypot(rx + vx * t, ry + vy * t);
}
