// Phase 3: catalog, ownership, purchase and equip rules, save validation, cosmetic neutrality.
import { describe, expect, it } from 'vitest';
import { CATALOG, STARTERS } from '../src/cosmetics/catalog';
import { DEV_PROGRESS_KEY, PROGRESS_KEY, ProgressStore, PURCHASABLE, buy, equip, freshProgress, grant, parseProgress, type Progress } from '../src/cosmetics/progress';
import { BAG_LOOKS, OUTFIT_LOOKS, TRAIL_LOOKS } from '../src/rendering/outfits';
import type { KV } from '../src/storage/records';
import { createRun, step } from '../src/core/game';

const memKV = (): KV & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) };
};
const withWallet = (n: number): Progress => ({ ...freshProgress(), wallet: n });

describe('catalog', () => {
  it('15 purchasable items costing 11,460 Tokens, 3 prestige outfits, 3 free starters', () => {
    expect(PURCHASABLE).toHaveLength(15);
    expect(PURCHASABLE.reduce((a, i) => a + i.price!, 0)).toBe(11460);
    const prestige = CATALOG.filter((i) => i.prestige);
    expect(prestige.map((i) => i.id)).toEqual(['the-untouchable', 'master-curator', 'crown-thief']);
    expect(prestige.every((i) => i.slot === 'outfit' && i.price === undefined)).toBe(true);
    expect(CATALOG.filter((i) => i.collection === 'starter').map((i) => i.id)).toEqual(Object.values(STARTERS));
  });

  it('each collection has the spec prices: outfits 120/600/1800, bag 400, trail 900', () => {
    for (const c of ['caper', 'insider', 'midnight'] as const) {
      const items = CATALOG.filter((i) => i.collection === c && i.price);
      expect(items.filter((i) => i.slot === 'outfit').map((i) => i.price)).toEqual([120, 600, 1800]);
      expect(items.filter((i) => i.slot === 'bag').map((i) => i.price)).toEqual([400]);
      expect(items.filter((i) => i.slot === 'trail').map((i) => i.price)).toEqual([900]);
    }
  });

  it('every catalog item has exactly one drawing, and every drawing has an item', () => {
    const ids = new Set(CATALOG.map((i) => i.id));
    expect(ids.size).toBe(CATALOG.length);
    for (const i of CATALOG) {
      const pool = i.slot === 'outfit' ? OUTFIT_LOOKS : i.slot === 'bag' ? BAG_LOOKS : TRAIL_LOOKS;
      expect(pool.some((l) => l.id === i.id), i.id).toBe(true);
    }
    for (const l of [...OUTFIT_LOOKS, ...BAG_LOOKS, ...TRAIL_LOOKS]) expect(ids.has(l.id), l.id).toBe(true);
  });

  it('names and descriptions are present and short', () => {
    for (const i of CATALOG) {
      expect(i.name.length).toBeGreaterThan(2);
      expect(i.desc.length).toBeLessThanOrEqual(70);
    }
  });
});

describe('purchases', () => {
  it('charges the exact price once and grants the item', () => {
    for (const it of PURCHASABLE) {
      const r = buy(withWallet(it.price! + 7), it.id);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.p.wallet).toBe(7);
        expect(r.p.owned).toContain(it.id);
      }
    }
  });
  it('buying an owned item again charges nothing', () => {
    const r1 = buy(withWallet(1000), 'night-shift');
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const r2 = buy(r1.p, 'night-shift');
    expect(r2).toEqual({ ok: false, reason: 'owned' });
    expect(r1.p.wallet).toBe(880);
  });
  it('insufficient funds: refused, nothing changes (exact price is enough)', () => {
    const p = withWallet(599);
    expect(buy(p, 'velvet-getaway')).toEqual({ ok: false, reason: 'funds' });
    expect(p.wallet).toBe(599);
    expect(buy(withWallet(600), 'velvet-getaway').ok).toBe(true);
  });
  it('prestige items cannot be bought, whatever the balance', () => {
    for (const id of ['the-untouchable', 'master-curator', 'crown-thief']) expect(buy(withWallet(99999), id)).toEqual({ ok: false, reason: 'prestige' });
  });
  it('starters are owned and cannot be bought; unknown ids are refused', () => {
    expect(buy(withWallet(500), 'classic')).toEqual({ ok: false, reason: 'owned' });
    expect(buy(withWallet(500), 'nope')).toEqual({ ok: false, reason: 'unknown' });
  });
  it('previewing is not buying: only buy() changes the wallet', () => {
    const p = withWallet(500);
    expect(equip(p, 'night-shift')).toBeNull(); // can't equip what you don't own
    expect(p).toEqual(withWallet(500));
  });
});

