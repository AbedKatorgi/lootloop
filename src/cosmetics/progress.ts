// Persistent progress: Token wallet, owned/equipped cosmetics, achievements, lifetime stats, run reward
// accounting and one-time grants. Pure reducers + a small store.
//
// Guarantees (what this browser-only version can and can't promise: see SAVES.md):
//  - every change re-reads storage, applies the change, writes ONE value and reads it back, so a purchase
//    can never take Tokens without granting the item, and a second tab can't overwrite newer progress with
//    stale memory;
//  - rewards are idempotent: each escape is credited once (run id + escape number), each achievement once,
//    the welcome grant once;
//  - the previous good save is kept as a backup and used if the main copy is corrupt;
//  - a failed write is reported, never shown as saved.
//  Not tamper-proof: anyone can edit browser storage. There are no real-money purchases.

import type { KV } from '../storage/records';
import type { Records } from '../storage/records';
import { CATALOG, STARTERS, itemById, type Slot } from './catalog';
import { ACHIEVEMENTS, ECONOMY, achievementById, roomTokens, runTokens, type Stats } from './economy';

export interface RunAcct {
  id: string; // run seed + start time: rewards from another (older) run are ignored
  escapes: number;
  banked: number;
  awarded: number; // Tokens already paid for this run (F of the last credited escape)
  payments: number; // gates the player paid for in this run (guard breaks and automatic unlocks don't count)
  legendsBanked: number; // legendary pickups in rooms the player escaped from
  room: number;
}

export interface Progress {
  v: 2;
  rev: number; // increases on every saved change
  wallet: number; // Tokens
  owned: string[];
  equipped: Record<Slot, string>;
  welcome: boolean; // one-time welcome grant given
  migrated: boolean; // achievements backfilled from older records (once)
  ach: string[]; // unlocked achievement ids
  life: Stats['life'];
  run: RunAcct | null;
  earned: { runs: number; achievements: number; welcome: number }; // where Tokens came from (economy checks)
  play: { secs: number; runs: number }; // your own pacing: active play time and finished runs (local only)
  newItems: string[]; // unlocked but not yet seen in the Wardrobe
}

export const freshProgress = (): Progress => ({
  v: 2,
  rev: 0,
  wallet: 0,
  owned: Object.values(STARTERS),
  equipped: { ...STARTERS },
  welcome: false,
  migrated: false,
  ach: [],
  life: { escapes: 0, banked: 0, payments: 0, themes: [] },
  run: null,
  earned: { runs: 0, achievements: 0, welcome: 0 },
  play: { secs: 0, runs: 0 },
  newItems: [],
});

const nat = (v: unknown, d = 0) => (Number.isFinite(v) ? Math.max(0, Math.floor(Number(v))) : d);
const THEMES = ['relics', 'royal', 'modern', 'natural', 'vault'];

/** Validate saved data (JSON text or an object). Anything missing, unknown or corrupt falls back safely. */
export function parseProgress(raw: string | object | null): Progress {
  const p = freshProgress();
  if (!raw) return p;
  try {
    const s = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Partial<Progress> & Record<string, unknown>;
    if (!s || typeof s !== 'object' || Array.isArray(s)) return p;
    p.rev = nat(s.rev);
    p.wallet = nat(s.wallet);
    if (Array.isArray(s.owned)) for (const id of s.owned) if (typeof id === 'string' && itemById(id) && !p.owned.includes(id)) p.owned.push(id);
    if (s.equipped && typeof s.equipped === 'object')
      for (const slot of Object.keys(STARTERS) as Slot[]) {
        const id = (s.equipped as Record<string, unknown>)[slot];
        if (typeof id === 'string' && p.owned.includes(id) && itemById(id)?.slot === slot) p.equipped[slot] = id;
      }
    p.welcome = s.welcome === true;
    p.migrated = s.migrated === true;
    if (Array.isArray(s.ach)) for (const id of s.ach) if (typeof id === 'string' && achievementById(id) && !p.ach.includes(id)) p.ach.push(id);
    const l = (s.life ?? {}) as Partial<Stats['life']>;
    p.life = {
      escapes: nat(l.escapes),
      banked: nat(l.banked),
      payments: nat(l.payments),
      themes: Array.isArray(l.themes) ? [...new Set(l.themes.filter((t) => typeof t === 'string' && THEMES.includes(t)))] : [],
    };
    const r = s.run as Partial<RunAcct> | null | undefined;
    if (r && typeof r === 'object' && typeof r.id === 'string')
      p.run = { id: r.id, escapes: nat(r.escapes), banked: nat(r.banked), awarded: nat(r.awarded), payments: nat(r.payments), legendsBanked: nat(r.legendsBanked), room: Math.max(1, nat(r.room, 1)) };
    const e = (s.earned ?? {}) as Partial<Progress['earned']>;
    p.earned = { runs: nat(e.runs), achievements: nat(e.achievements), welcome: nat(e.welcome) };
    const pl = (s.play ?? {}) as Partial<Progress['play']>;
    p.play = { secs: nat(pl.secs), runs: nat(pl.runs) };
    if (Array.isArray(s.newItems)) p.newItems = s.newItems.filter((id): id is string => typeof id === 'string' && p.owned.includes(id));
  } catch {
    /* corrupt: fresh defaults */
  }
  return p;
}

