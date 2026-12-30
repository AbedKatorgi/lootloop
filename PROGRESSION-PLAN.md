# LootLoop progression release: Phase 0 audit and implementation plan (2026-12-28)

Status of each phase is in §5. Phases 0–5 are done. Phases 6 and 7 are done except for phone and player testing, which need people and phones. The release candidate is 1.0.0-rc.1; see [`RELEASE.md`](RELEASE.md).

## 1. Baseline

- Before this work, the source, tests, docs and single-file build were copied to [`archive/baseline-lootloop-pre-progression/`](archive/baseline-lootloop-pre-progression/).
- Build: `npm run build` (tsc + Vite). `npm run share` produces the single-file `LootLoop.html`.
- Tests:

  | Command | What it runs |
  |---|---|
  | `npm test` | 202 tests: 188 before this round, plus 14 new outfit tests |
  | `npm run batch` | Map batch: 120 seeds × 3 room bands × 2 scenarios |
  | `SIM_RUNS=300 npm run sim` | Bot soak |

- Reproducible seeds: `?seed=N` replays a run. The map batch writes the seed, room, tick and action list for every finding to `reports/mapbatch-results.json`.

## 2. Gameplay numbers checked against the spec (§2)

All values are in [`src/config.ts`](src/config.ts).

| Rule | Spec | Code | Match |
|---|---|---|---|
| Dash | 2.5×, 0.2 s, 4 s cooldown, no invulnerability | `dashSpeedMultiplier` 2.5, `dashDuration` 0.2, `dashCooldown` 4.0. Collision is unchanged while dashing. | Yes |
| Gate payment time | 0.3 / 0.5 / 0.7 / 0.9 s for 1–3 / 4–7 / 8–14 / 15+ | `bribeTimeByCost` [[1,.3],[4,.5],[8,.7],[15,.9]] | Yes |
| Gate payment charging | Charged once, swiping away cancels, banked loot never spent | One `bribe` event, `bribeCancelled` on leaving. The charge comes from `carried` only. | Yes (automated tests) |
| Portal pickups needed | 3,3,4,4,5,5,6,6,7,7,7,8,8,8,9,9,9,10… | `skylightPickupsByRoom` | Yes |
| Portal cycle | Warning 2 s, open 6 s, closed 8 s | 2.0 / 6.0 / 8.0 | Yes |
| One guard | Yes | Yes | Yes |

No gameplay values change in this plan.

## 3. Save format today, and what migration needs

| Key | Contents | Notes |
|---|---|---|
| `greedlock.records.v1` | bestScore, highestRoom, bestEscape, mostStolen, mostLegendaries, runs | Bests only. There are **no lifetime totals**: no escape count, no lifetime banked loot, no themes escaped. |
| `greedlock.best` | Legacy best score | Read once and merged into the records. |
| `greedlock.settings.v1` | Controls, motion, audio, handedness, haptics, `ambienceChosen` | Has a migration (ambience). |
| `greedlock.hints` | First-run hints already shown | |

Problems found in the save code:

1. `browserKV.set` hides every write failure (quota, private mode). The game can't tell the player that progress wasn't saved. The spec requires a visible warning, so this is fixed in Phase 4.
2. Writes are not versioned or validated, and there is no last-known-good copy.
3. Two tabs overwrite each other's records without warning (the last write wins).

New data goes under one versioned key, `lootloop.progress.v1`: wallet, owned items, equipped items, achievements, the welcome grant, run accounting and lifetime stats. It is written with:

- a checksum;
- a backup slot, `lootloop.progress.v1.bak`, holding the last good copy;
- a revision counter, so a stale tab can't overwrite newer progress (§4, Phase 4).

**Backfill from existing records (trustworthy only):**

