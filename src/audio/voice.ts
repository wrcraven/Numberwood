/**
 * Read-aloud with the browser's on-device speech voices (Web Speech API).
 * No network voices are requested and no text leaves the device by this
 * code; which voices exist depends on the phone or computer. Each speaker
 * gets its own voice where several are installed, plus its own pitch and
 * pace, so characters sound different even with a single voice.
 */

export interface VoiceProfile {
  /** 0–2; 1 is the voice's natural pitch */
  readonly pitch: number;
  /** 0.1–10; 1 is normal pace */
  readonly rate: number;
  /** preferred voice-name fragments, best first (matched case-insensitively) */
  readonly prefer: readonly string[];
}

/** Speaker ids: story NPC ids, plus 'narrator' for places, questions and help. */
export const VOICE_PROFILES: Readonly<Record<string, VoiceProfile>> = {
  // warm storyteller: calm, a little slow, clear
  narrator: { pitch: 1.0, rate: 0.92, prefer: ['Ava', 'Samantha', 'Serena', 'Karen', 'Moira', 'Google UK English Female', 'Libby', 'Sonia', 'Aria', 'Jenny'] },
  // the beaver inventor: lively, quick, slightly deeper
  npc_inventor: { pitch: 0.82, rate: 1.06, prefer: ['Daniel', 'Arthur', 'Oliver', 'Google UK English Male', 'Ryan', 'Guy', 'Rishi', 'Aaron', 'Fred'] },
  // the field mouse: small, bright and quick
  npc_field_mouse: { pitch: 1.55, rate: 1.1, prefer: ['Tessa', 'Fiona', 'Karen', 'Google US English', 'Natasha', 'Ana', 'Nicky', 'Kathy'] },
};

const QUALITY = /(natural|neural|premium|enhanced|siri|google)/i;

export class ReadAloud {
  private enabled = true;
  private voices: SpeechSynthesisVoice[] = [];
  private assigned = new Map<string, SpeechSynthesisVoice | null>();
  private readonly synth: SpeechSynthesis | null;
  /** called with true while speaking (used to duck the music) */
  onSpeaking: (on: boolean) => void = () => undefined;

  constructor() {
    this.synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
    const load = () => {
      try {
        this.voices = (this.synth?.getVoices() ?? []).filter((v) => /^en(-|_|$)/i.test(v.lang));
      } catch {
        this.voices = [];
      }
      this.assigned.clear();
    };
    load();
    this.synth?.addEventListener?.('voiceschanged', load);
  }

  get available(): boolean {
    return !!this.synth;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) this.stop();
  }

  /** iOS needs the first utterance inside a tap; call this from a button handler. */
  unlock(): void {
    if (!this.synth) return;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      this.synth.speak(u);
    } catch {
      /* ignore */
    }
  }

  /**
   * Choose a distinct voice per speaker: the first preferred name that is
   * installed and not used by another speaker, else the best-sounding
   * unused English voice, else any English voice (pitch/pace still differ).
   */
  voiceFor(speaker: string): SpeechSynthesisVoice | null {
    if (this.assigned.has(speaker)) return this.assigned.get(speaker)!;
    const profile = VOICE_PROFILES[speaker] ?? VOICE_PROFILES.narrator!;
    const used = new Set([...this.assigned.values()].filter(Boolean).map((v) => v!.name));
    const byName = (frag: string) => this.voices.find((v) => v.name.toLowerCase().includes(frag.toLowerCase()) && !used.has(v.name));
    let pick: SpeechSynthesisVoice | undefined;
    for (const f of profile.prefer) if ((pick = byName(f))) break;
    pick ??= this.voices.filter((v) => !used.has(v.name)).sort((a, b) => Number(QUALITY.test(b.name)) - Number(QUALITY.test(a.name)) || Number(b.localService) - Number(a.localService))[0];
    pick ??= this.voices[0];
    this.assigned.set(speaker, pick ?? null);
    return pick ?? null;
  }

  /** Speak one line, replacing anything still being spoken. */
  say(text: string, speaker = 'narrator'): void {
    if (!this.enabled || !this.synth || !text.trim()) return;
    try {
      this.synth.cancel();
      const profile = VOICE_PROFILES[speaker] ?? VOICE_PROFILES.narrator!;
      const u = new SpeechSynthesisUtterance(speakable(text));
      const v = this.voiceFor(speaker);
      if (v) {
        u.voice = v;
        u.lang = v.lang;
      } else u.lang = 'en-US';
      u.pitch = profile.pitch;
      u.rate = profile.rate;
      u.onstart = () => this.onSpeaking(true);
      u.onend = u.onerror = () => this.onSpeaking(false);
      this.synth.speak(u);
    } catch {
      /* speech is a nicety; never break the game */
    }
  }

  stop(): void {
    try {
      this.synth?.cancel();
    } catch {
      /* ignore */
    }
    this.onSpeaking(false);
  }
}

/** Make maths symbols read naturally ("2 × 6" → "2 times 6", "1:2" → "1 to 2"). */
export function speakable(text: string): string {
  return text
    .replace(/(\d)\s*×\s*(\d)/g, '$1 times $2')
    .replace(/(\d)\s*÷\s*(\d)/g, '$1 divided by $2')
    .replace(/(\d)\s*\+\s*(\d)/g, '$1 plus $2')
    .replace(/(\d)\s*=\s*(\d)/g, '$1 equals $2')
    .replace(/(\d)\s*:\s*(\d)/g, '$1 to $2')
    .replace(/…/g, '...');
}
