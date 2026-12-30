// ─────────────────────────────────────────────────────────────────────────────
// GREEDLOCK — every gameplay number lives here. Tune freely; the dev server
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

  // ── Dash ───────────────────────────────────────────────────────────────────
  dashSpeedMultiplier: 2.5, // dash speed = thiefSpeed × this
  dashDuration: 0.2, // seconds
  dashCooldown: 4.0, // seconds from the START of one dash until the next is allowed
  dashMinDirection: 0.3, // a dash needs input or current speed of at least this fraction of full to know its direction

  // ── Touch / pointer controls (pixels on screen) ────────────────────────────
  stickDeadZone: 7, // drags shorter than this = standing still
  stickRadius: 40, // drag length that means full speed; the stick origin follows your thumb past this
  stickAnalog: false, // false = any drag past the dead zone is full speed (snappier). true = speed scales with drag
  controlSensitivity: 1.0, // multiplies drag length before the dead zone / radius checks. >1 = more sensitive
  // Dash gesture: 'doubleTap' = lift your thumb and tap down again quickly while steering (approved default).
  // 'secondFinger' = tap anywhere with a second finger while steering. 'both' = either works.
  dashGesture: 'doubleTap' as 'doubleTap' | 'secondFinger' | 'both',
  doubleTapWindow: 0.25, // max seconds between lifting the thumb and touching down again
  doubleTapMaxDistance: 60, // max pixels between where the thumb lifted and where it lands again
  doubleTapMinSteer: 0.08, // the lifted touch must have been steering for at least this long (filters plain taps)

  // ── Treasure ───────────────────────────────────────────────────────────────
  treasureOnFloor: 3, // how many are kept on the floor
  treasurePickupRadius: 0.42, // thief centre must get this close to the treasure tile centre
  treasureMinDistance: 2, // never spawn closer than this many steps to the thief
  treasureMinGuardDistance: 2, // …or to the guard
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
  bribeTime: 0.5, // push into a gate continuously this long to bribe it (costs its value from CARRIED loot)
  bribeCueTime: 0.12, // first part of the push only shows a small cue; the progress ring appears after this
  bribeContactGap: 0.06, // how close to the gate face counts as pushing against it
  bribeMinInput: 0.3, // stick must point into the gate at least this hard
  gateSlamDelay: 0.1, // once the tile is fully clear, wait this long before the gate slams (re-entering resets it)

  // ── Guard ──────────────────────────────────────────────────────────────────
  guardRadius: 0.34,
  guardBaseRatio: 0.6, // room-1 speed as a fraction of thief speed
  // Extra speed by room number (index 0 = room 1). Front-loaded but easing off, so early rooms ramp up and late
  // rooms creep. After the list ends, each further room adds guardRoomBonusAfterCurve.
  guardRoomCurve: [0, 0.025, 0.05, 0.07, 0.085, 0.095, 0.105] as readonly number[],
  guardRoomBonusAfterCurve: 0.008,
  guardPerLoot: 0.006, // + this fraction per point of CARRIED loot (55 carried ≈ +0.33)
  guardMaxRatio: 0.95, // hard cap as a fraction of thief speed (never matches the dash)
  guardStartDelay: 1.0, // grace before he moves at the start of each room…
  guardStartDelayFirstRoom: 1.6, // …and a little more in room 1 of a run
  guardBreakTime: 3.0, // seconds to break a gate when no open route exists
  guardRecoverTime: 0.6, // pause after breaking a gate before pursuit resumes
  guardStuckTime: 0.5, // if he barely moves for this long while walking, he re-plans from his tile centre
  catchForgiveness: 0.08, // overlap needed before you're caught (bigger = more forgiving)

  // ── Skylight (the exit) ────────────────────────────────────────────────────
  skylightAfterTreasures: 3, // first appears after this many steals in the current room
  skylightWarnTime: 2.0, // warning before it opens
  skylightOpenTime: 6.0, // open window
  skylightClosedTime: 8.0, // closed before it warns again somewhere else
  skylightFarFraction: 0.6, // prefer edge tiles at least this fraction of the farthest reachable edge distance
  skylightReachFraction: 0.75, // …that you could reach within warn + this fraction of the open time at full speed
  skylightThiefLead: 2, // …and prefer tiles you reach at least this many steps before the guard (-1 = off). Phase 5, D34
  skylightRetryTime: 0.5, // if no valid tile exists, look again after this long
  narrowEscapeDistance: 2.0, // guard within this many tiles when you escape → "NARROW ESCAPE!" (visual only)
  escapeTransitionTime: 0.9, // seconds of gate-shatter + count-up between rooms (simulation paused meanwhile)
  escapeShatterStagger: 0.06, // seconds between each gate shattering in the chain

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
