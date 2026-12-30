> **For the current release candidate, see [RELEASE.md](RELEASE.md).** This file is the earlier gameplay-stabilization report; its map-batch results were re-run on the release candidate and are identical.

# LootLoop: stabilization pass for phone playtesting (2026-12-28)

**Scope:** fix the reliability issues, check the rules, and record what was and wasn't tested. There is no redesign, no new systems and no difficulty change.
**Baseline:** the pre-pass source, docs and build are kept in [`archive/baseline-lootloop-pre-stabilize/`](archive/baseline-lootloop-pre-stabilize/). Saved records and settings keep their storage keys (`greedlock.*`).
**Build:** [`LootLoop.html`](LootLoop.html) (single file, 110 KB). Source is in `src/`.

## 1. Fixes made

| # | Problem | Cause (found in code) | Fix |
|---|---|---|---|
| 1 | Gestures made during a capture restarted the run before the results could be read. | Any gameplay tap restarted the run 0.35 s after the results appeared (`controls.onPress` on the results screen). Try again also accepted a touch that began before the results appeared. | Only the **Try again** button restarts, and only with a touch, click or key press that *began* after the results appeared ([`src/retry.ts`](src/retry.ts)). Gameplay taps, swipes and keys never restart. On capture the game clears the heading, any queued turn, payment progress, taps and dash, and switches input off during the freeze. A fresh tap on Try again still restarts at once (about 110 ms in the browser test). |
| 2 | Hard to see that a turn is queued. | A thin, faint chevron. | A solid white arrow with a dark outline on the side of the turn. It fades as the turn expires and is never shown by colour alone. Timing is unchanged (see §3). |
| 3 | Players described the background as "shushing". | A looping band-passed **white-noise "room air" layer** in `startAmbience()` ([`src/audio/audio.ts`](src/audio/audio.ts)), playing under the drone the whole time. | The noise layer is removed. The optional ambience is now only a low tonal drone. Ambience is **off by default for new players** and plays only during active play: it fades out on the title, pause and results screens. Effects keep their own slider, and every cue is unchanged. |
| 4 | Old saves would have kept the shushing on. | Older versions saved *every* setting on any change, so a stored 0.5 usually meant "never touched". | A new `ambienceChosen` flag. A saved 0.5 without the flag counts as the old default, so ambience is off. Any other saved value, or a 0.5 set with the slider, is kept. |
| 5 | (Earlier rounds) No sound on phones. | Audio was unlocked only on touch *start*. | Audio unlocks on touch end and click. iOS also gets a silent warm-up, recovery from interruptions, and the media audio session on iOS 17 and later. **Still not confirmed on a phone.** |

There were no changes to gameplay rules, map generation, guard behaviour, turn timing or difficulty.

## 2. How to reproduce

```bash
npm test                  # 188 automated rule + input tests (vitest)
npm run batch             # 120 seeds × 3 room bands × 2 scenarios, writes reports/mapbatch-results.json
SEEDS=300 npm run batch   # bigger sample
SIM_RUNS=300 npm run sim  # bot soak: wall/gate clipping and guard stalls
npm run share             # rebuild LootLoop.html
```

Browser checks were run against the dev server with `?debug`, using real clicks plus scripted `TouchEvent`s at 390×844 and 375×812. That is a narrow desktop viewport, **not a phone**.

## 3. Results

Labels: **A** = automated rule test, **B** = browser interaction test (desktop browser, phone-sized viewport), **P** = physical-phone test, **—** = not tested.

### Restart and input clearing
| Check | Label | Result |
|---|---|---|
| A swipe in progress at capture, lifted over Try again, doesn't restart | A + B | Pass |
| A double-tap split across the capture doesn't restart | A | Pass |
| Gameplay taps, double-taps, Space and Enter on the results screen don't restart | B | Pass |
| A fresh tap on Try again restarts quickly | A + B | Pass (about 110 ms) |
| Capture clears heading, queued turn, payment, dash; input after capture does nothing | A | Pass |
| The new run waits for a fresh swipe (guard grace not started) | A + B | Pass |
| On a real phone, with a real thumb | P | **Not tested** |

