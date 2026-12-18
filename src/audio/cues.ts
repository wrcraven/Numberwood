/**
 * Short sound cues (D71), made on the device with Web Audio (no recordings,
 * so the game stays small): a bright little bell run for a finished quest, a
 * longer one for the chapter, a soft low thump for the regulator, a wooden
 * click and a happy squeak for the flap and the moss carrier, and the
 * hedgehog's three-note chime. Quiet by design, never harsh, and off with
 * Settings > Sound effects. Original sounds.
 */
export type Cue = 'reward' | 'chapter' | 'thump' | 'flap' | 'squeak' | 'chime' | 'place';

export class Cues {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  enabled = true;
  /** what was asked to play (for tests; kept short) */
  readonly played: { cue: Cue; at: number }[] = [];

  /** Make the audio context from a user gesture (browsers refuse sound before one). Safe to call repeatedly. */
  unlock(): void {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.out = this.ctx.createGain();
        this.out.gain.value = 0.5;
        this.out.connect(this.ctx.destination);
      }
      void this.ctx.resume();
    } catch {
      /* sound is optional */
    }
  }

  suspend(on: boolean): void {
    if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume());
  }

  play(cue: Cue, strength = 1): void {
    this.played.push({ cue, at: Date.now() });
    if (this.played.length > 40) this.played.shift();
    if (!this.enabled || !this.ctx || !this.out || this.ctx.state === 'closed') return;
    const t = this.ctx.currentTime + 0.01;
    const s = Math.max(0.15, Math.min(1, strength));
    switch (cue) {
      case 'reward': return [659.25, 783.99, 1046.5].forEach((f, i) => this.bell(f, t + i * 0.11, 0.9, 0.22));
      case 'chapter': return [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => this.bell(f, t + i * 0.16, 1.6, 0.2));
      case 'chime': return [1174.7, 1568.0, 1396.9].forEach((f, i) => this.bell(f, t + i * 0.32, 1.2, 0.09));
      case 'thump': return this.thump(t, s);
      case 'flap': return this.click(t);
      case 'squeak': {
        this.squeak(t, 0.16);
        this.squeak(t + 0.2, 0.12);
        return;
      }
      case 'place': return this.click(t, 0.35);
    }
  }

  /** a soft bell: a sine with a quieter octave, struck and fading */
  private bell(freq: number, at: number, decay: number, level: number): void {
    const ctx = this.ctx!;
    for (const [mult, amp] of [[1, 1], [2, 0.25], [3.01, 0.08]] as const) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * mult;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(level * amp, at + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
      o.connect(g).connect(this.out!);
      o.start(at);
      o.stop(at + decay + 0.05);
    }
  }

  /** a low, round thump felt more than heard (pitch falls), weaker as the regulator calms */
  private thump(at: number, strength: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(95, at);
    o.frequency.exponentialRampToValueAtTime(42, at + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.55 * strength, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.6);
    o.connect(g).connect(this.out!);
    o.start(at);
    o.stop(at + 0.65);
  }

  /** a short wooden click: a burst of filtered noise */
  private click(at: number, level = 0.5): void {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * 0.05);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let seed = 7;
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      d[i] = ((seed / 2147483647) * 2 - 1) * Math.exp(-i / (len * 0.18));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1800;
    f.Q.value = 2.5;
    const g = ctx.createGain();
    g.gain.value = level;
    src.connect(f).connect(g).connect(this.out!);
    src.start(at);
  }

  /** a tiny happy squeak: a quick upward glide */
  private squeak(at: number, dur: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1300, at);
    o.frequency.exponentialRampToValueAtTime(2100, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.12, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(this.out!);
    o.start(at);
    o.stop(at + dur + 0.02);
  }
}
