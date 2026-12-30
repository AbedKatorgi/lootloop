// The simulation tick. Pure: no DOM, canvas or audio. Deterministic for a given seed + inputs + dt.
//
// ORDER OF RESOLUTION INSIDE ONE TICK (ties are decided by this order, never by frame timing):
//   1. Thief: dash trigger → velocity/acceleration → movement & collision → bribe progress.
//   2. Treasure pickup (one per tick at most).
//   3. Pending gates slam if the thief and guard have fully left their tiles.
//   4. Skylight timer advances (a window that closes this tick is closed before step 5).
//   5. ESCAPE: thief on an open skylight banks loot. Escape is checked before the guard moves,
//      so escape beats capture when both would happen in the same tick.
//   6. Guard moves (or breaks a gate / recovers).
//   7. Pending gates checked again (the guard may have stepped off one).
//   8. CAPTURE: swept test over both bodies' movement this tick.
//   9. Treasures revalidated if the map changed; soft-lock fail-safe timer.

import { CONFIG as C } from '../config';
import { bfs, colOf, inBounds, rowOf, tileAt } from './grid';
import { circleOverlapsTile, closestApproach, moveBody } from './collision';
import { bribeTimeFor, guardSpeed, skylightPickupsNeeded } from './difficulty';
import { planGuard } from './pathfinding';
import { pickSkylightTile, revalidateTreasures, spawnTreasure, stepsFromThief } from './spawning';
import {
  centreOf,
  isBlocked,
  enterNextRoom,
  setGates,
  stopSteering,
  tileOf,
  walkable,
  type Dir,
  type GameState,
  type Input,
} from './state';

export * from './state';
export { bribeTimeFor, guardSpeed, skylightPickupsNeeded } from './difficulty';
export { planGuard } from './pathfinding';
export { pickSkylightTile, stepsFromThief, spawnTreasure } from './spawning';

// ── Swipe steering ───────────────────────────────────────────────────────────
const isWall = (s: GameState, c: number, r: number) => !inBounds(s.grid, c, r) || s.grid.walls[tileAt(s.grid, c, r)] === 1;

/**
 * Can the thief start running in direction d right now? Returns the lane centre to slide onto (the
 * coordinate across d), or null. Forgiving: the thief may be up to cornerTolerance before or past the
 * centre of the tile where the opening is. Gates count as openings only for a fresh swipe (`gatesOk`), so
 * a remembered early turn can never steer you into a gate and start a payment you didn't ask for.
 */
function turnLane(s: GameState, d: Dir, gatesOk: boolean): number | null {
  const t = s.thief;
  const c = Math.floor(t.x);
  const r = Math.floor(t.y);
  const across = d.x !== 0 ? t.y : t.x; // coordinate that must line up with a lane
  const lane = (d.x !== 0 ? r : c) + 0.5;
  if (Math.abs(across - lane) > C.cornerTolerance + 1e-9) return null;
  const nc = c + d.x;
  const nr = r + d.y;
  if (isWall(s, nc, nr)) return null;
  if (!gatesOk && s.gates.has(tileAt(s.grid, nc, nr))) return null;
  return lane;
}

function setHeading(s: GameState, d: Dir, lane: number) {
  const st = s.steer;
  const perpendicular = (st.hx === 0 && st.hy === 0) || st.hx * d.x + st.hy * d.y === 0;
  st.hx = d.x;
  st.hy = d.y;
  st.wx = st.wy = st.wt = 0;
  st.align = perpendicular ? lane : NaN;
}

