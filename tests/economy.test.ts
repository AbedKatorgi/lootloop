// Phase 4: Tokens, achievements, one-time grants, migration, reload and save integrity.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, ACHIEVEMENT_TOKENS, ECONOMY, runTokens } from '../src/cosmetics/economy';
import {
  PROGRESS_KEY,
  ProgressStore,
  buy,
  checksum,
  endRun,
  exportCode,
  freshProgress,
  importCode,
  migrate,
  onEscape,
  onPayment,
  parseProgress,
  startRun,
  type EscapeInfo,
  type Progress,
} from '../src/cosmetics/progress';
import type { KV, Records } from '../src/storage/records';

const memKV = () => {
  const m = new Map<string, string>();
  const kv: KV & { m: Map<string, string> } = { m, get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) };
  return kv;
};
const ready = () => migrate(freshProgress(), null).p; // welcome given, nothing else
const esc = (p: Progress, i: number, loot: number, more: Partial<EscapeInfo> = {}) =>
  onEscape(p, { runId: 'r', index: i, loot, theme: 'relics', legends: 0, room: i + 1, ...more });
function play(p: Progress, loots: number[], more: (i: number) => Partial<EscapeInfo> = () => ({})) {
  p = startRun(p, 'r').p;
  for (let i = 0; i < loots.length; i++) p = esc(p, i + 1, loots[i], more(i + 1)).p;
  return p;
}
const recs = (o: Partial<Records>): Records => ({ bestScore: 0, highestRoom: 0, bestEscape: 0, mostStolen: 0, mostLegendaries: 0, runs: 1, ...o });

describe('Token formula F(B, E) = floor(4√B) + 6E (the original spec formula, still selectable)', () => {
  let prev: typeof ECONOMY.formula;
  beforeAll(() => {
    prev = ECONOMY.formula;
    ECONOMY.formula = 'spec';
  });
  afterAll(() => {
    ECONOMY.formula = prev;
  });
  it('matches the spec examples', () => {
    expect(runTokens(0, 0)).toBe(0);
    expect(runTokens(10, 1)).toBe(18);
    expect(runTokens(26, 1)).toBe(26);
    expect(runTokens(100, 3)).toBe(58);
    expect(ECONOMY.welcomeGrant).toBe(60);
  });
  it('each escape pays only the increase; the run total equals F', () => {
    let p = startRun(ready(), 'r').p;
    const w0 = p.wallet;
    const paid: number[] = [];
    let B = 0;
    for (const [i, loot] of [10, 16, 74].entries()) {
      const s = esc(p, i + 1, loot);
      B += loot;
      paid.push(s.notices.find((n) => n.kind === 'escape')!.tokens);
      p = s.p;
    }
    expect(paid).toEqual([runTokens(10, 1), runTokens(26, 2) - runTokens(10, 1), runTokens(100, 3) - runTokens(26, 2)]);
    expect(p.run!.awarded).toBe(58);
    expect(p.earned.runs).toBe(58);
    expect(p.wallet - w0).toBe(58 + p.earned.achievements); // achievements kept separate
  });
  it('game over pays nothing more, and already earned Tokens stay', () => {
    let p = play(ready(), [10]);
    const w = p.wallet;
    p = endRun(p, 'r').p;
    expect(p.wallet).toBe(w);
    expect(p.run).toBeNull();
  });
  it('an escape with no loot still counts E (6 Tokens) but unbanked loot pays nothing', () => {
    const p = play(ready(), [0]);
    expect(p.run!.awarded).toBe(6);
  });
  it('the same escape is never credited twice (reload / repeated event / stale run)', () => {
    let p = startRun(ready(), 'r').p;
    p = esc(p, 1, 10).p;
    const w = p.wallet;
    expect(esc(p, 1, 10).p).toBe(p); // duplicate
    expect(esc(p, 3, 10).p).toBe(p); // skipped number
    expect(onEscape(p, { runId: 'old', index: 2, loot: 50, theme: 'royal', legends: 0, room: 3 }).p).toBe(p);
    expect(endRun(p, 'old').p).toBe(p);
    expect(p.wallet).toBe(w);
  });
});

