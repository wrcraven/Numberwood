/**
 * Background music, synthesized live with Web Audio (no audio files, no
 * network). Mood: a moonlit woodland, a little spooky but warm and moving:
 * D minor with a bright raised 7th at each turnaround, a music-box melody
 * with echoes, soft pads, a plucked bass "heartbeat", hushed ticks, and now
 * and then a gliding owl-whistle. The melody varies each time round from a
 * seeded generator, so it does not loop note-for-note.
 */

const BPM = 78;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
const LOOKAHEAD = 0.25;

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

// chord roots and tones (MIDI), one chord per bar; 8-bar progression
// Dm | Bb | Gm | A(7) | Dm | F | Gm/C... | A
const PROGRESSION: readonly { root: number; tones: readonly number[] }[] = [
  { root: 38, tones: [62, 65, 69] }, // Dm
  { root: 34, tones: [58, 62, 65] }, // Bb
  { root: 43, tones: [62, 67, 70] }, // Gm
  { root: 45, tones: [61, 64, 69] }, // A (C# is the bright raised 7th of D minor)
  { root: 38, tones: [62, 65, 69] }, // Dm
  { root: 41, tones: [60, 65, 69] }, // F
  { root: 36, tones: [60, 64, 67] }, // C
  { root: 45, tones: [61, 64, 67] }, // A7
];
// melody scale: D natural minor across two octaves, plus C# used over A chords
const SCALE = [74, 76, 77, 79, 81, 82, 84, 86, 88, 89];

export class Music {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus: GainNode | null = null;
  private echo: DelayNode | null = null;
  private reverb: ConvolverNode | null = null;
  private timer = 0;
  private nextBar = 0;
  private bar = 0;
  private seed = 0x9e3779b9;
  private volume = 0.6;
  private ducked = false;
  private quiet = false;
  private playing = false;

  /** Start (or resume) from a user gesture. Safe to call repeatedly. */
  start(): void {
    try {
      if (!this.ctx) this.build();
      void this.ctx!.resume();
      if (this.playing) return;
      this.playing = true;
      this.nextBar = this.ctx!.currentTime + 0.1;
      this.timer = window.setInterval(() => this.schedule(), 60);
      this.applyGain(0.6);
    } catch {
      /* audio is optional */
    }
  }

  stop(): void {
    this.playing = false;
    window.clearInterval(this.timer);
    this.applyGain(0.2);
  }