### Swipe controls (reproduced before any tuning)
| Case | Label | Result |
|---|---|---|
| Early swipe (0.2–1.7 tiles before an opening) turns at the opening | A | Pass |
| Swipe on the opening, or up to 0.3 tile past its centre, turns | A | Pass |
| Too early (2.3 tiles) or too late (≥ 0.45 tile past) is dropped, and never fires later | A | Pass |
| A queued turn doesn't fire at a second opening 2.5 tiles further | A | Pass |
| Narrow T-junction: up, down and reverse | A | Pass |
| Reversal keeps full speed; corners keep running speed | A | Pass |
| Blocked turn is never steered into a gate; queue expires after 0.35 s | A | Pass |
| Ambiguous near-diagonal waits for more movement, then takes the dominant axis | A | Pass |
| Double-tap right after a swipe dashes in the new direction | A | Pass |
| Interrupted gesture (touchcancel), pause and focus loss leave no stale turn or tap | A | Pass |
| A 12 px flick in 25 ms turns; nothing is drawn under the finger | B | Pass |
| Swipe accuracy and missed turns on a phone | P | **Not tested** |

**Measured turn window:** a swipe is honoured from about **1.8 tiles (0.43 s) before** an opening up to **0.34 tile (0.08 s) after** passing its centre. The late side is tight. If the "turn that didn't happen" in browser testing was a slightly late swipe, it fits this window rather than a bug. I made **no tuning change** because there's no phone evidence yet. If phone testing shows missed late turns, the smallest change would be `cornerTolerance` 0.34 → 0.45 (≈ 0.11 s late grace). One more thing to know: openings **closer together than about 1.5 tiles** fall inside one queue window. A swipe too late for the first opening can then be taken at the next one. That follows from the 0.35 s buffer and is accepted, not new.

### Scoring and gates
| Check | Label | Result |
|---|---|---|
| Ordinary sequence +1, +2, +3…; carried total correct | A | Pass |
| Legendary = 3 × current value; sequence advances by one; its gate keeps the full value | A | Pass |
| Gates form only after the thief fully clears the tile (diagonal departures, dash-away) | A | Pass |
| Payment charges exactly once, carried loot only (banked never used) | A + batch | Pass (532 batch payments, each checked) |
| 0.3 / 0.5 / 0.7 / 0.9 s brackets, boundaries 3/4, 7/8, 14/15 (simulated contact time) | A | Pass |
| Swiping away cancels with no charge, even toward a wall | A | Pass |
| Insufficient funds: locked, nothing deducted | A | Pass |
| Guard breaking the gate cancels the payment with no charge | A | Pass |
| Dash can't pass through a gate or speed up payment | A | Pass |

### Escape and transitions
| Check | Label | Result |
|---|---|---|
| Portal thresholds follow the room table, capped at 10 (rooms 1–60) | A | Pass |
| A legendary counts as one pickup toward the portal | A | Pass |
| Payments and guard breaks never reduce portal progress | A | Pass |
| Warning 2 s / open 6 s / closed 8 s at every threshold | A | Pass |
| Banking happens exactly once; capture keeps banked and loses carried | A | Pass |
| Transition: no movement, payment or dash carries into the next room; fresh swipe needed | A + B | Pass |
| "+N banked" shows the final amount at once | B | Pass |
| Portal warning and closing cue readable without numbers, on a phone | P | **Not tested** |

### Guard and maps (dynamic batch: `npm run batch`)
720 scenarios over 360 generated rooms (seeds 1–120; each seed plays one room in the early band 1–3, middle band 6–10 and late band 15–25). **live** = the real guard chases. **stress** = the guard is held asleep so the bot collects up to 14 pickups and builds many gates. The bot only sends four-way swipe turns and dashes. All rules are checked on every tick, and a second run is byte-identical.

