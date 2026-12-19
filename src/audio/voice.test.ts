import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { lineKey, UI_LINES } from './lines.ts';
import { KEEP_SECONDS, LINE_GAP, ReadAloud } from './voice.ts';

// The clip file is "decoded" by name: the fake audio clock below gives it the length the manifest records.
vi.mock('./music.ts', () => ({ loadBytes: (url: string) => Promise.resolve(new TextEncoder().encode(url).buffer) }));

const CLIPS = (JSON.parse(readFileSync(new URL('../assets/voices/manifest.json', import.meta.url), 'utf8')) as { clips: Record<string, [string, number]> }).clips;
const SECONDS = new Map(Object.values(CLIPS));
const decoded: string[] = [];
const started: FakeSource[] = [];

class FakeSource {
  buffer: { duration: number } | null = null;
  onended: (() => void) | null = null;
  connect(): void {}
  at = 0;
  start(at = 0): void {
    this.at = at;
    started.push(this);
  }
  stop(): void {}
}

class FakeContext {
  readonly currentTime = 0;
  readonly destination = {};
  createGain() {
    return { gain: { value: 1 }, connect: () => undefined };
  }
  resume() {
    return Promise.resolve();
  }
  createBufferSource() {
    return new FakeSource();
  }
  decodeAudioData(bytes: ArrayBuffer) {
    const name = /([^/]+)\.m4a/.exec(new TextDecoder().decode(bytes))?.[1] ?? '';
    decoded.push(name);
    return Promise.resolve({ duration: SECONDS.get(name) ?? 0 });
  }
}

vi.stubGlobal('window', { AudioContext: FakeContext });
const settle = () => new Promise((r) => setTimeout(r, 0));
const split = (key: string) => ({ speaker: key.slice(0, key.indexOf('|')), text: key.slice(key.indexOf('|') + 1) });

describe('recorded voices', () => {
  beforeEach(() => {
    decoded.length = 0;
    started.length = 0;
  });

  it('plays a line from its own small recording, decoded only when it is said', async () => {
    const voice = new ReadAloud();
    voice.unlock();
    expect(decoded).toEqual([]); // nothing is decoded ahead of time
    voice.say(UI_LINES.intro, 'narrator');
    await settle();
    const key = lineKey('narrator', UI_LINES.intro);
    expect(decoded).toEqual([CLIPS[key]?.[0]]);
    expect(voice.played.map((p) => [p.key, p.duration])).toEqual([[key, CLIPS[key]?.[1]]]);
  });

  it('says queued lines one after another, decoding the next while one plays', async () => {
    const voice = new ReadAloud();
    const [a, b] = Object.keys(CLIPS).filter((k) => k.startsWith('npc_inventor|'));
    voice.sayAll([split(a!), split(b!)]);
    await settle();
    expect(voice.played.map((p) => p.key)).toEqual([a]);
    expect(decoded).toHaveLength(2); // the second line is ready before the first ends
    started[0]?.onended?.();
    await settle();
    expect(voice.played.map((p) => p.key)).toEqual([a, b]);
  });

  it('a newer line or a stop wins over a line still being decoded', async () => {
    const voice = new ReadAloud();
    voice.say(UI_LINES.intro);
    voice.say(UI_LINES.readAloudOn);
    await settle();
    expect(voice.played.map((p) => p.key)).toEqual([lineKey('narrator', UI_LINES.readAloudOn)]);
    voice.say(UI_LINES.intro);
    voice.stop();
    await settle();
    expect(voice.played).toHaveLength(1);
  });

  it('keeps about a minute of speech decoded, however many lines are said', async () => {
    const voice = new ReadAloud();
    const keys = Object.keys(CLIPS).slice(0, 40);
    for (const key of keys) {
      const { speaker, text } = split(key);
      voice.say(text, speaker);
      await settle();
      expect(voice.loadedSeconds).toBeLessThanOrEqual(KEEP_SECONDS);
    }
    expect(keys.reduce((s, k) => s + (CLIPS[k]?.[1] ?? 0), 0)).toBeGreaterThan(2 * KEEP_SECONDS);
    expect(voice.loadedSeconds).toBeGreaterThan(KEEP_SECONDS / 2);
    // the line just said is kept, so saying it again needs no second decode
    const count = decoded.length;
    voice.say(split(keys[39]!).text, split(keys[39]!).speaker);
    await settle();
    expect(decoded).toHaveLength(count);
    expect(voice.played.at(-1)?.key).toBe(keys[39]);
  });

  it('leaves a breath between lines said one after another, not before the first', async () => {
    const voice = new ReadAloud();
    const [a, b] = Object.keys(CLIPS).filter((k) => k.startsWith('narrator|'));
    voice.sayAll([split(a!), split(b!)]);
    await settle();
    started[0]?.onended?.();
    await settle();
    expect(started.map((s) => s.at)).toEqual([0, LINE_GAP]);
  });

  it('a speaker button reads even when automatic reading is off; automatic lines stay quiet', async () => {
    const voice = new ReadAloud();
    voice.setEnabled(false);
    voice.say(UI_LINES.intro);
    await settle();
    expect(voice.played).toHaveLength(0);
    voice.readOut([{ text: UI_LINES.journalEmpty }]);
    await settle();
    expect(voice.played.map((p) => p.key)).toEqual([lineKey('narrator', UI_LINES.journalEmpty)]);
  });

  it('a notice is read only when nothing else is being said, and only when it is recorded', async () => {
    const voice = new ReadAloud();
    voice.sayIfQuiet('Plan ready! It is in your journal.');
    await settle();
    expect(voice.played.map((p) => p.key)).toEqual([lineKey('narrator', 'Plan ready! It is in your journal.')]);
    voice.sayIfQuiet('Quest complete!'); // the first notice is still playing
    voice.stop();
    voice.sayIfQuiet('A notice nobody recorded.');
    await settle();
    expect(voice.played).toHaveLength(1);
  });
});