/** A swipe (or arrow key) arrived this tick. */
function queueTurn(s: GameState, d: Dir) {
  const st = s.steer;
  st.lastX = s.thief.x;
  st.lastY = s.thief.y;
  st.lastDx = d.x;
  st.lastDy = d.y;
  if (st.hx === d.x && st.hy === d.y) {
    st.wx = st.wy = st.wt = 0; // already going that way
    return;
  }
  const inContact = s.bribe.tile >= 0;
  if (inContact) {
    // Swiping any other way lets go of the gate: the payment is cancelled and nothing is spent.
    const gate = s.gates.get(s.bribe.tile);
    if (gate && !s.bribe.locked) s.events.push({ type: 'bribeCancelled', tile: s.bribe.tile, value: gate.value, progress: s.bribe.t / bribeTimeFor(gate.value) });
    s.bribe = { tile: -1, t: 0, locked: false };
  }
  if (st.hx === -d.x && st.hy === -d.y && (d.x !== 0 || d.y !== 0)) {
    // Reversing is always possible: same lane, other way, at the same speed straight away.
    st.hx = d.x;
    st.hy = d.y;
    s.thief.vx = -s.thief.vx;
    s.thief.vy = -s.thief.vy;
    st.wx = st.wy = st.wt = 0;
    st.align = NaN;
    s.events.push({ type: 'turn', how: 'reverse' });
    return;
  }
  const lane = turnLane(s, d, true);
  if (lane !== null) {
    setHeading(s, d, lane);
    s.events.push({ type: 'turn', how: 'now' });
    return;
  }
  if (inContact) st.hx = st.hy = 0; // let go of the gate while the turn waits
  st.wx = d.x;
  st.wy = d.y;
  st.wt = C.turnBufferTime;
}

/** Each tick: take a remembered turn as soon as there's an opening, or drop it when it expires. */
function updateSteer(s: GameState, dt: number) {
  const st = s.steer;
  if (st.wt <= 0) return;
  const d = { x: st.wx, y: st.wy };
  const lane = turnLane(s, d, false);
  if (lane !== null) {
    setHeading(s, d, lane);
    s.events.push({ type: 'turn', how: 'buffered' });
    return;
  }
  st.wt -= dt;
  if (st.wt <= 0) {
    st.wx = st.wy = st.wt = 0;
    s.events.push({ type: 'turn', how: 'expired' });
  }
}

// ── Thief ────────────────────────────────────────────────────────────────────
function tryDash(s: GameState, ix: number, iy: number, len: number) {
  const t = s.thief;
  if (t.dashCd > 0 || t.dashT > 0) return;
  let dx = 0;
  let dy = 0;
  if (len >= C.dashMinDirection) {
    dx = ix / len;
    dy = iy / len;
  } else {
    const sp = Math.hypot(t.vx, t.vy);
    if (sp < C.dashMinDirection * C.thiefSpeed) return; // no direction established: ignore, no cooldown spent
    dx = t.vx / sp;
    dy = t.vy / sp;
  }
  t.dashT = C.dashDuration;
  t.dashCd = C.dashCooldown;
  t.dashX = dx;
  t.dashY = dy;
  t.fx = dx;
  t.fy = dy;
  s.bribe = { tile: -1, t: 0, locked: false }; // a dash cancels any bribe in progress
  s.events.push({ type: 'dash', x: dx, y: dy });
}

