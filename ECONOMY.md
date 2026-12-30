# LootLoop economy: Phase 6 model and findings

**Status:** the model is built and has been run. **The per-room formula is switched on** (owner's decision, 2026-12-29); the spec formula stays selectable. **The 15–30 hour target can't be confirmed without human play data**; see "What's missing".

## How to reproduce

```bash
npm run economy                              # 150 runs per bot and policy, 200 careers per row (~1 min)
EC_RUNS=60 EC_CAREERS=60 npm run economy     # quicker
EC_GRID=1 npm run economy                    # also search per-escape formulas
```

[`scripts/economy.sim.ts`](scripts/economy.sim.ts) works in two stages:

1. **Runs.** Three bots (novice, ordinary, skilled; [`scripts/bot.ts`](scripts/bot.ts), the same bots as `npm run playtest`) play seeded runs through the **real simulation** with swipe steering. Each run logs its payments and escapes, with loot, room, legendaries and theme.
2. **Careers.** Runs are drawn from those pools with a seeded generator and fed through the **real reward code** (`migrate`, `startRun`, `onPayment`, `onEscape`, `endRun`). The welcome grant and every award are counted exactly as the game counts them. Each candidate formula is scored on the same runs.

**Time per run** = simulated play + 1.1 s per escape transition + 8 s per finished run (reading results, Try again). For the farming policy, a restart costs 4 s.

### Assumptions, and why they matter

- **Bots aren't people.** They path perfectly and dodge crudely. The ordinary bot clears a room in about 18 s and its median run is 1.5 min. The game's design target for human runs is 3–5 min.
  - So **bot minutes are converted to human minutes with a factor of about 2–3.3**. This assumes people earn about the same Tokens per run, just more slowly.
  - That factor is a guess until real runs are timed.
- Formulas are compared on **Tokens per run and per escape**. Those depend much less on bot speed than minutes do.
- Prices are the specified ones (total 11,460) and aren't changed.

## Results (spec formula as shipped, plus candidates)

Assumptions: 150 seeded runs per pool; run overhead 8 s (results + retry); restart overhead 4 s; escape transition 1.1 s; swipe steering; 200 careers per row.

## Runs (continue until caught)
| Skill | Run length (median) | Escapes / run (mean) | Banked / run (mean) | Runs with 0 escapes | Tokens / run (mean, formula only) | Tokens / min |
|---|---|---|---|---|---|---|
| novice | 0.5 min | 1.29 | 17 | 36% | 19.5 | 33.2 |
| ordinary | 1.5 min | 5.07 | 125 | 12% | 68.4 | 38.8 |
| skilled | 1.3 min | 4.17 | 135 | 18% | 63.0 | 39.3 |

## Restart farming — spec F = ⌊4√B⌋ + 6E: Tokens per minute (bot time), quitting after N escapes vs. continuing
| Skill | Continue | Restart after 1 | Restart after 2 | Restart after 3 | Tokens / run (continue) |
|---|---|---|---|---|---|
| novice | 33.2 | 41.4 (+24%) | 37.2 (+12%) | 35.4 (+7%) | 19.5 |
| ordinary | 38.8 | 62.2 (+60%) | 54.3 (+40%) | 53.3 (+37%) | 68.4 |
| skilled | 39.3 | 60.2 (+53%) | 53.7 (+37%) | 50.0 (+27%) | 63.0 |

## Restart farming — per room, restart-neutral: Σ (⌊4√b⌋ + 6): Tokens per minute (bot time), quitting after N escapes vs. continuing
| Skill | Continue | Restart after 1 | Restart after 2 | Restart after 3 | Tokens / run (continue) |
|---|---|---|---|---|---|
| novice | 41.7 | 41.4 (-1%) | 43.0 (+3%) | 43.3 (+4%) | 24.4 |
| ordinary | 70.2 | 62.2 (-11%) | 65.4 (-7%) | 72.3 (+3%) | 123.7 |
| skilled | 69.9 | 60.2 (-14%) | 65.0 (-7%) | 67.6 (-3%) | 112.2 |

## Restart farming — proposal: Σ (⌊2√b⌋ + 8 + min(r−1, 4)): Tokens per minute (bot time), quitting after N escapes vs. continuing
| Skill | Continue | Restart after 1 | Restart after 2 | Restart after 3 | Tokens / run (continue) |
|---|---|---|---|---|---|
| novice | 33.0 | 31.3 (-5%) | 33.2 (+0%) | 34.0 (+3%) | 19.3 |
| ordinary | 56.0 | 44.0 (-21%) | 47.9 (-15%) | 54.4 (-3%) | 98.7 |
| skilled | 53.6 | 40.5 (-24%) | 45.1 (-16%) | 48.2 (-10%) | 86.0 |

## Careers — spec F = ⌊4√B⌋ + 6E (median, [25th–75th percentile])
| Skill / policy | First purchase (120) | 600 outfit | 1,800 outfit | Set (1,900) | Whole catalog (11,460) | Runs for catalog |
|---|---|---|---|---|---|---|
| novice | 1 min [1 min–2 min] | 5 min [4 min–7 min] | 35 min [32 min–36 min] | 36 min [33 min–38 min] | 5.3 h [5.3 h–5.4 h] | 544 |
|  ↳ awards in one sample career | first-getaway 1 min, legendary-exit 1 min, double-shift 1 min, back-for-more 3 min, museum-regular 3 min, untouchable 3 min, open-sesame 3 min, repeat-offender 12 min, good-night 19 min, career-thief 34 min ||||||
| ordinary | 2 min [1 min–3 min] | 4 min [3 min–4 min] | 25 min [24 min–26 min] | 28 min [27 min–29 min] | 4.6 h [4.5 h–4.6 h] | 155 |
|  ↳ awards in one sample career | open-sesame 5 min, first-getaway 5 min, legendary-exit 5 min, double-shift 5 min, good-night 5 min, back-for-more 5 min, museum-regular 5 min, master-curator 5 min, crown-thief 5 min, repeat-offender 11 min, career-thief 11 min, untouchable 14 min ||||||
| skilled | 1 min [1 min–3 min] | 4 min [3 min–5 min] | 25 min [24 min–26 min] | 28 min [26 min–29 min] | 4.5 h [4.5 h–4.6 h] | 169 |
|  ↳ awards in one sample career | open-sesame 4 min, first-getaway 4 min, legendary-exit 4 min, double-shift 4 min, good-night 4 min, back-for-more 4 min, museum-regular 4 min, master-curator 4 min, crown-thief 4 min, repeat-offender 10 min, career-thief 12 min, untouchable 29 min ||||||
| ordinary, restart after 1 | 1 min [0 min–1 min] | 4 min [3 min–5 min] | 17 min [16 min–19 min] | 18 min [17 min–19 min] | 2.9 h [2.8 h–2.9 h] | 528 |
| skilled, restart after 1 | 1 min [0 min–1 min] | 4 min [4 min–5 min] | 17 min [16 min–18 min] | 18 min [17 min–20 min] | 3.0 h [2.9 h–3.0 h] | 469 |

## Careers — per room, restart-neutral: Σ (⌊4√b⌋ + 6) (median, [25th–75th percentile])
| Skill / policy | First purchase (120) | 600 outfit | 1,800 outfit | Set (1,900) | Whole catalog (11,460) | Runs for catalog |
|---|---|---|---|---|---|---|
| novice | 1 min [1 min–2 min] | 5 min [4 min–6 min] | 28 min [26 min–30 min] | 30 min [29 min–32 min] | 4.2 h [4.2 h–4.3 h] | 434 |
| ordinary | 2 min [1 min–3 min] | 3 min [2 min–4 min] | 16 min [15 min–17 min] | 16 min [15 min–18 min] | 2.5 h [2.5 h–2.6 h] | 87 |
| skilled | 2 min [1 min–3 min] | 4 min [3 min–5 min] | 15 min [14 min–16 min] | 16 min [15 min–17 min] | 2.5 h [2.5 h–2.6 h] | 96 |
| ordinary, restart after 1 | 1 min [0 min–1 min] | 4 min [3 min–5 min] | 17 min [16 min–19 min] | 18 min [17 min–19 min] | 2.9 h [2.8 h–2.9 h] | 528 |
| skilled, restart after 1 | 1 min [0 min–1 min] | 4 min [4 min–5 min] | 17 min [16 min–18 min] | 18 min [17 min–20 min] | 3.0 h [2.9 h–3.0 h] | 469 |

## Careers — proposal: Σ (⌊2√b⌋ + 8 + min(r−1, 4)) (median, [25th–75th percentile])
| Skill / policy | First purchase (120) | 600 outfit | 1,800 outfit | Set (1,900) | Whole catalog (11,460) | Runs for catalog |
|---|---|---|---|---|---|---|
| novice | 1 min [1 min–1 min] | 5 min [4 min–7 min] | 34 min [32 min–36 min] | 36 min [33 min–39 min] | 5.4 h [5.3 h–5.5 h] | 552 |
| ordinary | 2 min [1 min–3 min] | 3 min [2 min–4 min] | 18 min [17 min–19 min] | 20 min [19 min–21 min] | 3.2 h [3.1 h–3.2 h] | 108 |
| skilled | 2 min [1 min–3 min] | 4 min [3 min–5 min] | 19 min [18 min–20 min] | 21 min [19 min–22 min] | 3.3 h [3.3 h–3.4 h] | 125 |
| ordinary, restart after 1 | 1 min [0 min–1 min] | 5 min [4 min–5 min] | 23 min [22 min–24 min] | 25 min [24 min–26 min] | 4.0 h [4.0 h–4.1 h] | 746 |
| skilled, restart after 1 | 1 min [0 min–1 min] | 5 min [4 min–7 min] | 25 min [23 min–26 min] | 27 min [26 min–29 min] | 4.4 h [4.3 h–4.5 h] | 698 |





## Findings

| Spec question | Answer (bot model) | Human estimate (×2–3.3) | Target |
|---|---|---|---|
| Tokens per run | Novice 19.5, ordinary 68, skilled 63 | Same per run | — |
| Time to first purchase (120) | 1–2 min. The welcome grant plus the first awards (First Getaway 20, Double Shift 60) cover it. | 2–7 min | Within 15–30 min: **met** |
| 600-Token outfit | 4–5 min | 8–17 min | — |
| 1,800-Token outfit | 25–35 min | 50 min – 2 h | — |
| Coordinated set (600 outfit + bag + trail = 1,900) | 28–36 min | 1–2 h | — |
| Whole catalog (11,460) | Ordinary 4.6 h, skilled 4.5 h, novice 5.3 h | **About 9–18 h** | 15–30 h: **likely at or below the low end, unconfirmed** |
| Effect of one-time grants | 60 welcome + 800 awards = 860 = **7.5 %** of the catalog. Most of the first hour's spending money. | — | — |
| Restart farming | Quitting after the first escape pays **+53 % to +60 %** more Tokens per minute for ordinary and skilled bots (+24 % for novice) | — | **Fails**: farming beats playing on |
| Prestige | Novices seldom reach Master Curator or Crown Thief. Good bots often reach both within their first ~15 min. The Untouchable comes early for every bot, because bots rarely pay gates. | Unknown | "Skill rather than time": partly. **Needs human data.** |

**Why restarting pays:** F = ⌊4√B⌋ + 6E is concave in loot over the *whole run*. Every new run starts the square root fresh, and room 1 is the quickest room. Three escapes banking 15 each pay 26 + 18 = 44 in one run, but 3 × (15 + 6) = 63 as three separate runs.

## Correction (switched on 2026-12-29)

**Each escape pays ⌊2√(loot of that room)⌋ + 8 + min(room − 1, 4).**

- The square root applies per room, so restarting gains nothing from it. A small depth bonus (+1 per room, up to +4) makes continuing worth slightly more.
- Rooms are numbered from 1. Escaping room 1 pays ⌊2√b⌋ + 8; room 5 or later adds +4.
- It's still paid at each escape and saved immediately, with the same one-time guarantees.

| | Spec F | Proposal |
|---|---|---|
| Quit after 1 escape vs. continue (ordinary / skilled) | +60 % / +53 % | **−21 % / −24 %** |
| Quit after 3 escapes vs. continue (ordinary / skilled) | +37 % / +27 % | **−3 % / −10 %** |
| Novice Tokens per minute | 33.2 | **33.0** (unchanged) |
| Novice catalog | 5.3 h | 5.4 h |
| Ordinary / skilled catalog (bot time) | 4.6 h / 4.5 h | **3.2 h / 3.3 h** (faster) |

**How it was chosen:** a grid search over formulas of the form ⌊a√b⌋ + c + d·min(r−1, cap) (`EC_GRID=1`) kept only those where restarting never beats continuing and novices keep at least 95 % of their Tokens per minute. Among those, it picked the one closest to the spec formula's pace for regular players.

**The trade-off.** No candidate fixes farming without either cutting beginners' earnings or raising regular players' earnings by at least about **+46 %**. Removing the farming advantage means continuing has to pay at least what farming pays.

- If human data later shows the catalog finishing too quickly, scale the whole economy with one multiplier (on the formula or on prices) rather than changing the shape.
- It is set in [`src/cosmetics/economy.ts`](src/cosmetics/economy.ts) as `formula: 'perRoom'`; changing it back to `'spec'` restores the original formula. Tests cover both formulas.
- Example: escaping room 1 with 26 loot pays ⌊2√26⌋ + 8 = 18 Tokens (the spec formula paid 26). Escaping room 3 with 74 pays 17 + 8 + 2 = 27.
- Saves need no migration: Tokens already earned stay, and a run in progress continues under the new rule from its next escape.

## What's missing (real play data)

- **No human runs have been timed.** The bots' minutes are not people's minutes.
- To fill this in, Phase 6 added local-only measurements; nothing is sent anywhere:
  - **Awards screen:** total play time, runs and "Tokens per minute from runs" on this device.
  - **`?phonetest` log:** every run's length this session, frame timing, and lifetime pace.
- A few sessions of your own play give the real Tokens per minute. Then: catalog hours ≈ (11,460 − 860) ÷ (Tokens per minute × 60).
