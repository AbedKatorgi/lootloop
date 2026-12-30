// Procedural audio: every sound is synthesised with the Web Audio API (no files, no network).
// The context is created only after a user gesture (browser autoplay rules). Two buses with separate
// volumes: effects and ambience. If Web Audio is missing or blocked, every call silently does nothing.

export interface AudioPrefs {
  muted: boolean;
  sfxVolume: number; // 0..1
  ambienceVolume: number; // 0..1
}

type Wave = OscillatorType;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  out: AudioNode | null = null; // final node before the speakers (for level checks)
  private sfx: GainNode | null = null;
  private amb: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private drone: { filter: BiquadFilterNode; gain: GainNode } | null = null;
  private tension = 0;
  private lastPlay = new Map<string, number>();
  private warmed = false;
  private ambienceOn = false; // only while a run is being played (not on title, pause or results)

  /** The optional ambience plays only during active play; it fades out on title, pause and results. */
  setAmbienceActive(on: boolean) {
    if (on === this.ambienceOn) return;
    this.ambienceOn = on;
    this.applyPrefs();
  }
  prefs: AudioPrefs = { muted: false, sfxVolume: 0.8, ambienceVolume: 0.5 };

  /** 'none' (not created yet / unsupported), 'running', 'suspended', 'interrupted' (iOS) or 'closed'. */
  get state(): string {
    return this.ctx ? this.ctx.state : 'none';
  }

  get ready() {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /**
   * Call from a user gesture. Safe to call repeatedly. On phones this must run on the gesture's END
   * (touchend / pointerup / click): Android Chrome and iOS Safari don't allow audio from touchstart.
   */
  unlock() {
    try {
      // iPhone (iOS 17+): play game sound like a media app, so the ring/silent switch doesn't mute it.
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session && session.type !== 'playback') session.type = 'playback';
      if (!this.ctx) {
        const Ctor = (window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as
          | typeof AudioContext
          | undefined;
        if (!Ctor) return;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        // Limiter: many overlapping cues (escape + shatter chain + record jingle) must never distort.
        const limiter = this.ctx.createDynamicsCompressor();
        limiter.threshold.value = -10;
        limiter.knee.value = 6;
        limiter.ratio.value = 12;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.15;
        this.master.connect(limiter).connect(this.ctx.destination);
        this.out = limiter;
        this.sfx = this.ctx.createGain();
        this.sfx.connect(this.master);
        this.amb = this.ctx.createGain();
        this.amb.connect(this.master);
        this.noiseBuf = this.makeNoise();
        this.applyPrefs();
        this.startAmbience();
      }
      // 'suspended' (not allowed yet / paused by us) or 'interrupted' (iOS: call, Siri, app switch)
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
      if (!this.warmed) {
        // iOS only really opens the audio output once something is played inside the gesture.
        const src = this.ctx.createBufferSource();
        src.buffer = this.ctx.createBuffer(1, 1, 22050);
        src.connect(this.ctx.destination);
        src.start(0);
        this.warmed = true;
      }
    } catch {
      this.ctx = null;
    }
  }

  /** Pause all sound (tab hidden, game paused); resume() restores it. */
  suspend() {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend().catch(() => {});
  }
  resume() {
    if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }

  applyPrefs() {
    if (!this.ctx || !this.master || !this.sfx || !this.amb) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.prefs.muted ? 0 : 1, t, 0.03);
    this.sfx.gain.setTargetAtTime(this.prefs.sfxVolume, t, 0.03);
    this.amb.gain.setTargetAtTime(this.ambienceOn ? this.prefs.ambienceVolume * 0.6 : 0, t, 0.1);
  }

  // ── building blocks ────────────────────────────────────────────────────────
  private makeNoise(): AudioBuffer {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  /** Avoid stacking the same sound many times in a few milliseconds. */
  private gate(key: string, minGap: number) {
    if (!this.ctx) return false;
    const t = this.ctx.currentTime;
    if (t - (this.lastPlay.get(key) ?? -1) < minGap) return false;
    this.lastPlay.set(key, t);
    return true;
  }

  private tone(freq: number, dur: number, o: { type?: Wave; vol?: number; at?: number; to?: number; attack?: number; bus?: GainNode } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + (o.at ?? 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
    const a = o.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.vol ?? 0.3, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(o.bus ?? this.sfx!);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, o: { vol?: number; at?: number; type?: BiquadFilterType; freq?: number; to?: number; q?: number; attack?: number } = {}) {
    if (!this.ready || !this.noiseBuf) return;
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + (o.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = o.type ?? 'bandpass';
    f.frequency.setValueAtTime(o.freq ?? 1000, t0);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
    f.Q.value = o.q ?? 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.vol ?? 0.3, t0 + (o.attack ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.sfx!);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.02);
  }

  // ── sounds ─────────────────────────────────────────────────────────────────
  /** Rising pitch with each steal in the room. */
  /** Settings → Test sound: a short, clearly audible chime, even when the game is muted. */
  testChime() {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    for (const [i, f] of [523, 659, 784].entries()) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t + i * 0.12);
      g.gain.linearRampToValueAtTime(0.35, t + i * 0.12 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.12 + 0.35);
      o.connect(g).connect(this.out ?? this.ctx.destination);
      o.start(t + i * 0.12);
      o.stop(t + i * 0.12 + 0.4);
    }
  }

  pickup(nth: number) {
    if (!this.gate('pickup', 0.03)) return;
    const base = 660 * Math.pow(2, Math.min(nth - 1, 14) / 12);
    this.tone(base, 0.12, { type: 'triangle', vol: 0.28 });
    this.tone(base * 1.5, 0.16, { type: 'triangle', vol: 0.22, at: 0.05 });
    this.tone(base * 3, 0.08, { type: 'sine', vol: 0.06, at: 0.05 });
  }

  legendary() {
    const notes = [523, 659, 784, 1047, 1319];
    notes.forEach((f, i) => this.tone(f, 0.45, { type: 'triangle', vol: 0.2, at: i * 0.055 }));
    this.noise(0.6, { type: 'highpass', freq: 6000, vol: 0.06, at: 0.05, attack: 0.08 });
  }

  gateSlam() {
    if (!this.gate('slam', 0.04)) return;
    this.tone(110, 0.22, { type: 'sine', vol: 0.5, to: 38 });
    this.noise(0.09, { freq: 2400, q: 3, vol: 0.22 });
    this.tone(180, 0.06, { type: 'square', vol: 0.06, to: 90 });
  }

  bribe() {
    [1568, 2093, 1760, 2637].forEach((f, i) => this.tone(f, 0.14, { type: 'sine', vol: 0.14, at: i * 0.045 }));
    this.noise(0.18, { type: 'highpass', freq: 5000, vol: 0.06 });
  }

  bribeLocked() {
    if (!this.gate('locked', 0.4)) return;
    this.tone(150, 0.16, { type: 'square', vol: 0.06 });
    this.tone(120, 0.18, { type: 'square', vol: 0.06, at: 0.1 });
  }

  /** One baton strike while the guard works on a gate. */
  guardStrike() {
    this.tone(160 + Math.random() * 30, 0.1, { type: 'triangle', vol: 0.22, to: 70 });
    this.noise(0.06, { freq: 1800, q: 4, vol: 0.12 });
  }

  guardBreak() {
    this.tone(90, 0.4, { type: 'sine', vol: 0.5, to: 30 });
    this.noise(0.35, { type: 'lowpass', freq: 3000, to: 300, vol: 0.35 });
    for (let k = 0; k < 4; k++) this.noise(0.05, { freq: 2500 + k * 700, q: 6, vol: 0.12, at: 0.04 + k * 0.05 });
  }

  dash() {
    if (!this.gate('dash', 0.1)) return;
    this.noise(0.22, { freq: 500, to: 3500, q: 1.5, vol: 0.22 });
  }

  skylightWarn() {
    this.tone(880, 0.25, { type: 'sine', vol: 0.18 });
    this.tone(1175, 0.35, { type: 'sine', vol: 0.18, at: 0.18 });
  }

  skylightOpen() {
    this.noise(0.7, { type: 'bandpass', freq: 400, to: 4000, q: 0.7, vol: 0.12, attack: 0.15 });
    this.tone(1319, 0.8, { type: 'sine', vol: 0.12, at: 0.1 });
    this.tone(1976, 0.7, { type: 'sine', vol: 0.07, at: 0.18 });
  }

  /** Short tick in the last seconds of an open skylight; higher as time runs out. */
  countdown(secondsLeft: number) {
    this.tone(secondsLeft <= 1 ? 1568 : 1175, 0.07, { type: 'square', vol: 0.07 });
  }

  skylightClose() {
    this.tone(523, 0.18, { type: 'sine', vol: 0.12, to: 330 });
  }

  escape(narrow: boolean) {
    const notes = narrow ? [392, 523, 659, 784, 1047] : [523, 659, 784, 1047];
    notes.forEach((f, i) => this.tone(f, 0.3, { type: 'triangle', vol: 0.22, at: i * 0.07 }));
    this.noise(0.5, { type: 'highpass', freq: 5000, vol: 0.05, at: 0.1, attack: 0.1 });
  }

  /** The room turning over: a soft whoosh and a low settle as the new room lands. */
  roomFlip(at = 0) {
    this.noise(0.55, { freq: 300, to: 2400, q: 0.8, vol: 0.14, at, attack: 0.2 });
    this.tone(196, 0.35, { type: 'sine', vol: 0.18, at: at + 0.6, to: 147 });
  }

  caught() {
    this.tone(330, 0.5, { type: 'sawtooth', vol: 0.16, to: 70 });
    this.tone(70, 0.35, { type: 'sine', vol: 0.5, to: 35 });
    this.noise(0.25, { type: 'lowpass', freq: 1500, vol: 0.25 });
  }

  newBest() {
    [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.35, { type: 'triangle', vol: 0.18, at: 0.25 + i * 0.09 }));
  }

  /** Results: an award or outfit unlocked this run (played once, however many there are). */
  award(at = 0.5) {
    [659, 880, 1319].forEach((f, i) => this.tone(f, 0.4, { type: 'triangle', vol: 0.16, at: at + i * 0.07 }));
    this.noise(0.4, { type: 'highpass', freq: 7000, vol: 0.04, at: at + 0.1, attack: 0.06 });
  }

  uiTap() {
    this.tone(1046, 0.05, { type: 'sine', vol: 0.08 });
  }

  /** Heartbeat thump pair (played by the caller at a rate that rises with danger). */
  heartbeat(strength: number) {
    const v = 0.12 + 0.28 * strength;
    this.tone(62, 0.12, { type: 'sine', vol: v, to: 45 });
    this.tone(58, 0.12, { type: 'sine', vol: v * 0.7, to: 42, at: 0.16 });
  }

  // ── ambience ──────────────────────────────────────────────────────────────
  // Optional ambience (off by default): a low, slowly breathing museum drone, tonal only (no noise).
  // Tension (0..1) opens the filter a little.
  private startAmbience() {
    if (!this.ctx || !this.amb || !this.noiseBuf) return;
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    const gain = ctx.createGain();
    gain.gain.value = 0.22;
    filter.connect(gain).connect(this.amb);
    for (const [f, type] of [
      [55, 'sine'],
      [55.4, 'triangle'],
      [82.4, 'sine'],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.connect(filter);
      o.start();
    }
    // slow breathing of the drone
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 0.08;
    lfo.connect(lfoGain).connect(gain.gain);
    lfo.start();
    // (The former looping "room air" noise layer was removed: players heard it as a constant shushing.)
    this.drone = { filter, gain };
  }

  /** 0 = calm, 1 = guard on top of you. Smoothly brightens and lifts the drone. */
  setTension(t: number) {
    if (!this.drone || !this.ctx) return;
    const v = Math.max(0, Math.min(1, t));
    if (Math.abs(v - this.tension) < 0.02) return;
    this.tension = v;
    const now = this.ctx.currentTime;
    this.drone.filter.frequency.setTargetAtTime(260 + 900 * v, now, 0.4);
  }
}

export const audio = new AudioEngine();