function updateThief(s: GameState, input: Input, dt: number) {
  const t = s.thief;
  if (input.turn) queueTurn(s, input.turn);
  updateSteer(s, dt);
  const direct = input.direct || input.x !== 0 || input.y !== 0;
  if (input.direct && (s.steer.hx !== 0 || s.steer.hy !== 0 || s.steer.wt > 0)) {
    s.steer.hx = s.steer.hy = s.steer.wx = s.steer.wy = s.steer.wt = 0;
  }
  let ix = direct ? input.x : s.steer.hx;
  let iy = direct ? input.y : s.steer.hy;
  if (ix !== 0 || iy !== 0) s.thiefMoved = true;
  let len = Math.hypot(ix, iy);
  if (len > 1) {
    ix /= len;
    iy /= len;
    len = 1;
  }
  t.dashCd = Math.max(0, t.dashCd - dt);
  if (input.dash) tryDash(s, ix, iy, len);

  if (t.dashT > 0) {
    // Dash: fixed direction, fixed speed, normal collision. No lane assist, no bribing.
    const sp = C.thiefSpeed * C.dashSpeedMultiplier;
    const step = Math.min(dt, t.dashT);
    t.dashT -= dt;
    const bx = t.x;
    const by = t.y;
    moveBody(s, t, t.dashX * sp * step, t.dashY * sp * step, C.thiefRadius);
    t.vx = (t.x - bx) / dt;
    t.vy = (t.y - by) / dt;
    if (t.dashT <= 0) {
      // leave the dash at normal running speed in the same direction
      const rs = Math.hypot(t.vx, t.vy);
      if (rs > C.thiefSpeed) {
        t.vx *= C.thiefSpeed / rs;
        t.vy *= C.thiefSpeed / rs;
      }
    }
    return;
  }

  if (len > 0.05) {
    t.fx = ix / len;
    t.fy = iy / len;
  }

  // Swipe corner: a turn taken a little early or late first finishes the short distance to the junction's
  // centre, then carries on in the new direction, all at constant running speed in the same tick (no
  // sideways jolt, no speed burst, no slowdown). Momentum is kept through the corner.
  const st = s.steer;
  if (!direct && !Number.isNaN(st.align)) {
    const acrossX = st.hy !== 0; // running vertically → line up x first
    const diff = st.align - (acrossX ? t.x : t.y);
    const budget = C.thiefSpeed * dt;
    const a = Math.sign(diff) * Math.min(Math.abs(diff), budget);
    const rest = budget - Math.abs(a);
    const bx = t.x;
    const by = t.y;
    moveBody(s, t, acrossX ? a : st.hx * rest, acrossX ? st.hy * rest : a, C.thiefRadius);
    if (Math.abs(diff - a) < 1e-6) st.align = NaN;
    const ahead = acrossX ? (t.y - by) * st.hy : (t.x - bx) * st.hx; // progress in the new direction
    const blocked = rest > 1e-6 && ahead < rest * 0.5;
    t.vx = blocked ? 0 : st.hx * C.thiefSpeed;
    t.vy = blocked ? 0 : st.hy * C.thiefSpeed;
    updateBribe(s, st.hx, st.hy, 1, dt);
    return;
  }

  let tx = ix * C.thiefSpeed;
  let ty = iy * C.thiefSpeed;
  let cx = 0; // lane-assist correction (displacement this tick)
  let cy = 0;

  // Lane assist: keep the thief centred in corridors and round corners for them.
  if (len > 0.05 && C.laneAssist > 0) {
    const horiz = Math.abs(ix) >= Math.abs(iy);
    const tc = Math.floor(t.x);
    const tr = Math.floor(t.y);
    const sMain = Math.sign(horiz ? ix : iy);
    const perpIn = horiz ? iy : ix;
    const perp = horiz ? t.y : t.x;
    const perpCentre = (horiz ? tr : tc) + 0.5;
    const blockedRel = (dMain: number, dPerp: number) =>
      horiz ? isBlocked(s, tc + dMain, tr + dPerp) : isBlocked(s, tc + dPerp, tr + dMain);
    const aheadOpen = !blockedRel(sMain, 0);
    const pSign = Math.sign(perpIn);
    const perpOpen = Math.abs(perpIn) > 0.2 && !blockedRel(0, pSign);
    const a = C.laneAssist * dt;
    let corr = 0;
    if (aheadOpen && !perpOpen) {
      corr = Math.max(-a, Math.min(a, perpCentre - perp));
      if (horiz) ty = 0;
      else tx = 0;
    } else if (!aheadOpen) {
      const off = perp - perpCentre;
      const side = off >= 0 ? 1 : -1;
      if (Math.abs(off) > 0.12 && !blockedRel(0, side) && !blockedRel(sMain, side)) corr = side * a;
    }
    if (horiz) cy = corr;
    else cx = corr;
  }

  // Acceleration toward the target velocity (short ramps: responsive, not floaty).
  const accel = len > 0.05 ? C.thiefSpeed / C.thiefAccelTime : C.thiefSpeed / C.thiefStopTime;
  const dvx = tx - t.vx;
  const dvy = ty - t.vy;
  const dv = Math.hypot(dvx, dvy);
  const maxDv = accel * dt;
  if (dv <= maxDv) {
    t.vx = tx;
    t.vy = ty;
  } else {
    t.vx += (dvx / dv) * maxDv;
    t.vy += (dvy / dv) * maxDv;
  }

  const bx = t.x;
  const by = t.y;
  moveBody(s, t, t.vx * dt + cx, t.vy * dt + cy, C.thiefRadius);
  // Walls absorb velocity: keep only what actually happened (minus the assist nudge).
  t.vx = (t.x - bx - cx) / dt;
  t.vy = (t.y - by - cy) / dt;
  const sp = Math.hypot(t.vx, t.vy);
  if (sp > C.thiefSpeed) {
    t.vx *= C.thiefSpeed / sp;
    t.vy *= C.thiefSpeed / sp;
  }
  updateBribe(s, ix, iy, len, dt);
}

