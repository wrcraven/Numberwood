/**
 * Every line the game can read aloud, with its speaker. Voices are recorded
 * ahead of time from this list (scripts/voices), so the game never needs a
 * speech service while a child plays. A line that is not in this list is not
 * spoken. Content validation checks that each line has a recording.
 */
import { STORY } from '../content/story.ts';
import { CHALLENGE_CONTEXTS } from '../content/challenges.ts';
import { correctText, FORMAT_TEXT, TRY_AGAIN_TEXT } from '../domain/learning/challenge.ts';
import { explainerFor } from '../domain/learning/explainer.ts';
import { WATER_TEXT } from '../domain/magic/flow.ts';
import { allBoardFeedback, BOARD_TEXT } from '../domain/magic/rhythm.ts';
import { BOARDS, GATE_SETS } from '../content/devices.ts';
import { encounterLines, REGULATOR_TEXT } from '../content/encounters.ts';

export interface SpokenLine {
  readonly speaker: string;
  readonly text: string;
}

/** Lines the app itself says (not from story or question data). */
export const UI_LINES = {
  intro: 'Follow the golden arrow by your feet. It always points to your next goal. Just walk right up to it.',
  readAloudOn: 'I will read things out loud for you.',
  journalEmpty: 'Nothing written yet. Talk to neighbours and look closely at things.',
} as const;

/**
 * Short notices (toasts and banners) that are read out when nothing else is
 * being said (D90). A notice whose text is not here is shown but not spoken.
 */
export const NOTICE_LINES: readonly string[] = [
  'Quest complete!',
  'Chapter 1 complete!',
  'Chapter 5 complete!',
  'Plan ready! It is in your journal.',
  'Look! The otter is the first across your crossing.',
  'This piece looks the same every way round.',
  'Turning is for placing pieces.',
  'Build mode: choose a piece, a material and a colour, tap a spot on your meadow or out in the open land, then press Place.',
  'Your last save had a problem, so we loaded the one before it.',
];

/**
 * Written prompts that are not said on their own but can be read out with a
 * tap on a speaker button (D90): every quest's title and goals, and every
 * journal entry.
 */
export function readOutLines(): string[] {
  const out: string[] = [];
  for (const q of STORY.quests.values()) {
    out.push(q.title, q.doneTitle);
    for (const st of q.stages) out.push(st.objective);
  }
  for (const e of STORY.journal.values()) out.push(e.text);
  for (const g of GATE_SETS) out.push(g.plan);
  return out;
}

/**
 * Symbols read as words, so recordings and captions agree. Reading a line
 * twice changes nothing more (the recorder and the game must find the same
 * key), and it never changes a line that is already recorded.
 */
const FRACTION_WORDS: Readonly<Record<string, readonly [string, string]>> = {
  '2': ['half', 'halves'], '3': ['third', 'thirds'], '4': ['fourth', 'fourths'], '5': ['fifth', 'fifths'], '12': ['twelfth', 'twelfths'], '100': ['hundredth', 'hundredths'],
};

export function speakable(text: string): string {
  return text
    // Fractions are read the way they are taught: "1/3" is "1 third", "2/3" is "2 thirds", "?/12" is "how many twelfths".
    .replace(/(\d+|\?)\/(\d+)\b/g, (m, top: string, bottom: string) => {
      const w = FRACTION_WORDS[bottom];
      if (!w) return m;
      return top === '?' ? `how many ${w[1]}` : `${top} ${top === '1' ? w[0] : w[1]}`;
    })
    .replace(/(\d)\s*%/g, '$1 percent')
    .replace(/\s*−\s*/g, ' minus ')
    // a variable: "2x" is read "2 x"
    .replace(/\b(\d+)x\b/g, '$1 x')
    // A ratio in brackets, as in "three equal shares (1:1:1).", is read as an aside: "shares, 1 to 1 to 1."
    .replace(/(\w?)(\s*)\((\d+(?:\s*:\s*\d+)+)\)/g, (_m, word: string, space: string, chain: string) => (word ? `${word}, ${chain}` : `${space}${chain}`))
    .replace(/(\d)\s*×\s*(\d)/g, '$1 times $2')
    .replace(/×/g, ' times ')
    .replace(/÷/g, ' divided by ')
    .replace(/(\d)\s*\+\s*(\d)/g, '$1 plus $2')
    .replace(/\+/g, ' plus ')
    .replace(/\s*=\s*\?/g, ' equals what?')
    // A "?" standing in for a number, as in "3 × ? = 12.", is read as "what".
    .replace(/(^|\s)\?(?=\s|[.,]|$)/g, '$1what')
    .replace(/(\d|\bwhat)\s*=\s*/g, '$1 equals ')
    // "Step 1: 16 − 12" is a numbered step, not a ratio: "Step 1. 16 minus 12".
    .replace(/\b(Step \d+):\s*/g, '$1. ')
    // Every link of a ratio chain: "1:1:1" is "1 to 1 to 1".
    .replace(/(\d)\s*:\s*(?=\d)/g, '$1 to ')
    .replace(/…/g, '...')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export const lineKey = (speaker: string, text: string): string => `${speaker}|${speakable(text)}`;

/** Every line as the game data writes it, before symbols are read as words. */
export function writtenLines(): SpokenLine[] {
  const out: SpokenLine[] = [];
  const add = (speaker: string, text: string) => {
    if (text.trim()) out.push({ speaker, text });
  };
  for (const t of STORY.triggers) for (const l of t.lines) add(l.speaker ?? 'narrator', l.text);
  for (const text of Object.values(UI_LINES)) add('narrator', text);
  for (const text of NOTICE_LINES) add('narrator', text);
  for (const text of readOutLines()) add('narrator', text);
  for (const text of Object.values(FORMAT_TEXT)) add('narrator', text);
  for (const text of Object.values(TRY_AGAIN_TEXT)) add('narrator', text);
  for (const text of [...Object.values(WATER_TEXT), ...GATE_SETS.flatMap((g) => Object.values(g.text))]) add('narrator', text);
  for (const text of [...Object.values(BOARD_TEXT), ...BOARDS.flatMap((b) => allBoardFeedback(b.rhythm))]) add('narrator', text);
  for (const text of encounterLines(REGULATOR_TEXT)) add('narrator', text);
  for (const ctx of CHALLENGE_CONTEXTS) {
    for (const v of [...ctx.tiers, ...ctx.alternates]) {
      add('narrator', v.prompt);
      for (const h of v.hints) add('narrator', h);
      add('narrator', v.worked);
      add('narrator', correctText(v.worked));
      for (const m of v.misconceptions) add('narrator', m.feedback);
      for (const step of explainerFor(v)?.steps ?? []) add('narrator', step.text);
    }
  }
  return out;
}

/** Each distinct line once, as it is spoken (the list the recorder works from). */
export function spokenLines(): SpokenLine[] {
  const out = new Map<string, SpokenLine>();
  for (const l of writtenLines()) out.set(lineKey(l.speaker, l.text), { speaker: l.speaker, text: speakable(l.text) });
  return [...out.values()];
}
