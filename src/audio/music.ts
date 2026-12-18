/**
 * Background music: an original orchestral waltz ("Lanterns in the Hollow"),
 * composed in scripts/music/compose.py and rendered offline with real
 * instrument samples (FluidR3 GM soundfont, MIT licence). The game ships the
 * rendered file and plays it from the device; nothing is streamed.
 * The file loops seamlessly (its reverb tail is folded onto its start).
 */
import themeUrl from '../assets/audio/theme.m4a?url';

/** Read an asset URL into bytes; the single-file preview inlines assets as data: URLs. */
/** voice packs of the hosted preview, fetched once each (see scripts/inline-preview.ts) */
const packs = new Map<string, Promise<string[]>>();

function base64Bytes(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export async function loadBytes(url: string): Promise<ArrayBuffer> {
  // hosted preview: "voicepack:<file>:<index>" is one clip of a JSON pack beside the page
  if (url.startsWith('voicepack:')) {
    const [, file = '', index = '0'] = url.split(':');
    let pack = packs.get(file);
    if (!pack) {
      pack = fetch(file).then((res) => {
        if (!res.ok) throw new Error(`audio ${res.status}`);
        return res.json() as Promise<string[]>;
      });
      pack.catch(() => packs.delete(file));
      packs.set(file, pack);
    }
    const clip = (await pack)[Number(index)];
    if (clip === undefined) throw new Error(`no clip ${url}`);
    return base64Bytes(clip);
  }
  if (url.startsWith('data:')) return base64Bytes(url.slice(url.indexOf(',') + 1));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`audio ${res.status}`);
  return res.arrayBuffer();
}

export class Music {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffer: AudioBuffer | null = null;
  private loading: Promise<void> | null = null;
  private source: AudioBufferSourceNode | null = null;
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
      this.applyGain(0.6);
      this.loading ??= this.load();
      void this.loading.then(() => this.begin());
    } catch {
      /* audio is optional */
    }
  }

  stop(): void {
    this.playing = false;
    this.applyGain(0.4);
    const src = this.source;
    this.source = null;
    if (src && this.ctx) {
      try {
        src.stop(this.ctx.currentTime + 1.2);
      } catch {
        /* already stopped */
      }
    }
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

  private begin(): void {
    if (!this.playing || this.source || !this.ctx || !this.buffer || !this.master) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    src.loop = true;
    src.connect(this.master);
    src.start();
    this.source = src;
  }

  private async load(): Promise<void> {
    try {
      const bytes = await loadBytes(themeUrl);
      this.buffer = await this.ctx!.decodeAudioData(bytes);
    } catch {
      /* music is optional; play on in silence */
    }
  }

  private applyGain(time: number): void {
    if (!this.ctx || !this.master) return;
    const target = this.playing ? this.volume * 0.9 * (this.ducked ? 0.4 : 1) * (this.quiet ? 0.55 : 1) : 0;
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
  }
}
