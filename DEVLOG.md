# LootLoop dev log (formerly Greedlock)

Three running lists: **changes**, **decisions** (with reasons), and **known issues**. Newest phase first.

---

## Home button (2026-12-29)

- Pause menu and results screen gain **Home**, which returns to the title screen (Wardrobe, Awards, Settings).
- From Pause it abandons the run exactly like "Restart run": Tokens credited at escapes stay, the run's account is closed and counted once in the play stats, and no record is written. On the results screen it is behind the same accidental-tap guard as "Try again".
- Checked in the browser (B, desktop portrait viewport, not a phone): Pause → Home and Results → Home both land on the title, the run is closed, play stats count each run once, and the tap does not start a new run.

## Progression release: Phase 7 release candidate 1.0.0-rc.1 (2026-12-29)

- **Dev shortcuts:** `?dev` (test Tokens) and `?debug` (console hook) now exist only on the dev server. Production builds compile them out and strip the dev buttons; `LootLoop.html` is built from the stripped page.
- **Regression:**
  - 286 tests pass.
  - Map batch (120 seeds, 720 scenarios) matches the earlier report exactly: 6 known minor cases, no soft-locks.
  - Playtest runs.
- **New docs:**
  - `CATALOG.md`, generated from code (`npm run catalog`).
  - `RELEASE.md`: acceptance checklist, test matrix, known issues, recommendation.
- **Recommendation:** release candidate for owner testing. Wider release is blocked on physical-phone tests, uncoached-player tests and real pacing data.

## Progression release: Phase 6 economy model (2026-12-29, in progress)

- **`npm run economy`:** bots play seeded runs through the real simulation; careers are fed through the real reward code. See [`ECONOMY.md`](ECONOMY.md).
- **Findings:**
  - First purchase within minutes.
  - Catalog about 4.5 h in bot time, estimated 9–18 h for humans (target 15–30 h, unconfirmed).
  - Grants and awards are 7.5 % of the catalog.
  - **Restart farming pays +53–60 % per minute** with the spec formula.
