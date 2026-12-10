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

export interface SpokenLine {
  readonly speaker: string;
  readonly text: string;
}

/** Lines the app itself says (not from story or question data). */
export const UI_LINES = {
  intro: 'Follow the golden arrow by your feet. It always points to your next goal. Just walk right up to it.',
  readAloudOn: 'I will read things out loud for you.',
} as const;

/** Symbols read as words, so recordings and captions agree. */
export function speakable(text: string): string {
  return text
    .replace(/(\d)\s*×\s*(\d)/g, '$1 times $2')
    .replace(/×/g, ' times ')
    .replace(/÷/g, ' divided by ')
    .replace(/(\d)\s*\+\s*(\d)/g, '$1 plus $2')
    .replace(/\+/g, ' plus ')
    .replace(/\s*=\s*\?/g, ' equals what?')
    .replace(/(\d)\s*=\s*/g, '$1 equals ')
    .replace(/(\d)\s*:\s*(\d)/g, '$1 to $2')
    .replace(/…/g, '...')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export const lineKey = (speaker: string, text: string): string => `${speaker}|${speakable(text)}`;

export function spokenLines(): SpokenLine[] {
  const out = new Map<string, SpokenLine>();
  const add = (speaker: string, text: string) => {
    if (text.trim()) out.set(lineKey(speaker, text), { speaker, text: speakable(text) });
  };
  for (const t of STORY.triggers) for (const l of t.lines) add(l.speaker ?? 'narrator', l.text);
  for (const text of Object.values(UI_LINES)) add('narrator', text);
  for (const text of Object.values(FORMAT_TEXT)) add('narrator', text);
  for (const text of Object.values(TRY_AGAIN_TEXT)) add('narrator', text);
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
  return [...out.values()];
}
