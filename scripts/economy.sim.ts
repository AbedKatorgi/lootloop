// Phase 6 economy model. Reproducible: seeded runs, seeded careers.
//
//   npm run economy                      (default: 150 runs per skill and policy)
//   EC_RUNS=60 npm run economy
//
// 1. Three bot skill levels (scripts/bot.ts) play seeded runs through the REAL simulation with swipe steering.
//    Each run is logged as an ordered list of payments and escapes (loot, room, legendaries, theme) plus its
//    play time. Two policies: "continue" (play until caught) and "restart after N escapes" (early-room farming).
// 2. Careers are built by drawing runs from those pools (seeded), and fed through the REAL reward reducers
//    (migrate / startRun / onPayment / onEscape / endRun), so the welcome grant and every achievement are
//    counted exactly as the game counts them. Candidate formulas are evaluated on the same runs.
//
// Time = simulated play time + the escape transition (bank hold + flip) + a fixed per-run overhead for the
// results screen and restarting. Bots are a proxy: humans are slower to plan and dodge differently. The
// assumptions are printed with the results.
import { it } from 'vitest';
import { CONFIG as C } from '../src/config';
import { createRun, step, type Input } from '../src/core/game';
import { ECONOMY } from '../src/cosmetics/economy';
import { endRun, freshProgress, migrate, onEscape, onPayment, startRun, type Progress } from '../src/cosmetics/progress';
import { SKILLS, decide, mulberry, type BotMem, type Skill } from './bot';

const RUNS = Number(process.env.EC_RUNS ?? 150);
const CAREERS = Number(process.env.EC_CAREERS ?? 200);
const RUN_OVERHEAD = 8; // s: read results (~5 s) + tap Try again + room appears
const RESTART_OVERHEAD = 4; // s: pause → Restart (the farming policy)
const ESCAPE_TRANSITION = C.escapeBankHold + C.escapeFlipTime;
const MAX_RUN_SECS = 20 * 60;

type Ev = { t: 'pay' } | { t: 'esc'; loot: number; room: number; legends: number; theme: string };
interface Run {
  secs: number;
  evs: Ev[];
  escapes: number;
  banked: number;
}

function playRun(skill: Skill, seed: number, maxEscapes = Infinity): Run {
  const sk = SKILLS[skill];
  const s = createRun(seed);
  const rng = mulberry(seed * 31 + skill.length);
  const m: BotMem = { until: 0, input: { x: 0, y: 0 }, greed: sk.greed[0] + Math.floor(rng() * (sk.greed[1] - sk.greed[0] + 1)), rng };
  const evs: Ev[] = [];
  let legends = 0;
  let escapes = 0;
  let transitions = 0;
  for (let k = 0; k < 60 * MAX_RUN_SECS && !s.caught && escapes < maxEscapes; k++) {
    let decided = false;
    if (s.time >= m.until) {
      decided = true;
      m.input = decide(s, sk, m);
      m.until = s.time + sk.reaction;
    }
    // swipe steering, as in the playtest harness
    const raw = m.input;
    const want = raw.x === 0 && raw.y === 0 ? null : Math.abs(raw.x) >= Math.abs(raw.y) ? { x: Math.sign(raw.x), y: 0 } : { x: 0, y: Math.sign(raw.y) };
    const st = s.steer;
    const same = want && ((st.hx === want.x && st.hy === want.y) || (st.wt > 0 && st.wx === want.x && st.wy === want.y));
    const input: Input = { x: 0, y: 0, dash: raw.dash, turn: want && decided && !same ? want : undefined };
    m.input.dash = false;
    step(s, input, C.fixedStep);
    for (const e of s.events) {
      if (e.type === 'pickup' && e.legendary) legends++;
      else if (e.type === 'bribe') evs.push({ t: 'pay' });
      else if (e.type === 'escape') {
        escapes++;
        transitions += ESCAPE_TRANSITION;
        evs.push({ t: 'esc', loot: e.loot, room: s.room, legends, theme: e.theme });
        legends = 0;
      }
    }
    s.events.length = 0;
  }
  return { secs: s.time + transitions + (s.caught ? RUN_OVERHEAD : RESTART_OVERHEAD), evs, escapes, banked: s.banked };
}

// ── Formulas: what a run pays (the game pays the increase at each escape; the run total is what matters) ──
type Formula = (escs: Extract<Ev, { t: 'esc' }>[]) => number;
const FORMULAS: Record<string, Formula> = {
  'spec F = ⌊4√B⌋ + 6E': (escs) => {
    const B = escs.reduce((a, e) => a + e.loot, 0);
    return escs.length ? Math.floor(ECONOMY.sqrtCoef * Math.sqrt(B)) + ECONOMY.escapeBonus * escs.length : 0;
  },
  // Candidates (evaluated here; the game uses ECONOMY.formula in src/cosmetics/economy.ts)
  'per room, restart-neutral: Σ (⌊4√b⌋ + 6)': (escs) => escs.reduce((acc, e) => acc + Math.floor(4 * Math.sqrt(e.loot)) + 6, 0),
  'proposal: Σ (⌊2√b⌋ + 8 + min(r−1, 4))': (escs) => escs.reduce((acc, e) => acc + Math.floor(2 * Math.sqrt(e.loot)) + 8 + Math.min(e.room - 2, 4), 0),
};

