// Personal records and small preferences, kept on this device only.

export interface KV {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/** localStorage, but never throws (private mode, blocked storage, sandboxed frames). */
export const browserKV: KV = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  },
};

export interface Records {
  bestScore: number;
  highestRoom: number;
  bestEscape: number; // most loot banked in a single escape
  mostStolen: number; // most treasures stolen in one run
  mostLegendaries: number; // most legendary treasures stolen in one run
  runs: number; // runs finished on this device
}

// Storage key kept from the game's earlier name (Greedlock) so existing players keep their data.
const KEY = 'greedlock.records.v1';
const LEGACY_BEST = 'greedlock.best';

export function loadRecords(kv: KV): Records {
  const base: Records = { bestScore: 0, highestRoom: 0, bestEscape: 0, mostStolen: 0, mostLegendaries: 0, runs: 0 };
  try {
    const raw = kv.get(KEY);
    if (raw) {
      const r = JSON.parse(raw) as Partial<Records>;
      for (const k of Object.keys(base) as (keyof Records)[]) if (Number.isFinite(r[k])) base[k] = Number(r[k]);
    }
  } catch {
    /* corrupt: start fresh */
  }
  const legacy = Number(kv.get(LEGACY_BEST) ?? 0);
  if (Number.isFinite(legacy) && legacy > base.bestScore) base.bestScore = legacy;
  return base;
}

export interface RunResult {
  score: number;
  room: number;
  bestEscape: number;
  stolen?: number;
  legendaries?: number;
}

export function updateRecords(kv: KV, run: RunResult) {
  const before = loadRecords(kv);
  const after: Records = {
    bestScore: Math.max(before.bestScore, run.score),
    highestRoom: Math.max(before.highestRoom, run.room),
    bestEscape: Math.max(before.bestEscape, run.bestEscape),
    mostStolen: Math.max(before.mostStolen, run.stolen ?? 0),
    mostLegendaries: Math.max(before.mostLegendaries, run.legendaries ?? 0),
    runs: before.runs + 1,
  };
  kv.set(KEY, JSON.stringify(after));
  return {
    records: after,
    newBest: {
      score: run.score > before.bestScore && run.score > 0,
      room: run.room > before.highestRoom && before.highestRoom > 0,
      escape: run.bestEscape > before.bestEscape && run.bestEscape > 0,
      legendaries: (run.legendaries ?? 0) > before.mostLegendaries && before.runs > 0,
    },
  };
}
