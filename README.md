# LootLoop

Portrait, one-thumb museum-heist arcade game (formerly *Greedlock*). TypeScript, Vite and Canvas 2D; no engine, no backend, plays offline.

**Play:** https://abedkatorgi.github.io/lootloop/ (published automatically from `main` by [.github/workflows/publish.yml](.github/workflows/publish.yml): type-check, tests, single-file build, GitHub Pages).

**On a phone:** open the link, then add it to the home screen for a full-screen app with its own icon that also plays offline.
- iPhone / iPad (Safari): Share → Add to Home Screen.
- Android (Chrome): ⋮ menu → Add to Home screen (or Install app).
The app updates itself: whenever the phone is online it loads the latest published version.
**Current stage: release candidate 1.0.0-rc.1** (progression release). It adds a playable first heist, Tokens earned from escapes, 12 awards, a Wardrobe with 18 cosmetics in three slots, and safer saves with export/import. Physical-phone and new-player testing are the open items; see [RELEASE.md](RELEASE.md). Changes and measurements: [DEVLOG.md](DEVLOG.md).

*The name LootLoop has not been checked for trademarks, domains or app-store availability.*

## How to play
- **Steer (default: Swipe):** swipe up, down, left or right anywhere on the board. The thief keeps running after you lift your finger, until a wall or gate stops them or you swipe again. Swipe a little before a junction and the turn happens at the opening (it waits 0.35 s, then is dropped). Reversing is instant.
- **Dash:** double-tap anywhere. You dash the way you're running (nothing happens if you're standing still). 2.5× speed for 0.2 s, 4 s cooldown; the DASH ✓ chip shows when it's ready.
- **Steal:** each treasure is worth one more than the last in this room. Its spot becomes a gate once you've left it.
- **Gates:** run into a gate and stay against it to pay its number from the loot you carry. A ring fills over the gate: 0.3 s for costs 1–3, 0.5 s for 4–7, 0.7 s for 8–14, 0.9 s for 15+. Swipe any other way to cancel — nothing is paid until the ring completes. Banked loot is never spent.
- **Legendary:** a big pale-gold treasure is worth 3× the current value, but its gate costs just as much, and carrying it makes the guard faster.
- **Portal:** after enough steals in a room (3 in rooms 1–2, rising to 10 from room 18; not shown on screen) a portal starts cycling: a brief “Portal opening” warning as its glass gathers light (2 s), open with a draining ring (6 s), then shutters slide in and the ring turns amber as it closes; closed 8 s, then again. An arrow beside the thief points to it. Reach it while open to bank everything you carry.
- **New room:** “+N banked”, then the whole room flips over and shows the next room and museum. The thief waits for your first swipe; the guard doesn't start until you move.
- **Caught:** you lose what you carry. Your score is your banked loot.
- **Pause:** the pause button. Pause shows the room, museum and run seed. Pausing stops the thief.
- **Settings:** Controls (Swipe or Joystick), swipe sensitivity, dash gesture, reduced motion, left-handed layout, mute, volumes, vibration.
- **Joystick (alternative):** drag to move, let go to stop; dash by lifting and re-tapping quickly.
- **First heist:** new players start with a short practice room that teaches all of the above by playing. Skip it from the HUD; replay it from Settings.
- **Tokens and the Wardrobe:** each escape earns Tokens, credited immediately; being caught takes none back. Spend them on outfits, loot bags and dash trails; they're looks only and never change play. Awards give one-time Tokens; three prestige outfits are earned only by feats. Catalog: [CATALOG.md](CATALOG.md). Economy: [ECONOMY.md](ECONOMY.md).
- **Home:** Pause → Home (or Home on the results screen) returns to the title screen for the Wardrobe, Awards and Settings. Leaving mid-run ends that run; Tokens already earned stay.
- **Saves:** progress lives in this browser. Settings → Save data shows an export code you can keep and import later ([SAVES.md](SAVES.md)).

## Run it
Prerequisite: Node.js 18 or newer (LTS from nodejs.org).

```bash
cd ~/Desktop/greedlock
npm install          # first time only
npm run dev          # development server, reloads when files change
```
Open http://localhost:5173 on this computer.

**On your phone (same Wi-Fi):** keep `npm run dev` running and open the `Network:` address it prints, e.g. `http://10.0.0.124:5173`.
- Both devices must be on the same network, not a guest network.
- If macOS asks whether Node may accept incoming connections, click Allow. If you clicked Deny before, re-enable it in System Settings → Network → Firewall → Options.

**Only one dev server can run at a time.** If you see "Found another Vite dev process", it's already running: just open the address. Press Ctrl+C in its terminal to stop it.

