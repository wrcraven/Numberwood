/*
 * Print every line the game can say, as JSON [{ key, speaker, text, grade }].
 * Used by record.py. `grade` is the typical grade (0 = kindergarten) of the
 * question a line belongs to, so the guide can pace it for that age; lines
 * every child hears (story, settings, typing help) have grade null.
 */
import { lineKey, speakable, spokenLines } from '../../src/audio/lines.ts';
import { CHALLENGE_CONTEXTS } from '../../src/content/challenges.ts';
import { correctText } from '../../src/domain/learning/challenge.ts';
import { explainerFor } from '../../src/domain/learning/explainer.ts';

// a line used by questions for several grades is paced for the youngest
const grades = new Map<string, number>();
for (const ctx of CHALLENGE_CONTEXTS) {
  for (const v of [...ctx.tiers, ...ctx.alternates]) {
    const g = v.grade;
    const texts = [v.prompt, ...v.hints, v.worked, correctText(v.worked), ...v.misconceptions.map((m) => m.feedback), ...(explainerFor(v)?.steps ?? []).map((s) => s.text)];
    for (const t of texts) {
      const k = lineKey('narrator', t);
      grades.set(k, Math.min(g, grades.get(k) ?? g));
    }
  }
}

console.log(JSON.stringify(spokenLines().map((l) => {
  const key = lineKey(l.speaker, l.text);
  return { key, ...l, text: speakable(l.text), grade: grades.get(key) ?? null };
}), null, 1));