  /** pause while the page is hidden */
  suspend(on: boolean): void {
    if (!this.ctx) return;
    void (on ? this.ctx.suspend() : this.playing ? this.ctx.resume() : Promise.resolve());
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.volume === 0) this.stop();
    this.applyGain(0.3);
  }

  /** softer under speech */
  duck(on: boolean): void {
    this.ducked = on;
    this.applyGain(0.25);
  }

  /** softer while the child is thinking about a question */
  setQuiet(on: boolean): void {
    this.quiet = on;
    this.applyGain(0.8);
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  private applyGain(time: number): void {
    if (!this.ctx || !this.master) return;
    const target = this.playing ? this.volume * 0.32 * (this.ducked ? 0.35 : 1) * (this.quiet ? 0.55 : 1) : 0;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(target, now, time / 3);
  }

  private build(): void {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);
    this.bus = ctx.createGain();
    this.bus.connect(this.master);
    // a soft room: generated decaying noise impulse
    this.reverb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 2.8);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    }
    this.reverb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.45;
    this.reverb.connect(wet).connect(this.master);
    this.bus.connect(this.reverb);
    // music-box echo (dotted eighth), feeding the room
    this.echo = ctx.createDelay(1);
    this.echo.delayTime.value = BEAT * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const echoLp = ctx.createBiquadFilter();
    echoLp.type = 'lowpass';
    echoLp.frequency.value = 2600;
    this.echo.connect(echoLp).connect(fb).connect(this.echo);
    echoLp.connect(this.bus);
  }

  private rand(): number {
    // xorshift32
    let s = this.seed;
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    this.seed = s;
    return s / 4294967296;
  }

  private schedule(): void {
    if (!this.ctx || !this.playing) return;
    while (this.nextBar < this.ctx.currentTime + LOOKAHEAD + BAR) {
      this.scheduleBar(this.bar, this.nextBar);
      this.nextBar += BAR;
      this.bar++;
    }
  }

  private scheduleBar(n: number, t: number): void {
    const chord = PROGRESSION[n % PROGRESSION.length]!;
    const section = Math.floor(n / 8) % 4; // 0 intro (sparse), 1 theme, 2 variation, 3 theme
    this.pad(chord.tones, t, BAR);
    // bass heartbeat: root on 1, fifth-ish pickup on the "and" of 3
    this.pluck(midi(chord.root), t, 0.9, 0.5);
    if (section > 0) this.pluck(midi(chord.root + 7), t + BEAT * 2.5, 0.45, 0.25);
    // hushed ticks on the off-beats
    if (section > 0) for (let b = 0; b < 4; b++) this.tick(t + BEAT * (b + 0.5), b % 2 ? 0.05 : 0.08);
    // a soft low drum each bar from the second section, like a far-off heartbeat
    if (section > 0) this.thump(t, 0.35);
    // melody: a fixed opening motif, then seeded variations
    if (section === 0 && n % 2 === 0) this.motif(chord, t, 0.6);
    else if (section > 0) this.melody(chord, t, n, section);
    // every 8 bars, an owl-whistle glide in the distance
    if (n % 8 === 6) this.whistle(t + BEAT * 1.5);
  }

  private motif(chord: { tones: readonly number[] }, t: number, vel: number): void {
    const [a, b, c] = chord.tones;
    const notes = [c! + 12, b! + 12, a! + 12, b! + 12];
    notes.forEach((m, i) => this.bell(midi(m), t + i * BEAT * 0.5, vel * (i === 0 ? 1 : 0.75)));
  }

  private melody(chord: { tones: readonly number[] }, t: number, n: number, section: number): void {
    const chordTones = chord.tones.map((x) => x + 12);
    const raised = chord.tones.includes(61);
    const scale = SCALE.map((m) => (raised && m === 84 ? 85 : m));
    // rhythm cells (in eighths); varied per section so it keeps moving
    const cells = section === 2 ? [[0, 1, 2, 3, 4, 6], [0, 2, 3, 4, 6, 7]] : [[0, 2, 3, 4, 6], [0, 3, 4, 5, 6]];
    const cell = cells[n % 2]!;
    let idx = scale.indexOf(chordTones[Math.floor(this.rand() * chordTones.length)]!);
    if (idx < 0) idx = 3;
    for (const [i, e] of cell.entries()) {
      // strong beats land on chord tones; others step through the scale
      const strong = e % 4 === 0;
      const note = strong ? chordTones[Math.floor(this.rand() * 3)]! : scale[Math.max(0, Math.min(scale.length - 1, (idx += this.rand() < 0.5 ? -1 : 1)))]!;
      this.bell(midi(note), t + e * BEAT * 0.5, (strong ? 0.75 : 0.5) * (i === cell.length - 1 ? 0.8 : 1));
    }
  }

  // ------------------------------------------------------------- instruments

  private bell(freq: number, t: number, vel: number): void {
    const ctx = this.ctx!;
    const car = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const amp = ctx.createGain();
    car.type = 'sine';
    mod.type = 'sine';
    car.frequency.value = freq;
    mod.frequency.value = freq * 3.5; // inharmonic shimmer: music box / celesta
    modGain.gain.setValueAtTime(freq * 1.2, t);
    modGain.gain.exponentialRampToValueAtTime(freq * 0.05, t + 0.6);
    mod.connect(modGain).connect(car.frequency);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(0.16 * vel, t + 0.006);
    amp.gain.exponentialRampToValueAtTime(0.0005, t + 1.6);
    car.connect(amp);
    amp.connect(this.bus!);
    amp.connect(this.echo!);
    car.start(t);
    mod.start(t);
    car.stop(t + 1.7);
    mod.stop(t + 1.7);
  }

  private pad(tones: readonly number[], t: number, dur: number): void {
    const ctx = this.ctx!;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.linearRampToValueAtTime(1100, t + dur * 0.5);
    lp.frequency.linearRampToValueAtTime(600, t + dur);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(0.05, t + 0.9);
    amp.gain.setValueAtTime(0.05, t + dur - 0.3);
    amp.gain.linearRampToValueAtTime(0.0001, t + dur + 0.6);
    lp.connect(amp).connect(this.bus!);
    for (const m of tones) {
      for (const det of [-7, 6]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = midi(m - 12);
        o.detune.value = det;
        o.connect(lp);
        o.start(t);
        o.stop(t + dur + 0.7);
      }
    }
  }

  private pluck(freq: number, t: number, vel: number, len: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.exponentialRampToValueAtTime(180, t + len);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(0.22 * vel, t + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0005, t + len + 0.4);
    o.connect(lp).connect(amp).connect(this.master!);
    o.start(t);
    o.stop(t + len + 0.5);
  }

  private noise(): AudioBufferSourceNode {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    return src;
  }

  private tick(t: number, vel: number): void {
    const ctx = this.ctx!;
    const src = this.noise();
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 5200;
    hp.Q.value = 1.4;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(vel, t);
    amp.gain.exponentialRampToValueAtTime(0.0005, t + 0.06);
    src.connect(hp).connect(amp).connect(this.bus!);
    src.start(t);
    src.stop(t + 0.08);
  }

  private thump(t: number, vel: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.25);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(0.4 * vel, t + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0005, t + 0.45);
    o.connect(amp).connect(this.master!);
    o.start(t);
    o.stop(t + 0.5);
  }

  private whistle(t: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(midi(81), t);
    o.frequency.exponentialRampToValueAtTime(midi(86), t + 0.35);
    o.frequency.exponentialRampToValueAtTime(midi(79), t + 1.1);
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    vib.frequency.value = 5.5;
    vibGain.gain.value = 9;
    vib.connect(vibGain).connect(o.frequency);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(0.045, t + 0.25);
    amp.gain.exponentialRampToValueAtTime(0.0005, t + 1.3);
    o.connect(amp);
    amp.connect(this.reverb!);
    amp.connect(this.echo!);
    o.start(t);
    vib.start(t);
    o.stop(t + 1.4);
    vib.stop(t + 1.4);
  }
}
