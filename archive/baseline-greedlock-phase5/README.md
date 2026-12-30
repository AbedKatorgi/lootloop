# Greedlock

Mobile-first museum-heist arcade game. TypeScript, Vite and Canvas 2D; no engine, no backend.
**Current stage: Phase 5 complete** (core gameplay, legendary treasure, escape transitions, themed museum art, HUD and menus, procedural sound and ambience, haptics, accessibility, mobile polish, bot-measured balancing). Human playtesting is the remaining open item. See [DEVLOG.md](DEVLOG.md) for changes, decisions and known issues.

## How to play
- **Steer:** drag anywhere on the screen. Release to stop. On a keyboard, use WASD or the arrow keys.
- **Dash:** while steering, lift your thumb and tap down again quickly. On a keyboard, press Space. The dash has a 4s cooldown.
- **Steal:** each treasure is worth one more than the last in this room. Its spot becomes a gate once you've left it.
- **Bribe:** push into a gate for half a second to pay its number from the loot you carry.
- **Legendary:** a big pale-gold treasure is worth 3× the current value, but its gate costs just as much, and carrying it makes the guard faster.
- **Gold numbers:** a gate whose number sits on a gold disc is one you can afford to bribe right now.
- **Escape:** after 3 steals a skylight starts cycling (2s warning, 6s open, 8s closed). Reach it while it's open to bank everything you carry.
- **Caught:** if the guard catches you, you lose what you carry. Your score is your banked loot.
- **Pause:** the pause button, or Esc or P.
- **Settings** (title or pause screen): reduced motion, steering sensitivity, dash gesture, left-handed layout, mute, sound-effects and ambience volume, vibration (Android).
- **Sound** starts after your first tap (browser rule). On iPhone, the silent switch also mutes the game. A heartbeat means the guard is close.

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
| `npm test` | Runs the automated tests (108) |
| `npm run build` | Type-checks and builds a production version into `dist/` |
| `npm run preview` | Serves the production build (also on your Wi-Fi) |
| `npm run share` | Builds `Greedlock.html`: the whole game in one file (also what the shared link serves) |
| `npm run sim` | Headless balance simulation: simple bots play 200 runs (`SIM_RUNS=500 npm run sim` for more) and reports run length, rooms, event counts and invariants (no clipping, no stuck guard) |
| `npm run playtest` | Phase 5 playtest harness: novice, ordinary and skilled bots, 300 runs each. Reports run length, deaths per room, skylight and treasure fairness, dash use. Try changes without editing files: `PT_OVERRIDE='{"guardPerLoot":0.004}' npm run playtest` |

## Tune the game
Every gameplay number is in [`src/config.ts`](src/config.ts), with comments: speeds, dash, gate timings, guard curve, skylight timings, spawn weights, controls. Save the file and the dev server reloads. Room layouts are in [`src/layouts/museums.ts`](src/layouts/museums.ts) (`#` wall, `.` floor, `T` thief start) and are checked automatically when the game starts.

## Project layout
```
src/config.ts            all tunable numbers
src/core/                pure game rules (no DOM): state, grid, collision, pathfinding, spawning, difficulty, game (tick order)
src/layouts/museums.ts   the five rooms + validation
src/input/               gestures.ts (pure, testable joystick + dash recogniser), controls.ts (DOM wiring)
src/rendering/           theme.ts (palettes), room.ts (pre-drawn room), sprites.ts (characters, gates…), fx.ts (particles), renderer.ts
src/audio/               audio.ts (procedural sound + ambience), director.ts (events → sound), haptics.ts
src/perf.ts              adaptive resolution for slow devices
src/settings.ts          player preferences
src/storage/records.ts   personal records on this device
src/main.ts              screens, HUD, pause, loop
tests/                   automated tests: rules, Phase 2 features, Phase 4 audio/settings/quality, Phase 5 edge cases
scripts/                 share build, balance simulation, playtest harness
archive/                 the original prototype, for comparison
```
Add `?debug` to the URL to expose `window.__gl` for automated playtesting.