function updateBribe(s: GameState, ix: number, iy: number, len: number, dt: number) {
  const t = s.thief;
  let target = -1;
  if (len >= C.bribeMinInput) {
    const horiz = Math.abs(ix) >= Math.abs(iy);
    const tc = Math.floor(t.x);
    const tr = Math.floor(t.y);
    const nc = horiz ? tc + Math.sign(ix) : tc;
    const nr = horiz ? tr : tr + Math.sign(iy);
    if (inBounds(s.grid, nc, nr)) {
      const gi = tileAt(s.grid, nc, nr);
      if (s.gates.has(gi)) {
        let gap: number;
        if (horiz) gap = ix > 0 ? nc - (t.x + C.thiefRadius) : t.x - C.thiefRadius - (nc + 1);
        else gap = iy > 0 ? nr - (t.y + C.thiefRadius) : t.y - C.thiefRadius - (nr + 1);
        // Square-on only: brushing past a gate's corner, or a gate beside the lane, never starts a payment.
        const across = horiz ? t.y - (tr + 0.5) : t.x - (tc + 0.5);
        if (gap < C.bribeContactGap && Math.abs(across) <= C.bribeAlignTolerance) target = gi;
      }
    }
  }
  if (target !== s.bribe.tile) s.bribe = { tile: target, t: 0, locked: false };
  if (target < 0) return;
  const gate = s.gates.get(target)!;
  if (s.carried < gate.value) {
    if (!s.bribe.locked) s.events.push({ type: 'bribeLocked', tile: target, value: gate.value });
    s.bribe.locked = true;
    s.bribe.t = 0;
    return;
  }
  s.bribe.locked = false;
  s.bribe.t += dt;
  if (s.bribe.t >= bribeTimeFor(gate.value) - 1e-9) {
    s.carried -= gate.value;
    setGates(s, () => s.gates.delete(target));
    // For playtest logs: was the last swipe aimed at this gate from close by, or did momentum carry the thief here?
    const st = s.steer;
    const gc = centreOf(s, target);
    const pushX = colOf(s.grid, target) - Math.floor(t.x);
    const pushY = rowOf(s.grid, target) - Math.floor(t.y);
    const swipedInto = st.lastDx === pushX && st.lastDy === pushY && Math.hypot(st.lastX - gc.x, st.lastY - gc.y) <= 1.6;
    s.events.push({ type: 'bribe', tile: target, value: gate.value, contact: s.bribe.t, swipedInto });
    s.bribe = { tile: -1, t: 0, locked: false };
  }
}

