# LootLoop 1.0.0-rc.1: release candidate report (2026-12-29)

## Recommendation

**This is a release candidate for testing on your own phone and with a few new players. Wider release is not recommended yet.**

Everything that can be checked in code or a browser is done and passing. Three acceptance items from spec §16 need people and phones, and nobody has done them yet. They are **blockers**:

1. **Supported-phone testing.** Not done; no physical phone was available to me. Owner checklist: [`PHONE-TEST.md`](PHONE-TEST.md).
2. **The first-heist intro working without coaching.** Not observed with a real new player.
3. **Initial play evidence for the progression targets.** The model is built, but no human play has been timed. The game now records local pacing data (Awards screen, `?phonetest` log) to collect it.

## Release acceptance (spec §16)

| Criterion | Status | Evidence |
|---|---|---|
| Important control and accounting bugs resolved | **Met for the tested cases** | 286 automated tests; browser checks in Phases 3–6; no open control or accounting bug |
| Saves and purchases survive the tested interruption cases | **Met** | Reload before and after a reward or purchase, a failed write, a corrupt save, a backup restore, two tabs, rapid clicks (A + B); see [`SAVES.md`](SAVES.md) |
| No known critical soft-lock | **Met** (on a sample) | Map batch: 120 seeds, 360 rooms, 720 scenarios; no soft-lock and no fail-safe failure. 6 minor treasure-placement cases are known and predate this work (below). A sample doesn't prove every map |
| Cosmetics preserve gameplay clarity | **Met in automated and browser checks** | Contrast and colour-distance tests for every outfit on all 10 floor colours; cosmetics can't be imported by gameplay code; identical replays. Not yet seen on a phone |
| First-heist intro works without coaching | **Not shown: blocker** | Lessons verified by simulated play (A) and keyboard play (B). Needs uncoached players (P) |
| Progression targets have a documented model and initial play evidence | **Half met** | Model and assumptions in [`ECONOMY.md`](ECONOMY.md). **No human play evidence yet** |
| Supported-phone testing complete, or its absence named as a blocker | **Absence named as a blocker** | [`PHONE-TEST.md`](PHONE-TEST.md) |
| No development-only economy shortcuts in normal UI | **Met** | `?dev` (test Tokens) and `?debug` (console hook) exist only on the dev server. Production builds compile them out and strip the dev buttons. Checked: `LootLoop.html?dev&debug` has no dev buttons, no `__gl`, and uses the real save |

## Deliverables

| Deliverable | Where |
|---|---|
| Playable build | [`LootLoop.html`](LootLoop.html): one self-contained file (`npm run share`). Also `dist/` (`npm run build`) |
| Maintainable source | `src/`, organised as `core/` (rules, simulation), `input/`, `rendering/`, `audio/`, `cosmetics/`, `ui/`, `tutorial/`, `storage/`. See [`README.md`](README.md) |
| Art-direction reference | [`ART-DIRECTION.md`](ART-DIRECTION.md); dev-only visual review at `artreview.html` (not part of the build) |
| Item and achievement catalog | [`CATALOG.md`](CATALOG.md), generated from the code (`npm run catalog`) |
| Centralised configuration | Gameplay: `src/config.ts`. Economy: `src/cosmetics/economy.ts`. Items: `src/cosmetics/catalog.ts` |
| Migration and save documentation | [`SAVES.md`](SAVES.md) |
| Reproducible tests | `npm test` (286), `npm run batch` (maps), `npm run playtest`, `npm run economy` (all seeded) |
| Economy model with assumptions | [`ECONOMY.md`](ECONOMY.md) |
| Test matrix and results | Below. Earlier gameplay detail: [`TESTING-REPORT.md`](TESTING-REPORT.md); phase records: [`PROGRESSION-PLAN.md`](PROGRESSION-PLAN.md) |
| Known issues and recommendation | This file |

## Test matrix (spec §15)

Labels: **A** automated rule test · **B** browser interaction test (desktop browser, portrait viewport; **not** a phone) · **P** physical phone · **—** not tested.

### Gameplay regression

| Area | Label | Result |
|---|---|---|
| Treasure and legendary arithmetic | A | Pass |
| Gates form only after the thief clears them | A | Pass |
| Payment time boundaries 3/4, 7/8, 14/15 (0.3 / 0.5 / 0.7 / 0.9 s) | A | Pass |
| Cancellation, insufficient funds | A | Pass |
| Guard breaks a gate during payment | A | Pass |
| Dash collision and cooldown (2.5×, 0.2 s, 4 s) | A | Pass |
| Portal thresholds and cycle (2 / 6 / 8 s) | A | Pass |
| Banking exactly once; capture accounting | A + B | Pass |
| Fresh input after transitions; pause, focus loss, resume | A + B | Pass |
| Restart only through Try again | A + B | Pass |
| Normal runs unchanged by progression and intro hooks (identical seeded replays) | A | Pass |

### Maps and guard

| Area | Label | Result |
|---|---|---|
| 120 seeds × early, middle and late bands × live and stress scenarios, with dynamic pickups, gates, payments and guard play | A | Pass, except 6 known minor cases (below) |
| Fallback generation, reachable portals, gate-breaking, recovery, soft-lock fail-safe | A | Pass |

