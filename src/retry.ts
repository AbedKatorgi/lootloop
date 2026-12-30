// Restart safety for the results screen. Only the explicit "Try again" button restarts, and only with a
// gesture (touch, click or key press) that BEGAN after the results appeared. A thumb that was swiping or
// double-tapping when the thief was caught can't restart the run by lifting over the button, and gameplay
// taps, swipes or keys never restart at all. Pure (times are passed in) so it can be unit-tested.

export class RetryGuard {
  private shownAt = Infinity; // when the results screen became visible (ms)
  private lastStart = -Infinity; // when the most recent fresh touch / press began (ms)

  /** A touch, mouse press or (non-repeat) key press began. */
  inputStarted(t: number) {
    this.lastStart = t;
  }

  /** The results screen just appeared. */
  show(t: number) {
    this.shownAt = t;
  }

  hide() {
    this.shownAt = Infinity;
  }

  /** May an activation of "Try again" restart the run now? */
  allows(): boolean {
    return Number.isFinite(this.shownAt) && this.lastStart >= this.shownAt;
  }
}