// ── Treasure & gates ─────────────────────────────────────────────────────────
function checkPickup(s: GameState): boolean {
  for (let k = 0; k < s.treasures.length; k++) {
    const i = s.treasures[k];
    const c = centreOf(s, i);
    if (Math.hypot(s.thief.x - c.x, s.thief.y - c.y) > C.treasurePickupRadius) continue;
    s.treasures.splice(k, 1);
    const legendary = i === s.legendaryTile;
    // A legendary is worth legendaryMultiplier × the current value, but the sequence still only advances by 1.
    const value = s.nextValue * (legendary ? C.legendaryMultiplier : 1);
    s.nextValue++;
    if (legendary) {
      s.legendaryTile = -1;
      s.stats.legendaries++;
    }
    s.carried += value;
    s.takenThisRoom++;
    s.stats.treasuresStolen++;
    s.pending.push({ tile: i, value, clearT: 0 });
    s.events.push({ type: 'pickup', tile: i, value, carried: s.carried, legendary });
    spawnTreasure(s);
    if (s.takenThisRoom >= skylightPickupsNeeded(s.room) && s.sky.phase === 'none') startSkylightWarn(s);
    return true;
  }
  return false;
}

/**
 * A pending gate slams once its tile has been fully clear of thief and guard for gateSlamDelay
 * seconds (anyone overlapping it resets the timer). `dt` is 0 on the second check of a tick.
 */
function updatePending(s: GameState, dt: number): boolean {
  let changed = false;
  for (let k = s.pending.length - 1; k >= 0; k--) {
    const p = s.pending[k];
    if (circleOverlapsTile(s, s.thief, C.thiefRadius, p.tile) || circleOverlapsTile(s, s.guard, C.guardRadius, p.tile)) {
      p.clearT = 0;
      continue;
    }
    p.clearT += dt;
    if (p.clearT < C.gateSlamDelay - 1e-9) continue;
    s.pending.splice(k, 1);
    setGates(s, () => s.gates.set(p.tile, { tile: p.tile, value: p.value, breakT: 0 }));
    s.events.push({ type: 'gateClose', tile: p.tile, value: p.value });
    changed = true;
  }
  return changed;
}

// ── Skylight ─────────────────────────────────────────────────────────────────
function startSkylightWarn(s: GameState) {
  const tile = pickSkylightTile(s);
  if (tile < 0) {
    s.sky.phase = 'closed';
    s.sky.t = C.skylightRetryTime;
    return;
  }
  s.sky.tile = tile;
  s.sky.phase = 'warn';
  s.sky.t = C.skylightWarnTime;
  s.events.push({ type: 'skylightWarn', tile });
}

function updateSky(s: GameState, dt: number) {
  if (s.sky.phase === 'none') return;
  s.sky.t -= dt;
  for (let n = 0; s.sky.t <= 1e-9 && n < 4; n++) {
    if (s.sky.phase === 'warn') {
      s.sky.phase = 'open';
      s.sky.t += C.skylightOpenTime;
      s.events.push({ type: 'skylightOpen', tile: s.sky.tile });
    } else if (s.sky.phase === 'open') {
      s.sky.phase = 'closed';
      s.sky.t += C.skylightClosedTime;
      s.events.push({ type: 'skylightClose', tile: s.sky.tile });
    } else {
      const leftover = s.sky.t;
      startSkylightWarn(s);
      s.sky.t += leftover;
    }
  }
}

// ── Guard ────────────────────────────────────────────────────────────────────
function moveGuardToward(s: GameState, tx: number, ty: number, budget: number): number {
  const g = s.guard;
  const dx = tx - g.x;
  const dy = ty - g.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return 0;
  g.fx = dx / d;
  g.fy = dy / d;
  const m = Math.min(budget, d);
  const bx = g.x;
  const by = g.y;
  moveBody(s, g, g.fx * m, g.fy * m, C.guardRadius);
  return Math.hypot(g.x - bx, g.y - by);
}