| Achievement | Backfilled? | Reason |
|---|---|---|
| First Getaway | Yes, if highestRoom ≥ 2 | Reaching room 2 needs an escape. |
| Double Shift | Yes, if highestRoom ≥ 3 | Two escapes in one run. |
| Master Curator (prestige) | Yes, if highestRoom ≥ 10 | |
| A Good Night | Yes, if bestScore ≥ 50 | Score is exactly the banked total: `finalScore = s.banked`. |
| Back for More, Repeat Offender, Career Thief, Museum Regular | No | No lifetime totals or themes were ever recorded. Progress starts at 0. |
| Open Sesame | No | Payments were never recorded. |
| Legendary Exit, Crown Thief | No | `mostLegendaries` counts **stolen** legendaries, not banked ones. |
| The Untouchable | No | No record. |

Backfilled Token rewards are paid once, along with the 60-Token welcome grant. The migration is marked done, so it never repeats.

## 4. Events the economy needs, and gaps

| Need | Source today | Gap and plan |
|---|---|---|
| Escape: loot, room, theme | `escape` event: loot, room, fromLayout | Add the theme to the event (Museum Regular). |
| Legendary banked | Only `pickup.legendary` | Count legendary pickups per room; credit them on `escape`, discard them on `caught`. Paying a gate doesn't erase them (spec §4). |
| Player gate payments | `bribe` event | Count per run. `guardBreak` and `failsafe` (a free automatic opening for a soft-lock) **don't** count as payments. |
| Banked total B and escapes E | `s.banked`, escape count | Run accounting is held in the app, not the simulation, so the rules stay pure. |

Award rule: on each escape, pay F(B,E) − alreadyAwarded, then save at once. Game over pays nothing more. (Phase 6 replaced F with the per-room formula; see ECONOMY.md.)

## 5. Known bugs and unverified behaviour carried in

- **Physical phones: never tested.** This covers swipes, audio, safe areas, performance and heat. It is a release blocker until done.
- **Phone audio:** fixes are in place but not confirmed on a device.
- **Map batch:** 6 recorded findings. Treasure relocation is re-checked only when a gate changes or something is picked up, so a treasure can briefly sit in a pocket. This is minor, documented and not fixed (see [`TESTING-REPORT.md`](TESTING-REPORT.md)).
- **Netlify Drop link:** temporary and unclaimed. The Claude artifact link is the permanent one.

## 6. Phase plan and status

| Phase | Scope | Status |
|---|---|---|
| 0 Audit and baseline | This document; the archive | **Done** |
| 1 Controls and reliability | Restart fix, swipe, dash, payments, interruptions (done in the stabilization pass) | **Done earlier.** Re-run now: 188 earlier tests pass, nothing changed. Phone testing is still open. |
| 2 Art direction and samples | [`ART-DIRECTION.md`](ART-DIRECTION.md); one outfit per collection at gameplay and Wardrobe scale; review page | **Done (approved 2026-12-28)** |
| 3 Equipment and Wardrobe | Three slots, the full catalog, preview / confirm / buy / equip; dev balance only behind `?dev` | **Done.** Details in §7. Tokens are earned from Phase 4 on. |
| 4 Tokens, achievements, saves | Accounting, grants, migration, backup, tab safety, export/import, visible save failure | **Done.** Details in §8 and [`SAVES.md`](SAVES.md). |
| 5 First heist and results | Playable intro, results order, unlock presentation | **Done.** Details in §9. |
| 6 Economy and phone tests | Model, pacing comparison, farming check, phone tests | **In progress.** The model is done ([`ECONOMY.md`](ECONOMY.md)). The per-room formula is switched on. Phone tests are not done ([`PHONE-TEST.md`](PHONE-TEST.md)). |
| 7 Release candidate | Remove dev shortcuts, acceptance checklist, final build and report | **Done as a release candidate.** Wider release is blocked on phone and player tests ([`RELEASE.md`](RELEASE.md)). |

## 7. Phase 3 result

**Files**

| File | Contents |
|---|---|
| [`src/cosmetics/catalog.ts`](src/cosmetics/catalog.ts) | 21 items: ids, slots, collections, names, descriptions, prices, prestige conditions |
| [`src/rendering/outfits.ts`](src/rendering/outfits.ts) | Drawing data for 13 outfits, 4 bags and 4 trails |
| [`src/cosmetics/progress.ts`](src/cosmetics/progress.ts) | Wallet, ownership and equipment: pure `buy`, `equip` and `grant` functions plus `ProgressStore` |
| [`src/ui/wardrobe.ts`](src/ui/wardrobe.ts) | The Wardrobe screen |

