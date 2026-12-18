/**
 * The listening station's beat board (chapter 2, quest 1): a row of bells,
 * one for each beat, and a catch-cup that can hang on any bell. A creature
 * that chimes every `every` beats rings the bells it lands on; the board is
 * set right when the cups hang on exactly those beats. Pure and
 * deterministic: the panel, the renderer and the completion check all read
 * the same answer from here.
 */

export interface RhythmDef {
  readonly id: string;
  /** bells on the board, numbered 1..beats */
  readonly beats: number;
  /** the chime comes on every this-many-th beat */
  readonly every: number;
}

/** Beats (1-based) that chime: every, 2·every, … up to the board's last bell. */
export function chimeBeats(def: RhythmDef): number[] {
  if (!Number.isSafeInteger(def.beats) || !Number.isSafeInteger(def.every) || def.every <= 0 || def.beats <= 0) throw new RangeError(`bad rhythm ${def.id}`);
  const out: number[] = [];
  for (let b = def.every; b <= def.beats; b += def.every) out.push(b);
  return out;
}

/** No cups: the board as the hedgehog left it. */
export const emptyBoard = (def: RhythmDef): boolean[] => Array.from({ length: def.beats }, () => false);

/** Hang or take down the cup on one beat (1-based). Out-of-range beats change nothing. */
export function toggleBeat(def: RhythmDef, board: readonly boolean[], beat: number): boolean[] {
  const next = board.length === def.beats ? [...board] : emptyBoard(def);
  if (!Number.isInteger(beat) || beat < 1 || beat > def.beats) return next;
  next[beat - 1] = !next[beat - 1];
  return next;
}

export interface BoardCheck {
  readonly ok: boolean;
  /** beats that chime but have no cup (stay silent when they should ring) */
  readonly silent: readonly number[];
  /** beats with a cup where nothing chimes (ring on their own) */
  readonly extra: readonly number[];
}

export function checkBoard(def: RhythmDef, board: readonly boolean[]): BoardCheck {
  const want = new Set(chimeBeats(def));
  const silent: number[] = [];
  const extra: number[] = [];
  for (let b = 1; b <= def.beats; b++) {
    const cup = board[b - 1] === true;
    if (want.has(b) && !cup) silent.push(b);
    if (!want.has(b) && cup) extra.push(b);
  }
  return { ok: silent.length === 0 && extra.length === 0, silent, extra };
}

/**
 * What the station says when it plays a board back that is not right. Names
 * one beat to look at, says what happened there, and never names the whole
 * answer; the child can listen again as often as they like.
 */
export function boardFeedback(def: RhythmDef, c: BoardCheck): string {
  if (c.ok) return 'Every cup rang with the chime-wings!';
  const chimes = chimeBeats(def);
  if (c.extra.length === 0 && c.silent.length === chimes.length) return 'No cups yet: the station stayed silent. Tap the bells where the chime-wings chime.';
  if (c.extra.length > 0) {
    const b = c.extra[0]!;
    const before = [...chimes].reverse().find((x) => x < b);
    return before === undefined
      ? `Beat ${b} rang, but the chime-wings were quiet then. Their first chime comes after ${def.every} beats.`
      : `Beat ${b} rang, but the chime-wings were quiet then. After beat ${before}, they wait ${def.every} beats.`;
  }
  const b = c.silent[0]!;
  return `The chime-wings chimed on beat ${b}, but there was no cup there to catch it.`;
}

/** The cups going on one at a time along the pattern, for the panel's slow "listen with me" help. */
export function cupSteps(def: RhythmDef): boolean[][] {
  const steps: boolean[][] = [];
  let board = emptyBoard(def);
  for (const b of chimeBeats(def)) {
    board = toggleBeat(def, board, b);
    steps.push(board);
  }
  return steps;
}

/** What the beat board panel says (read aloud as the narrator, so every line is recorded). */
export const BOARD_TEXT = {
  intro: 'Tap a bell to hang a catch-cup on it. Tap it again to take the cup off. Then press Listen.',
  help_hint: 'Want to listen along with me? We count the beats, and hang a cup each time the chime-wings chime.',
  helping: 'Count with me from 0. One, two, three: chime! Hang a cup there. Then count three more.',
} as const;

/** Every sentence boardFeedback can say for this board (so each one can be recorded ahead of time). */
export function allBoardFeedback(def: RhythmDef): string[] {
  const out = new Set<string>();
  const chimes = chimeBeats(def);
  out.add(boardFeedback(def, checkBoard(def, emptyBoard(def))));
  out.add(boardFeedback(def, { ok: true, silent: [], extra: [] }));
  for (let b = 1; b <= def.beats; b++) {
    if (chimes.includes(b)) out.add(boardFeedback(def, { ok: false, silent: [b], extra: [] }));
    else out.add(boardFeedback(def, { ok: false, silent: [], extra: [b] }));
  }
  return [...out];
}
