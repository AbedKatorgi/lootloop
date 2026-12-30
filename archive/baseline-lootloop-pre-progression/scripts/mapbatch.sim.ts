// Reproducible dynamic map batch (stabilization pass).
//   npm run batch          (or SEEDS=200 npm run batch); writes reports/mapbatch-results.json
// Replay one failure: the action list is `tick:dir` swipes (U/D/L/R) and `tick:dash`, fed as Input.turn /
// Input.dash at those 1/60 s ticks after createRun(seed); s.room = room; enterNextRoom(s) (stress: guard.delay = 1e9 every tick).
//
// For each seed 1..SEEDS it plays one generated room in each band (early rooms 1–3, middle 6–10,
// late 15–25), twice:
//   live  — the real guard chases; the bot collects treasure and escapes through the portal.
//   stress — the guard is held asleep; the bot keeps collecting (up to 14 pickups) so many gates form,
//            then escapes. This is the dynamic pickup/gate scenario a static connectivity check misses.
// The bot only sends what a player can: four-way swipe turns (as Input.turn) and occasional dashes.
// Every tick it checks the rules below. Any failure is recorded with seed, band, room, scenario and the
// exact action list, so it can be replayed. Passing is evidence for this sample, not proof for every map.
import { it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { CONFIG as C } from '../src/config';
import { bfs, colOf, rowOf, tileAt, inBounds } from '../src/core/grid';
import { createRun, enterNextRoom, tileOf, walkableSoon, type Dir, type GameState, type Input } from '../src/core/state';
import { isSoftLocked, skylightPickupsNeeded, step } from '../src/core/game';
import { validateLayout } from '../src/layouts/museums';
import { chooseTreasureTile } from '../src/core/spawning';

const DT = C.fixedStep;
const SEEDS = Number(process.env.SEEDS ?? 120);
const BANDS = { early: [1, 3], middle: [6, 10], late: [15, 25] } as const;
type Band = keyof typeof BANDS;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Failure { seed: number; band: Band; room: number; scenario: string; tick: number; rule: string; detail: string; actions: string }
interface Outcome { end: 'escape' | 'caught' | 'timeout'; pickups: number; gates: number; bribes: number; breaks: number; fallback: boolean; secs: number }

const DIRN: Record<string, string> = { '1,0': 'R', '-1,0': 'L', '0,1': 'D', '0,-1': 'U' };

const sealed: Failure[] = [];
function playRoom(seed: number, band: Band, scenario: 'live' | 'stress', fails: Failure[]): Outcome {
  const [lo, hi] = BANDS[band];
  const room = lo + (seed % (hi - lo + 1));
  const s = createRun(seed);
  s.room = room;
  enterNextRoom(s);
  const r = rng(seed * 7919 + room * 31 + (scenario === 'live' ? 1 : 2));
  const actions: string[] = [];
  const fallback = !(s.layout as { generated?: boolean }).generated;
  const fail = (tick: number, rule: string, detail: string) =>
    fails.push({ seed, band, room, scenario, tick, rule, detail, actions: actions.join(' ') });

  if (fallback) {
    const probs = validateLayout(s.layout);
    if (probs.length) fail(0, 'fallback room invalid', probs.join('; '));
  }
  // spawns
  const tt = tileOf(s, s.thief), gt = tileOf(s, s.guard);
  if (s.grid.walls[tt] || s.grid.walls[gt]) fail(0, 'spawn on wall', `thief ${tt} guard ${gt}`);
  if (tt === gt) fail(0, 'thief and guard spawn together', String(tt));

  const stress = scenario === 'stress';
  const maxPickups = stress ? 14 : 4 + Math.floor(r() * 6);
  const limit = Math.round((stress ? 120 : 75) / DT);
  let pickups = 0, gates = 0, bribes = 0, breaks = 0;
  let unreachableT = 0, softT = 0, breakTile = -1, breakT = 0, lastGuard = { x: s.guard.x, y: s.guard.y }, guardStillT = 0;
  let idleT = 0;

  const passable = (i: number) => !s.grid.walls[i] && (!s.gates.has(i) || s.gates.get(i)!.value <= s.carried);
  const open = (i: number) => !s.grid.walls[i] && !s.gates.has(i);

  for (let tick = 0; tick < limit; tick++) {
    if (stress) s.guard.delay = 1e9;
    const here = tileOf(s, s.thief);
    // ── choose a target ──
    const skyLive = s.sky.phase === 'open' || (s.sky.phase === 'warn' && stress);
    let target = -1;
    if (skyLive && (pickups >= maxPickups || s.sky.phase === 'open' && r() < (stress ? 0.002 : 0.02))) target = s.sky.tile;
    if (target < 0 && pickups < maxPickups && s.treasures.length) {
      const d = bfs(s.grid, here, passable);
      const reach = s.treasures.filter((t) => d[t] >= 0).sort((a, b) => d[a] - d[b]);
      if (reach.length) target = reach[Math.min(reach.length - 1, Math.floor(r() * 1.6))];
    }
    if (target < 0 && skyLive) target = s.sky.tile;
    let input: Input = { x: 0, y: 0 };
    if (target >= 0 && target !== here) {
      const d = bfs(s.grid, target, passable);
      if (d[here] > 0) {
        const c = colOf(s.grid, here), rr = rowOf(s.grid, here);
        let best: Dir | null = null;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          if (!inBounds(s.grid, c + dc, rr + dr)) continue;
          const n = tileAt(s.grid, c + dc, rr + dr);
          if (d[n] >= 0 && d[n] === d[here] - 1) { best = { x: dc, y: dr }; break; }
        }
        const st = s.steer;
        const same = (x: number, y: number) => best && best.x === x && best.y === y;
        if (best && !same(st.hx, st.hy) && !(st.wt > 0 && same(st.wx, st.wy))) {
          input = { x: 0, y: 0, turn: best };
          actions.push(`${tick}:${DIRN[`${best.x},${best.y}`]}`);
        }
      }
    }
    if (!input.turn && (s.steer.hx || s.steer.hy) && r() < 0.004) {
      input = { ...input, dash: true };
      actions.push(`${tick}:dash`);
    }

    const carriedBefore = s.carried;
    step(s, input, DT);
    let progress = false;
    for (const e of s.events) {
      if (e.type === 'pickup') { pickups++; progress = true; }
      if (e.type === 'gateClose') gates++;
      if (e.type === 'bribe') {
        bribes++;
        if (carriedBefore - s.carried !== e.value) fail(tick, 'bribe charge wrong', `value ${e.value}, carried ${carriedBefore}→${s.carried}`);
      }
      if (e.type === 'guardBreak') breaks++;
      if (e.type === 'skylightWarn') {
        const t = e.tile;
        if (s.grid.walls[t] || s.gates.has(t)) fail(tick, 'portal on wall/gate', String(t));
        const reachOpen = bfs(s.grid, tileOf(s, s.thief), open)[t] >= 0;
        const reachPaid = bfs(s.grid, tileOf(s, s.thief), passable)[t] >= 0;
        if (!reachOpen && !reachPaid) fail(tick, 'portal unreachable', `tile ${t}, carried ${s.carried}`);
        if (s.takenThisRoom < skylightPickupsNeeded(s.room)) fail(tick, 'portal before threshold', `${s.takenThisRoom}/${skylightPickupsNeeded(s.room)}`);
      }
    }
    s.events.length = 0;
    if (s.caught) return { end: 'caught', pickups, gates, bribes, breaks, fallback, secs: tick * DT };
    if (s.room !== room) return { end: 'escape', pickups, gates, bribes, breaks, fallback, secs: tick * DT };

    // ── invariants ──
    const ti = tileOf(s, s.thief);
    if (s.grid.walls[ti] || s.gates.has(ti)) fail(tick, 'thief inside wall/gate', `tile ${ti}`);
    const gi = tileOf(s, s.guard);
    if (s.grid.walls[gi] || (s.gates.has(gi) && s.guard.breaking !== gi)) fail(tick, 'guard inside wall/gate', `tile ${gi}`);
    // Treasure must be reachable without paying (gates block). By design the game leaves cut-off treasure
    // outside when the thief has sealed themselves into a small pocket (< treasureSmallPocket tiles):
    // either the pocket already holds treasure, or it has no valid tile to move treasure to. That case is
    // counted as "sealed pocket (by design)" and is a failure only if the thief can't get out (no
    // affordable gate on the pocket's border) and the guard is held off (stress), i.e. a real soft-lock.
    // Anything else held for > 0.5 s (settle time for the closing tick) is a failure.
    // "Cut off" = unreachable through tiles open right now (a forming gate stays open while someone
    // touches it). The pocket rule below uses the game's view (forming gates count as closed).
    const dNow = bfs(s.grid, ti, open);
    const d = bfs(s.grid, ti, walkableSoon(s));
    let area = 0;
    for (const v of d) if (v >= 0) area++;
    const cut = s.treasures.filter((t) => dNow[t] < 0);
    unreachableT = cut.length ? unreachableT + DT : 0;
    if (unreachableT > 0.5) {
      const inside = s.treasures.filter((t) => d[t] >= 0).length;
      const targets = cut.map((t) => chooseTreasureTile(s, t));
      const relocatable = targets.filter((to) => to >= 0 && d[to] >= 0).length; // a valid tile INSIDE the pocket
      let cheapest = Infinity;
      for (const g of s.gates.values()) {
        const c = colOf(s.grid, g.tile), rr = rowOf(s.grid, g.tile);
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => inBounds(s.grid, c + dc, rr + dr) && d[tileAt(s.grid, c + dc, rr + dr)] >= 0)) cheapest = Math.min(cheapest, g.value);
      }
      const detail = `tiles ${cut.join(',')}, pocket ${area} tiles holding ${inside}, relocatable ${relocatable} (targets ${targets.join(',')}; thief ${ti}; pending ${s.pending.map((p) => p.tile).join(',')}), carried ${s.carried}, cheapest exit gate ${cheapest}`;
      const pocket = area < C.treasureSmallPocket && (inside >= C.treasureSmallPocketMax || relocatable === 0);
      if (pocket && (cheapest <= s.carried || !stress)) sealed.push({ seed, band, room, scenario, tick, rule: 'sealed pocket (by design)', detail, actions: '' });
      else fail(tick, 'treasure unreachable', detail);
      unreachableT = -1e9;
    }
    // soft-lock must be resolved by the fail-safe
    softT = isSoftLocked(s).locked ? softT + DT : 0;
    if (softT > C.failsafeDelay + 1) { fail(tick, 'soft-lock not resolved', `failsafeT ${s.failsafeT.toFixed(2)}`); softT = -1e9; }
    // guard: breaking a gate must finish; an awake guard must not stand still for long
    if (!stress) {
      if (s.guard.breaking >= 0) {
        breakT = s.guard.breaking === breakTile ? breakT + DT : 0;
        breakTile = s.guard.breaking;
        if (breakT > C.guardBreakTime + 2) { fail(tick, 'gate break never completes', `tile ${breakTile}`); breakT = -1e9; }
      } else { breakTile = -1; breakT = 0; }
      const moved = Math.hypot(s.guard.x - lastGuard.x, s.guard.y - lastGuard.y);
      lastGuard = { x: s.guard.x, y: s.guard.y };
      guardStillT = s.guard.delay <= 0 && s.guard.breaking < 0 && s.guard.recoverT <= 0 && moved < 1e-4 ? guardStillT + DT : 0;
      if (guardStillT > 2) { fail(tick, 'guard stuck > 2 s', `at ${s.guard.x.toFixed(2)},${s.guard.y.toFixed(2)}`); guardStillT = -1e9; }
      if (breaks > 25) { fail(tick, 'guard break loop', `${breaks} breaks`); breaks = -1e9; }
    }
    idleT = progress ? 0 : idleT + DT;
  }
  // A timeout is only a failure when the room left the player with nothing to do (no reachable
  // treasure/portal and no affordable gate) — otherwise it's the bot being slow.
  const here = tileOf(s, s.thief);
  const dd = bfs(s.grid, here, passable);
  const anything = s.treasures.some((t) => dd[t] >= 0) || ((s.sky.phase !== 'none') && dd[s.sky.tile] >= 0) || s.sky.phase === 'closed';
  if (!anything) fail(limit, 'timeout with nothing reachable', `carried ${s.carried}, sky ${s.sky.phase}, idle ${idleT.toFixed(1)} s`);
  return { end: 'timeout', pickups, gates, bribes, breaks, fallback, secs: limit * DT };
}

