// Tokens and achievements: the whole economy in one place (spec §6–7, checked by the Phase 6 economy model:
// ECONOMY.md, `npm run economy`). Changing a number here never changes gameplay.

export const ECONOMY = {
  // Cumulative Tokens for a run: F(B, E) = floor(sqrtCoef × √B) + escapeBonus × E
  //   B = loot banked this run, E = completed escapes this run. Each escape pays only the increase in F.
  sqrtCoef: 4,
  escapeBonus: 6,
  welcomeGrant: 60, // once per profile (new players and players updating from an older version)
  // Which run formula pays out. 'spec' = F(B, E) above (the specified design). 'perRoom' = the Phase 6
  // proposal (see ECONOMY.md): each escape pays floor(perRoom.sqrtCoef × √loot) + perRoom.base
  // + min(room − 1, perRoom.depthMax). The economy model showed 'spec' pays 53–60% more per minute to
  // players who quit after their first escape; 'perRoom' removes that without lowering beginners' earnings.
  formula: 'perRoom' as 'spec' | 'perRoom', // Phase 6: switched on by the owner (2026-12-29)
  perRoom: { sqrtCoef: 2, base: 8, depthMax: 4 },
};

export const runTokens = (banked: number, escapes: number) =>
  Math.floor(ECONOMY.sqrtCoef * Math.sqrt(Math.max(0, banked))) + ECONOMY.escapeBonus * Math.max(0, escapes);

/** 'perRoom' formula: what one escape from room `room` (1-based) carrying `loot` pays. */
export const roomTokens = (loot: number, room: number) =>
  Math.floor(ECONOMY.perRoom.sqrtCoef * Math.sqrt(Math.max(0, loot))) + ECONOMY.perRoom.base + Math.min(Math.max(0, room - 1), ECONOMY.perRoom.depthMax);

/** What the achievement checks can see. Lifetime values grow only on validated events. */
export interface Stats {
  life: { escapes: number; banked: number; payments: number; themes: string[] };
  run: { escapes: number; banked: number; payments: number; legendsBanked: number; room: number } | null;
  lastEscapeHadLegend: boolean;
}

export interface Achievement {
  id: string; // stable save id
  name: string;
  desc: string;
  reward?: number; // Tokens (one time)
  item?: string; // prestige outfit granted instead of Tokens
  done: (s: Stats) => boolean;
  progress?: (s: Stats) => [number, number]; // shown as "3 / 5"
}

const run = (s: Stats) => s.run ?? { escapes: 0, banked: 0, payments: 0, legendsBanked: 0, room: 1 };

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-getaway', name: 'First Getaway', desc: 'Complete your first escape', reward: 20, done: (s) => s.life.escapes >= 1 },
  { id: 'back-for-more', name: 'Back for More', desc: 'Complete five escapes across all runs', reward: 30, done: (s) => s.life.escapes >= 5, progress: (s) => [Math.min(5, s.life.escapes), 5] },
  { id: 'open-sesame', name: 'Open Sesame', desc: 'Pay your way through a gate', reward: 40, done: (s) => s.life.payments >= 1 },
  { id: 'double-shift', name: 'Double Shift', desc: 'Escape twice in one run', reward: 60, done: (s) => run(s).escapes >= 2 },
  { id: 'good-night', name: 'A Good Night', desc: 'Bank 50 loot in one run', reward: 80, done: (s) => run(s).banked >= 50 },
  { id: 'legendary-exit', name: 'Legendary Exit', desc: 'Escape a room after stealing a legendary treasure', reward: 100, done: (s) => s.lastEscapeHadLegend },
  { id: 'repeat-offender', name: 'Repeat Offender', desc: 'Complete 25 escapes across all runs', reward: 120, done: (s) => s.life.escapes >= 25, progress: (s) => [Math.min(25, s.life.escapes), 25] },
  { id: 'museum-regular', name: 'Museum Regular', desc: 'Escape from each of the five museums', reward: 150, done: (s) => s.life.themes.length >= 5, progress: (s) => [Math.min(5, s.life.themes.length), 5] },
  { id: 'career-thief', name: 'Career Thief', desc: 'Bank 1,000 loot across all runs', reward: 200, done: (s) => s.life.banked >= 1000, progress: (s) => [Math.min(1000, s.life.banked), 1000] },
  // prestige: outfits, not Tokens
  { id: 'untouchable', name: 'The Untouchable', desc: 'Escape three rooms in one run without paying a gate', item: 'the-untouchable', done: (s) => run(s).escapes >= 3 && run(s).payments === 0 },
  { id: 'master-curator', name: 'Master Curator', desc: 'Reach Room 10 in one run', item: 'master-curator', done: (s) => run(s).room >= 10 },
  { id: 'crown-thief', name: 'Crown Thief', desc: 'Bank five legendary treasures in one run', item: 'crown-thief', done: (s) => run(s).legendsBanked >= 5, progress: (s) => [Math.min(5, run(s).legendsBanked), 5] },
];

export const achievementById = (id: string) => ACHIEVEMENTS.find((a) => a.id === id);
export const ACHIEVEMENT_TOKENS = ACHIEVEMENTS.reduce((a, x) => a + (x.reward ?? 0), 0);