// ── Notices: what happened, shown at the next break (results screen, Wardrobe) ──
export type Notice =
  | { kind: 'welcome'; tokens: number }
  | { kind: 'escape'; tokens: number }
  | { kind: 'achievement'; id: string; tokens: number; item?: string; backfilled?: boolean };

export interface Step {
  p: Progress;
  notices: Notice[];
}

const clone = (p: Progress): Progress => ({
  ...p,
  owned: [...p.owned],
  equipped: { ...p.equipped },
  ach: [...p.ach],
  life: { ...p.life, themes: [...p.life.themes] },
  run: p.run ? { ...p.run } : null,
  earned: { ...p.earned },
  play: { ...p.play },
  newItems: [...p.newItems],
});

/** Unlock every achievement whose condition now holds (each exactly once). Mutates `p` (a fresh clone). */
function unlock(p: Progress, lastEscapeHadLegend: boolean, notices: Notice[], backfilled = false, only?: string[]) {
  const st: Stats = { life: p.life, run: p.run, lastEscapeHadLegend };
  for (const a of ACHIEVEMENTS) {
    if (p.ach.includes(a.id)) continue;
    if (only ? !only.includes(a.id) : !a.done(st)) continue;
    p.ach.push(a.id);
    const tokens = a.reward ?? 0;
    p.wallet += tokens;
    p.earned.achievements += tokens;
    if (a.item && !p.owned.includes(a.item)) {
      p.owned.push(a.item);
      p.newItems.push(a.item);
    }
    notices.push({ kind: 'achievement', id: a.id, tokens, item: a.item, backfilled: backfilled || undefined });
  }
}

/** One-time welcome grant and backfill from older records (only what those records prove). */
export function migrate(p0: Progress, records: Records | null): Step {
  if (p0.welcome && p0.migrated) return { p: p0, notices: [] };
  const p = clone(p0);
  const notices: Notice[] = [];
  if (!p.welcome) {
    p.welcome = true;
    p.wallet += ECONOMY.welcomeGrant;
    p.earned.welcome += ECONOMY.welcomeGrant;
    notices.push({ kind: 'welcome', tokens: ECONOMY.welcomeGrant });
  }
  if (!p.migrated) {
    p.migrated = true;
    if (records) {
      // Reaching room N needs N−1 escapes in that run; the score is exactly the banked total.
      const proven: string[] = [];
      if (records.highestRoom >= 2) proven.push('first-getaway');
      if (records.highestRoom >= 3) proven.push('double-shift');
      if (records.highestRoom >= 10) proven.push('master-curator');
      if (records.bestScore >= 50) proven.push('good-night');
      unlock(p, false, notices, true, proven);
    }
  }
  p.rev++;
  return { p, notices };
}

export function startRun(p0: Progress, id: string): Step {
  const p = clone(p0);
  p.run = { id, escapes: 0, banked: 0, awarded: 0, payments: 0, legendsBanked: 0, room: 1 };
  p.rev++;
  return { p, notices: [] };
}

/** A completed gate payment (the `bribe` event). Guard breaks and automatic unlocks never call this. */
export function onPayment(p0: Progress, runId: string): Step {
  if (!p0.run || p0.run.id !== runId) return { p: p0, notices: [] };
  const p = clone(p0);
  p.run!.payments++;
  p.life.payments++;
  const notices: Notice[] = [];
  unlock(p, false, notices);
  p.rev++;
  return { p, notices };
}

