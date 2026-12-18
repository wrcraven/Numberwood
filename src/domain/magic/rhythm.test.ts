import { describe, expect, it } from 'vitest';
import { allBoardFeedback, boardFeedback, checkBoard, chimeBeats, cupSteps, emptyBoard, toggleBeat, type RhythmDef } from './rhythm.ts';

const DEF: RhythmDef = { id: 'chime_wings', beats: 12, every: 3 };
const board = (...beats: number[]) => beats.reduce((b, n) => toggleBeat(DEF, b, n), emptyBoard(DEF));

describe('the beat board', () => {
  it('chimes on every third beat of twelve', () => {
    expect(chimeBeats(DEF)).toEqual([3, 6, 9, 12]);
    expect(chimeBeats({ id: 'crow', beats: 12, every: 4 })).toEqual([4, 8, 12]);
  });

  it('toggles cups on and off and ignores beats off the board', () => {
    expect(board(3).filter(Boolean)).toHaveLength(1);
    expect(board(3, 3).every((c) => !c)).toBe(true);
    expect(board(0, 13, 2.5).every((c) => !c)).toBe(true);
  });

  it('is right only with exactly the chiming beats', () => {
    expect(checkBoard(DEF, board(3, 6, 9, 12)).ok).toBe(true);
    expect(checkBoard(DEF, board(3, 6, 9))).toEqual({ ok: false, silent: [12], extra: [] });
    expect(checkBoard(DEF, board(3, 6, 9, 12, 4))).toEqual({ ok: false, silent: [], extra: [4] });
  });

  it('says what happened at one beat, without giving the whole pattern', () => {
    expect(boardFeedback(DEF, checkBoard(DEF, board()))).toMatch(/No cups yet/);
    expect(boardFeedback(DEF, checkBoard(DEF, board(3, 4)))).toBe('Beat 4 rang, but the chime-wings were quiet then. After beat 3, they wait 3 beats.');
    expect(boardFeedback(DEF, checkBoard(DEF, board(1)))).toBe('Beat 1 rang, but the chime-wings were quiet then. Their first chime comes after 3 beats.');
    expect(boardFeedback(DEF, checkBoard(DEF, board(3, 6, 9)))).toBe('The chime-wings chimed on beat 12, but there was no cup there to catch it.');
    // counting by twos (a common slip) is caught at the first wrong cup
    expect(boardFeedback(DEF, checkBoard(DEF, board(2, 4, 6, 8, 10, 12)))).toMatch(/^Beat 2 rang/);
  });

  it('lists every sentence the board can say, so each can be recorded', () => {
    const all = allBoardFeedback(DEF);
    expect(all).toHaveLength(3 + 2 + 12); // the panel's 3 lines, no cups, all right, one per beat
    // whatever board is set, what it says is on the list
    for (let mask = 0; mask < 1 << 12; mask += 37) {
      const b = Array.from({ length: 12 }, (_, i) => (mask & (1 << i)) !== 0);
      expect(all).toContain(boardFeedback(DEF, checkBoard(DEF, b)));
    }
  });

  it('can hang the cups one at a time along the pattern', () => {
    const steps = cupSteps(DEF);
    expect(steps).toHaveLength(4);
    expect(checkBoard(DEF, steps.at(-1)!).ok).toBe(true);
    expect(steps[0]!.filter(Boolean)).toHaveLength(1);
  });
});
