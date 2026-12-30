// First heist: a short playable introduction in one hand-made room. It teaches, in order:
// swipe to move → treasure leaves a gate → gates block the guard → push into a gate to pay through it →
// dash → escape banks loot. Cues appear only at the moment they matter and step aside once done.
//
// The room is built so the lessons happen by playing, not reading:
//  - the first treasure sits in the only corridor out of the start area, so its gate seals the way back;
//  - the second treasure is placed behind that gate, so the only way to it is to pay through;
//  - the guard sleeps until the thief is back in the open gallery with that treasure (the start area is a dead
//    end: waking him earlier would trap a new player), then chases for the last treasure and the escape.
// Nothing here changes normal runs: the simulation only reads `script` when this room is played.

import type { GameEvent, GameState, TutorialScript } from '../core/state';
import type { LayoutDef } from '../layouts/museums';

export const INTRO_LAYOUT: LayoutDef = {
  name: 'First Heist',
  theme: 'relics',
  guardBonus: 0,
  rows: [
    '.........',
    '.##.#.##.',
    '.........',
    '.#.###.#.',
    '.........',
    '.##.#.##.',
    '.........',
    '####.####',
    '####.####',
    '####.####',
    '#.......#',
    '#.##.##.#',
    '#.......#',
    '#.#...#.#',
    '#...T...#',
  ],
};

const COLS = 9;
const at = (c: number, r: number) => r * COLS + c;
/** Treasure 1 in the corridor (its gate seals the start area), 2 behind that gate, 3 in the gallery, away from the guard. */
export const INTRO_TREASURES = [at(4, 8), at(1, 12), at(8, 4)];
/** The gallery (open loops) starts above this row; the guard wakes once the thief is back up here. */
export const GALLERY_ROW = 7;
export const INTRO_SCRIPT: TutorialScript = { tiles: INTRO_TREASURES, floor: 1 };

export type IntroStep = 'move' | 'grab' | 'gate' | 'guardGates' | 'pay' | 'collect' | 'back' | 'chase' | 'escape' | 'done';
export type Scheme = 'swipe' | 'joystick';

/** How long the "gates block the guard" lesson stays up before the payment lesson. */
export const GUARD_LESSON_TIME = 3.5;
/** Steps (tiles) at which an awake guard counts as close enough to suggest a dash. */
export const DASH_SUGGEST_DIST = 4;

export interface IntroActions {
  wakeGuard?: boolean; // the app sets the guard's start delay (he sleeps until the payment lesson is done)
  complete?: boolean; // escaped: the introduction is finished
}

export class Intro {
  step: IntroStep = 'move';
  dashed = false;
  paid = false;
  private t = 0; // time in the current step
  private dashCue = false; // the dash cue is showing (an aside during 'chase' / 'escape')
  private retryNote = false; // a payment was started and abandoned: say "keep pushing"

  constructor(public scheme: Scheme = 'swipe') {}

  private go(step: IntroStep) {
    this.step = step;
    this.t = 0;
  }

  /** Feed every simulation event of the intro room. */
  event(e: GameEvent): IntroActions {
    switch (e.type) {
      case 'pickup':
        if (this.step === 'move' || this.step === 'grab') this.go('gate');
        else if (this.step === 'collect' || this.step === 'pay') this.go('back');
        break;
      case 'gateClose':
        if (this.step === 'gate') this.go('guardGates');
        break;
      case 'bribeCancelled':
        if (this.step === 'pay') this.retryNote = true;
        break;
      case 'bribe':
        if (!this.paid) {
          this.paid = true;
          if (this.step === 'pay') this.go('collect');
        }
        break;
      case 'dash':
        this.dashed = true;
        this.dashCue = false;
        break;
      case 'skylightWarn':
        if (this.step !== 'done') this.go('escape');
        break;
      case 'escape':
        this.go('done');
        return { complete: true };
    }
    return {};
  }

  /** Once per frame while playing. `guardSteps` is the guard's path distance to the thief (or -1). */
  tick(dt: number, s: GameState, guardSteps: number): IntroActions {
    this.t += dt;
    if (this.step === 'move' && s.thiefMoved) this.go('grab');
    if (this.step === 'guardGates' && this.t >= GUARD_LESSON_TIME) this.go('pay');
    // The gate is gone without a payment (the soft-lock failsafe opened it): move on.
    if (this.step === 'pay' && !s.gates.size && !s.pending.length) this.go('collect');
    if (this.step === 'back' && s.thief.y < GALLERY_ROW) {
      this.go('chase');
      return { wakeGuard: true };
    }
    if (!this.dashed && this.paid && guardSteps >= 0 && guardSteps <= DASH_SUGGEST_DIST && s.thief.dashCd <= 0) this.dashCue = true;
    return {};
  }

  /** The cue line to show right now, or '' for none. */
  cue(): string {
    const swipe = this.scheme === 'swipe';
    const dash = swipe ? 'Double-tap to dash: a quick burst of speed.' : 'Lift and re-tap to dash: a quick burst of speed.';
    switch (this.step) {
      case 'move':
        return swipe ? 'Swipe up to start running.' : 'Drag up anywhere to start running.';
      case 'grab':
        return 'Grab the gold ◆';
      case 'gate':
        return 'Keep going. The spot you stole from turns into a gate.';
      case 'guardGates':
        return 'Gates block the guard too: he has to go the long way round or stop to break them.';
      case 'pay':
        return this.retryNote
          ? 'Keep pushing until the gate opens. It costs the number on it.'
          : swipe
            ? 'More gold is behind your gate. Run into the gate and keep pushing to pay through.'
            : 'More gold is behind your gate. Push into the gate and hold to pay through.';
      case 'collect':
        return 'Paid! Now grab the gold.';
      case 'back':
        return 'Head back up. The guard is about to wake up…';
      case 'chase':
        return this.dashCue ? dash : 'He’s awake! Grab the last gold and keep away from him.';
      case 'escape':
        return this.dashCue ? dash : 'A way out is opening! Reach the light to bank everything you carry.';
      case 'done':
        return '';
    }
  }
}
