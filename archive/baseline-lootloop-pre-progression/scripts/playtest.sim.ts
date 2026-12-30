// Phase 5 playtest harness: bots of three skill levels play seeded runs, and the harness measures the
// things Phase 5 asks to tune (guard pressure, treasure placement, dash, skylight fairness, early rooms,
// run length). Bots are a PROXY: they path perfectly but dodge crudely. Use the numbers to compare
// tunings and catch unfairness, not to claim how a human will feel.
//
//   npm run playtest                 (300 runs per skill)
//   PT_RUNS=100 npm run playtest
//   PT_OVERRIDE='{"guardBaseRatio":0.55}' npm run playtest   (try config changes without editing files)
import { it } from 'vitest';
import { CONFIG } from '../src/config';
import { bfs } from '../src/core/grid';
import { guardRatio } from '../src/core/difficulty';
import { applyLayout, createRun, skylightPickupsNeeded, step, tileOf, type GameState, type Input } from '../src/core/game';
import { chooseRoom } from '../src/core/rooms';
const SWIPE = (process.env.PT_CONTROL ?? 'swipe') === 'swipe';

const C = CONFIG as unknown as Record<string, unknown>;
if (process.env.PT_OVERRIDE) Object.assign(C, JSON.parse(process.env.PT_OVERRIDE));
const CFG = CONFIG;

type Skill = 'novice' | 'ordinary' | 'skilled';
// reaction: seconds between decisions (input held meanwhile). aim: random steering error in radians.
// fear: how much the bot avoids tiles the guard reaches first. greed: carried loot at which it heads for the exit.
// avoid: radius (tiles) around the guard the bot refuses to path through.
const SKILLS: Record<Skill, { reaction: number; aim: number; fear: number; avoid: number; greed: [number, number]; dashSense: number }> = {
  novice: { reaction: 0.3, aim: 0.35, fear: 0, avoid: 1.0, greed: [4, 14], dashSense: 0.5 },
  ordinary: { reaction: 0.18, aim: 0.2, fear: 4, avoid: 1.5, greed: [8, 24], dashSense: 0.8 },
  skilled: { reaction: 0.1, aim: 0.08, fear: 8, avoid: 1.8, greed: [12, 40], dashSense: 1 },
};

const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const passNow = (s: GameState) => (i: number) => s.grid.walls[i] === 0 && !s.gates.has(i);

interface BotMem {
  until: number;
  input: Input;
  greed: number;
  rng: () => number;
}

function decide(s: GameState, sk: (typeof SKILLS)[Skill], m: BotMem): Input {
  const g = s.grid;
  const ti = tileOf(s, s.thief);
  const gi = tileOf(s, s.guard);
  const gd = Math.hypot(s.guard.x - s.thief.x, s.guard.y - s.thief.y);
  const guardDist = bfs(g, gi, passNow(s));
  const awake = s.guard.delay <= 0;
  // Dijkstra-lite: BFS from the thief but tiles the guard reaches no later than us are expensive (fear).
  const near = (i: number) => awake && Math.hypot((i % g.cols) + 0.5 - s.guard.x, ((i / g.cols) | 0) + 0.5 - s.guard.y) < sk.avoid;
  const myDist = bfs(g, ti, (i) => passNow(s)(i) && (i === ti || !near(i)));
  const cost = (t: number) => {
    let c = myDist[t];
    if (awake && sk.fear > 0 && guardDist[t] >= 0 && guardDist[t] <= myDist[t] + 1) c += sk.fear;
    return c;
  };
  const skyUsable = s.sky.phase === 'open' || (s.sky.phase === 'warn' && myDist[s.sky.tile] >= 0);
  const wantSky = skyUsable && s.carried > 0 && (s.carried >= m.greed || (awake && gd < 2.5 && s.sky.phase === 'open'));
  let targets = wantSky ? [s.sky.tile] : [...s.treasures];
  if (!wantSky && s.sky.phase === 'open' && s.carried >= m.greed * 0.6) targets.push(s.sky.tile);
  targets = targets.filter((t) => myDist[t] >= 0);
  let best = -1;
  let bestC = Infinity;
  for (const t of targets) {
    const c = cost(t);
    if (c < bestC) {
      bestC = c;
      best = t;
    }
  }
  let dir: { x: number; y: number };
  if (best >= 0 && best !== ti) {
    // walk back from target along decreasing myDist to find the next tile
    let cur = best;
    for (let guard = 0; guard < 200; guard++) {
      let prev = -1;
      for (const [dc, dr] of N4) {
        const c = (cur % g.cols) + dc;
        const r = ((cur / g.cols) | 0) + dr;
        if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) continue;
        const n = r * g.cols + c;
        if (myDist[n] === myDist[cur] - 1) {
          prev = n;
          break;
        }
      }
      if (prev < 0 || prev === ti) break;
      cur = prev;
    }
    dir = { x: (cur % g.cols) + 0.5 - s.thief.x, y: ((cur / g.cols) | 0) + 0.5 - s.thief.y };
  } else if (best === ti) {
    dir = { x: (ti % g.cols) + 0.5 - s.thief.x, y: ((ti / g.cols) | 0) + 0.5 - s.thief.y };
  } else {
    // nowhere to go: bribe an affordable adjacent gate, else flee
    const c = ti % g.cols;
    const r = (ti / g.cols) | 0;
    let far = -1;
    dir = { x: 0, y: 0 };
    for (const [dc, dr] of N4) {
      const n = (r + dr) * g.cols + c + dc;
      if (c + dc < 0 || r + dr < 0 || c + dc >= g.cols || r + dr >= g.rows) continue;
      const gate = s.gates.get(n);
      if (gate && gate.value <= s.carried) return { x: dc, y: dr };
      if (g.walls[n] || gate) continue;
      const d = Math.hypot(c + dc + 0.5 - s.guard.x, r + dr + 0.5 - s.guard.y);
      if (d > far) {
        far = d;
        dir = { x: dc, y: dr };
      }
    }
  }
  const len = Math.hypot(dir.x, dir.y) || 1;
  const a = Math.atan2(dir.y / len, dir.x / len) + (m.rng() * 2 - 1) * sk.aim;
  const dash = awake && gd < 1.6 && s.thief.dashCd <= 0 && m.rng() < sk.dashSense;
  return { x: Math.cos(a), y: Math.sin(a), dash };
}