### Economy and achievements

| Area | Label | Result |
|---|---|---|
| Formula examples (shipped per-room formula and the original spec formula) | A | Pass |
| Incremental escape payouts; no double award at game over | A + B | Pass |
| Welcome grant and every award exactly once; definitions and boundaries | A | Pass |
| Wallet totals; exact prices (total 11,460) | A | Pass |
| Double-click and rapid purchase | B | Pass (one charge for a triple-click) |
| Reload just before or after a reward or purchase | A + B | Pass |
| Save migration, checksum, backup recovery | A | Pass |
| Export/import validation and confirmation | A + B | Pass |
| Two tabs | A | Pass (simultaneous writes within the same instant can't be fully excluded; see SAVES.md) |
| Restart-farming check | Model | Spec formula failed (+53–60 %); per-room formula switched on (−21 to −24 %) |
| Pacing against the 15–30 h target | Model | Estimated, **not confirmed by human play** |

### Cosmetics

| Area | Label | Result |
|---|---|---|
| Equip and persist; preview; purchase | A + B | Pass |
| Identical collision and movement | A | Pass |
| Readability on all five themes (ten floor colours) | A + B | Pass |
| Reduced motion (still preview, calmer trails) | B | Pass |
| Legibility at phone sizes | B (375×667 viewport) | Pass in a viewport. **Not on a phone** |
| Draw costs (outfits 26–36 µs, bags 19–40 µs, trails 11–63 µs, desktop) | B | Measured on desktop only |

### First heist and results

| Area | Label | Result |
|---|---|---|
| Room valid; payment can't be skipped; guard sleeps in the dead end | A | Pass |
| Lesson order and wording for both control schemes | A | Pass |
| Played by keyboard to the chase; capture restarts the room | B | Pass |
| Ending (reached by script), no rewards from the intro, Skip, Replay | B | Pass |
| Results order, personal-best line, outfit preview | B | Pass |

### Physical phones and players

| Area | Label | Result |
|---|---|---|
| iOS Safari, Android Chrome, a modest device | P | **— Not tested (blocker)** |
| Swipes, double-taps, one hand, accidental payments | P | **— Not tested** |
| Safe areas, browser toolbars, background and resume, storage persistence | P | **— Not tested** |
| Audio activation, interruptions, mix by ear | P | **— Not tested** |
| Heat, frame pacing over long sessions | P | **— Not tested**. The `?phonetest` log now records frame timing |
| Uncoached players (spec §15 list) | People | **— Not tested (blocker)** |

**Supported-device baseline (proposed, unverified):**
- iPhone with iOS 16+ on Safari; Android 10+ on current Chrome.
- 2 GB RAM or more; screens 360×640 CSS px or larger.
- Target: 60 fps. The renderer lowers its resolution cap on slow frames.

## Known issues and limitations

**Gameplay**

- **Treasure placement (minor, predates this work):** in 6 of 720 batch scenarios, a treasure stayed outside a tiny pocket the thief had sealed itself into, until the next gate change or pickup. The thief could always pay out cheaply; it's not a soft-lock. Details are in TESTING-REPORT.md. A small fix (re-check on the forming-gate tick) was left out so gameplay stays unchanged.

**Saves**

- Progress lives only in this browser. Clearing site data, private windows, or Safari's storage cleanup after about 7 days without a visit (unless the game is added to the Home Screen) erase it. Settings → Save data warns about this and offers an export code.
- Saves are **not tamper-proof**: the checksum catches accidents, not edits. That's acceptable only because nothing involves real money.

**Economy**

- The per-room formula (your Phase 6 decision) has regular players earning about 1.46× what the spec formula paid.
- The catalog may come sooner than 15–30 h. That's unconfirmed until real runs are timed, and a single multiplier can adjust it later.
- Prestige awards came quickly for good bots, and The Untouchable came early for every bot, because bots rarely pay gates. Real difficulty for people is unknown.

**Unchecked by ear or on a phone**

- Audio, including the new award chime, hasn't been listened to.
- The 375×667 checks were done in a desktop browser viewport, not on a phone.

**Not updated (on purpose)**

- The public Claude artifact link still shows the pre-progression build. I didn't update it without your go-ahead.
- The earlier Netlify Drop upload was temporary and unclaimed.

## Development flags

| Flag | In release builds | Purpose |
|---|---|---|
| `?dev` | **Removed** | Test Tokens on a separate save (dev server only) |
| `?debug` | **Removed** | Console access for automated browser checks (dev server only) |
| `?phonetest` | Kept | Shows a copyable gesture, run-length and frame-timing log on the results screen. Read-only; changes no rewards |
| `?seed=N` | Kept | Replays a specific run layout. It's the same game, with no economy advantage |

## Build and verify

```bash
npm install
npm test             # 286 automated tests
npm run build        # dist/ (type-check + production build)
npm run share        # LootLoop.html, single file
npm run batch        # map batch (≈35 s)
npm run economy      # economy model (≈1 min)
npm run catalog      # regenerate CATALOG.md
```
