// Adaptive quality: lowers the canvas resolution cap one step (2 → 1.5 → 1) when a device keeps running
// under ~25 fps while playing. A steady 30 fps (iOS Low Power Mode, throttled browser panes) is a display
// cap rather than a struggling device, so it never triggers a drop. Very long gaps (tab in background,
// debugger) are ignored.
export class QualityGovernor {
  cap = 2;
  private frames = 0;
  private slow = 0;
  constructor(
    private window = 180,
    private slowMs = 40,
  ) {}

  /** Feed one frame interval (ms). Returns true when the cap just changed. */
  sample(intervalMs: number, playing: boolean): boolean {
    if (!playing || intervalMs > 250) return false;
    this.frames++;
    if (intervalMs > this.slowMs) this.slow++;
    if (this.frames < this.window) return false;
    const drop = this.slow > this.frames * 0.6 && this.cap > 1;
    this.frames = 0;
    this.slow = 0;
    if (!drop) return false;
    this.cap = this.cap > 1.5 ? 1.5 : 1;
    return true;
  }
}