function deathContext(s: GameState, m: BotMem) {
  const g = s.grid;
  const ti = tileOf(s, s.thief);
  const d = bfs(g, ti, passNow(s));
  let pocket = 0;
  for (const v of d) if (v >= 0) pocket++;
  let open = 0;
  for (const [dc, dr] of N4) {
    const c = (ti % g.cols) + dc;
    const r = ((ti / g.cols) | 0) + dr;
    if (c >= 0 && r >= 0 && c < g.cols && r < g.rows && passNow(s)(r * g.cols + c)) open++;
  }
  const headingSky = (s.sky.phase === 'open' || s.sky.phase === 'warn') && s.carried >= m.greed;
  return { pocket, deadEnd: open <= 1, roomAge: s.roomTime, headingSky };
}

function mulberry(seed: number) {
  let t = seed | 0;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let x = Math.imul(t ^ (t >>> 15), t | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

interface RunLog {
  secs: number;
  room: number;
  score: number;
  diedRoom: number;
  diedCarrying: number;
  diedGuardRatio: number;
  diedWhileSkyOpen: boolean;
  roomSecs: number[];
  pocket: number; // open floor tiles the thief could reach at death
  deadEnd: boolean; // thief's tile had one open neighbour
  roomAge: number; // seconds into the room at death
  headingSky: boolean;
}

const pct = (xs: number[], p: number) => {
  if (!xs.length) return NaN;
  const b = [...xs].sort((a, c) => a - c);
  return b[Math.min(b.length - 1, Math.floor(p * b.length))];
};
const r1 = (x: number) => Math.round(x * 10) / 10;

function playSkill(skill: Skill, runs: number) {
  const sk = SKILLS[skill];
  const logs: RunLog[] = [];
  // fairness counters
  const sky = { opens: 0, reachableInTime: 0, guardCloserToSky: 0, behindGates: 0, thiefSteps: [] as number[] };
  const spawn = { n: 0, unreachable: 0, steps: [] as number[], guardFirst: 0 };
  const dash = { n: 0, nearGuard: 0, survived2s: 0 };
  const pickupGaps: number[] = [];
  let breaks = 0;
  let failsafes = 0;
  const act = { times: [] as number[], bribesBefore: [] as number[], rooms: 0, diedBeforeActivation: 0 };
  const ctl = { swipes: 0, now: 0, reverse: 0, buffered: 0, expired: 0, payments: 0, momentumPayments: 0, cancelled: 0, paidLoot: 0 };
  // clustering: where new treasure appears relative to the thief, and how fast pickups chain
  const clus = { spawns: 0, spawnSteps: [] as number[], within3: 0, relocations: 0, relocPocket: [] as number[], pickups: 0, pickedRelocated: 0, chains3in4s: 0, chainLoot: 0, totalLoot: 0, quickAfterSpawn: 0 };
  let wantedEscapeMissed = 0;
  for (let n = 1; n <= runs; n++) {
    const s = createRun(n * 104729 + skill.length);
    const startRoom = Number(process.env.PT_START_ROOM ?? 1);
    if (startRoom > 1) {
      s.room = startRoom;
      applyLayout(s, chooseRoom(s));
    }
    let activatedAt = -1;
    let roomBribes = 0;
    const rng = mulberry(n * 31 + skill.length);
    const m: BotMem = { until: 0, input: { x: 0, y: 0 }, greed: sk.greed[0] + Math.floor(rng() * (sk.greed[1] - sk.greed[0] + 1)), rng };
    const roomSecs: number[] = [];
    let roomStart = 0;
    let lastPickup = 0;
    const pendingDash: number[] = [];
    let lastSkyWanted = false;
    const born = new Map<number, { t: number; relocated: boolean }>();
    const recentPickups: { t: number; v: number }[] = [];
    let prevTreasures = [...s.treasures];
    for (let k = 0; k < 60 * 900 && !s.caught; k++) {
      let decided = false;
      if (s.time >= m.until) {
        decided = true;
        m.input = decide(s, sk, m);
        m.until = s.time + sk.reaction;
      }
      let input: Input = { ...m.input };
      if (SWIPE) {
        // Swipe controls: the bot "swipes" the main direction it wants when that differs from where the
        // thief is already running (or already waiting to turn). It can't stand still or let go.
        const want = input.x === 0 && input.y === 0 ? null : Math.abs(input.x) >= Math.abs(input.y) ? { x: Math.sign(input.x), y: 0 } : { x: 0, y: Math.sign(input.y) };
        const st = s.steer;
        const same = want && ((st.hx === want.x && st.hy === want.y) || (st.wt > 0 && st.wx === want.x && st.wy === want.y));
        input = { x: 0, y: 0, dash: input.dash, turn: want && decided && !same ? want : undefined };
        if (input.turn) ctl.swipes++;
      }
      m.input.dash = false; // a dash is one press, not held
      step(s, input, CFG.fixedStep);
      for (const e of s.events) {
        if (e.type === 'pickup') {
          pickupGaps.push(s.time - lastPickup);
          lastPickup = s.time;
        } else if (e.type === 'skylightWarn' && activatedAt < 0) {
          activatedAt = s.roomTime;
          act.times.push(s.roomTime);
          act.bribesBefore.push(roomBribes);
        } else if (e.type === 'bribe') {
          roomBribes++;
          ctl.payments++;
          if (!e.swipedInto) ctl.momentumPayments++;
          ctl.paidLoot += e.value;
        } else if (e.type === 'bribeCancelled') {
          ctl.cancelled++;
        } else if (e.type === 'turn') {
          ctl[e.how]++;
        } else if (e.type === 'skylightOpen') {
          sky.opens++;
          const free = bfs(s.grid, tileOf(s, s.thief), passNow(s));
          const st = free[e.tile];
          if (st < 0) sky.behindGates++;
          else {
            sky.thiefSteps.push(st);
            if (st / CFG.thiefSpeed <= CFG.skylightOpenTime) sky.reachableInTime++;
            const gdist = bfs(s.grid, tileOf(s, s.guard), passNow(s))[e.tile];
            if (gdist >= 0 && gdist < st) sky.guardCloserToSky++;
          }
          lastSkyWanted = s.carried >= m.greed;
        } else if (e.type === 'skylightClose') {
          if (lastSkyWanted) wantedEscapeMissed++;
          lastSkyWanted = false;
        } else if (e.type === 'escape') {
          activatedAt = -1;
          roomBribes = 0;
          act.rooms++;
          lastSkyWanted = false;
          roomSecs.push(s.time - roomStart);
          roomStart = s.time;
          lastPickup = s.time;
          m.greed = sk.greed[0] + Math.floor(rng() * (sk.greed[1] - sk.greed[0] + 1));
        } else if (e.type === 'dash') {
          dash.n++;
          if (Math.hypot(s.guard.x - s.thief.x, s.guard.y - s.thief.y) < 1.6) {
            dash.nearGuard++;
            pendingDash.push(s.time);
          }
        } else if (e.type === 'guardBreak') breaks++;
        else if (e.type === 'failsafe') failsafes++;
      }
      // clustering instrumentation
      {
        const moved = new Set<number>();
        for (const e of s.events) if (e.type === 'treasureMoved') {
          moved.add(e.to);
          clus.relocations++;
          const d = bfs(s.grid, tileOf(s, s.thief), passNow(s));
          let pocket = 0;
          for (const v of d) if (v >= 0) pocket++;
          clus.relocPocket.push(pocket);
        }
        for (const e of s.events) if (e.type === 'pickup') {
          clus.pickups++;
          clus.totalLoot += e.value;
          const b = born.get(e.tile);
          if (b?.relocated) clus.pickedRelocated++;
          if (b && s.time - b.t < 1.5) clus.quickAfterSpawn++;
          born.delete(e.tile);
          recentPickups.push({ t: s.time, v: e.value });
          while (recentPickups.length && s.time - recentPickups[0].t > 4) recentPickups.shift();
          if (recentPickups.length >= 3) {
            clus.chains3in4s++;
            clus.chainLoot += e.value;
          }
        }
        if (s.events.some((e) => e.type === 'escape')) born.clear();
        const now = s.treasures;
        const fresh = now.filter((t) => !prevTreasures.includes(t));
        if (fresh.length) {
          const d = bfs(s.grid, tileOf(s, s.thief), passNow(s));
          for (const t of fresh) {
            clus.spawns++;
            if (d[t] >= 0) {
              clus.spawnSteps.push(d[t]);
              if (d[t] <= 3) clus.within3++;
            }
            born.set(t, { t: s.time, relocated: moved.has(t) });
          }
        }
        prevTreasures = [...now];
      }
      // spawn fairness: look at new treasures as they appear
      for (const e of s.events) {
        if (e.type !== 'pickup' && e.type !== 'escape') continue;
        const myD = bfs(s.grid, tileOf(s, s.thief), passNow(s));
        const gD = bfs(s.grid, tileOf(s, s.guard), passNow(s));
        for (const t of s.treasures) {
          spawn.n++;
          if (myD[t] < 0) spawn.unreachable++;
          else {
            spawn.steps.push(myD[t]);
            if (gD[t] >= 0 && gD[t] < myD[t]) spawn.guardFirst++;
          }
        }
      }
      s.events.length = 0;
      while (pendingDash.length && s.time - pendingDash[0] >= 2) {
        pendingDash.shift();
        dash.survived2s++;
      }
    }
    if (s.caught && activatedAt < 0) act.diedBeforeActivation++;
    logs.push({
      secs: s.time,
      room: s.room,
      score: s.banked,
      diedRoom: s.room,
      diedCarrying: s.carried,
      diedGuardRatio: guardRatio(s),
      diedWhileSkyOpen: s.sky.phase === 'open',
      roomSecs,
      ...deathContext(s, m),
    });
  }
  const secs = logs.map((l) => l.secs);
  const deathsByRoom: Record<string, string> = {};
  for (let r = 1; r <= 6; r++) {
    const reached = logs.filter((l) => l.room >= r).length;
    const died = logs.filter((l) => l.diedRoom === r).length;
    deathsByRoom[`room${r}`] = reached ? `${Math.round((100 * died) / reached)}% of ${reached}` : '-';
  }
  const allRoomSecs = logs.flatMap((l) => l.roomSecs);
  return {
    skill,
    runs,
    runSeconds: { p25: Math.round(pct(secs, 0.25)), median: Math.round(pct(secs, 0.5)), p75: Math.round(pct(secs, 0.75)), p90: Math.round(pct(secs, 0.9)) },
    share3to5min: `${Math.round((100 * secs.filter((x) => x >= 180 && x <= 300).length) / runs)}%`,
    shareOver3min: `${Math.round((100 * secs.filter((x) => x >= 180).length) / runs)}%`,
    roomReached: { median: pct(logs.map((l) => l.room), 0.5), p90: pct(logs.map((l) => l.room), 0.9) },
    deathRateByRoom: deathsByRoom,
    secondsPerClearedRoom: r1(pct(allRoomSecs, 0.5)),
    medianScore: pct(logs.map((l) => l.score), 0.5),
    atDeath: {
      medianCarried: pct(logs.map((l) => l.diedCarrying), 0.5),
      medianGuardRatio: r1(pct(logs.map((l) => l.diedGuardRatio), 0.5) * 100) / 100,
      diedWhileSkylightOpen: `${Math.round((100 * logs.filter((l) => l.diedWhileSkyOpen).length) / runs)}%`,
      headingForSkylight: `${Math.round((100 * logs.filter((l) => l.headingSky).length) / runs)}%`,
      inDeadEnd: `${Math.round((100 * logs.filter((l) => l.deadEnd).length) / runs)}%`,
      pocketUnder10Tiles: `${Math.round((100 * logs.filter((l) => l.pocket < 10).length) / runs)}%`,
      medianPocket: pct(logs.map((l) => l.pocket), 0.5),
      medianSecondsIntoRoom: r1(pct(logs.map((l) => l.roomAge), 0.5)),
      inFirst5sOfRoom: `${Math.round((100 * logs.filter((l) => l.roomAge < 5).length) / runs)}%`,
    },
    skylight: {
      opens: sky.opens,
      reachableInOpenWindow: `${Math.round((100 * sky.reachableInTime) / Math.max(1, sky.opens))}%`,
      guardNearerToSkylight: `${Math.round((100 * sky.guardCloserToSky) / Math.max(1, sky.opens))}%`,
      behindGatesAtOpen: `${Math.round((100 * sky.behindGates) / Math.max(1, sky.opens))}%`,
      thiefStepsAtOpen: { median: pct(sky.thiefSteps, 0.5), p90: pct(sky.thiefSteps, 0.9) },
      wantedButMissedPerRun: r1(wantedEscapeMissed / runs),
    },
    treasure: {
      unreachableWithoutBribe: `${Math.round((100 * spawn.unreachable) / Math.max(1, spawn.n))}%`,
      guardNearerFirst: `${Math.round((100 * spawn.guardFirst) / Math.max(1, spawn.n))}%`,
      stepsFromThief: { median: pct(spawn.steps, 0.5), p90: pct(spawn.steps, 0.9) },
      secondsBetweenPickups: r1(pct(pickupGaps, 0.5)),
    },
    dash: { perMinute: r1(dash.n / (secs.reduce((a, b) => a + b, 0) / 60)), escapedGuard2s: `${Math.round((100 * dash.survived2s) / Math.max(1, dash.nearGuard))}%` },
    guard: { breaksPerRun: r1(breaks / runs), failsafesPerRun: r1(failsafes / runs) },
    controls: {
      scheme: SWIPE ? 'swipe' : 'vector (joystick-like)',
      perRun: Object.fromEntries(Object.entries(ctl).map(([k, v]) => [k, r1(v / runs)])),
      momentumShareOfPayments: `${Math.round((100 * ctl.momentumPayments) / Math.max(1, ctl.payments))}%`,
    },
    activation: {
      startRoom: Number(process.env.PT_START_ROOM ?? 1),
      pickupsNeededThere: skylightPickupsNeeded(Number(process.env.PT_START_ROOM ?? 1)),
      secondsToActivate: { median: r1(pct(act.times, 0.5)), p90: r1(pct(act.times, 0.9)) },
      bribesBeforeActivation: { median: pct(act.bribesBefore, 0.5), p90: pct(act.bribesBefore, 0.9), share2plus: `${Math.round((100 * act.bribesBefore.filter((b) => b >= 2).length) / Math.max(1, act.bribesBefore.length))}%` },
      runsCaughtBeforeFirstActivation: `${Math.round((100 * act.diedBeforeActivation) / runs)}%`,
    },
    clustering: {
      spawnStepsFromThief: { p10: pct(clus.spawnSteps, 0.1), median: pct(clus.spawnSteps, 0.5) },
      spawnsWithin3Steps: `${Math.round((100 * clus.within3) / Math.max(1, clus.spawns))}%`,
      pickupsOfRelocatedTreasure: `${Math.round((100 * clus.pickedRelocated) / Math.max(1, clus.pickups))}%`,
      relocationsPerRun: r1(clus.relocations / runs),
      relocationPocketMedian: pct(clus.relocPocket, 0.5),
      pickupsWithin1_5sOfSpawning: `${Math.round((100 * clus.quickAfterSpawn) / Math.max(1, clus.pickups))}%`,
      pickupsThatAre3rdIn4s: `${Math.round((100 * clus.chains3in4s) / Math.max(1, clus.pickups))}%`,
      lootFromThoseChains: `${Math.round((100 * clus.chainLoot) / Math.max(1, clus.totalLoot))}%`,
    },
  };
}

it('phase 5 playtest', () => {
  const runs = Number(process.env.PT_RUNS ?? 300);
  const only = process.env.PT_SKILL as Skill | undefined;
  const out = (only ? [only] : (['novice', 'ordinary', 'skilled'] as Skill[])).map((k) => playSkill(k, runs));
  if (process.env.PT_OVERRIDE) console.log('override', process.env.PT_OVERRIDE);
  console.log(JSON.stringify(out, null, 1));
});
