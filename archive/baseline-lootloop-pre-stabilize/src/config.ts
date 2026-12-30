// ─────────────────────────────────────────────────────────────────────────────
// LOOTLOOP — every gameplay number lives here. Tune freely; the dev server
// reloads on save.
// Units: distances in TILES (1 = one floor square), times in SECONDS,
// speeds in TILES PER SECOND, unless a comment says otherwise.
// ─────────────────────────────────────────────────────────────────────────────

export const CONFIG = {
  // ── Arena ──────────────────────────────────────────────────────────────────
  cols: 9, // room width in tiles
  rows: 15, // room height in tiles

  // ── Thief movement ─────────────────────────────────────────────────────────
  thiefSpeed: 4.2, // top running speed
  thiefRadius: 0.32, // collision circle (corridors are 1.0 wide)
  thiefAccelTime: 0.06, // seconds from standstill to full speed (short = snappy, long = floaty)
  thiefStopTime: 0.04, // seconds from full speed to standstill after release
  laneAssist: 3.0, // tiles/s the thief is nudged to the centre of a corridor and round corners. 0 = off

  // ── Swipe steering ─────────────────────────────────────────────────────────
  // Swipe (or press an arrow key) to set a direction; the thief keeps running that way until a wall stops
  // them or you swipe again. Reversing is always instant. A turn with no opening yet is remembered briefly.
  turnBufferTime: 0.35, // seconds a too-early turn waits for an opening before it is dropped
  cornerTolerance: 0.34, // tiles: how far off a lane centre (early or late) a turn is still accepted
  // (After an off-centre turn the thief finishes the distance to the junction centre at running speed, then turns.)

  // ── Dash ───────────────────────────────────────────────────────────────────
  dashSpeedMultiplier: 2.5, // dash speed = thiefSpeed × this
  dashDuration: 0.2, // seconds
  dashCooldown: 4.0, // seconds from the START of one dash until the next is allowed
  dashMinDirection: 0.3, // a dash needs input or current speed of at least this fraction of full to know its direction

  // ── Touch / pointer gestures (CSS pixels on screen) ────────────────────────
  swipeMinDistance: 16, // finger travel that counts as a swipe (recognised mid-move, before the finger lifts).
  //   Keep the finger down and swipe again to turn again.
  swipeFlickDistance: 10, // a shorter, fast movement also counts (a flick)…
  swipeFlickSpeed: 450, // …if the finger moved at least this fast (CSS px per second). Slow wobble never turns
  swipeAxisRatio: 1.3, // a swipe this close to diagonal (|long| / |short| below this) waits for more travel…
  swipeAmbiguousMax: 32, // …up to this distance (px), then the longer axis wins
  controlSensitivity: 1.0, // multiplies finger travel before the swipe check. >1 = shorter swipes are enough
  tapMaxTime: 0.25, // a tap is a touch shorter than this…
  tapSlop: 14, // …that moves less than this
  // Dash gesture: 'doubleTap' = two quick taps, dashes in the current running direction (approved default).
  // 'secondFinger' = tap with a second finger while the first is down. 'both' = either works.
  dashGesture: 'doubleTap' as 'doubleTap' | 'secondFinger' | 'both',
  doubleTapWindow: 0.3, // max seconds between the first tap lifting and the second tap landing
  doubleTapMaxDistance: 70, // max pixels between the two taps

  // ── Joystick (alternative scheme, Settings → Controls) ─────────────────────
  // Floating stick: drag anywhere, release to stop. Dash: lift the thumb and re-tap quickly while steering
  // (or a second finger, per the dash gesture setting).
  stickDeadZone: 7, // drags shorter than this = standing still
  stickRadius: 40, // drag length that means full speed; the stick origin follows your thumb past this
  stickAnalog: false, // false = any drag past the dead zone is full speed (snappier). true = speed scales with drag
  joystickRetapWindow: 0.25, // max seconds between lifting the thumb and touching down again
  joystickRetapMaxDistance: 60, // max pixels between where the thumb lifted and where it lands again
  joystickRetapMinSteer: 0.08, // the lifted touch must have been steering this long (filters plain taps)
  controlScheme: 'swipe' as 'swipe' | 'joystick', // default for new players

  // ── Treasure ───────────────────────────────────────────────────────────────
  treasureOnFloor: 3, // how many are kept on the floor
  treasurePickupRadius: 0.42, // thief centre must get this close to the treasure tile centre
  treasureMinDistance: 2, // never spawn closer than this many steps to the thief
  treasureMinGuardDistance: 2, // …or to the guard
  treasurePreferredDistance: 4, // prefer spawns at least this many steps from the thief (relaxed if none), so a
  //   replacement doesn't land next to you and chain into instant pickups (LootLoop D40)
  treasureSmallPocket: 16, // if the thief has sealed themselves into fewer reachable tiles than this…
  treasureSmallPocketMax: 1, // …keep at most this many treasures inside; the rest wait outside (bribe out to reach them)
  treasureChokeWeight: 5, // spawn weight for true chokepoints (tiles that split the room if blocked)
  treasureCorridorWeight: 2.5, // spawn weight for 1-wide corridor tiles
  treasureOpenWeight: 1, // spawn weight for everything else
  treasureRecentPenalty: 0.25, // weight multiplier for tiles used by the last few spawns in this room (avoids repeats)
  treasureRecentMemory: 6, // how many recent spawn tiles to remember
  // Optional floor mix (OFF by default — see DEVLOG D17: in simulation it shortened runs ~30% in every variant tried).
  //   'safe' = keep at least one SAFER pickup (you reach it clearly before the guard)
  //   'both' = also keep one RISKIER pickup (the guard is as close or closer)
  treasureKeepMix: false as false | 'safe' | 'both',
  treasureSaferMinDistance: 4, // a SAFER pickup is also at least this many steps away (so its gate doesn't box you in)
  // Value of the Nth treasure stolen in a room = N (1, 2, 3 …). Core rule, not tunable.

  // ── Legendary treasure ─────────────────────────────────────────────────────
  // Worth legendaryMultiplier × the current treasure value. Takes one ordinary slot. Its gate has its full value.
  // The NEXT treasure value still only goes up by 1 (6 → legendary 18 → next ordinary is 7).
  legendaryMultiplier: 3,
  legendaryChance: 0.12, // chance that an eligible spawn is legendary
  legendaryMinTakenInRoom: 2, // no legendary until this many steals in the current room (no early-room ambush)
  legendaryMinSpawnGap: 4, // at least this many ordinary spawns between legendaries
  legendaryMinThiefDistance: 3, // spawns at least this many steps from the thief…
  legendaryMinGuardDistance: 3, // …and from the guard, so it's never an instant grab or an instant trap
  legendaryChokeBonus: 2, // extra weight multiplier toward chokepoints/corridors (interesting spots)

  // ── Gates & bribing ────────────────────────────────────────────────────────
  // Keep running into a gate and it is paid automatically (from CARRIED loot) after this much unbroken contact,
  // by cost: [lowest cost, seconds]. Swiping any other way cancels; nothing is paid until the time completes.
  bribeTimeByCost: [[1, 0.3], [4, 0.5], [8, 0.7], [15, 0.9]] as readonly (readonly [number, number])[],
  bribeCueTime: 0.08, // first part of the contact only shows a small cue; the progress ring appears after this
  bribeContactGap: 0.06, // how close to the gate face counts as pushing against it
  bribeAlignTolerance: 0.2, // tiles: the thief must be this close to square-on to the gate (no glancing payments)
  bribeMinInput: 0.3, // stick must point into the gate at least this hard
  gateSlamDelay: 0.1, // once the tile is fully clear, wait this long before the gate slams (re-entering resets it)

  // ── Guard ──────────────────────────────────────────────────────────────────
  guardRadius: 0.34,
  guardBaseRatio: 0.6, // room-1 speed as a fraction of thief speed
  // Extra speed by room number (index 0 = room 1). Front-loaded but easing off, so early rooms ramp up and late
  // rooms creep. After the list ends, each further room adds guardRoomBonusAfterCurve.
  guardRoomCurve: [0, 0.025, 0.05, 0.07, 0.085, 0.095, 0.105] as readonly number[],
  guardRoomBonusAfterCurve: 0.008,
  guardRoomBonusMax: 0.15, // room speed stops rising here (about room 13); later challenge comes from maps and
  //   skylight thresholds, not endless speed. Carried loot still adds pressure up to guardMaxRatio.
  guardPerLoot: 0.006, // + this fraction per point of CARRIED loot (55 carried ≈ +0.33)
  guardMaxRatio: 0.95, // hard cap as a fraction of thief speed (never matches the dash)
  guardStartDelay: 1.0, // orientation grace: seconds before he moves after a room appears (after the flip)…
  guardStartDelayFirstRoom: 1.6, // …and a little more in room 1 of a run
  guardBreakTime: 3.0, // seconds to break a gate when no open route exists
  guardRecoverTime: 0.6, // pause after breaking a gate before pursuit resumes
  guardStuckTime: 0.5, // if he barely moves for this long while walking, he re-plans from his tile centre
  catchForgiveness: 0.08, // overlap needed before you're caught (bigger = more forgiving)

  // ── Skylight (the exit) ────────────────────────────────────────────────────
  // Pickups (treasures collected, NOT their value) needed in a room before the first skylight warning.
  // [first room number, pickups needed]; a legendary counts as one pickup; bribes and guard breaks don't
  // reduce progress; progress resets in each new room; once reached, the skylight keeps cycling all room.
  skylightPickupsByRoom: [
    [1, 3],
    [3, 4],
    [5, 5],
    [7, 6],
    [9, 7],
    [12, 8],
    [15, 9],
    [18, 10],
  ] as readonly (readonly [number, number])[],
  skylightPickupCap: 10, // provisional cap (compare 8 vs 10 in phone playtests before changing)
  skylightWarnTime: 2.0, // warning before it opens
  skylightOpenTime: 6.0, // open window
  skylightClosingCue: 2.0, // last seconds of the open window: shutters slide in and the ring turns amber and blinks (no numbers on screen)
  skylightClosedTime: 8.0, // closed before it warns again somewhere else
  skylightFarFraction: 0.6, // prefer edge tiles at least this fraction of the farthest reachable edge distance
  skylightReachFraction: 0.75, // …that you could reach within warn + this fraction of the open time at full speed
  skylightThiefLead: 2, // …and prefer tiles you reach at least this many steps before the guard (-1 = off). Phase 5, D34
  skylightRetryTime: 0.5, // if no valid tile exists, look again after this long
  narrowEscapeDistance: 2.0, // guard within this many tiles when you escape → "NARROW ESCAPE!" (visual only)
  // Escape transition (the simulation is frozen throughout; loot is banked on the escape tick, once).
  escapeBankHold: 0.3, // seconds showing the banked amount before the room turns over
  escapeFlipTime: 0.8, // the whole room turns over as one panel (approved range 0.7–0.9)
  escapeCalmFadeTime: 0.35, // reduced-motion mode: a short cross-fade instead of the flip

  // ── Procedural rooms (src/layouts/generator.ts, src/core/rooms.ts) ─────────
  // Every room after the first is generated from a seed (run seed + room number) out of designed pieces,
  // then validated statically and by a quick pickup/gate stress run. Failing that, a hand-made room is used.
  mapGen: {
    enabled: true, // false = rotate the five hand-made rooms (the old behaviour)
    introRooms: 2, // rooms this gentle: always symmetric, an extra open hall, no dead ends or chokepoints
    fullComplexityRoom: 12, // the profile below is reached gradually by this room, then holds
    wallsIntro: [36, 42] as readonly [number, number], // wall tiles (the hand-made rooms have 40–52)
    wallsLate: [44, 52] as readonly [number, number],
    minLoopsIntro: 14, // alternative routes (hand-made rooms: 4–22)
    minLoopsLate: 5,
    maxDeadEndsLate: 4, // hand-made rooms: 0–4
    maxCutsLate: 6, // tiles that split the room if blocked (hand-made: 0–8)
    minGuardStartSteps: 16, // guard spawns this many steps or more from the thief (hand-made: 18–24)
    minEdgeFloor: 16, // floor tiles on the outer edge (skylight spots)…
    minEdgeTop: 6, // …with at least this many in the top half
    minDifference: 14, // consecutive rooms must differ in at least this many tiles
    maxAttempts: 40, // candidates tried before falling back to a hand-made room
    maxStressChecks: 6, // of those, how many may run the (more expensive) pickup/gate stress test
    stressPickups: 12, // the stress test collects this many treasures…
    stressMaxForcedBribes: 1, // …and fails if the thief had nothing reachable more often than this
  },

  // ── Soft-lock fail-safe ────────────────────────────────────────────────────
  // If the thief is boxed in (no open route to any treasure or skylight, can't afford any gate around them)
  // AND the guard has no way to make progress toward them, then after this many seconds the cheapest gate
  // bounding the thief's pocket opens for free. No loot is gained, lost or banked. See DEVLOG.md.
  failsafeDelay: 6.0,

  // ── Simulation ─────────────────────────────────────────────────────────────
  fixedStep: 1 / 60, // physics tick
  maxFrameTime: 0.1, // clamp long frames (tab switches) so nothing tunnels

  // ── Flow ───────────────────────────────────────────────────────────────────
  restartLockout: 0.35, // ignore taps this long after being caught so a held thumb doesn't skip the end screen
  hintDuration: 5.0, // seconds a first-run hint stays up (unless you do the thing)
} as const;

export type Config = typeof CONFIG;