describe('welcome grant and migration', () => {
  it('60 Tokens once, never again on reload or update', () => {
    const a = migrate(freshProgress(), null);
    expect(a.p.wallet).toBe(60);
    expect(a.notices).toEqual([{ kind: 'welcome', tokens: 60 }]);
    const b = migrate(a.p, recs({ highestRoom: 12, bestScore: 900 }));
    expect(b.p).toBe(a.p); // already migrated: records can't add anything later either
  });
  it('backfills only what records prove, once', () => {
    const p = migrate(freshProgress(), recs({ highestRoom: 3, bestScore: 49, mostLegendaries: 4, runs: 30 })).p;
    expect(p.ach.sort()).toEqual(['double-shift', 'first-getaway']);
    expect(p.wallet).toBe(60 + 20 + 60);
    expect(p.life).toEqual({ escapes: 0, banked: 0, payments: 0, themes: [] }); // no invented history
    const q = migrate(freshProgress(), recs({ highestRoom: 10, bestScore: 50 })).p;
    expect(q.ach.sort()).toEqual(['double-shift', 'first-getaway', 'good-night', 'master-curator']);
    expect(q.owned).toContain('master-curator');
    expect(q.newItems).toEqual(['master-curator']);
    expect(migrate(freshProgress(), recs({ highestRoom: 1, bestScore: 0 })).p.ach).toEqual([]);
  });
  it('a Phase 3 save keeps its wallet, items and equipment', () => {
    const v1 = JSON.stringify({ v: 1, rev: 4, wallet: 330, owned: ['classic', 'canvas', 'clean', 'night-shift'], equipped: { outfit: 'night-shift', bag: 'canvas', trail: 'clean' } });
    const kv = memKV();
    kv.set(PROGRESS_KEY, v1);
    const st = new ProgressStore(kv, PROGRESS_KEY);
    const p = st.load();
    expect(p.wallet).toBe(330);
    expect(p.equipped.outfit).toBe('night-shift');
    st.apply((x) => migrate(x, null));
    expect(st.load().wallet).toBe(390);
  });
});

describe('achievements', () => {
  it('nine Token awards total 800; three prestige awards give outfits', () => {
    expect(ACHIEVEMENT_TOKENS).toBe(800);
    expect(ACHIEVEMENTS.filter((a) => a.item).map((a) => a.item)).toEqual(['the-untouchable', 'master-curator', 'crown-thief']);
    expect(ACHIEVEMENTS.filter((a) => a.reward).length).toBe(9);
  });
  it('First Getaway, Double Shift, A Good Night (50, not 49)', () => {
    let p = play(ready(), [5]);
    expect(p.ach).toEqual(['first-getaway']);
    p = play(ready(), [20, 29]);
    expect(p.ach).toContain('double-shift');
    expect(p.ach).not.toContain('good-night');
    p = play(ready(), [20, 30]);
    expect(p.ach).toContain('good-night');
  });
  it('Back for More (5) and Repeat Offender (25) count escapes across runs', () => {
    let p = ready();
    for (let k = 0; k < 4; k++) p = play(p, [1]);
    expect(p.ach).not.toContain('back-for-more');
    p = play(p, [1]);
    expect(p.ach).toContain('back-for-more');
    for (let k = 0; k < 19; k++) p = play(p, [1]);
    expect(p.life.escapes).toBe(24);
    expect(p.ach).not.toContain('repeat-offender');
    p = play(p, [1]);
    expect(p.ach).toContain('repeat-offender');
  });
  it('Open Sesame on a completed payment only', () => {
    let p = startRun(ready(), 'r').p;
    expect(onPayment(p, 'other').p).toBe(p); // stale run
    const s = onPayment(p, 'r');
    expect(s.p.ach).toContain('open-sesame');
    expect(s.p.wallet).toBe(p.wallet + 40);
    p = onPayment(s.p, 'r').p;
    expect(p.wallet).toBe(s.p.wallet); // once
  });
  it('Legendary Exit needs the legendary in a room you escaped', () => {
    let p = play(ready(), [5]);
    expect(p.ach).not.toContain('legendary-exit');
    p = play(ready(), [5], () => ({ legends: 1 }));
    expect(p.ach).toContain('legendary-exit');
  });
  it('Museum Regular needs escapes from all five themes (entering is not enough)', () => {
    const themes = ['relics', 'royal', 'modern', 'natural'];
    let p = play(ready(), [1, 1, 1, 1], (i) => ({ theme: themes[i - 1] }));
    expect(p.ach).not.toContain('museum-regular');
    p = play(p, [1], () => ({ theme: 'relics' }));
    expect(p.ach).not.toContain('museum-regular');
    p = play(p, [1], () => ({ theme: 'vault' }));
    expect(p.ach).toContain('museum-regular');
  });
  it('Career Thief at 1,000 lifetime banked loot', () => {
    let p = play(ready(), [600, 399]);
    expect(p.ach).not.toContain('career-thief');
    p = play(p, [1]);
    expect(p.ach).toContain('career-thief');
  });
  it('The Untouchable: three escapes without a payment in that run', () => {
    let p = startRun(ready(), 'r').p;
    p = esc(p, 1, 3).p;
    p = onPayment(p, 'r').p;
    p = esc(p, 2, 3).p;
    p = esc(p, 3, 3).p;
    expect(p.ach).not.toContain('the-untouchable');
    expect(p.ach).not.toContain('untouchable');
    p = play(p, [3, 3]);
    expect(p.ach).not.toContain('untouchable'); // reaching room 3 isn't three escapes
    p = play(p, [3, 3, 3]);
    expect(p.ach).toContain('untouchable');
    expect(p.owned).toContain('the-untouchable');
  });
  it('Master Curator on reaching Room 10', () => {
    let p = play(ready(), [1, 1, 1, 1, 1, 1, 1, 1]);
    expect(p.ach).not.toContain('master-curator');
    p = esc(p, 9, 1).p; // room 10
    expect(p.ach).toContain('master-curator');
  });
  it('Crown Thief: five legendaries banked in one run; a caught room’s legendary never counts', () => {
    let p = play(ready(), [5, 5], () => ({ legends: 2 }));
    expect(p.run!.legendsBanked).toBe(4);
    p = endRun(p, 'r').p; // caught carrying a 5th: the app never reports it
    expect(p.ach).not.toContain('crown-thief');
    p = play(p, [5, 5, 5], (i) => ({ legends: i === 2 ? 3 : 1 }));
    expect(p.ach).toContain('crown-thief');
    expect(p.owned).toContain('crown-thief');
  });
  it('every reward is granted exactly once', () => {
    let p = ready();
    const themes = ['relics', 'royal', 'modern', 'natural', 'vault'];
    for (let k = 0; k < 40; k++) {
      p = startRun(p, 'r').p;
      p = onPayment(p, 'r').p;
      for (let i = 1; i <= 10; i++) p = esc(p, i, 30, { theme: themes[i % 5], legends: 1 }).p;
    }
    expect(new Set(p.ach).size).toBe(p.ach.length);
    expect(p.earned.achievements).toBe(800);
    expect(p.owned.filter((x) => x === 'crown-thief')).toHaveLength(1);
  });
});