interface Career {
  firstBuy: number; // seconds until 120 Tokens
  t600: number;
  t1800: number;
  set: number; // 600 outfit + matching bag (400) + trail (900) = 1,900
  catalog: number; // 11,460
  runs: number;
  achTimes: Record<string, number>;
}
const PURCHASABLE = 11460;

function career(pool: Run[], formula: Formula, rng: () => number): Career {
  let p: Progress = migrate(freshProgress(), null).p;
  let t = 0;
  let runs = 0;
  let total = p.wallet; // Tokens earned (spending ignored: time to afford)
  const c: Career = { firstBuy: NaN, t600: NaN, t1800: NaN, set: NaN, catalog: NaN, runs: 0, achTimes: {} };
  const mark = () => {
    for (const [k, need] of [['firstBuy', 120], ['t600', 600], ['t1800', 1800], ['set', 1900], ['catalog', PURCHASABLE]] as const)
      if (Number.isNaN(c[k]) && total >= need) c[k] = t;
  };
  while (Number.isNaN(c.catalog) && runs < 20000) {
    const r = pool[Math.floor(rng() * pool.length)];
    const id = `r${runs}`;
    const before = p.earned.achievements;
    p = startRun(p, id).p;
    let i = 0;
    for (const e of r.evs) {
      if (e.t === 'pay') p = onPayment(p, id).p;
      else p = onEscape(p, { runId: id, index: ++i, loot: e.loot, theme: e.theme, legends: e.legends, room: e.room }).p;
    }
    p = endRun(p, id).p;
    for (const a of p.ach) if (!(a in c.achTimes)) c.achTimes[a] = t + r.secs;
    t += r.secs;
    runs++;
    total += formula(r.evs.filter((e): e is Extract<Ev, { t: 'esc' }> => e.t === 'esc')) + (p.earned.achievements - before);
    mark();
  }
  c.runs = runs;
  return c;
}

const pct = (xs: number[], q: number) => {
  const b = xs.filter((x) => !Number.isNaN(x)).sort((a, z) => a - z);
  return b.length ? b[Math.min(b.length - 1, Math.floor(q * b.length))] : NaN;
};
const mins = (s: number) => (Number.isNaN(s) ? '—' : s < 3600 ? `${(s / 60).toFixed(0)} min` : `${(s / 3600).toFixed(1)} h`);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

