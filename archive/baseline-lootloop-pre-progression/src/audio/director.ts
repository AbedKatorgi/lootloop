// Turns game events and the live state into sound and haptics. One-shot events map to one sound;
// continuous cues (baton strikes, countdown ticks, heartbeat, ambience tension) are driven per frame.

import type { GameEvent, GameState } from '../core/state';
import { audio } from './audio';
import { buzz, HAPTIC } from './haptics';

export function soundForEvent(e: GameEvent, s: GameState) {
  switch (e.type) {
    case 'pickup':
      if (e.legendary) {
        audio.legendary();
        buzz([...HAPTIC.legendary]);
      } else {
        audio.pickup(s.takenThisRoom);
        buzz(HAPTIC.pickup);
      }
      break;
    case 'gateClose':
      audio.gateSlam();
      buzz(HAPTIC.gateSlam);
      break;
    case 'bribe':
      audio.bribe();
      buzz(HAPTIC.bribe);
      break;
    case 'bribeLocked':
      audio.bribeLocked();
      break;
    case 'dash':
      audio.dash();
      buzz(HAPTIC.dash);
      break;
    case 'guardBreak':
      audio.guardBreak();
      buzz(HAPTIC.guardBreak);
      break;
    case 'skylightWarn':
      audio.skylightWarn();
      buzz([...HAPTIC.portalOpening]);
      break;
    case 'skylightOpen':
      audio.skylightOpen();
      buzz(HAPTIC.portalOpen);
      break;
    case 'skylightClose':
      audio.skylightClose();
      break;
    case 'escape':
      audio.escape(e.narrow);
      buzz([...HAPTIC.escape]);
      break;
    case 'caught':
      audio.caught();
      buzz([...HAPTIC.caught]);
      break;
    case 'failsafe':
      audio.uiTap();
      break;
  }
}

/** Continuous cues. Call once per rendered frame while a run is on screen. */
export class SoundDirector {
  private strikeT = 0;
  private beatT = 0;
  private lastCount = -1;

  reset() {
    this.strikeT = 0;
    this.beatT = 0;
    this.lastCount = -1;
    audio.setTension(0);
  }

  update(s: GameState, dt: number, active: boolean) {
    if (!active || s.caught) {
      audio.setTension(0);
      return;
    }
    // baton strikes while the guard works on a gate
    if (s.guard.breaking >= 0) {
      this.strikeT -= dt;
      if (this.strikeT <= 0) {
        audio.guardStrike();
        this.strikeT = 0.34;
      }
    } else this.strikeT = 0;

    // countdown ticks in the last 3 seconds of an open skylight
    if (s.sky.phase === 'open') {
      const sec = Math.ceil(s.sky.t);
      if (sec <= 3 && sec !== this.lastCount && sec > 0) audio.countdown(sec);
      this.lastCount = sec;
    } else this.lastCount = -1;

    // heartbeat + ambience tension as the guard closes in
    const awake = s.guard.delay <= 0;
    const d = Math.hypot(s.thief.x - s.guard.x, s.thief.y - s.guard.y);
    const danger = awake ? Math.max(0, Math.min(1, 1 - d / 3.5)) : 0;
    audio.setTension(danger * 0.8 + Math.min(0.2, s.carried / 200));
    if (danger > 0) {
      this.beatT -= dt;
      if (this.beatT <= 0) {
        audio.heartbeat(danger);
        this.beatT = 0.95 - 0.5 * danger;
      }
    } else this.beatT = 0;
  }
}
