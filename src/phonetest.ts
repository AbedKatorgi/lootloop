// Phone playtest log. Open the game with ?phonetest and play normally: the results screen then shows
// what the controls recognised and how gate payments and portals went, with a Copy button so the
// numbers can be pasted into a message. Nothing is sent anywhere; it lives only in this tab.

import type { GameEvent, GameState } from './core/state';
import { stepsFromThief } from './core/spawning';
import type { GestureStats } from './input/gestures';

export const phoneTestEnabled = typeof location !== 'undefined' && new URLSearchParams(location.search).has('phonetest');

interface Log {
  runs: number;
  turnsNow: number;
  turnsReverse: number;
  turnsBuffered: number;
  turnsExpired: number;
  dashes: number;
  payments: number;
  paymentsByMomentum: number; // last swipe wasn't aimed at this gate from close by: possibly accidental
  paidLoot: number;
  paymentsCancelled: number;
  cancelledAfterHalf: number; // cancelled when more than half done: hesitated, or nearly paid by mistake?
  cantAfford: number;
  portalsOpened: number;
  escapes: number;
  portalClosedNearby: number; // portal closed while the thief was 1–6 steps away (missed it?)
  caughtWhilePortalOpen: number;
  caughtCarrying: number[];
}

const log: Log = {
  runs: 0, turnsNow: 0, turnsReverse: 0, turnsBuffered: 0, turnsExpired: 0, dashes: 0, payments: 0, paymentsByMomentum: 0,
  paidLoot: 0, paymentsCancelled: 0, cancelledAfterHalf: 0, cantAfford: 0, portalsOpened: 0, escapes: 0,
  portalClosedNearby: 0, caughtWhilePortalOpen: 0, caughtCarrying: [],
};

export function noteEvent(e: GameEvent, s: GameState) {
  if (!phoneTestEnabled) return;
  switch (e.type) {
    case 'turn':
      if (e.how === 'now') log.turnsNow++;
      else if (e.how === 'reverse') log.turnsReverse++;
      else if (e.how === 'buffered') log.turnsBuffered++;
      else log.turnsExpired++;
      break;
    case 'dash':
      log.dashes++;
      break;
    case 'bribe':
      log.payments++;
      log.paidLoot += e.value;
      if (!e.swipedInto) log.paymentsByMomentum++;
      break;
    case 'bribeCancelled':
      log.paymentsCancelled++;
      if (e.progress > 0.5) log.cancelledAfterHalf++;
      break;
    case 'bribeLocked':
      log.cantAfford++;
      break;
    case 'skylightOpen':
      log.portalsOpened++;
      break;
    case 'skylightClose': {
      const d = stepsFromThief(s, e.tile);
      if (d >= 1 && d <= 6) log.portalClosedNearby++;
      break;
    }
    case 'escape':
      log.escapes++;
      break;
    case 'caught':
      log.runs++;
      log.caughtCarrying.push(e.carried);
      if (s.sky.phase === 'open') log.caughtWhilePortalOpen++;
      break;
  }
}

export function report(g: GestureStats, scheme: string, ua: string, viewport: string, extra: string[] = []): string {
  return [
    `LootLoop phone test · ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
    `Device: ${ua}`,
    `Viewport: ${viewport} · controls: ${scheme}`,
    `Runs finished: ${log.runs} · escapes: ${log.escapes} · portals opened: ${log.portalsOpened}`,
    `Touches: ${g.touches} · swipes: ${g.swipes} · taps: ${g.taps} · double-taps: ${g.doubleTaps} · near-miss double-taps: ${g.nearMissDoubleTaps} · unclear touches: ${g.unclear}${g.secondFingerDashes ? ` · second-finger dashes: ${g.secondFingerDashes}` : ''}`,
    `Turns: immediate ${log.turnsNow} · reversals ${log.turnsReverse} · waited for opening ${log.turnsBuffered} · expired ${log.turnsExpired}`,
    `Dashes: ${log.dashes}`,
    `Gate payments: ${log.payments} (${log.paidLoot} loot) · by momentum ${log.paymentsByMomentum} · cancelled ${log.paymentsCancelled} (${log.cancelledAfterHalf} after half-way) · can't afford ${log.cantAfford}`,
    `Portal closed with thief 1–6 steps away: ${log.portalClosedNearby} · caught while portal open: ${log.caughtWhilePortalOpen}`,
    `Loot lost per capture: ${log.caughtCarrying.join(', ') || '—'}`,
    ...extra,
  ].join('\n');
}
