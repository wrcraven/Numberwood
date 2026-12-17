import { describe, expect, it } from 'vitest';
import { STORY } from '../content/story.ts';
import { WATER_TEXT } from '../domain/magic/flow.ts';
import { encounterLines, REGULATOR_TEXT } from '../content/encounters.ts';
import { lineKey, speakable, spokenLines, UI_LINES, writtenLines } from './lines.ts';

describe('spoken line list (what gets recorded)', () => {
  const keys = new Set(spokenLines().map((l) => lineKey(l.speaker, l.text)));
  it('covers every story line with its own speaker', () => {
    for (const t of STORY.triggers) for (const l of t.lines) expect(keys.has(lineKey(l.speaker ?? 'narrator', l.text))).toBe(true);
  });
  it('covers the app lines and the question lines', () => {
    expect(keys.has(lineKey('narrator', UI_LINES.intro))).toBe(true);
    expect(keys.has(lineKey('narrator', 'The deck is 2 tiles wide and 6 tiles long. What is its area in square tiles?'))).toBe(true);
    expect(keys.has(lineKey('narrator', 'Not quite. Look at the picture again, or try a hint.'))).toBe(true);
  });
  it('covers the water gate messages and the encounter panel', () => {
    for (const text of Object.values(WATER_TEXT)) expect(keys.has(lineKey('narrator', text))).toBe(true);
    for (const text of encounterLines(REGULATOR_TEXT)) expect(keys.has(lineKey('narrator', text))).toBe(true);
  });
  it('gives the game and the recorder the same key for every line', () => {
    // The recorder keys a line by its spoken text; the game keys it by the written text.
    for (const l of writtenLines()) expect(lineKey(l.speaker, speakable(l.text))).toBe(lineKey(l.speaker, l.text));
  });
  it('reads maths symbols as words', () => {
    expect(speakable('2 × 6 = 12')).toBe('2 times 6 equals 12');
    expect(speakable('6 + 6 = ?')).toBe('6 plus 6 equals what?');
    expect(speakable('a 1:2 ratio')).toBe('a 1 to 2 ratio');
    expect(speakable('1:1:1 means every share is the same size.')).toBe('1 to 1 to 1 means every share is the same size.');
    expect(speakable('Split 12 units into three equal shares (1:1:1). Give all three shares.')).toBe(
      'Split 12 units into three equal shares, 1 to 1 to 1. Give all three shares.',
    );
    expect(speakable('3 × ? = 12.')).toBe('3 times what equals 12.');
    expect(speakable('12 ÷ 3 = ?')).toBe('12 divided by 3 equals what?');
    expect(speakable('How many per garden?')).toBe('How many per garden?');
    expect(speakable('Don’t start… again')).toBe("Don't start... again");
  });
});