| Band / scenario | Runs | Escaped | Caught | Timed out | Pickups | Gates formed | Gates paid | Guard breaks | Fallback rooms |
|---|---|---|---|---|---|---|---|---|---|
| early / live | 120 | 5 | 115 | 0 | 234 | 209 | 11 | 0 | 0 |
| early / stress | 120 | 51 | 27 | 42 | 1150 | 1133 | 145 | 0 | 0 |
| middle / live | 120 | 2 | 118 | 0 | 249 | 222 | 7 | 6 | 0 |
| middle / stress | 120 | 58 | 23 | 39 | 1211 | 1194 | 177 | 0 | 0 |
| late / live | 120 | 0 | 120 | 0 | 263 | 233 | 11 | 4 | 1 |
| late / stress | 120 | 57 | 21 | 42 | 1287 | 1266 | 190 | 0 | 1 |

(The bot ignores the guard, so most live runs end in capture. It is a rules checker, not a skill test.)

| Rule checked every tick | Result |
|---|---|
| Spawns on floor, thief and guard apart; fallback rooms pass validation | Pass (2 fallbacks, both valid) |
| Thief never inside a wall or gate; guard only inside the gate it is breaking | Pass |
| Gate payment charges exactly the gate value | Pass |
| Portal: not on a wall or gate, reachable (or affordable), never before its threshold | Pass |
| Gate breaks complete; no break loop; awake guard never stuck > 2 s | Pass |
| Soft-locks resolved by the fail-safe in time | Pass (none occurred) |
| Treasure reachable without paying | **6 recorded cases** (below), plus 223 sealed pockets that are by design |

The batch was shown to catch real bugs by planting two on a copy: a double charge (69 failures) and turned-off treasure relocation (76 failures). Passing this sample is evidence, not proof, for every map.

**The 6 recorded cases** (full action logs are in `reports/mapbatch-results.json`):

| Seed | Band, room | Scenario | Tick | What happened | Assessment |
|---|---|---|---|---|---|
| 2 | middle, 8 | stress | 659 | Thief sealed into a 2-tile pocket by its own forming gates; 2 treasures outside | Minor (see below); exit gate cost 1, carried 38 |
| 9 | middle, 10 | stress | 751 | Same, 12-tile pocket | Minor; exit 4, carried 28 |
| 38 | late, 20 | live | 839 | Same, 3-tile pocket | Minor; exit 4, carried 21 |
| 38 | late, 20 | stress | 1158 | Same pocket | Minor; exit 4, carried 21 |
| 13 | late, 17 | stress | 396 | Sealed pocket already holding treasure; exit unaffordable | Test artifact: guard held asleep. In play the guard breaks in |
| 111 | late, 16 | stress | 1199 | Same | Test artifact (as above) |

**Minor known issue (not fixed, not a soft-lock):** treasure placement is re-checked only when a gate changes or something is picked up. If the thief seals itself into a tiny pocket while still standing on a forming gate, a tile inside the pocket can become valid later without triggering a re-check. The treasure then stays outside until the next gate change or pickup. In every recorded case the thief could pay out cheaply. I left it unchanged so gameplay stays the same. A small fix would re-check on the forming-gate tick.