- **Per-room formula switched on** (owner's decision): ⌊2√b⌋ + 8 + min(room−1, 4).
  - Farming becomes 21–24 % worse than continuing; beginners are unchanged; regular players earn about 1.46× as much.
  - Switched with `ECONOMY.formula`; `'spec'` restores the original formula.
  - Browser check: room 1 with 26 loot paid 18.
- **Local pacing data:** play time and runs are saved (Awards line, export). The `?phonetest` log adds run lengths and frame timing.
- **Phone tests:** not done. [`PHONE-TEST.md`](PHONE-TEST.md) has the checklist.
- **Tests:** 286 pass.

## Progression release: Phase 5 first heist and results (2026-12-28)

- **First heist:** a playable practice room that teaches move, gate, guard, pay, dash and escape by layout (scripted treasure spots), with one prompt at a time.
  - No rewards. Shown once to new players; skippable; replayable from Settings.
  - The only simulation change is an optional `script` field, `null` in normal runs.
- **Browser fix:** waking the guard at the payment trapped new players in the dead-end start area. He now wakes once the thief is back in the gallery.
- **Results:** reordered to score → loot lost → personal best → Tokens → awards → Try again.
  - A clearer personal-best line; a compact detail line.
  - Unlocked outfits shown on the results screen; "Next award" progress.
  - One award chime.
- **Tests:** 281 pass.

## Progression release: Phase 4 Tokens, awards and save safety (2026-12-28)

- **Tokens:**
  - F(B,E) = floor(4√B) + 6E, paid as the increase at each escape and saved at once. Game over pays nothing.
  - 60-Token welcome grant, once.
  - All values are in `src/cosmetics/economy.ts`.
- **Awards:** 9 Token awards (800 total) and 3 prestige outfits, unlocked automatically from events. Backfill comes only from records that prove it.
- **Save v2:**
  - checksum, a `.bak` copy and a `.corrupt` copy kept aside;
  - every write is read back;
  - every change re-reads storage first (tab safety);
  - export/import with a confirmation.
  - See [`SAVES.md`](SAVES.md).
- **Screens:** an Awards screen; a Tokens box on results (this run / awards / wallet); NEW badges in the Wardrobe; a title notice for one-time events.
- **Engine:** the `escape` event now includes `theme`; there's no gameplay change.
- **Tests:** 275 pass.

## Progression release: Phase 3 full catalog and Wardrobe (2026-12-28)

- **Catalog:** the full catalog is drawn: 13 outfits, 4 bags and 4 trails. The three slots mix freely. Grand Finale became a magician's tailcoat so the Midnight collection isn't three capes, and Crown Thief got a plum cape.
- **Saves:** the versioned save `lootloop.progress.v1` is in place. Changes are atomic and re-read storage first, and a failed write is reported.
- **Wardrobe:** preview, confirm-then-buy, equip, an actual-size preview, prestige previews.
- **Development mode:** `?dev` has its own save. The `?outfit=` review parameter is removed.
- **Fix:** the global `canvas {}` CSS rule is scoped to `#game`.
- **Tests:** 248 pass.
- **Not yet:** earning Tokens and achievements (Phase 4).

## Progression release: Phase 0 audit and Phase 2 outfit samples (2026-12-28)

- **Phase 0:** see [`PROGRESSION-PLAN.md`](PROGRESSION-PLAN.md).
  - The baseline is copied to `archive/baseline-lootloop-pre-progression/`.
  - Every gameplay number in the spec matches `config.ts`.
  - The audit covers the save format, the gaps, the backfill rules and the event gaps.
- **Phase 1:** already done in the stabilization pass. All earlier tests still pass. Phone testing is still open.
- **Phase 2:**
  - [`ART-DIRECTION.md`](ART-DIRECTION.md) sets the palette, the silhouette rules and the reserved colours.
  - `drawThief` now paints from `ThiefLook` data ([`src/rendering/outfits.ts`](src/rendering/outfits.ts)). Classic is unchanged.
  - Three samples: Velvet Getaway, Restoration Crew and Silver Lining.
  - The review page is `/artreview.html`, on the dev server only. `?outfit=<id>` plays in a sample outfit; it's dev-only and goes before release.
  - `tests/outfits.test.ts` checks:
    - contrast on all ten floors;
    - distance from the guard's navy;
    - no clash with gold, gate red or the torch;
    - no rule or input module imports outfits.
  - Tests: 202 pass.
- **Waiting for visual approval** before the full catalog (Phase 3).

## Stabilization for phone playtesting (2026-12-28)
Full results, labels and checklists: [TESTING-REPORT.md](TESTING-REPORT.md). Baseline kept in `archive/baseline-lootloop-pre-stabilize/`.
- **Restarts:** only the Try again button restarts, and only with a gesture that began after the results appeared (`src/retry.ts`). Gameplay taps, swipes and keys never restart. The old 0.35 s `restartLockout` is removed. Capture clears heading, queued turn, payment, tap and dash state.
- **Queued turn:** a solid, outlined arrow instead of the faint chevron. Turn timing unchanged (measured window: 1.8 tiles early, 0.34 tile late).
- **Ambience:** removed the white-noise "room air" layer (the "shushing"). Ambience is off by default and plays only during active play. Old untouched saves (0.5) follow the new default; chosen values are kept (`ambienceChosen`).
- **Tests:** 162 → 188, including a capture-during-swipe/double-tap regression, timing-window sweeps and ambience migration. New `npm run batch`: 720 dynamic scenarios, 0 soft-locks; 6 recorded treasure-placement cases in tiny self-sealed pockets (minor, documented, not changed).

## Phone sound, round 2 (2026-12-28)
- Still no sound reported on the phone after the first fix (device, browser and link not yet known).
- **Settings → Sound check**: a Test button plays a chime from inside the tap (even when muted) and reports what the browser says: working, muted in settings, volume 0, blocked by the browser (with its state), paused by the phone, or no Web Audio.
- **iPhone silent switch**: on iOS 17+ the game now asks for media playback (`navigator.audioSession.type = 'playback'`), so the ring/silent switch no longer mutes it (like a video). Older iOS still follows the switch.
- Checked in the desktop browser pane: Test → "Working", state running. Not checked on a phone.

## Phone sound fix (2026-12-28)
- **Cause (confirmed in code):** audio was only unlocked on `touchstart` / `pointerdown`. Android Chrome and iOS Safari only allow audio to start on the *end* of a touch (`touchend` / `pointerup` / `click`), so on phones the AudioContext stayed suspended for good. Desktop worked because a mouse press does count.
- **Fix:** unlock also on `touchend`, `pointerup` and `click`; play a one-sample silent buffer inside the first gesture (iOS needs it); resume from iOS's `interrupted` state (calls, Siri, app switching), not only `suspended`.
- **Checked:** in the browser pane with phone emulation, a real tap on "Tap to play" left the audio running. That emulation may deliver the tap as a mouse event, so **this is not proof on a phone**. Please confirm on the device.
- Still true on iPhone: the ring/silent switch mutes web-page sound.

## Swipe polish (2026-12-28)
- **No swipe drawing**: nothing is drawn under the finger in swipe mode (the joystick option keeps its ring). The small chevron on the thief for a turn that's waiting for an opening is still shown.
- **Faster recognition**: a swipe now registers after 16 px of travel (was 22) while the finger is still moving, and a quick flick of 10 px or more at ≥ 450 px/s registers even if it lifts early. Slow wobble still never turns. Near-diagonal swipes (axes within 1.3×) wait for up to 32 px of travel before choosing, instead of guessing from the first pixels.
- **Smooth corners**: an early or late turn finishes the short distance to the junction centre and turns in the same frame at constant running speed: no sideways slide at 7 tiles/s, no speed burst, and no re-acceleration after the corner (momentum kept). Tested: path speed stays at 4.2 tiles/s through a corner.
- **Snappier reversal**: full speed the other way on the next frame (was a 0.12 s brake-and-accelerate).
- Tests 157 → 162; soak clean. Browser check (390×844, scripted touch): a 12 px / 25 ms flick turned the thief; no trail drawn while a finger was held. Not tested on a physical phone.

## Controls update: swipe, double-tap, automatic payment, slimmer HUD (2026-12-28)

**How this was tested.** Automated tests, headless bots, and the app's built-in Chromium pane emulating 390×844 (plus 320×568 for settings) with scripted touch events, keyboard and mouse. **No physical phone.** The `?phonetest` log was added so on-device sessions produce numbers.

### Changes
1. **Swipe steering (new default).** One swipe sets the direction; the thief keeps running after the finger lifts until a wall or gate stops them or a new swipe arrives. Four directions, dominant axis wins. Keeping the finger down and swiping again turns again. Turns are decided in the simulation (`src/core/game.ts` → `queueTurn`, `updateSteer`, `turnLane`):
   - reversal is immediate;
   - a turn with no opening yet is buffered for `turnBufferTime` (0.35 s) while the thief keeps going, then dropped (an old swipe can't fire later);
   - **forgiving corners**: a turn is accepted up to `cornerTolerance` (0.34 tile) before *or after* the opening's centre, then the thief finishes the distance to the junction centre and turns, at constant running speed. This targets your "small extra downward adjustment before turning" observation;
   - a buffered turn never steers into a gate (only a fresh swipe at a gate does), so an early swipe can't start a payment you didn't mean.
2. **Double-tap dash.** Two short, still taps (≤ 0.25 s, ≤ 14 px) within 0.3 s and 70 px. Fires when the second tap lifts, so a tap followed by a quick swipe never dashes; a touch that swiped is never a tap. Three taps = one dash. Dash goes the running direction; with none it's ignored and no cooldown is spent. 2.5× / 0.2 s / 4 s unchanged.
3. **Joystick kept** as Settings → Controls → Joystick (the previous floating stick, lift-and-re-tap dash, hold-to-move keyboard).
4. **Automatic gate payment.** Running square-on into a gate and staying there pays it after 0.3 / 0.5 / 0.7 / 0.9 s for costs 1–3 / 4–7 / 8–14 / 15+ (`bribeTimeByCost`). Deducted once, from carried loot only, on completion; the thief carries on. Any other swipe cancels at once (even toward a wall: the thief lets go of the gate). Leaving resets progress. Contact must be within `bribeAlignTolerance` (0.2 tile) of square-on, so brushing past a gate or a gate beside the lane never starts one. A dash cancels progress and never pays on the way through. A guard break cancels with no charge. Can't afford: one "need N" notice per contact. The cost is shown large over the gate with a filling ring.
5. **HUD**: Banked, Carrying, Next, Pause and a DASH chip (fill bar, "DASH ✓" when ready). Museum name, room number, pickup counter and skylight countdowns removed. Room + museum shown on room entry (also run start), in Pause and on the results screen.
6. **Portal cues (no numbers):** warning = dashed blinking outline while the glass gathers light, plus a brief "Portal opening" notice (the first time a fuller hint instead); open = bright tile, rope, draining ring; last `skylightClosingCue` (2 s) = shutters slide in from both sides, ring turns amber and blinks slowly (steady in reduced motion), the direction arrow turns amber. Existing countdown ticks remain; optional vibration on warning and opening. The counter is still enforced internally (thresholds unchanged).
7. **Banking text fixed:** "+N banked" shows the final amount at once and stays put for the whole flip; the room and museum join it halfway, then the room card. (Before, it counted up and could vanish mid-count.)
8. **Fresh input everywhere:** room entry, pause, focus loss and settings changes clear heading, buffered turn, tap history, queued dash and payment progress. The new room waits for the first swipe and the guard's grace (`guardStartDelay`) only starts counting once the thief moves.
9. **`?phonetest` log** on the results screen with a Copy button (see README).
10. Vibration is skipped until the browser reports a real user gesture (removes console errors seen with scripted input).
11. User-facing text says "Portal"; code and config keep the `skylight` names.

### Measurements (bots, not people; 300 runs per skill, generated rooms)
| Bot | Joystick-like (vector) median run · room-1 deaths · median score | Swipe |
|---|---|---|
| Novice | 34 s · 22% · 26 | **23 s · 35% · 10** |
| Ordinary | 67 s · 15% · 81 | 73 s · 12% · 97 |
| Skilled | 53 s · 23% · 52 | 56 s · 19% · 69 |

Swipe, ordinary bot, per run: ~125 swipes, 10 turns taken from the buffer, 0.2 expired; 4.1 gate payments, **42% of them by momentum** (the last swipe wasn't aimed at that gate from close by), 2.9 cancelled. The novice drop is the clearest risk: a slow, imprecise player can't simply let go to stop. This is a hypothesis to check on phones, not a tuning decision. **No difficulty values were changed** (as instructed).

Soak (500 runs): 0 ticks inside walls/gates, 0 guard stalls. Tests: 157 (40 new in `tests/controls.test.ts`: recogniser sequences, steering and corners, every payment bracket ±1 tick, cancel, re-contact, glancing, neighbouring gate, dash into gate, guard break, pause, fresh room start).

### Browser checks (390×844 emulation, scripted touch)
- Swipe left from the start → thief ran 1.75 tiles in 0.4 s after the finger lifted; guard grace began only then.
- Double-tap → dash left (running direction). An earlier double-tap with no heading did nothing.
- Cost-9 gate: ring and "−9" shown; carried 20 → 11 once.
- Portal at 0.9 s left: shutters, amber ring, amber arrow visible.
- Escape with 10: toast sequence "+10 banked" → "+10 banked | Room 2 · Natural History" → room card; banked +10 once; thief standing, no heading.
- Pause: "Room 2 · Natural History", run seed. Results: "Room 2 · Natural History", caught carrying 4, score 10.

### Known issues / open questions
- Not tested on a physical phone, iOS Safari, or with real touch, audio or vibration.
- Momentum payments (bots ~40%) may feel like "the controls spent my loot". Watch the phone log's *by momentum* and *cancelled after half-way* counts.
- Starting tile exits: a first swipe toward a wall is buffered and expires; fine, but it may feel unresponsive at the start.
- 8 vs 10 pickup cap still to be compared on phones; default unchanged (10).

### Phone checklist (swipe)
1. Swipe at junctions early, on time and late; count misses. Rapid reversals in a corridor.
2. Diagonal swipes and tiny finger wobbles: any wrong turns?
3. Double-tap right after a swipe, near a turn, and repeatedly during cooldown.
4. Notification / app switch / pull-down mid-swipe; resume: nothing moves or dashes until you swipe.
5. Gates: one of each cost bracket; cancel just before the ring completes; a gate beside a corridor; dash into a gate; a gate you can't afford.
6. Portal: did you notice the warning? Could you tell how long it had left and when it was closing — without numbers?
7. After each loss, note: "risky route" or "the controls / unclear portal"?
8. Same session with Settings → Controls → Joystick for comparison.
9. Toolbar show/hide, notch/safe areas, no page scrolling, zooming or text selection.
10. Copy the `?phonetest` log after each session.

---

## LootLoop update (2026-12-28)

Baseline kept in `archive/baseline-greedlock-phase5/` (source, tests, scripts, docs and the old single-file `Greedlock.html`).

**Honesty note on testing.** Everything below was verified with automated tests, headless bot simulations, and a desktop browser (the app's built-in Chromium pane) emulating phone viewports with mouse/keyboard and scripted input. **No physical phone was used.** Touch handling was tested with realistic synthetic touch sequences in unit tests, not with real fingers. Audio and vibration were not checked by ear or hand.

### Changes
1. **Rename to LootLoop**: title screen (new loop-and-gem logo), browser title, meta description, canvas and logo labels, rotate notice, single-file build (`LootLoop.html`), package name, README, this log. Storage keys are unchanged (`greedlock.records.v1`, `greedlock.settings.v1`, `greedlock.hints`) so existing records and settings survive; verified in the browser (existing "Best 83 · Highest room 3" still shown after the rename) and by a test.
2. **Whole-room flip** (replaces the gate-by-gate shatter): bank once → freeze → "+N banked" → the whole board turns over as one panel (`escapeFlipTime` 0.8 s, configurable; old room on the front, new room on the back, slight lift, shading and gold edge) → room toast "Room N · Theme" → orientation grace (`guardStartDelay`, 1.0 s) before the guard moves. Input is released and disabled during the transition; a held key, mouse button or finger must be lifted and pressed again. Reduced motion uses a calm 0.35 s cross-fade instead. New `roomFlip` sound (whoosh, then a low settle).
3. **Skylight pickup thresholds** by room (`skylightPickupsByRoom`): 3 (rooms 1–2), 4, 5, 6, 7 (9–11), 8 (12–14), 9 (15–17), 10 (18+), capped by `skylightPickupCap` (10). Counts pickups, not value; a legendary counts as one; bribes and breaks don't reduce it; resets each room; once reached, the skylight keeps cycling. Timings unchanged (2 / 6 / 8 s). HUD: `Skylight: 4/6 treasures` (`Skylight 4/6` on screens under 380 px wide).
4. **Seeded procedural museums** (`src/layouts/generator.ts`, `src/core/rooms.ts`). Rooms are built on the existing 9×15 grid from designed pieces on a pillar lattice: display cases, runs, spines, corners, tees, stubs and open halls, with theme flavours (Royal: symmetric halls; Natural History: winding corners; Vault: stubs and strict symmetry). A union-find check stops walls from ever enclosing floor, and each piece is rolled back if it pushes dead ends or chokepoints past the room's budget. Every candidate must pass, before play:
   - connected floor; wall count within the room's profile; enough loops; dead ends and chokepoints within budget;
   - guard start ≥ 16 steps from the thief; ≥ 16 edge floor tiles and ≥ 6 on the top edge (skylight spots); ≥ 2 ways out of the start;
   - differs from the previous room by ≥ 14 tiles;
   - a **stress run**: with the guard parked, a scripted thief collects 12 treasures in a row with real gate slams and relocation; it may need at most 1 forced bribe.
   At most 40 candidates / 6 stress runs; otherwise the theme's hand-made room is used. Themes come from a seeded shuffle bag (all five per cycle, never twice in a row). Everything depends only on the run seed and room number.
   - **Difficulty profile**: rooms 1–2 are open (no dead ends, no chokepoints, ~40 walls, many loops), ramping to room 12 (~46 walls, ≤ 4 dead ends, ≤ 6 chokepoints). After that, rooms vary by theme and layout rather than getting denser. The guard's per-room bonus also uses the room's measured openness (as the hand-made rooms' `guardBonus` did).
   - **Reproducibility**: the pause screen shows `Run seed N · room R`; `?seed=N` replays that run's rooms.
5. **Treasure clustering fix** (`treasurePreferredDistance` 4, `treasureSmallPocket` 16 / `treasureSmallPocketMax` 1): new treasure prefers spots ≥ 4 steps from the thief (relaxed to the old 2-step minimum if none); if the thief has sealed themselves into a pocket of fewer than 16 tiles that already holds a treasure, further treasure is placed outside instead of relocated in.
6. **Room speed plateau** (`guardRoomBonusMax` 0.15, reached at room 13): the guard's room-based speed no longer creeps upward forever (previously it kept rising until about room 37). Carried-loot pressure and the 95% cap are unchanged.
7. **Mobile UI**: settings panel height now follows the real viewport (`100dvh` minus safe areas), with a fading bottom edge, gold scrollbar and "▾ Scroll for more" cue while there are rows below; overscroll is contained. Verified at 390×844 (all rows fit, no cue) and 320×568 (cue shown; last row "Vibration · On supported phones" fully visible when scrolled; Done button on screen).
8. **Tests**: 108 → 133. New `tests/lootloop.test.ts`: storage keys, threshold table and cap, legendary counts once, bribes don't reduce progress, per-room reset, timings, escape banks once; procedural determinism, theme bag, 6 000 generated rooms all pass validation, fallback path, generation time bound, gentle first rooms, stress test; touch sequences (re-tap dash, slow reposition, re-tap far away, taps/flicks can't arm a dash, dead-zone wobble, touchcancel, second-finger mode incl. lifting the steering thumb first, double-tap mode ignores a second finger); speed plateau; clustering rules.
9. **Dev tools**: `scripts/rooms.sim.ts` (generator report); `PT_START_ROOM` and skylight-activation metrics in the playtest harness.

### Measurements (bots, headless; not human data)
**Procedural rooms** (400 runs × rooms 2–25 = 9 600 rooms, this Mac under Node):
| | |
|---|---|
| Generated / fallback | 9 572 / 28 (0.29%; fallbacks only seen in rooms 15–21) |
| Candidates tried per room | 1.7 average |
| Generation time | median 1.5 ms, p95 5.2 ms, p99 8.0 ms, max 13.8 ms (happens during the 0.3 s bank hold, so not visible). A mid-range phone may be 3–5× slower; still well inside the hold. |

| Room | Walls | Loops | Dead ends | Chokepoints |
|---|---|---|---|---|
| 2 | 39.6 | 24.4 | 0.00 | 0.00 |
| 5 | 42.1 | 17.5 | 0.79 | 1.58 |
| 8 | 43.7 | 15.9 | 1.66 | 3.62 |
| 12 | 46.3 | 12.7 | 2.43 | 5.47 |
| 18–25 | 45.9 | ~13.3 | ~2.4 | ~5.5 |

Soak (`SIM_RUNS=500 npm run sim`, generated rooms): 0 ticks inside a wall or gate, 0 guard stalls over 2 s. Playtest bots: 0 failsafe triggers, ~1% of pickups unreachable without a bribe before the clustering change.

**Treasure clustering** (500 runs per skill, generated rooms; "before" = new spawn rules switched off):
| Ordinary bot | Before | After |
|---|---|---|
| Spawns within 3 steps of the thief | 16% | 4% |
| Picked up within 1.5 s of spawning | 29% | 19% |
| Pickups that are the 3rd in 4 s | 54% | 46% |
| Share of loot from those chains | 67% | 59% |
| Relocations per run | 4.7 | 3.1 |
| Median pocket size when relocating | 9 tiles | 14 tiles |
| Treasure unreachable without a bribe | 1% | 5% |
| Median run / score | 67 s / 91 | 74 s / 99 |
Skilled bot: chain pickups 60% → 54%, chain loot 74% → 67%. Your 11 → 26 in three quick pickups was this pattern: a treasure spawning or relocating 1–2 steps away right after a pickup, especially after sealing yourself into a small area. Chains still happen (value rises within a room by design and three treasures are often near each other), but they are now earned more often by route choice. The cost is more treasure sitting outside a sealed pocket (5%), which is the intended "bribe out or escape" decision, not a soft-lock.

**Skylight thresholds** (ordinary bot, 300 runs starting in the given room; measured before the clustering fix and speed plateau):
| Start room | Pickups needed | Time to activate (median / p90) | 2+ bribes before activation | Caught before first activation |
|---|---|---|---|---|
| 1 | 3 | 7.7 s / 15.4 s | 3% | 22% |
| 9 | 7 | 14.5 s / 22.3 s | 15% | 51% |
| 12 | 8 | 15.8 s / 24.0 s | 22% | 52% |
| 15 | 9 | 17.0 s / 25.8 s | 28% | 64% |
| 18 | 10 | 17.8 s / 25.8 s | 31% | 59% |

**Cap 8 vs 10** (same setup): room 15 → 15.6 s / 23.9 s, 22% with 2+ bribes, 55% caught first; room 18 → 16.2 s / 24.2 s, 23%, 64%. Cap 8 is ~1.5 s faster and needs fewer forced bribes; survival differences are within noise. **Default left at 10** as instructed; I'd lean to 8 only if phone players find room 18+ grindy.

### Decisions
- **Kept the "Skylight" name** in the HUD and docs rather than "Portal" (the spec's example wording). The game already calls the exit a skylight everywhere; switching is a one-line text change if you prefer "Portal".
- **Kept double-tap (lift and re-tap) as the default dash.** Synthetic tests show it is unambiguous: repositioning slower than 0.25 s, re-tapping > 60 px away, plain taps and 50 ms flicks never dash. Real-thumb reliability is untested, so I have **not** added a dash button; the second-finger mode stays available in Settings for comparison.
- **Generated rooms use designed pieces on the pillar lattice**, not random walls, so corridors stay one tile wide, corners are always passable and the arena is never zoomed or shrunk.
- **Fallback = the five hand-made rooms**, which are already validated and familiar.
- **Clustering fix only**, no extra spawn rules: the mix of safe/tempting treasure already emerges from chokepoint weighting; forcing more would risk invalid spawns.
- **Speed plateau at room 13**; later challenge comes from thresholds, chokepoints and layouts.
- **Kept storage keys** instead of migrating; nothing for players to lose.

### Known issues / limitations
- Not tested on a physical phone, on iOS Safari, or with real touch, audio or vibration.
- Performance was measured on a Mac (render ≈ 0.3 ms per frame during play, ≤ 1 ms during the flip, no frame over 18.5 ms in the flip). Mid-range phone performance is untested.
- Bot results guide balance but don't replace people; humans chain pickups and use dash differently.
- The emergency soft-lock rule (failsafe) is unchanged from Phase 5: after 6 s with no reachable treasure, no skylight and no affordable gate, the cheapest blocking gate opens for free. It never awards loot. Bots triggered it 0.0 times per run (rounded) on generated rooms.
- Generated room names are the theme names; there are no per-room titles.

### Reproducible seeds
- `?seed=2027`: room 1 Grand Vault, room 2 Natural History (used for the flip and reduced-motion checks).
- Generator samples: run 2027 rooms 1, 6, 15 (printed by `scripts/rooms.sim.ts`).
- Fallback examples: run 19 room 21, run 29 room 17, run 94 room 15 (seeds as used by `rooms.sim.ts`).

### Phone test checklist
1. Open on the phone in portrait; title shows LOOTLOOP; old best score still there.
2. Steer with one thumb anywhere; small wobble doesn't move; lifting stops at once.
3. Dash: steer, lift, re-tap within a moment — one dash. Lift, pause, touch again — no dash. Try 20 dashes; note any misses or accidental dashes.
4. Pull-to-refresh, pinch-zoom, double-tap zoom and text selection never happen during play.
5. Escape: "+N banked" once, room flips, new room number and theme, the guard waits ~1 s. A finger held through the flip does nothing until lifted.
6. Pause during and after a room flip; resume; nothing moves on its own.
7. HUD readable in sunlight; skylight progress counts correctly (legendary = 1).
8. Settings: scroll to Vibration; the last row is fully visible; scroll cue shows on small phones.
9. Reduced motion: the flip becomes a short fade.
10. Notification / call / app switch mid-run: comes back paused, no stuck movement.
11. Reach room 9+ and note whether 7–10 pickups feel fair or grindy (cap 8 vs 10).
12. Note any room that feels unfair: pause, write down the run seed and room.

---


---

## Phase 5: playtesting and balancing (2026-12-27)

### How this phase was tested (read this first)
I can't play the game the way a person does, so I haven't claimed hand-played results. What I did:
- **Bot playtests** (`npm run playtest`, `scripts/playtest.sim.ts`): three skill levels.
  - Each bot has a human-like reaction delay (0.3 / 0.18 / 0.1 s between decisions), aim error, an appetite for loot before it heads for the exit, and some avoidance of the guard.
  - The harness measures run length, deaths per room, the situation at capture, skylight fairness, treasure placement, dash use and guard behaviour.
  - `PT_OVERRIDE='{"guardBaseRatio":0.55}' npm run playtest` tries config changes without editing files.
- **Automated end-to-end check in the real page:** title → steal 3 → skylight → escape → room 2 → capture → game over → retry. Driven by script through the debug hook, not by hand.
- **Edge-case tests** for the spec §17 cases that had none, plus a 500-run invariant soak.

### Measured results (600 runs per skill, before → after this phase's changes)
| | Novice bot | Ordinary bot | Skilled bot |
|---|---|---|---|
| Median run | 25 → 28 s | 49 → 56 s | 43 → 46 s |
| Median room reached | 2 → 3 | 3 → 4 | 2 → 3 |
| Deaths in room 1 | 35% → 26% | 25% → 18% | 32% → 24% |
| Deaths in room 3 (of those who reach it) | 48% → 32% | 32% → 19% | 38% → 26% |
| Median final score | 10 → 16 | 46 → 60 | 36 → 52 |
| Skylight openings where the guard is nearer the exit | 47% → 25% | 50% → 29% | 51% → 29% |
| Openings reachable within the open window | 91% → 93% | 87% → 91% | 85% → 90% |

Other measurements (ordinary bot, after):
- 50% of captures happen in a dead end; 34% while heading for an open skylight.
- 2% happen in the first 5 s of a room; the median capture is 20 s into a room.
- Dashing when the guard is within 1.6 tiles gets away (survives the next 2 s) 82% of the time.
- 2% of treasure on the floor is unreachable without a bribe. These are always cases where the thief has sealed themselves in; the placement code itself never chooses an unreachable tile.
- The guard breaks about 0.6 gates per run. The soft-lock fail-safe fired 0 times.
- 500-run soak: 0 ticks inside a wall or gate, 0 guard stalls over 2 s.

**Sensitivity check:** even with the guard at 45% of thief speed and no loot speed-up, the ordinary bot's median run is only 107 s. Guard-speed changes inside the approved range moved it by 3–5 s. So **the bots' crude dodging, not the tuning, caps their run length.** Bot run length can't tell us whether people reach 3–5 minutes.

### Observed behaviour (bots, qualitative)
- The deadliest moments are the escape run and dead ends created by the thief's own gates. That's the intended greed and consequence loop, but it means the exit placement matters a lot.
- Before the fix, the exit was often placed so the guard was already between the thief and it. Bots that decided to bank then ran into the guard.

### Changes
- **Skylight fairness** (`src/core/spawning.ts`, new `skylightThiefLead: 2` in config): among exits reachable in time, prefer ones the thief reaches at least 2 steps before the guard. If none exist, the old rule applies unchanged. This is the only balance change, and it improved every metric above for every bot.
- **Bug fix:** haptics fired before the first touch, which logs console errors in Chrome for keyboard and mouse players. Vibration now starts only after a touch.
- **Tests:** 6 new (108 in total).
  - Escaping in the middle of a bribe.
  - Guard recovery ends with the route still gated (breaks the next gate, no recovery loop).
  - A gate cutting the route during the warning doesn't move the skylight.
  - Rapid restarts start clean.
  - The skylight thief-first rule.
  - Haptics wait for a touch.
- **Tools:** `npm run playtest` added; `npm run sim` now runs only the balance sim.

### Decisions
| # | Decision | Why |
|---|---|---|
| D34 | **The skylight prefers exits the thief reaches ≥2 steps before the guard** (relaxed if none). | Biggest measurable fairness problem: half of the openings started with the guard nearer the exit. The spec asks for "a realistic opportunity to reach it". Lead 4 was no better than 2, and 2 keeps more placement variety. |
| D35 | **Guard speed, loot speed-up, room curve and room-1 delay are unchanged.** | Within the approved range they moved bot outcomes by about the size of the noise. Lowering the room-1 start below the spec's "approximately 60%" isn't justified by that evidence. Options for you to try by feel are below. |
| D36 | **Dash timing is unchanged.** | Bots show the dash works (82% escape rate when used near the guard), but how the gesture feels (double-tap window 0.25 s, 60 px) can only be judged on a phone. |

### Design hypotheses (not measured)
- People probably dodge better than the bots (juking around pillars) but plan routes worse, so their runs may be longer or shorter. Your own runs are the real test of the 3–5 minute target.
- If ordinary runs feel too short, the levers that moved the bot numbers most, in order, are:
  1. `guardPerLoot` 0.006 → 0.004: greedy carrying hurts less.
  2. `guardBaseRatio` 0.6 → 0.55: an easier room 1 and every room after, but it goes below the spec's 60%.
  3. `guardStartDelayFirstRoom` 1.6 → 2.5: a gentler room 1 only.

### Known issues and open questions (Phase 5)
- **No human playtest data.** Run length, fun and dash feel are unverified by people. Please play a handful of runs and note how long they last, where you die, and whether deaths feel fair.
- Bots die in dead ends half the time. If people do too and it feels cheap rather than "my fault", consider lowering `treasureChokeWeight` (5) so fewer treasures, and therefore gates, sit in corridors.
- Still not tested by me on a real phone: sound mix, iOS silent switch, Android vibration, and frame rate on older devices.

---

## Phase 4: audio, accessibility and polish (2026-12-27)

### Changes
- **Procedural sound** (`src/audio/audio.ts`). Everything is synthesised with Web Audio: no sound files, no network.
  - Distinct cues for: treasure pickup (pitch rises with each steal in the room), legendary, gate slam, bribe, unaffordable bribe, guard baton strikes, guard breaking a gate, dash, skylight warning, opening and closing, a 3-2-1 countdown, escape (bigger for a narrow escape), a glass tinkle per shattering gate in step with the shatter animation, capture, and new best score.
  - A limiter on the output so stacked cues (escape + shatter chain + record jingle) never clip.
- **Ambience:** a low, slowly breathing drone plus faint room air on its own bus. It brightens as the guard closes in.
- **Heartbeat** when an awake guard is within 3.5 tiles. It gets louder and faster the closer the guard is, and stops on capture.
- **Autoplay rules:** the audio context is created on the first tap, click or key press. It suspends when the tab is hidden and resumes when it comes back.
- **Haptics** (`src/audio/haptics.ts`): short vibration patterns for pickup, legendary, slam, bribe, dash, guard break, escape and capture. Only where `navigator.vibrate` exists; the setting is hidden elsewhere (e.g. iPhone).
- **Event wiring** (`src/audio/director.ts`): one function maps game events to sounds and vibration. A per-frame director handles the continuous cues (baton strikes, countdown, heartbeat, ambience tension).
- **Settings:** mute, sound-effects volume, ambience volume and vibration, all saved on the device. Settings saved in Phase 3 load with sound defaults. The settings panel now scrolls on short screens, with Done always visible. A "Sound: on/off" button on the pause screen.
- **Accessibility:**
  - Resume gets focus when paused, Retry on game over, and the first control when settings open.
  - Esc closes settings back to the screen it came from.
  - Toasts and hints are announced politely to screen readers (`aria-live`); the canvas has a label.
  - Tab and other non-game keys no longer start a run from the title screen.
- **Landscape phones** get a "Turn your phone upright" screen, and the run pauses.
- **Mobile performance:**
  - The HUD only touches the page when a value changes, instead of rewriting every frame.
  - Adaptive resolution (`src/perf.ts`): if a device keeps running under about 25 fps while playing, the canvas resolution steps down 2× → 1.5× → 1×.
- **Tests:** 15 new (`tests/phase4.test.ts`), 102 in total.

### Decisions
| # | Decision | Why |
|---|---|---|
| D28 | **The heartbeat plays on the effects bus, not ambience.** | It carries gameplay information (the guard is close). Turning ambience off must not remove it. |
| D29 | **Ambience is a drone, not music.** | The spec asks for subtle museum ambience that never overwhelms gameplay feedback. It sits mostly below 300 Hz, away from the cues. |
| D30 | **Mute is a separate switch from the two volumes.** | Muting then unmuting brings back the levels the player chose. |
| D31 | **Haptics default to on, but the row is hidden where vibration is unsupported.** | A switch that does nothing on an iPhone would mislead (same reasoning as D25). |
| D32 | **Adaptive resolution triggers below about 25 fps, not below 60.** | A steady 30 fps (iPhone Low Power Mode, throttled browsers) is a display cap. Lowering resolution there would only blur the game. Found while testing: the first version misfired in a 30 fps browser pane. |
| D33 | **Landscape phones get a "turn upright" screen instead of a landscape layout.** | The board is a tall 9×15 grid. In landscape on a phone it would be about 20 px per tile, too small to play. Tablets and desktops (taller than 520 px) still play in any orientation. |

### Testing done (honest list)
- `npm test`: 102/102. `npm run build`: OK. `npm run share`: Greedlock.html at 86 KB, runs from a local file with no console errors and no network requests. Its one `fetch` is Vite's module-preload helper, which only acts on preload links, and the single file has none.
- Balance sim (200 runs) is unchanged from Phase 3: median run 68 s, room 5, about 2 legendaries per run, guard never stuck. Audio doesn't touch the rules.
- In the browser pane (Chromium on a Mac):
  - The audio context starts only after a tap. All 20 cues play without errors.
  - Measured levels: mute gives true silence; ambience at 0 is silent; the worst-case pile-up peaks at 0.76 (no clipping).
  - In real play I saw pickup, gate slam, heartbeat and capture fire.
- Layout checked at 320×568, 375×812, 414×896, 768×1024 (tablet) and 812×375 (landscape phone):
  - No horizontal overflow or HUD overlap.
  - At 320 px the room name is shortened with "…".
  - Settings scroll on the smallest size.
- Draw cost on the Mac at 2× resolution: 0.3 ms median, 0.5 ms p95, over 300 frames at a steady 60 fps. JS heap is about 6 MB.

### Known issues and open questions (Phase 4)
- **Not tested on a real phone by me.** No iPhone or Android device was available to me. The items below need a check on your phone.
  - Sound on iOS: the ringer/silent switch mutes Web Audio in Safari.
  - Vibration on Android.
  - Frame rate on an older phone.
- **The sounds were checked by measurement, not by ear.** I can't listen, so the mix (relative loudness, whether anything is grating) needs your ears.
- Safari can suspend audio after a phone call or Siri. The next tap resumes it.
- The haptics setting is hidden on iPhone because Safari has no vibration API, so the spec's "optional haptics" is Android-only in practice.

---

## Phase 3: visual and interface overhaul (2026-12-27)

### Changes
- **Renderer split into modules:**
  - `rendering/theme.ts`: palettes and art direction
  - `rendering/room.ts`: room layer drawn once per room
  - `rendering/sprites.ts`: characters, treasure, gates, skylight
  - `rendering/fx.ts`: particles, floating text, shake, flash
  - `rendering/renderer.ts`: puts the frame together
  - Everything is drawn in code with no image files, so the single-file build stays small (75 KB).
- **Five themed museums:**

  | Museum | Floor | Walls | Exhibits | Treasure |
  |---|---|---|---|---|
  | Ancient Relics | Sandstone | Warm stone | Amphorae, busts, tablets | Golden chalices |
  | Royal Collection | Checker marble with gold inlay | Plum | Portraits, armour, orbs | Crowns |
  | Modern Art | Polished concrete | White gallery | Sculptures, canvases | Gold-set sapphires |
  | Natural History | Parquet | Green | Skulls, ferns, minerals | Jewelled golden eggs |
  | The Grand Vault | Steel plate | Riveted | Safe doors, deposit boxes | Gold bars |

  - Wall tiles get a front face and bevel, and cast soft shadows.
  - Display cases are under glass, lit by warm spotlights.
  - Each room has a baked vignette.
- **Thief:**
  - Masked cartoon burglar with a blue scarf that flows behind when running and a cool rim light so the dark outfit reads on dark floors.
  - Running feet, idle breathing, and a stretch and trail while dashing.
  - A loot sack on the back that grows with what you carry.
- **Guard:**
  - Larger uniformed officer: cap with gold badge, moustache, flashlight.
  - Walking stride, angry brows while chasing, a "zz" sleep before the room starts.
  - Baton swings and body shake while breaking a gate, dizzy stars while recovering.
- **Treasure:**
  - Gold artifacts that bob, glint and sit in a warm glow pool, which tells them apart from the muted exhibits behind glass.
  - The legendary is a large brilliant-cut diamond with rotating rays and a value tag.
- **Gates:**
  - Red mechanical shutters with steel posts, slats and a hazard stripe, plus a value badge (gold disc = affordable).
  - A pending gate shows its shutter starting to come down.
  - New gates slam down with a bounce, dust, sparks and a small shake.
  - Damage shows as cracks and a progress bar; breaking a gate bursts it into fragments.
- **Skylight:**
  - Warning phase: glass panes, a dashed blinking border and a countdown number.
  - Open: a bright beam, a rope dropping in, an ↑ arrow and a depleting timer ring.
- **Lighting:**
  - The guard's flashlight is a soft cone, and exhibits are lit by warm spotlights.
  - A red danger vignette with a slow heartbeat pulse grows as the guard gets within 3.5 tiles.
- **Feedback:**
  - Gold particles and a ring on pickup; a bigger burst and a soft flash for a legendary.
  - Gold burst on a bribe; a ring when you dash or the skylight opens.
  - Capture gets an impact ring, shake and red flash, then a 0.55s freeze-frame before the game-over screen.
  - The escape transition now includes a light burst from the skylight.
- **HUD:**
  - Dark glass panels; the Carrying panel glows while you hold loot and its number "bumps" when it changes.
  - Rounded system font with tabular numbers.
  - The skylight chip glows when open.
- **Title screen:**
  - A gold GREEDLOCK logo with a padlock over a live museum backdrop, where the guard's torch sweeps a real room and treasures glint.
  - A pill-shaped Tap to play button, your records, and a Settings button.
- **Settings screen** (from title or pause; never restarts the run): reduced motion, steering sensitivity, dash gesture (lift and re-tap, second finger, or either), left-handed layout. Saved on this device. Reduced motion defaults to the system setting.
- **Game over:** a "CAUGHT" stamp, the verdict, score, best and loot lost (red). A stats strip shows room, stolen, legendary and best escape. Records callout and a big "Try again" button.

### Decisions
| # | Decision | Why |
|---|---|---|
| D20 | **Everything is drawn procedurally on canvas**: no sprite sheets or fonts to download. | Keeps the one-file share build working offline (75 KB), and every shape scales to any phone resolution. |
| D21 | **The static room is drawn once into an offscreen canvas** and copied each frame. | Floors, walls, cases, shadows and spotlights are the most expensive part to draw, and they never change within a room. |
| D22 | **Exhibits are muted, and treasure is always bright gold with a glow, bob and glint.** I removed gold-like exhibit colours in Modern Art and the Vault. | "Important objects should remain visually distinct from decorative museum elements." |
| D23 | Thief and guard are drawn top-down and rotate to face their movement. Eyes are at the front. | Facing direction is readable at about 25 px, which is real phone scale. |
| D24 | **The loot sack grows with carried loot.** | Greed you can see without looking at the HUD. Visual only. |
| D25 | **Sound settings are left out until Phase 4**, with a note on the settings screen saying so. | There is no audio yet, and a slider that does nothing would mislead. |
| D26 | The left-handed option mirrors the HUD (pause button to the left). | Steering already works anywhere on screen, so the HUD's pause button is the only one-sided element. |
| D27 | Capture freezes the frame for 0.55s before the game-over screen. | The spec asks for a clear impact and a brief freeze, then the result straight away. |

### Known issues and open questions (Phase 3)
- ~~Performance is unmeasured~~ Phase 4 measured it on the Mac at a steady 60 fps (see Phase 4), and adaptive resolution now covers slow phones. Original note: **Performance is unmeasured on a phone.** On this Mac a busy frame took about 0.9 ms median (3.3 ms worst) to draw, but the browser pane was throttled, so that's only a 9-frame sample. A real-device check is Phase 4 work.
- The thief and guard are about 25 CSS px wide on a 375 px-wide phone. They read in screenshots, but small screens deserve a real look.
- Exhibit drawings are simple silhouettes. They're readable as "museum stuff", not detailed art.
- The title backdrop is a static room with a sweeping torch, not a full attract-mode demo.

---

## Phase 2: legendary treasure, placement, transitions, records (2026-12-27)

### Changes
- **Legendary treasure:**
  - Worth 3× the current value (`legendaryMultiplier`), and its gate costs the full amount. The next ordinary value only goes up by 1.
  - Drawn bigger, pale gold, pulsing, with rotating rays and its value shown above it.
  - "LEGENDARY +N" toast on pickup, and a one-time hint the first time one appears.
- **Spawn rules for legendaries:**
  - Not before the 2nd steal in a room, never two on the floor, and at least 4 ordinary spawns between them.
  - Each eligible spawn has a 12% chance.
  - At least 3 steps from both the thief and the guard, with extra weight toward chokepoints and corridors.
  - If gates cut it off, it moves and stays legendary.
  - In the simulation that's about 2 per run.
- **Difficulty curve:**
  - The room bonus now follows a front-loaded curve (`guardRoomCurve`): 0, +2.5%, +5%, +7%, +8.5%, +9.5% and +10.5% for rooms 1 to 7, then +0.8% per room after that.
  - The cap on guard speed is unchanged.
  - Room 1's guard waits 1.6s before moving (was 1.0s).
- **Gate slam delay:** a pending gate waits 0.1s (`gateSlamDelay`) after its tile is fully clear. Stepping back onto the tile resets the wait.
- **Affordable gates:** a gate you can bribe right now shows its number on a gold disc. That's a shape and contrast change, not only colour.
- **Guard break-in warning:** a pulsing orange outline on the gate under attack, plus a blinking "!" over the guard.
- **Escape transition (0.9s):**
  - The last frame of the escaped room stays on screen while its gates shatter one after another, nearest the skylight first, with a flash and fragments.
  - The banked total counts up, the toast names the next room, then the next room fades in.
  - The simulation is paused throughout and input is released.
- **Records:**
  - Adds most treasures in a run, most legendaries in a run, and runs played.
  - Game over adds "Legendary" and "Best escape" stats.
  - The title screen shows your legendary record.
  - Phase 1 records load unchanged.
- **Tests:** 87 (14 new in `tests/phase2.test.ts`, plus updated gate and records tests).
- **Simulation:** `npm run sim` defaults to 200 runs, splits greedy and cautious bots, and reports legendaries per run.

### Decisions
| # | Decision | Why |
|---|---|---|
| D14 | **Legendary value = 3 × current value.** Its gate costs the same, and the sequence still advances by 1. | Big jackpot and big lock. Not inflating later values keeps scoring readable. |
| D15 | **Carrying a legendary also speeds the guard** through the normal per-loot rule (+18 loot is about +11% guard speed). | It's consistent with "greed makes it harder" and makes the jackpot a real risk. Watch this in playtests, and lower `guardPerLoot` or the multiplier if it feels like a trap rather than a gamble. |
| D16 | Legendaries can't appear before the 2nd steal in a room, at least 3 steps from thief and guard. | No instant grabs, no ambush right at the start of a room. |
| D17 | **"Safer + riskier" treasure mix is built but OFF by default** (`treasureKeepMix: false`). | Over 300 simulated runs per variant, the median run was ~63s without it and 34–46s with every variant tried (safe-only, both, safer ≥ 4 or 6 steps away). Forcing "safer" picks into specific tiles overrode the chokepoint weighting, and the thief's own gates boxed them in more often. Chokepoint placement already offers risky versus safe choices. Turn it on in config to compare by feel. |
| D18 | Gate slam delay is 0.1s, and returning to the tile resets it. | It softens the "gate closed on my heel" feeling without letting you hover on a tile indefinitely. Simulation impact was within noise. |
| D19 | The escape transition pauses the simulation, so nothing can happen to the thief during it. | The escape is already banked before the transition starts, so the pause costs no fairness. |

### Known issues and open questions (Phase 2)
- **The transition snapshot is the last frame drawn.** If you rotate or resize the phone during the 0.9s transition, it can look stretched for that moment. It's cosmetic.
- Shatter fragments can briefly fly outside the board edge.
- **Bot numbers are a rough proxy.** Bots now survive a median of about 68s and reach room 5, still far short of skilled human play, so the 3–5 minute target remains for Phase 5 with real playtests.
- **Legendary feel is untested by a human.** Possible tuning: `legendaryChance`, `legendaryMultiplier`, `legendaryMinTakenInRoom`.

---

## Phase 1: architecture and core gameplay (2026-12-27)

### Audit of the prototype (`archive/Greedlock-prototype.html`)

**Working well, kept:**
- Pure simulation separate from rendering, fixed 60 Hz tick, seeded RNG.
- Circle-vs-tile collision with sub-steps and corner sliding.
- Gate rule ("never closes on thief or guard"), bribe hold, BFS guard, skylight cycle, banking and capture.
- One config file and 27 rule tests.

**Issues found:**
1. *Bug-prone:* treasure could become unreachable behind gates and stay there forever.
2. *Bug-prone:* the skylight could be picked behind gates the thief couldn't afford.
3. *Bug-prone:* capture was a point check only. A fast mover could pass through the other between ticks (not reachable at prototype speeds, but a dash makes it real).
4. *Weak AI:* with no open route, the guard broke the first gate on the shortest walk. That ignored that two gates take twice as long as one, so he sometimes chose a slow route.
5. *Weak AI:* no recovery after breaking a gate, and no protection against getting stuck on geometry.
6. *Missing:* no acceleration model, dash, pause, auto-pause, run stats, records beyond best score, room-order rules or layout validation.
7. *Performance:* the guard ran a BFS every tick while breaking or chasing. That's cheap at 9×15, but now cached anyway.
8. *Rendering:* no interpolation, so at high refresh rates the characters stepped at 60 Hz.

**Migration strategy:** keep TypeScript, Vite and Canvas. Split the 600-line `logic/game.ts` into `core/` modules (state, collision, pathfinding, spawning, difficulty, game). Rebuild input around a pure, testable gesture recogniser. Keep the renderer as plain placeholder shapes until Phase 3.

### Changes
- **Structure:**
  - `src/core/{state,grid,collision,pathfinding,spawning,difficulty,game}.ts`
  - `src/input/{gestures,controls}.ts`
  - `src/rendering/renderer.ts`, `src/storage/records.ts`, `src/layouts/museums.ts`
- **Movement:** acceleration of 0.06s to full speed and 0.04s to stop; walls absorb velocity.
- **Dash:** 2.5× speed for 0.2s, 4s cooldown, normal collision, no invulnerability. Requires an established direction. Triggered by double-tap on touch (lift and re-tap while steering), double-click-and-hold with a mouse, or Space on keyboard. Optional second-finger gesture in config.
- **Capture:** swept closest-approach test over both bodies' movement each tick.
- **Guard:**
  - Cached distance fields, recomputed only when the thief changes tile or a gate changes.
  - Practical-route gate choice.
  - 0.6s recovery after breaking a gate.
  - Stuck detection that re-plans from his tile centre.
- **Treasure:**
  - Spawns avoid the guard's surroundings and recently used tiles.
  - Unreachable treasure is relocated whenever gates change.
  - The floor is restocked after gate changes.
- **Skylight:** placed by real path distance, reachable in time, with fallbacks (see decisions).
- **Soft-lock fail-safe** (see decisions).
- **Layouts:** renamed to the five museum themes. Validated on start: size, connectivity, enough floor and edge tiles. Shuffle-bag room order with no immediate repeats.
- **HUD:** banked, carrying, next value, room and museum name, skylight status chip with countdowns, dash chip with cooldown, pause button.
- **Pause screen** with Resume and Restart. Auto-pause when the tab hides or loses focus. Esc or P toggles pause.
- **Game over:** score, best, loot lost, room reached, treasures stolen, record callouts.
- **Records:** best score, highest room, best single escape (migrates the old best score).
- **Feedback:** "NARROW ESCAPE!" toast (no bonus), "+N" pickup floats, dash trail, a ring round the thief showing dash readiness, and an arrow pointing to the skylight.
- **Tests:** 73 automated tests (`npm test`).
- **Tools:** `npm run sim` headless balance simulation, `npm run share` single-file build.

### Decisions
| # | Decision | Why |
|---|---|---|
| D1 | **Event order within a tick:** thief → pickup → gates → skylight timer → **escape** → guard → gates → **capture** → treasure revalidation → fail-safe. | Ties resolve by rule, not by frame timing. Escape beats capture in the same tick. A skylight that closes on the tick you arrive is closed. |
| D2 | **Double-tap = lift and re-tap while steering**, within 0.25s and 60px. The new touch keeps steering the same way. A dash only arms if the lifted touch was steering for at least 0.08s. | Uses the thumb that's already steering, so no second control area is needed. Plain taps never dash. The second-finger alternative is in config (`dashGesture`). |
| D3 | Dash direction is the stick if it's pushed, otherwise current velocity. With neither, the request is ignored and no cooldown is spent. | "Only when a movement direction is established." |
| D4 | A dash cancels any bribe in progress, and you can't bribe mid-dash. | Prevents accidental bribes in chases. |
| D5 | **Bribe cue:** for the first 0.12s of pushing only a faint outline shows; the ring appears after that. | Brief bumps in a chase look and feel like nothing. |
| D6 | **Guard gate choice** uses a weighted route where each gate costs (break + recovery time) × guard speed in tiles. He breaks the first gate on the cheapest route. | This is the "shortest practical route". He never attacks gates that don't open his best way in. |
| D7 | Guard recovery after a break is 0.6s. | Gives the thief a beat to react after the shatter. |
| D8 | **Layout complexity** affects guard speed as a small per-room bonus: open rooms +0.01 to +0.02, twisty Natural History −0.02. | Open rooms favour dodging; twisty rooms already favour the guard. |
| D9 | **Unreachable treasure is relocated** into the thief's reachable area (spec §6). If none fits, it stays put. | This also means a self-trapped thief usually gets something to steal and can afford a bribe out. |
| D10 | **Skylight placement:** (1) reachable without bribes and makeable in warn + 75% of open at full speed, preferring the far 40% of that set; (2) otherwise the nearest reachable edge tile; (3) otherwise a tile behind gates whose total bribe cost the thief can afford; (4) otherwise nothing, and it retries in 0.5s. The location stays fixed through warn and open even if a new gate changes the route. | "Fair, reachable, never behind an unaffordable gate." It stays stable because only the thief's own pickups make gates, and they can bribe. |
| D11 | **Soft-lock fail-safe:** if the guard has *no* route to the thief even through gates, the thief has no open route to any treasure or active skylight, and every gate around their pocket costs more than they carry, then after 6s the cheapest bounding gate opens. Ties go to the lowest tile index. No loot is gained, lost or banked, and the next value is unchanged. | With validated layouts the guard can always break in, so a trapped thief is a real consequence (caught), not a soft-lock. The fail-safe only guards against future layout or rule bugs. It can't farm score because it never awards anything. |
| D12 | Room order is a shuffle bag of all five rooms, with no room twice in a row. The first room of a run is random. | Variety without repetition. Room 1 is the gentle room through difficulty (no room bonus), not through a fixed layout. |
| D13 | The board sits directly under the HUD, and spare height goes below it. | Keeps first-run hints from covering the thief's start. |

### Known issues and open questions
- **Not tested on a real phone by me.** Touch was verified with synthetic touch events in a phone-sized browser, plus 8 automated gesture tests. Please check whether double-tap dash fires by accident when you adjust your grip; if so, try `dashGesture: 'secondFinger'` or `'both'` in `src/config.ts`.
- **Run length is unmeasured for humans.** The headless bot survives a median of about 46s (reaching room 3). It's a poor dodger, so this says little about the 3–5 minute target. That's Phase 5 work.
- Placeholder art only (Phase 3). No sound yet (Phase 4).
- The browser pane I tested in throttles animation when hidden, so frame-rate numbers from it weren't meaningful. Rendering is about 150 rectangles per frame, so it isn't expected to be a problem; Phase 4 will measure on a device.
- Legendary treasures, escape transitions and settings sliders are Phase 2 to 4, per the plan.