**Save** (`lootloop.progress.v1`)

- Fields: `{ v, rev, wallet, owned[], equipped{outfit,bag,trail} }`.
- Validated on load: unknown ids are dropped, starter items are always owned, the wallet is a non-negative whole number, and an item equipped but not owned (or in the wrong slot) falls back to the starter.
- Every change **re-reads storage, applies the change, writes it as one value and reads it back**. So:
  - a purchase can never take Tokens without granting the item;
  - a failed write tells the player that nothing was bought;
  - a second tab can't overwrite a purchase from stale memory;
  - other open tabs update through the browser's `storage` event.
- Phase 4 adds the backup copy, achievements, run accounting and export/import.

**Development mode** (`?dev`)

- Uses a **separate save**, `lootloop.progress.dev.v1`, so test Tokens never touch real progress.
- Shows a striped "Development mode" banner, plus "DEV +1,000" and "DEV prestige" buttons.
- None of these exist without `?dev` (checked in the browser).

**Wardrobe**

- Opened from the title screen; the title shows the Token balance. It's never shown during play.
- Preview:
  - a large preview of the character, with the selection combined with the other equipped slots;
  - an actual-size view (41 px tile, a 390 px-wide phone) next to the guard, dashing every 2.4 s;
  - the museum floor can be changed, cycling through all five.
- Tabs for Outfits, Loot bags and Dash trails, with items grouped by collection.
- Each card shows Equipped, Owned, a price, or ★ Prestige.
- **Selecting only previews.**
- Buying:
  - The buy button is separate and labelled with the price. It leads to a confirm dialog that names the item and says how many Tokens will be left; Cancel has the focus.
  - Repeated taps are ignored while a purchase is handled and for 0.4 s after.
  - The store refuses a second purchase of an owned item.
  - With too few Tokens, the screen shows the price and your balance, without any upselling.
- Prestige items can be previewed and show their unlock condition.
- Escape closes the dialog, then the Wardrobe.
- Reduced motion shows a still preview.

**Checks**

| Check | Type | Result |
|---|---|---|
| Catalog: 15 purchasable items = 11,460 Tokens, 3 prestige, spec prices, one drawing per item | A | Pass |
| Purchase charges the exact price once; owned → no charge; exact balance is enough; insufficient → no change; prestige can't be bought | A | Pass |
| A failed write keeps nothing; corrupt or invalid saves fall back safely; a two-tab purchase race keeps both purchases | A | Pass |
| Every outfit: tail ≥ 4.5:1 and rim ≥ 3:1 on all floors; no closer to the guard's navy than Classic; tail ≥ 50 from gold, gate reds and the torch | A | Pass (two colours fixed) |
| Simulation never imports cosmetics; identical runs for identical inputs | A | Pass |
| Triple-click on Buy charges 600 once; the real save is untouched in dev mode | B | Pass |
| Equipped outfit and bag show in a real game room | B | Pass |
| No development controls without `?dev`; Escape doesn't start a run | B | Pass |
| Wardrobe fits a 375×667 viewport | B | Pass (desktop browser, not a phone) |
| Wardrobe on real phones; legibility on real screens | P | **Not tested** |

## 8. Phase 4 result

**Files**

| File | Contents |
|---|---|
| [`src/cosmetics/economy.ts`](src/cosmetics/economy.ts) | All economy numbers in one place: the F(B,E) coefficients, the welcome grant, and 12 awards with their rules and rewards |
| [`src/cosmetics/progress.ts`](src/cosmetics/progress.ts) | Save v2 and pure reward steps (`migrate`, `startRun`, `onPayment`, `onEscape`, `endRun`); the store adds a checksum, a backup copy, read-back checks and export/import |
| `src/main.ts` | Feeds game events into those steps |

**How game events are fed in**