### Audio
| Check | Label | Result |
|---|---|---|
| Which layer made the "shushing" | Code inspection | Looping white-noise "room air" (removed) |
| New players: ambience off; old untouched 0.5 → off; chosen values kept; effects separate | A | Pass |
| Quiet play with defaults is silent between cues | B (measured at the output) | Pass (peak 0.0001) |
| Worst-case pile-up (20 pickups + legendary + escape + flip + best + gate + dash + caught at once) | B (measured) | Pass: peak 0.79, below clipping (limiter) |
| Ambience and heartbeat stop on the results screen; ambience fades out on pause and title; the tab hidden → audio suspended | A + B | Pass |
| Clicks: every cue starts and ends with a short gain ramp | Code inspection | No click sources found. Not checked by listening |
| Listening on phone speakers or headphones; interruptions; background and resume | P | **Not tested** (I can't listen, and no phone was available) |

### Performance
| Check | Label | Result |
|---|---|---|
| Longer runs on a phone (frame rate, heat, battery) | P | **Not tested** |

## 4. Phone checklist for you (no physical phone was used for any result above)

Record for each session: **device model, OS version, browser, how it was opened (link or Wi-Fi dev address), input (thumb, one or two hands), and duration.**

1. **Sound:** Settings → Sound check → tap **Test**. Note the exact message and whether you heard the chime. Repeat with the iPhone silent switch on, and with headphones. Then play: pickups, dash, gate payment, capture and portal cues should be audible. There should be no hiss or "shush" during play.
2. **Interruptions:** during a run, lock the phone, switch apps and come back. The game should be paused and sound should resume after a tap. If possible, take a call mid-run.
3. **Swipes (5 min):** run corridors and take 20 turns, some early and some right at the opening. Count turns that didn't happen and turns that went the wrong way. Note whether any missed turn came just *after* the opening (that would point at `cornerTolerance`).
4. **Double-tap dash (2 min):** 10 double-taps right after swipes. Count misses and any accidental dashes.
5. **Payments:** run *past* 5 gates beside corridors. None should charge. Push into 3 gates and swipe away halfway; none should charge. Note any payment you didn't mean to make.
6. **Restart:** get caught while swiping and while double-tapping. The results must stay up until you tap **Try again**.
7. **Portal:** without numbers, can you tell *warning*, *open* and *closing*? Did you ever miss a closing portal you thought was open?
8. **Screen:** notch and safe areas, browser toolbar showing and hiding, rotation lock, no accidental page scroll or zoom.
9. **Longer run (10 min):** any stutter, heat or slowdown.

## 5. Hook playtest sheet (small, uncoached)

Hand the phone over with one line ("It's a heist game, see how you do") and stay silent. Watch 3–5 players for 5–10 minutes each. For each player, mark Yes, No or Unsure, with a short note:

| Question | P1 | P2 | P3 | P4 | P5 |
|---|---|---|---|---|---|
| Understood the goal (steal, then escape through the portal) without help? | | | | | |
| Realised treasure creates gates? | | | | | |
| Used a gate to block the guard at least once? | | | | | |
| Deaths felt understandable ("I took a risky route", not "the controls did it")? | | | | | |
| Noticed the portal and went for it? | | | | | |
| Retried without being asked? | | | | | |
| Ever chose another treasure instead of escaping at once? | | | | | |
| What they said after their first death (quote) | | | | | |

Only propose map or treasure changes if several players show the same problem. Passing tests says nothing about fun.

## 6. Remaining release blockers

1. **No physical-phone testing at all.** That covers swipe accuracy, double-tap, accidental payments, portal readability, safe areas and performance.
2. **Sound on phones is unconfirmed.** You still reported no sound before this round. The Sound check message from your phone is needed.
3. **The public link still serves the old Greedlock build**, which has none of these fixes. Phone testers need the new build.
4. The hook questions are unanswered (no players observed).
5. (Minor, not blocking) treasure relocation inside tiny self-sealed pockets (§3).

## 7. Recommendation

**Ready for limited phone testing. Not ready for wider release.**
Evidence for limited testing:
- The restart bug is fixed and covered by tests and browser checks.
- 188 automated tests pass.
- The 720-scenario dynamic batch shows no soft-locks, no clipping, no double charges and no invalid portals or spawns.
- Ambience is quiet by default.

Evidence that wider release must wait: everything players touch (swipe feel, double-tap, sound, portal readability, performance) is untested on a real phone, phone sound is unconfirmed, and the hook is unmeasured.