export interface EscapeInfo {
  runId: string;
  index: number; // escape number in this run (1 = first); an index already credited is ignored
  loot: number; // banked by this escape
  theme: string;
  legends: number; // legendary pickups in the escaped room
  room: number; // the room number now reached
}

/** A successful escape: bank stats, pay the increase in F(B, E), check achievements. Idempotent. */
export function onEscape(p0: Progress, e: EscapeInfo): Step {
  if (!p0.run || p0.run.id !== e.runId || e.index <= p0.run.escapes || e.index !== p0.run.escapes + 1) return { p: p0, notices: [] };
  const p = clone(p0);
  const r = p.run!;
  r.escapes = e.index;
  r.banked += Math.max(0, Math.floor(e.loot));
  r.legendsBanked += Math.max(0, Math.floor(e.legends));
  r.room = Math.max(r.room, e.room);
  p.life.escapes++;
  p.life.banked += Math.max(0, Math.floor(e.loot));
  if (THEMES.includes(e.theme) && !p.life.themes.includes(e.theme)) p.life.themes.push(e.theme);
  // e.room is the room the thief arrives in, so the room escaped from is e.room − 1.
  const f = ECONOMY.formula === 'perRoom' ? r.awarded + roomTokens(e.loot, e.room - 1) : runTokens(r.banked, r.escapes);
  const tokens = Math.max(0, f - r.awarded);
  r.awarded = Math.max(r.awarded, f);
  p.wallet += tokens;
  p.earned.runs += tokens;
  const notices: Notice[] = [{ kind: 'escape', tokens }];
  unlock(p, e.legends > 0, notices);
  p.rev++;
  return { p, notices };
}

/** Caught (or abandoned): nothing more is paid; already credited escapes stay earned. `secs` = active play
 *  time of the run, kept only as a local statistic (your own pacing; never sent anywhere). */
export function endRun(p0: Progress, runId: string, secs = 0): Step {
  if (!p0.run || p0.run.id !== runId) return { p: p0, notices: [] };
  const p = clone(p0);
  p.run = null;
  p.play.runs++;
  p.play.secs += Math.max(0, Math.min(Math.round(secs), 6 * 3600));
  p.rev++;
  return { p, notices: [] };
}

export type BuyResult = { ok: true; p: Progress } | { ok: false; reason: 'unknown' | 'owned' | 'prestige' | 'funds' };

/** Buy an item. Pure; idempotent (buying something already owned charges nothing). */
export function buy(p: Progress, id: string): BuyResult {
  const item = itemById(id);
  if (!item) return { ok: false, reason: 'unknown' };
  if (p.owned.includes(id)) return { ok: false, reason: 'owned' };
  if (item.price === undefined) return { ok: false, reason: 'prestige' };
  if (p.wallet < item.price) return { ok: false, reason: 'funds' };
  const n = clone(p);
  n.rev++;
  n.wallet -= item.price;
  n.owned.push(id);
  return { ok: true, p: n };
}

/** Equip an owned item into its slot. Pure; returns null if not owned. */
export function equip(p: Progress, id: string): Progress | null {
  const item = itemById(id);
  if (!item || !p.owned.includes(id)) return null;
  if (p.equipped[item.slot] === id) return p;
  const n = clone(p);
  n.rev++;
  n.equipped[item.slot] = id;
  return n;
}

/** Grant an item (development mode). Pure; idempotent. */
export function grant(p: Progress, id: string): Progress {
  if (!itemById(id) || p.owned.includes(id)) return p;
  const n = clone(p);
  n.rev++;
  n.owned.push(id);
  n.newItems.push(id);
  return n;
}

export function markSeen(p: Progress, ids: string[]): Progress {
  if (!p.newItems.some((i) => ids.includes(i))) return p;
  const n = clone(p);
  n.newItems = n.newItems.filter((i) => !ids.includes(i));
  n.rev++;
  return n;
}

// ── Storage ──────────────────────────────────────────────────────────────────
export const PROGRESS_KEY = 'lootloop.progress.v1';
export const DEV_PROGRESS_KEY = 'lootloop.progress.dev.v1'; // development mode: test Tokens never touch real saves