function updateGuard(s: GameState, dt: number) {
  const g = s.guard;
  if (g.delay > 0) {
    // The orientation grace only starts once the thief has moved: a new room waits for the first swipe.
    if (!s.thiefMoved) return;
    g.delay -= dt;
    return;
  }
  if (g.recoverT > 0) {
    g.recoverT -= dt;
    return;
  }
  const speed = guardSpeed(s);
  let budget = speed * dt;
  let breakingNow = -1;
  let walked = 0;
  let wantedToWalk = 0;
  g.stalled = false;

  for (let iter = 0; iter < 4 && budget > 1e-6; iter++) {
    if (g.next >= 0 && s.gates.has(g.next)) g.next = -1; // a gate slammed on his next tile
    if (g.next < 0) {
      const plan = planGuard(s, tileOf(s, g));
      if (plan.kind === 'none') {
        g.stalled = true;
        break;
      }
      if (plan.kind === 'chase') {
        wantedToWalk += budget;
        walked += moveGuardToward(s, s.thief.x, s.thief.y, budget);
        break;
      }
      if (plan.kind === 'break') {
        breakingNow = plan.gate;
        const gc = centreOf(s, plan.gate);
        moveGuardToward(s, gc.x, gc.y, budget); // collision stops him at the gate face
        break;
      }
      g.next = plan.tile;
    }
    const nc = centreOf(s, g.next);
    const d = Math.hypot(nc.x - g.x, nc.y - g.y);
    const step = Math.min(d, budget);
    wantedToWalk += step;
    const moved = moveGuardToward(s, nc.x, nc.y, step);
    walked += moved;
    budget -= step;
    if (Math.hypot(nc.x - g.x, nc.y - g.y) < 1e-3) {
      g.x = nc.x;
      g.y = nc.y;
      g.next = -1;
    }
  }

  // Stuck guard (pressed into a corner by an odd geometry): re-plan from his own tile centre.
  if (breakingNow < 0 && wantedToWalk > 1e-6 && walked < wantedToWalk * 0.2) {
    g.stuckT += dt;
    if (g.stuckT >= C.guardStuckTime) {
      g.stuckT = 0;
      g.next = tileOf(s, g);
    }
  } else {
    g.stuckT = 0;
  }

  if (breakingNow >= 0) {
    const gate = s.gates.get(breakingNow)!;
    if (g.breaking !== breakingNow) s.events.push({ type: 'guardBreakStart', tile: breakingNow });
    g.breaking = breakingNow;
    if (circleOverlapsTile(s, g, C.guardRadius + 0.08, breakingNow)) {
      gate.breakT += dt;
      if (gate.breakT >= C.guardBreakTime - 1e-9) {
        setGates(s, () => s.gates.delete(breakingNow));
        if (s.bribe.tile === breakingNow) s.bribe = { tile: -1, t: 0, locked: false };
        s.events.push({ type: 'guardBreak', tile: breakingNow, value: gate.value });
        g.breaking = -1;
        g.recoverT = C.guardRecoverTime;
      }
    }
  } else {
    g.breaking = -1;
  }
}

// ── Escape / capture ─────────────────────────────────────────────────────────
function checkEscape(s: GameState): boolean {
  if (s.sky.phase !== 'open' || tileOf(s, s.thief) !== s.sky.tile) return false;
  const sc = centreOf(s, s.sky.tile);
  const all = [...s.gates.values()].map((g) => ({ tile: g.tile, value: g.value }));
  for (const p of s.pending) all.push({ tile: p.tile, value: p.value });
  const d = (i: number) => {
    const c = centreOf(s, i);
    return Math.hypot(c.x - sc.x, c.y - sc.y);
  };
  all.sort((a, b) => d(a.tile) - d(b.tile));
  const guardDist = Math.hypot(s.thief.x - s.guard.x, s.thief.y - s.guard.y);
  const loot = s.carried;
  s.events.push({ type: 'escape', loot, room: s.room, theme: s.layout.theme, fromLayout: s.layoutIndex, skylight: s.sky.tile, narrow: guardDist <= C.narrowEscapeDistance, gates: all });
  s.banked += loot;
  s.carried = 0;
  s.stats.escapes++;
  s.stats.bestEscape = Math.max(s.stats.bestEscape, loot);
  s.room++;
  enterNextRoom(s);
  return true;
}