## Other commands
| Command | What it does |
|---|---|
| `npm test` | Runs the automated tests (286) |
| `npm run catalog` | Regenerates CATALOG.md (items and awards) from the code |
| `npm run economy` | Economy model: pacing per skill level, restart farming, candidate formulas (see ECONOMY.md) |
| `npm run batch` | Dynamic map batch: 120 seeds × early/middle/late rooms × live/stress, rule checks every tick; writes `reports/mapbatch-results.json` (`SEEDS=300 npm run batch` for more). See [TESTING-REPORT.md](TESTING-REPORT.md) |
| `npm run build` | Type-checks and builds a production version into `dist/` |
| `npm run preview` | Serves the production build (also on your Wi-Fi) |
| `npm run share` | Builds `LootLoop.html`: the whole game in one file, works offline (also what a shared link serves) |
| `npm run sim` | Headless balance simulation: simple bots play 200 runs (`SIM_RUNS=500 npm run sim` for more) and reports run length, rooms, event counts and invariants (no clipping, no stuck guard) |
| `npm run playtest` | Phase 5 playtest harness: novice, ordinary and skilled bots, 300 runs each. Reports run length, deaths per room, skylight and treasure fairness, dash use. Try changes without editing files: `PT_OVERRIDE='{"guardPerLoot":0.004}' npm run playtest`. `PT_START_ROOM=18` starts every run in room 18 (skylight threshold checks) |
| `npx vitest run -c scripts/vitest.sim.config.ts --silent=false scripts/rooms.sim.ts` | Procedural room report: fallback rate, generation time, difficulty by room, sample rooms |

## Tune the game
Every gameplay number is in [`src/config.ts`](src/config.ts), with comments: speeds, dash, gate timings, guard curve, portal timings (`skylight…`), spawn weights, controls. Control tuning: `swipeMinDistance` (16 px), `swipeFlickDistance` / `swipeFlickSpeed` (10 px at ≥ 450 px/s), `tapMaxTime` / `tapSlop` (0.25 s / 14 px), `doubleTapWindow` / `doubleTapMaxDistance` (0.3 s / 70 px), `turnBufferTime` (0.35 s), `cornerTolerance` (0.34 tile), `bribeTimeByCost`, `bribeAlignTolerance` (0.2 tile), `skylightClosingCue` (2 s), `controlScheme` (default `swipe`). Save the file and the dev server reloads. Map generation settings are under `mapGen` in the same file. The room generator is [`src/layouts/generator.ts`](src/layouts/generator.ts); the five hand-made rooms in [`src/layouts/museums.ts`](src/layouts/museums.ts) (`#` wall, `.` floor, `T` thief start) are the fallback when no generated candidate passes.

**Reproducing a room:** the pause screen shows `Run seed N · room R`. Open the game with `?seed=N` to replay that run's exact rooms (add `&debug` for `window.__gl`).

## Project layout
```
src/config.ts            all tunable numbers
src/core/                pure game rules (no DOM): state, grid, collision, pathfinding, spawning, difficulty, game (tick order)
src/layouts/generator.ts seeded room generator (building blocks, profiles, checks)
src/layouts/museums.ts   the five hand-made rooms (fallbacks) + validation
src/core/rooms.ts        picks each room: theme bag, generation attempts, stress test, fallback
src/input/               gestures.ts (swipe + double-tap recogniser), joystick.ts (alternative scheme), controls.ts (DOM wiring)
src/phonetest.ts         ?phonetest log shown on the results screen
src/rendering/           theme.ts (palettes), room.ts (pre-drawn room), sprites.ts (characters, gates…), fx.ts (particles), renderer.ts
src/audio/               audio.ts (procedural sound + ambience), director.ts (events → sound), haptics.ts
src/perf.ts              adaptive resolution for slow devices
src/settings.ts          player preferences
src/storage/records.ts   personal records on this device
src/cosmetics/           catalog.ts (items), economy.ts (Token formula, awards), progress.ts (save v2, reward steps, export/import)
src/ui/                  wardrobe.ts, awards.ts, savedata.ts (screens)
src/tutorial/intro.ts    the first heist (room, lessons, cues)
src/main.ts              screens, HUD, pause, loop
tests/                   automated tests: rules, Phase 2 features, Phase 4 audio/settings/quality, Phase 5 edge cases, LootLoop (thresholds, flip banking, procedural rooms, touch sequences, clustering)
scripts/                 share build, bots (bot.ts), playtest, map batch, economy model, catalog generator
archive/                 the original prototype, and the Greedlock Phase 5 baseline (source + single-file build)
```
Desktop testing only (not shown to players): arrow keys / WASD turn, Space dashes, Esc or P pauses.

Dev server only: add `?debug` to expose `window.__gl` for automated playtesting, or `?dev` to try the Wardrobe with test Tokens on a separate save. Release builds remove both.

**Phone playtest log:** open the game with `?phonetest` (e.g. `http://<your-mac>:5173/?phonetest`). After each capture, the results screen lists what the controls recognised (swipes, taps, double-taps, near misses), turns that waited or expired, gate payments (and how many happened by momentum or were cancelled), and portals that closed with you nearby. Tap *Copy test log* to paste it into a message. Nothing is sent anywhere.