/** FNV-1a: detects accidental corruption (truncated writes, hand edits). Not a security measure. */
export function checksum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

const wrap = (p: Progress) => {
  const data = JSON.stringify(p);
  return `{"sum":"${checksum(data)}","data":${data}}`;
};
/** Unwrap a stored value: null if missing, 'bad' if corrupt or the checksum fails. Accepts unwrapped v1 saves. */
function unwrap(raw: string | null): Progress | null | 'bad' {
  if (raw === null || raw === '') return null;
  try {
    const o = JSON.parse(raw) as { sum?: unknown; data?: unknown; v?: unknown };
    if (o && typeof o === 'object' && 'data' in o) {
      if (typeof o.sum !== 'string' || checksum(JSON.stringify(o.data)) !== o.sum) return 'bad';
      return parseProgress(o.data as object);
    }
    if (o && typeof o === 'object' && (o.v === 1 || o.v === 2)) return parseProgress(o); // unwrapped (Phase 3) save: validated, no checksum
    return 'bad';
  } catch {
    return 'bad';
  }
}

export type LoadStatus = 'ok' | 'new' | 'recovered' | 'corrupt';

export class ProgressStore {
  status: LoadStatus = 'ok';
  constructor(
    private kv: KV,
    readonly key: string,
  ) {}
  get backupKey() {
    return `${this.key}.bak`;
  }
  /** Main copy; if it is corrupt, the last good backup; if both are, a fresh profile (the bad text is kept aside). */
  load(): Progress {
    const main = unwrap(this.kv.get(this.key));
    if (main && main !== 'bad') {
      this.status = 'ok';
      return main;
    }
    const bak = unwrap(this.kv.get(this.backupKey));
    if (main === 'bad') {
      const raw = this.kv.get(this.key);
      if (raw && !this.kv.get(`${this.key}.corrupt`)) this.kv.set(`${this.key}.corrupt`, raw);
      if (bak && bak !== 'bad') {
        this.status = 'recovered';
        return bak;
      }
      this.status = 'corrupt';
      return freshProgress();
    }
    this.status = 'new';
    return freshProgress();
  }
  /** Re-read, apply `f`, back up the previous good copy, write and read back. Errors leave storage unchanged. */
  change<R>(f: (p: Progress) => { p: Progress; r: R } | { error: string }): { p: Progress; r: R } | { error: string } {
    const cur = this.load();
    const out = f(cur);
    if ('error' in out) return out;
    if (out.p === cur) return out;
    const prev = this.kv.get(this.key);
    if (prev && unwrap(prev) !== 'bad') this.kv.set(this.backupKey, prev);
    const text = wrap(out.p);
    this.kv.set(this.key, text);
    if (this.kv.get(this.key) !== text) return { error: 'save-failed' };
    this.status = 'ok';
    return out;
  }
  /** Apply a reward step; returns its notices, or null if the save failed (nothing was credited). */
  apply(f: (p: Progress) => Step): { p: Progress; notices: Notice[] } | null {
    let notices: Notice[] = [];
    const out = this.change((p) => {
      const s = f(p);
      notices = s.notices;
      return { p: s.p, r: true };
    });
    return 'error' in out ? null : { p: out.p, notices };
  }
}

// ── Export / import ──────────────────────────────────────────────────────────
const b64 = (s: string) => btoa(unescape(encodeURIComponent(s)));
const unb64 = (s: string) => decodeURIComponent(escape(atob(s)));

export function exportCode(p: Progress): string {
  return `LOOTLOOP1:${b64(wrap(p))}`;
}

export function importCode(code: string): { ok: true; p: Progress } | { ok: false; reason: string } {
  const t = code.trim().replace(/\s+/g, '');
  if (!t.startsWith('LOOTLOOP1:')) return { ok: false, reason: 'This isn’t a LootLoop save code.' };
  let text: string;
  try {
    text = unb64(t.slice(10));
  } catch {
    return { ok: false, reason: 'The code is damaged or incomplete.' };
  }
  const p = unwrap(text);
  if (!p || p === 'bad') return { ok: false, reason: 'The code is damaged or incomplete.' };
  return { ok: true, p };
}

export const PURCHASABLE = CATALOG.filter((i) => i.price !== undefined);
