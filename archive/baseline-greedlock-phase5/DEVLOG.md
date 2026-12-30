# Greedlock dev log

Three running lists: **changes**, **decisions** (with reasons), and **known issues**. Newest phase first.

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