it('economy model', () => {
  const skills: Skill[] = ['novice', 'ordinary', 'skilled'];
  const pools: Record<string, Run[]> = {};
  const lines: string[] = [];
  const say = (x = '') => lines.push(x);
  say(`Assumptions: ${RUNS} seeded runs per pool; run overhead ${RUN_OVERHEAD} s (results + retry); restart overhead ${RESTART_OVERHEAD} s; escape transition ${ESCAPE_TRANSITION.toFixed(1)} s; swipe steering; ${CAREERS} careers per row.`);
  say();
  say('## Runs (continue until caught)');
  say('| Skill | Run length (median) | Escapes / run (mean) | Banked / run (mean) | Runs with 0 escapes | Tokens / run (mean, formula only) | Tokens / min |');
  say('|---|---|---|---|---|---|---|');
  const spec = FORMULAS['spec F = ⌊4√B⌋ + 6E'];
  for (const sk of skills) {
    const pool = (pools[sk] = Array.from({ length: RUNS }, (_, n) => playRun(sk, 9001 + n * 7919)));
    const tok = pool.map((r) => spec(r.evs.filter((e): e is Extract<Ev, { t: 'esc' }> => e.t === 'esc')));
    const secs = pool.reduce((a, r) => a + r.secs, 0);
    say(
      `| ${sk} | ${(pct(pool.map((r) => r.secs), 0.5) / 60).toFixed(1)} min | ${mean(pool.map((r) => r.escapes)).toFixed(2)} | ${mean(pool.map((r) => r.banked)).toFixed(0)} | ${((100 * pool.filter((r) => r.escapes === 0).length) / RUNS).toFixed(0)}% | ${mean(tok).toFixed(1)} | ${((tok.reduce((a, b) => a + b, 0) / secs) * 60).toFixed(1)} |`,
    );
  }
  for (const sk of skills) for (const n of [1, 2, 3]) pools[`${sk}-r${n}`] = Array.from({ length: RUNS }, (_, k) => playRun(sk, 9001 + k * 7919, n));
  const rate = (pool: Run[], f: Formula) => {
    const tok = pool.reduce((a, r) => a + f(r.evs.filter((e): e is Extract<Ev, { t: 'esc' }> => e.t === 'esc')), 0);
    return (tok / pool.reduce((a, r) => a + r.secs, 0)) * 60;
  };
  if (process.env.EC_GRID) {
    // Search per-escape formulas ⌊a√b⌋ + c + d·min(r−1, cap) for: no restart advantage (ordinary, skilled),
    // beginners kept whole (novice Tokens/min ≥ 95% of the spec formula), regular pace close to the spec.
    const sp = (k: string) => rate(pools[k], spec);
    const base = { nov: sp('novice'), ordRun: mean(pools.ordinary.map((r) => spec(r.evs.filter((e): e is Extract<Ev, { t: 'esc' }> => e.t === 'esc')))) };
    const found: string[] = [];
    for (const A of [2, 2.5, 3, 3.5, 4]) for (const c0 of [2, 4, 6, 8]) for (const d of [0, 1, 2, 3, 4]) for (const cap of [4, 6, 9]) {
      const f: Formula = (escs) => escs.reduce((acc, e) => acc + Math.floor(A * Math.sqrt(e.loot)) + c0 + d * Math.min(e.room - 2, cap), 0);
      const nov = rate(pools.novice, f) / base.nov;
      const restart = Math.max(...(['ordinary', 'skilled'] as const).flatMap((sk) => [1, 2, 3].map((n) => rate(pools[`${sk}-r${n}`], f) / rate(pools[sk], f))));
      const ordRun = mean(pools.ordinary.map((r) => f(r.evs.filter((e): e is Extract<Ev, { t: 'esc' }> => e.t === 'esc')))) / base.ordRun;
      if (restart <= 1 && nov >= 0.95) found.push(`${Math.abs(ordRun - 1).toFixed(3)} | ⌊${A}√b⌋ + ${c0} + ${d}·min(r−1, ${cap}) | novice ×${nov.toFixed(2)} | worst restart ×${restart.toFixed(2)} | ordinary tokens/run ×${ordRun.toFixed(2)}`);
    }
    found.sort();
    say('## Grid search (sorted by distance from the spec formula’s regular-player pace)');
    for (const l of found.slice(0, 15)) say(l);
  }
  for (const [fname, f] of Object.entries(FORMULAS)) {
    say();
    say(`## Restart farming — ${fname}: Tokens per minute (bot time), quitting after N escapes vs. continuing`);
    say('| Skill | Continue | Restart after 1 | Restart after 2 | Restart after 3 | Tokens / run (continue) |');
    say('|---|---|---|---|---|---|');
    for (const sk of skills) {
      const cells = [rate(pools[sk], f), ...[1, 2, 3].map((n) => rate(pools[`${sk}-r${n}`], f))];
      const perRun = mean(pools[sk].map((r) => f(r.evs.filter((e): e is Extract<Ev, { t: 'esc' }> => e.t === 'esc'))));
      say(`| ${sk} | ${cells.map((x, i) => `${x.toFixed(1)}${i ? ` (${x >= cells[0] ? '+' : ''}${(((x - cells[0]) / cells[0]) * 100).toFixed(0)}%)` : ''}`).join(' | ')} | ${perRun.toFixed(1)} |`);
    }
  }
  for (const [fname, f] of Object.entries(FORMULAS)) {
    say();
    say(`## Careers — ${fname} (median, [25th–75th percentile])`);
    say('| Skill / policy | First purchase (120) | 600 outfit | 1,800 outfit | Set (1,900) | Whole catalog (11,460) | Runs for catalog |');
    say('|---|---|---|---|---|---|---|');
    const rows: [string, Run[]][] = skills.map((sk) => [sk, pools[sk]]);
    rows.push(['ordinary, restart after 1', pools['ordinary-r1']], ['skilled, restart after 1', pools['skilled-r1']]);
    for (const [label, pool] of rows) {
      const rng = mulberry(424242);
      const cs = Array.from({ length: CAREERS }, () => career(pool, f, rng));
      const cell = (k: keyof Career) => {
        const xs = cs.map((c) => c[k] as number);
        return `${mins(pct(xs, 0.5))} [${mins(pct(xs, 0.25))}–${mins(pct(xs, 0.75))}]`;
      };
      say(`| ${label} | ${cell('firstBuy')} | ${cell('t600')} | ${cell('t1800')} | ${cell('set')} | ${cell('catalog')} | ${pct(cs.map((c) => c.runs), 0.5)} |`);
      if (f === spec && !label.includes('restart')) {
        const ach = Object.entries(cs[0].achTimes)
          .sort((a, b) => a[1] - b[1])
          .map(([k, v]) => `${k} ${mins(v)}`);
        say(`|  ↳ awards in one sample career | ${ach.join(', ')} ||||||`);
      }
    }
  }
  console.log('\n' + lines.join('\n') + '\n');
});
