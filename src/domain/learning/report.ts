/**
 * The private progress view (D70): what the learning records on this device
 * say, per skill, in plain counts. Pure: built from the saved attempts and
 * resolutions, never stored. No grade is shown (design/EXPERIENCE.md) and
 * every figure is an early estimate from a handful of questions
 * (design/LEARNING_ENGINE.md: provisional, not a test result).
 */
import type { LearningState, ResultType } from './challenge.ts';

export interface SkillRow {
  readonly skillId: string;
  readonly label: string;
  /** questions finished with this skill (each solved, taught or shown once) */
  readonly finished: number;
  /** solved on the first readable answer with no hint before it */
  readonly independent: number;
  /** solved after a wrong answer or a hint */
  readonly assisted: number;
  /** the worked solution was shown and used */
  readonly revealed: number;
  /** answers given (every try, right or wrong) */
  readonly answers: number;
  readonly lastAt: number;
  /** when another go would help most (a suggestion: 1, 3, 7, 14, then 30 days after the last one, longer with each independent solve) */
  readonly reviewAt: number;
  /** the jobs (places in the world) it was used in: the same idea met in different settings */
  readonly contexts: readonly string[];
}

export interface ProgressReport {
  readonly rows: readonly SkillRow[];
  readonly finished: number;
  readonly independent: number;
  /** skills that took more help than not, most recent first: worth another go */
  readonly practise: readonly string[];
}

const DAY = 24 * 60 * 60 * 1000;
export const REVIEW_DAYS: readonly number[] = [1, 3, 7, 14, 30];

export function progressReport(ls: Pick<LearningState, 'attempts' | 'resolutions'>, label: (skillId: string) => string = (s) => s): ProgressReport {
  type Acc = { finished: number; counts: Record<ResultType, number>; answers: number; lastAt: number; contexts: Set<string> };
  const by = new Map<string, Acc>();
  const acc = (skillId: string): Acc => {
    let a = by.get(skillId);
    if (!a) by.set(skillId, (a = { finished: 0, counts: { independent: 0, assisted: 0, revealed: 0, abandoned: 0 }, answers: 0, lastAt: 0, contexts: new Set() }));
    return a;
  };
  for (const r of ls.resolutions) {
    if (r.result === 'abandoned') continue;
    const a = acc(r.skillId);
    a.finished += 1;
    a.counts[r.result] += 1;
    a.lastAt = Math.max(a.lastAt, r.at);
    a.contexts.add(r.contextId);
  }
  for (const t of ls.attempts) {
    const a = acc(t.skillId);
    a.answers += 1;
    a.lastAt = Math.max(a.lastAt, t.at);
  }
  const rows: SkillRow[] = [...by.entries()].map(([skillId, a]) => ({
    skillId, label: label(skillId), finished: a.finished, independent: a.counts.independent, assisted: a.counts.assisted, revealed: a.counts.revealed,
    answers: a.answers, lastAt: a.lastAt, reviewAt: a.lastAt + REVIEW_DAYS[Math.min(a.counts.independent, REVIEW_DAYS.length - 1)]! * DAY, contexts: [...a.contexts].sort(),
  }));
  rows.sort((x, y) => y.lastAt - x.lastAt || x.skillId.localeCompare(y.skillId));
  return {
    rows,
    finished: rows.reduce((n, r) => n + r.finished, 0),
    independent: rows.reduce((n, r) => n + r.independent, 0),
    practise: rows.filter((r) => r.finished > 0 && r.assisted + r.revealed > r.independent).map((r) => r.skillId),
  };
}