describe('shipped per-room formula', () => {
  it('each escape pays ⌊2√loot⌋ + 8 + min(room − 1, 4) for the room escaped', () => {
    let p = startRun(ready(), 'r').p;
    const paid: number[] = [];
    for (const [i, loot] of [10, 16, 74, 0, 1, 50].entries()) {
      const s = esc(p, i + 1, loot, { room: i + 2 });
      paid.push(s.notices.find((n) => n.kind === 'escape')!.tokens);
      p = s.p;
    }
    expect(paid).toEqual([6 + 8 + 0, 8 + 8 + 1, 17 + 8 + 2, 0 + 8 + 3, 2 + 8 + 4, 14 + 8 + 4]);
    expect(p.run!.awarded).toBe(paid.reduce((a, b) => a + b, 0));
  });
  it('an escape with no loot still pays the base 8', () => {
    expect(play(ready(), [0]).run!.awarded).toBe(8);
  });
});

describe('store: reloads, backups, failures, tabs', () => {
  const credit = (st: ProgressStore, i: number, loot: number) => st.apply((p) => esc(p, i, loot));
  it('reload right after a reward keeps it, and repeating the event credits nothing', () => {
    const kv = memKV();
    const a = new ProgressStore(kv, PROGRESS_KEY);
    a.apply((p) => migrate(p, null));
    a.apply((p) => startRun(p, 'r'));
    credit(a, 1, 26);
    const b = new ProgressStore(kv, PROGRESS_KEY); // "reloaded page"
    expect(b.load().wallet).toBe(60 + 18 + 20); // ⌊2√26⌋ + 8 for room 1, + First Getaway
    credit(b, 1, 26);
    expect(b.load().wallet).toBe(98);
  });
  it('reload right after a purchase keeps item and charge together', () => {
    const kv = memKV();
    const st = new ProgressStore(kv, PROGRESS_KEY);
    st.change((p) => ({ p: { ...p, wallet: 500, rev: p.rev + 1 }, r: 1 }));
    st.change((p) => {
      const r = buy(p, 'brass-satchel');
      return r.ok ? { p: r.p, r: 1 } : { error: r.reason };
    });
    const re = new ProgressStore(kv, PROGRESS_KEY).load();
    expect(re.wallet).toBe(100);
    expect(re.owned).toContain('brass-satchel');
  });
  it('a corrupt main save falls back to the backup; the bad copy is kept aside', () => {
    const kv = memKV();
    const st = new ProgressStore(kv, PROGRESS_KEY);
    st.apply((p) => migrate(p, null)); // 60
    st.change((p) => ({ p: { ...p, wallet: 75, rev: p.rev + 1 }, r: 1 })); // backup now holds 60
    kv.set(PROGRESS_KEY, kv.get(PROGRESS_KEY)!.slice(0, 40)); // truncated write
    const p = st.load();
    expect(st.status).toBe('recovered');
    expect(p.wallet).toBe(60);
    expect(kv.get(`${PROGRESS_KEY}.corrupt`)).toBeTruthy();
  });
  it('an edited save fails its checksum', () => {
    const kv = memKV();
    const st = new ProgressStore(kv, PROGRESS_KEY);
    st.apply((p) => migrate(p, null));
    kv.set(PROGRESS_KEY, kv.get(PROGRESS_KEY)!.replace('"wallet":60', '"wallet":99999'));
    const p = st.load();
    expect(p.wallet).not.toBe(99999);
    expect(['recovered', 'corrupt']).toContain(st.status);
  });
  it('a failed write credits nothing and says so', () => {
    const kv = memKV();
    const ok = new ProgressStore(kv, PROGRESS_KEY);
    ok.apply((p) => migrate(p, null));
    ok.apply((p) => startRun(p, 'r'));
    const broken = new ProgressStore({ get: kv.get, set: () => undefined }, PROGRESS_KEY); // storage full
    expect(broken.apply((p) => startRun(p, 'r2'))).toBeNull();
    expect(broken.apply((p) => esc(p, 1, 50))).toBeNull();
    expect(broken.load().wallet).toBe(60);
  });
  it('two tabs earning at once both keep their rewards', () => {
    const kv = memKV();
    const a = new ProgressStore(kv, PROGRESS_KEY);
    const b = new ProgressStore(kv, PROGRESS_KEY);
    a.apply((p) => migrate(p, null));
    a.apply((p) => startRun(p, 'A'));
    a.apply((p) => onEscape(p, { runId: 'A', index: 1, loot: 26, theme: 'relics', legends: 0, room: 2 })); // +18 (room 1), +20 First Getaway
    b.apply((p) => onPayment(p, 'A')); // b sees a's run: +40 Open Sesame
    expect(a.load().wallet).toBe(60 + 18 + 20 + 40);
  });
});