- Run start opens a run with an id (seed + time).
- A completed `bribe` counts as a payment.
- On `escape`, the app reports the loot, the theme and the legendary pickups in that room, then credits the increase in F and saves at once.
- On `caught`, the run closes with no payout, and that room's legendaries are discarded.
- Guard-broken gates and automatic soft-lock unlocks never count as payments.
- Two small engine changes: the `escape` event now carries the room's `theme`, and nothing in gameplay changed.

**Screens**

| Screen | What it shows |
|---|---|
| Title | Wallet under Wardrobe; an Awards button; a one-time line for the welcome gift, awards proven by past records, a restored backup, or blocked storage |
| Results | **Tokens this run** (already credited at escapes), **Awards** (one-time Tokens, shown only if any), **Wallet**; the names of new awards; "Escape with loot to earn Tokens" when nothing was earned; a save warning if a write failed; "See new item in the Wardrobe" after a prestige unlock |
| Awards | All 12 awards with rewards, lifetime progress bars and lifetime totals |
| Settings → Save data | Explains that progress is browser-only; export code, copy, import with a confirmation showing both saves |
| Wardrobe | NEW badges on unlocked items; opens on the newest one |

Phase 5 reordered the results screen (§9).

**Checks**

| Check | Type | Result |
|---|---|---|
| Formula examples (0, 18, 26, 58); incremental payouts sum to F; no extra pay at game over; duplicate, skipped or stale escape ignored | A | Pass |
| Welcome 60 once; backfill only proven awards, once; no invented lifetime stats; Phase 3 save kept | A | Pass |
| Each award's exact rule and boundaries (5/25 escapes, 49 vs 50, 4 vs 5 museums, 999 vs 1,000, three escapes without payment, Room 10, five banked legendaries, caught room's legendary ignored); 800 Tokens total; each once | A | Pass |
| Reload after a reward or purchase; corrupt save restored from backup; edited save fails the checksum; failed write credits nothing; two tabs keep both rewards | A | Pass |
| Export/import round trip; garbage and edited codes rejected | A | Pass |
| Real flow in the browser: old records gave welcome + 3 backfilled awards (220); an escape with 26 paid +26; capture paid nothing more; results showed +26 and the wallet 246; reload kept 246 and didn't repeat the welcome | B | Pass |
| Import: a damaged code is refused; a valid code asks first and then replaces | B | Pass |
| On real phones | P | **Not tested** |

**Not done in Phase 4**

- The economy model and pacing check (Phase 6).
- Restart-farming analysis (Phase 6).

## 9. Phase 5 result

### First heist (playable introduction)

**Where it lives**

- The room and its lessons: [`src/tutorial/intro.ts`](src/tutorial/intro.ts).
- The hook into the simulation: one optional field, `RunOptions.tutorial` / `GameState.script`. It holds the scripted treasure tiles and allows one treasure on the floor at a time.
- `script` is `null` in every normal run. A test replays a normal run twice to check it is untouched (three treasures, identical trace), and the existing determinism tests still pass.

**How the room teaches by playing**

1. **Swipe to move** (drag wording for the joystick scheme). Done once the thief moves.
2. **Treasure creates a gate.** The first treasure sits in the only corridor out of the start area. Its gate seals the way back.
3. **Gates block the guard.** A short line (3.5 s) while the guard sleeps, with "zz" drawn above him.
4. **Pay through a gate.** The second treasure is placed *behind* that gate and isn't moved away, so the only way to it is to push into the gate. If a push is abandoned, the prompt changes to "Keep pushing…".
5. **Dash.** Suggested only when the awake guard is within 4 steps and dash is ready. It disappears once used.
6. **Escape banks loot.** The skylight opens after the third treasure (normal rule). Escaping ends the intro.

**Guard behaviour**

- The guard sleeps until the thief has the second treasure *and* is back in the open gallery.
- An earlier version woke him at the payment. In the browser test that trapped the thief in the dead-end start area, so it was changed.
- After waking, normal speed and rules apply. Being caught restarts the room with a one-line explanation.

**Rules**