function checkCatch(s: GameState): boolean {
  const reach = C.thiefRadius + C.guardRadius - C.catchForgiveness;
  if (closestApproach(s.thief, s.guard) >= reach && Math.hypot(s.thief.x - s.guard.x, s.thief.y - s.guard.y) >= reach) return false;
  s.caught = true;
  s.bribe = { tile: -1, t: 0, locked: false };
  stopSteering(s); // no heading, no buffered turn survives the capture
  const steps = s.sky.phase === 'open' ? stepsFromThief(s, s.sky.tile) : null;
  s.events.push({ type: 'caught', carried: s.carried, room: s.room, skylightSteps: steps });
  return true;
}

// ── Soft-lock fail-safe ──────────────────────────────────────────────────────
/**
 * True when the thief is genuinely stuck: no open route to any treasure or active skylight, no
 * affordable gate around their pocket, and the guard has no way at all to reach them.
 * With validated layouts the guard can always break in, so this never fires in normal play;
 * it exists so that a future layout or rule bug can't freeze a run forever.
 */
export function isSoftLocked(s: GameState): { locked: boolean; cheapestGate: number } {
  if (!s.guard.stalled) return { locked: false, cheapestGate: -1 };
  const region = bfs(s.grid, tileOf(s, s.thief), walkable(s));
  if (s.treasures.some((t) => region[t] >= 0)) return { locked: false, cheapestGate: -1 };
  if ((s.sky.phase === 'warn' || s.sky.phase === 'open') && region[s.sky.tile] >= 0) return { locked: false, cheapestGate: -1 };
  let cheapest = -1;
  for (const gate of s.gates.values()) {
    const c = colOf(s.grid, gate.tile);
    const r = rowOf(s.grid, gate.tile);
    const borders = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(
      ([dc, dr]) => inBounds(s.grid, c + dc, r + dr) && region[tileAt(s.grid, c + dc, r + dr)] >= 0,
    );
    if (!borders) continue;
    if (gate.value <= s.carried) return { locked: false, cheapestGate: -1 };
    const cur = cheapest >= 0 ? s.gates.get(cheapest)! : null;
    if (!cur || gate.value < cur.value || (gate.value === cur.value && gate.tile < cur.tile)) cheapest = gate.tile;
  }
  return { locked: cheapest >= 0, cheapestGate: cheapest };
}

function updateFailsafe(s: GameState, dt: number) {
  const { locked, cheapestGate } = isSoftLocked(s);
  if (!locked) {
    s.failsafeT = 0;
    return;
  }
  s.failsafeT += dt;
  if (s.failsafeT < C.failsafeDelay) return;
  const gate = s.gates.get(cheapestGate)!;
  setGates(s, () => s.gates.delete(cheapestGate));
  s.events.push({ type: 'failsafe', tile: cheapestGate, value: gate.value });
  s.failsafeT = 0;
}

// ── Main tick ────────────────────────────────────────────────────────────────
export function step(s: GameState, input: Input, dt: number) {
  if (s.caught) return;
  s.time += dt;
  s.roomTime += dt;
  s.thief.px = s.thief.x;
  s.thief.py = s.thief.y;
  s.guard.px = s.guard.x;
  s.guard.py = s.guard.y;
  const navBefore = s.navVersion;

  updateThief(s, input, dt); // 1
  const picked = checkPickup(s); // 2
  updatePending(s, dt); // 3
  updateSky(s, dt); // 4
  if (checkEscape(s)) return; // 5
  updateGuard(s, dt); // 6
  updatePending(s, 0); // 7
  if (checkCatch(s)) return; // 8
  if (picked || s.navVersion !== navBefore) revalidateTreasures(s); // 9
  updateFailsafe(s, dt);
}

/** Final score = banked loot only. */
export const finalScore = (s: GameState) => s.banked;