describe('export / import', () => {
  it('round-trips a save', () => {
    const p = play(ready(), [10, 16]);
    const r = importCode(exportCode(p));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.p).toEqual(parseProgress(JSON.parse(JSON.stringify(p))));
  });
  it('rejects garbage, other text and edited codes', () => {
    expect(importCode('hello').ok).toBe(false);
    expect(importCode('LOOTLOOP1:@@@').ok).toBe(false);
    const code = exportCode(ready());
    const text = decodeURIComponent(escape(atob(code.slice(10)))).replace('"wallet":60', '"wallet":6000');
    expect(importCode(`LOOTLOOP1:${btoa(unescape(encodeURIComponent(text)))}`).ok).toBe(false);
    expect(checksum('a')).not.toBe(checksum('b'));
  });
});

describe('Phase 6: formula switch and local pacing stats', () => {
  it("'perRoom' pays each escape on its own, with a small depth bonus, never twice", async () => {
    const { roomTokens } = await import('../src/cosmetics/economy');
    expect(roomTokens(9, 1)).toBe(6 + 8 + 0);
    expect(roomTokens(9, 3)).toBe(6 + 8 + 2);
    expect(roomTokens(100, 12)).toBe(20 + 8 + 4); // depth bonus capped
    const prev = ECONOMY.formula;
    ECONOMY.formula = 'perRoom';
    try {
      let p = startRun(ready(), 'r').p;
      p = esc(p, 1, 9, { room: 2 }).p; // escaped room 1
      p = esc(p, 2, 9, { room: 3 }).p; // escaped room 2
      expect(p.run!.awarded).toBe(14 + 15);
      const w = p.wallet;
      expect(esc(p, 2, 9, { room: 3 }).p).toBe(p);
      expect(p.wallet).toBe(w);
      // restart-neutral for the loot part: one run of two room-1-sized escapes pays at least two fresh runs' first escapes
      expect(roomTokens(9, 1) + roomTokens(9, 2)).toBeGreaterThanOrEqual(2 * roomTokens(9, 1));
    } finally {
      ECONOMY.formula = prev;
    }
  });
  it('the shipped formula is the per-room one (switched on after the Phase 6 model)', () => {
    expect(ECONOMY.formula).toBe('perRoom');
  });
  it('play time and runs are counted once per run and survive a reload', () => {
    let p = startRun(ready(), 'r').p;
    p = endRun(p, 'r', 125.4).p;
    expect(p.play).toEqual({ secs: 125, runs: 1 });
    expect(endRun(p, 'r', 99).p).toBe(p); // already closed
    expect(parseProgress(JSON.parse(JSON.stringify(p))).play).toEqual({ secs: 125, runs: 1 });
    expect(parseProgress({ v: 2 }).play).toEqual({ secs: 0, runs: 0 }); // older saves
  });
});