- Prompts appear one at a time, at the top or bottom, whichever covers neither the thief nor an awake guard.
- No records, no Tokens and no awards come from the intro, so there's nothing to farm.
- Shown once, to new players only: no records, and no earlier first-run hints.
- **Skip intro** is in the HUD. **Settings → First heist → Replay** appears only from the title screen, so it never abandons a run.
- Finishing marks the intro's lessons as seen, so the first real run doesn't repeat them.

**Finish screen**

- "Clean getaway!" with the amount banked.
- Three short lines: rooms get tougher; banked vs carried; Tokens buy outfits. This is the first mention of the Wardrobe, after the player has escaped once.
- Buttons: **Start your first run** or **Menu**.

### Results (spec §9 order)

1. **Score** (banked).
2. **Loot lost** (grey when 0).
3. **Personal best:**
   - New best: highlighted, with the previous best.
   - Otherwise: "Best N · M more to beat it", or "Matched your best".
   - Other new records are added on the same line, except on a first run, where everything is a record.
4. One muted detail line (stolen / escapes / legendary / best escape) replaces the old four-number panel.
5. **Tokens box:** this run / awards / wallet (unchanged from Phase 4).
6. **Awards:**
   - New awards as a list.
   - An unlocked outfit is drawn right on the results screen, so there's no shop visit to see it, plus "Try it on in the Wardrobe".
   - With no new award: "Next award: … 3 / 5" (the closest lifetime goal).
7. **Try again.** The accidental-restart protection is unchanged.

**Audio:**

- One award chime when anything unlocks, played once however many there are; the new-best fanfare is unchanged.
- **Not checked by ear.**

### Checks

| Check | Type | Result |
|---|---|---|
| Intro room passes layout validation; one scripted treasure at a time, never legendary | A | Pass |
| Simulated play: first gate seals the start area; treasure 2 stays unreachable until a payment; pushing pays; guard sleeps in the dead end and wakes in the gallery | A | Pass |
| Lesson order and prompt text (both control schemes), dash prompt shows and hides, escape completes | A | Pass |
| Normal runs unaffected (no script, three treasures, identical replay) | A | Pass |
| New-player flow in the browser: Tap to play opens the intro; prompts follow move → grab → gate → guard → pay → collect → back → chase; payment by key push; prompt moves off the thief and guard | B | Pass (arrow keys) |
| Caught in the intro restarts the room (it happened for real, twice) | B | Pass |
| Ending (last treasure and portal reached by script): finish screen, no records, wallet unchanged (60), hints marked | B | Pass (partly scripted) |
| Start your first run opens a normal room with no intro prompts; Skip and Replay work; prompt hidden while paused | B | Pass |
| Results order, personal-best line, outfit unlock preview at 375×667 | B | Pass (escape and capture forced via debug) |
| Swipe gestures on a real phone, the intro played by a new player without help, audio by ear | P | **Not tested** |

**Still open**

- The spec's acceptance item "the first-heist introduction works without coaching" needs a real new player. It can't be shown with scripted input.

## 10. Phase 6 status (in progress)

| Item | State |
|---|---|
| Reproducible economy model (`npm run economy`) | **Done.** Real simulation and real reward code; bots of three skill levels; seeded |
| Novice / regular / skilled pacing compared | **Done** in bot time; human time is estimated with a stated factor |
| Restart-farming check | **Done.** The spec formula pays +53–60 % more per minute for quitting after the first escape |
| Correction | **Switched on** (owner's decision, 2026-12-29): `ECONOMY.formula: 'perRoom'`, tested; the spec formula stays selectable |
| Real play data | **Collection added** (local only): play time, runs and Tokens per minute in Awards and the `?phonetest` log. No human data collected yet |
| Prices changed | **No.** Only the run formula changed, on the owner's decision; total pace is to be checked against human data |
| Real-phone controls and performance | **Not tested** (no phone available to me). Checklist and LAN address in [`PHONE-TEST.md`](PHONE-TEST.md) |

Bot code moved to `scripts/bot.ts`, shared by `playtest` and `economy`; the playtest output is unchanged.