it('dynamic map batch', () => {
  const fails: Failure[] = [];
  const rows: Record<string, { n: number; esc: number; caught: number; timeout: number; pickups: number; gates: number; bribes: number; breaks: number; fallback: number }> = {};
  const rooms = new Set<string>();
  for (let seed = 1; seed <= SEEDS; seed++)
    for (const band of Object.keys(BANDS) as Band[])
      for (const sc of ['live', 'stress'] as const) {
        const o = playRoom(seed, band, sc, fails);
        rooms.add(`${seed}/${band}`);
        const k = `${band}/${sc}`;
        const b = (rows[k] ??= { n: 0, esc: 0, caught: 0, timeout: 0, pickups: 0, gates: 0, bribes: 0, breaks: 0, fallback: 0 });
        b.n++;
        if (o.end === 'escape') b.esc++; else if (o.end === 'caught') b.caught++; else b.timeout++;
        b.pickups += o.pickups; b.gates += o.gates; b.bribes += o.bribes; b.breaks += Math.max(0, o.breaks); b.fallback += o.fallback ? 1 : 0;
      }
  console.log(`\nMAP BATCH: seeds 1..${SEEDS}, ${rooms.size} rooms, ${Object.values(rows).reduce((a, b) => a + b.n, 0)} scenarios`);
  console.log('band/scenario | runs | escaped | caught | timeout | pickups | gates formed | gates paid | guard breaks | fallback rooms');
  for (const [k, b] of Object.entries(rows))
    console.log(`${k} | ${b.n} | ${b.esc} | ${b.caught} | ${b.timeout} | ${b.pickups} | ${b.gates} | ${b.bribes} | ${b.breaks} | ${b.fallback}`);
  const sb: Record<string, number> = {};
  for (const f of sealed) sb[f.scenario] = (sb[f.scenario] ?? 0) + 1;
  console.log(`Sealed pockets (by design, thief could pay out or the guard could break in): ${sealed.length} ${JSON.stringify(sb)}`);
  console.log(`FAILURES: ${fails.length}`);
  const by: Record<string, number> = {};
  for (const f of fails) { const k = `${f.rule} / ${f.scenario}`; by[k] = (by[k] ?? 0) + 1; }
  console.log('by rule/scenario: ' + JSON.stringify(by));
  mkdirSync('reports', { recursive: true });
  writeFileSync('reports/mapbatch-results.json', JSON.stringify({ seeds: SEEDS, bands: BANDS, table: rows, failures: fails, sealedPockets: sealed.length }, null, 1));
  console.log('Full failure list with action sequences: reports/mapbatch-results.json');
  if (process.env.DUMP) console.log('ALL ' + JSON.stringify(fails.map((f) => [f.seed, f.band, f.room, f.scenario, f.tick, f.rule, f.detail])));
  for (const f of fails.slice(0, 40))
    console.log(`  seed ${f.seed} ${f.band} room ${f.room} ${f.scenario} tick ${f.tick}: ${f.rule} (${f.detail})\n    actions: ${f.actions.slice(0, 400)}${f.actions.length > 400 ? ' …' : ''}`);
});