describe('equip', () => {
  it('equips owned items into their own slot and mixes slots freely', () => {
    let p = withWallet(5000);
    for (const id of ['silver-lining', 'archive-case', 'gold-stitch']) {
      const r = buy(p, id);
      if (r.ok) p = r.p;
    }
    p = equip(p, 'silver-lining')!;
    p = equip(p, 'archive-case')!;
    p = equip(p, 'gold-stitch')!;
    expect(p.equipped).toEqual({ outfit: 'silver-lining', bag: 'archive-case', trail: 'gold-stitch' });
  });
  it('granting is idempotent (prestige unlocks)', () => {
    const a = grant(freshProgress(), 'crown-thief');
    expect(grant(a, 'crown-thief')).toBe(a);
    expect(a.owned.filter((x) => x === 'crown-thief')).toHaveLength(1);
  });
});

describe('save validation', () => {
  it('corrupt or empty saves give a fresh starter profile', () => {
    for (const raw of [null, '', '{', 'null', '[]', '"x"']) expect(parseProgress(raw)).toEqual(freshProgress());
  });
  it('drops unknown items, negative or fractional wallets, and invalid equipment', () => {
    const p = parseProgress(JSON.stringify({ v: 1, rev: 3, wallet: -50.7, owned: ['night-shift', 'ghost-item', 7, 'night-shift'], equipped: { outfit: 'velvet-getaway', bag: 'night-shift', trail: 'ghost' } }));
    expect(p.wallet).toBe(0);
    expect(p.owned).toEqual(['classic', 'canvas', 'clean', 'night-shift']);
    expect(p.equipped).toEqual({ outfit: 'classic', bag: 'canvas', trail: 'clean' }); // unowned / wrong-slot fall back
    expect(parseProgress(JSON.stringify({ wallet: 120.9 })).wallet).toBe(120);
  });
  it('round-trips through the store', () => {
    const kv = memKV();
    const st = new ProgressStore(kv, PROGRESS_KEY);
    kv.set(PROGRESS_KEY, JSON.stringify(withWallet(700)));
    const out = st.change((p) => {
      const r = buy(p, 'velvet-getaway');
      return r.ok ? { p: r.p, r: 1 } : { error: r.reason };
    });
    expect('error' in out).toBe(false);
    expect(st.load().wallet).toBe(100);
    expect(st.load().owned).toContain('velvet-getaway');
  });
  it('a failed write reports an error and the purchase is not kept', () => {
    const kv = memKV();
    kv.set(PROGRESS_KEY, JSON.stringify(withWallet(700)));
    const broken: KV = { get: kv.get, set: () => undefined }; // e.g. storage full: writes are dropped
    const st = new ProgressStore(broken, PROGRESS_KEY);
    const out = st.change((p) => {
      const r = buy(p, 'velvet-getaway');
      return r.ok ? { p: r.p, r: 1 } : { error: r.reason };
    });
    expect(out).toEqual({ error: 'save-failed' });
    expect(st.load().wallet).toBe(700);
    expect(st.load().owned).not.toContain('velvet-getaway');
  });
  it('another tab’s purchase is not overwritten: every change re-reads storage first', () => {
    const kv = memKV();
    kv.set(PROGRESS_KEY, JSON.stringify(withWallet(1000)));
    const tabA = new ProgressStore(kv, PROGRESS_KEY);
    const tabB = new ProgressStore(kv, PROGRESS_KEY);
    const buyIn = (st: ProgressStore, id: string) =>
      st.change((p) => {
        const r = buy(p, id);
        return r.ok ? { p: r.p, r: 1 } : { error: r.reason };
      });
    tabA.load();
    tabB.load(); // both opened with 1000
    expect('error' in buyIn(tabA, 'velvet-getaway')).toBe(false); // 1000 → 400
    expect('error' in buyIn(tabB, 'brass-satchel')).toBe(false); // tab B sees 400, not its stale 1000 → 0
    expect(buyIn(tabB, 'night-shift')).toEqual({ error: 'funds' });
    const end = tabA.load();
    expect(end.wallet).toBe(0);
    expect(end.owned).toEqual(expect.arrayContaining(['velvet-getaway', 'brass-satchel']));
  });
  it('development mode uses a separate save', () => {
    expect(DEV_PROGRESS_KEY).not.toBe(PROGRESS_KEY);
  });
});

describe('cosmetic neutrality', () => {
  it('the simulation has no cosmetic input: identical runs for identical inputs', () => {
    const run = () => {
      const s = createRun(1234);
      const dirs = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
      for (let k = 0; k < 900; k++) step(s, { ...dirs[Math.floor(k / 60) % 4], dash: k % 240 === 0 }, 1 / 60);
      return JSON.stringify({ x: s.thief.x, y: s.thief.y, g: [s.guard.x, s.guard.y], c: s.carried, b: s.banked, caught: s.caught });
    };
    expect(run()).toBe(run());
  });
});
