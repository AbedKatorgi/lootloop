// Guard speed curve. All numbers live in config.ts.
//   ratio = base + roomCurve(room) + layout.guardBonus + perLoot × carried, capped at guardMaxRatio.
// Room 1 is the gentle introduction (no room bonus, longer start delay). The guard never matches the thief's dash.

import { CONFIG as C } from '../config';
import { layoutOf, type GameState } from './state';

/** Extra guard speed (fraction of thief speed) for a given 1-based room number. */
export function roomBonus(room: number): number {
  const curve = C.guardRoomCurve;
  const i = Math.max(0, room - 1);
  if (i < curve.length) return curve[i];
  return Math.min(C.guardRoomBonusMax, curve[curve.length - 1] + C.guardRoomBonusAfterCurve * (i - curve.length + 1));
}

export function guardRatio(s: GameState): number {
  const ratio = C.guardBaseRatio + roomBonus(s.room) + layoutOf(s).guardBonus + C.guardPerLoot * s.carried;
  return Math.max(0.3, Math.min(C.guardMaxRatio, ratio));
}

export const guardSpeed = (s: GameState) => C.thiefSpeed * guardRatio(s);

/** Pickups needed in this room before the first skylight (config table, capped). */
export function skylightPickupsNeeded(room: number): number {
  let need = C.skylightPickupsByRoom[0][1];
  for (const [from, n] of C.skylightPickupsByRoom) if (room >= from) need = n;
  return Math.min(need, C.skylightPickupCap);
}

/** Seconds of unbroken contact before a gate of this cost is paid automatically. */
export function bribeTimeFor(cost: number): number {
  let t = C.bribeTimeByCost[0][1];
  for (const [from, secs] of C.bribeTimeByCost) if (cost >= from) t = secs;
  return t;
}
