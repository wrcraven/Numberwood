import { describe, expect, it } from 'vitest';
import { countVisits, EVIDENCE, firstResponses, parentReport, skillStatus, toSecure, type FirstResponse } from './evidence.ts';
import type { AttemptRecord, ResolutionRecord } from './challenge.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const day = (at: number) => String(Math.floor(at / DAY));

let n = 0;
type Q = { skill?: string; ctx?: string; at: number; answers?: { correct: boolean; hints?: number; tag?: string }[]; result?: ResolutionRecord['result'] };
/** One question: its answers (each a minute apart) and how it ended. */
function q({ skill = 'area_rect', ctx = 'bridge_plan', at, answers = [{ correct: true }], result }: Q): { attempts: AttemptRecord[]; resolutions: ResolutionRecord[] } {
  const id = `i${n++}`;
  const attempts = answers.map((a, i): AttemptRecord => ({
    attemptId: `${id}a${i}`, instanceId: id, skillId: skill, templateId: 't', representation: 'array', seed: 1, response: '1', correct: a.correct,
    attemptNumber: i + 1, hintsShown: a.hints ?? 0, misconception: a.tag ?? null, at: at + i * MIN,
  }));
  const end = at + answers.length * MIN;
  const r = result ?? (answers[0]?.correct && !(answers[0].hints ?? 0) ? 'independent' : 'assisted');
  return { attempts, resolutions: [{ instanceId: id, contextId: ctx, skillId: skill, result: r, at: end }] };
}
const join = (...qs: ReturnType<typeof q>[]) => ({ attempts: qs.flatMap((x) => x.attempts), resolutions: qs.flatMap((x) => x.resolutions) });

const fr = (at: number, correct: boolean, contextId: string): FirstResponse => ({ instanceId: `f${at}`, contextId, representation: 'array', correct, at });
/** 12 right first answers over 3 visits on 2 days in 3 places, each new place right on the first go. */
const secure = (): FirstResponse[] => [
  ...[0, 1, 2, 3].map((i) => fr(i * MIN, true, 'a')),
  ...[0, 1, 2, 3].map((i) => fr(2 * HOUR + i * MIN, true, 'b')),
  ...[0, 1, 2, 3].map((i) => fr(DAY + i * MIN, true, 'c')),
];

describe('visits and first answers', () => {
  it('counts a new visit after 30 minutes or more without a puzzle', () => {
    expect(countVisits([])).toBe(0);
    expect(countVisits([0, 10 * MIN, 39 * MIN])).toBe(1);
    expect(countVisits([0, 30 * MIN, 2 * HOUR])).toBe(3);
  });

  it('keeps only the first answer, and only when no hint or explainer came before it', () => {
    const d = join(
      q({ at: 0 }), // right first time
      q({ at: HOUR, answers: [{ correct: false }, { correct: true }] }), // wrong first, then right: counts as a wrong first try
      q({ at: 2 * HOUR, answers: [{ correct: true, hints: 1 }] }), // hint first: no evidence
      q({ at: 3 * HOUR, answers: [{ correct: true }], result: 'assisted' }), // explainer before: no evidence
    );
    const rs = firstResponses(d.attempts, d.resolutions).get('area_rect')!;
    expect(rs.map((r) => r.correct)).toEqual([true, false]);
  });
});

describe('skill status', () => {
  it('is unassessed without evidence and emerging on a small sample, however good', () => {
    expect(skillStatus([], [], day).status).toBe('unassessed');
    expect(skillStatus([fr(0, true, 'a'), fr(MIN, true, 'b'), fr(2 * MIN, true, 'c')], [], day).status).toBe('emerging');
  });

  it('is developing below 3 in 4 right, practising from there', () => {
    const rs = [fr(0, true, 'a'), fr(1, false, 'a'), fr(2, false, 'a'), fr(3, true, 'a')];
    expect(skillStatus(rs, [], day).status).toBe('developing');
    expect(skillStatus([...rs, fr(4, true, 'a'), fr(5, true, 'a'), fr(6, true, 'a'), fr(7, true, 'a')], [], day).status).toBe('practising');
  });

  it('looks secure only with 12 unaided first answers, 11 of the latest 12 right, 3 visits, 2 days and 3 places', () => {
    expect(skillStatus(secure(), [], day)).toEqual({ status: 'mastery_candidate', candidateAt: DAY + 3 * MIN });
    // each missing piece holds it back
    expect(skillStatus(secure().slice(1), [], day).status).toBe('practising'); // 11 answers
    expect(skillStatus(secure().map((r) => ({ ...r, contextId: 'a' })), [], day).status).toBe('practising'); // one place
    expect(skillStatus(secure().map((r) => ({ ...r, at: r.at % DAY })), [], day).status).toBe('practising'); // one day
    const twoWrong = secure().map((r, i) => (i === 5 || i === 9 ? { ...r, correct: false } : r));
    expect(skillStatus(twoWrong, [], day).status).toBe('practising'); // 10 of 12
    const oneWrong = secure().map((r, i) => (i === 5 ? { ...r, correct: false } : r));
    expect(skillStatus(oneWrong, [], day).status).toBe('mastery_candidate'); // 11 of 12 is enough
    // the same slip twice in the window is not resolved yet
    expect(skillStatus(secure(), [{ tag: 'x', at: 2 * HOUR }, { tag: 'x', at: DAY }], day).status).toBe('practising');
    // a new place met with a wrong first try is not an unfamiliar success
    const newPlacesWrong = secure().map((r, i) => (i === 4 || i === 8 ? { ...r, correct: false } : r));
    expect(skillStatus(newPlacesWrong, [], day).status).toBe('practising');
  });

  it('confirms after a right first answer a day or more later, and flags a missed one to revisit', () => {
    const later = (correct: boolean) => [...secure(), fr(2 * DAY + 3 * MIN, correct, 'a')];
    expect(skillStatus([...secure(), fr(DAY + 10 * MIN, true, 'a')], [], day).status).toBe('mastery_candidate'); // too soon to count
    expect(skillStatus(later(true), [], day).status).toBe('review_confirmed');
    expect(skillStatus(later(false), [], day).status).toBe('revisit');
    expect(skillStatus([...later(false), fr(3 * DAY, true, 'b')], [], day).status).toBe('review_confirmed');
  });
});

describe('the parent report', () => {
  it('is empty before any puzzle', () => {
    expect(parentReport({ attempts: [], resolutions: [] }, 0, day)).toMatchObject({ skills: [], visits: 0, days: 0, finished: 0, firstAt: null, recent: [], support: [], due: [] });
  });

  it('counts per skill and in all, lists slips, places, recent puzzles, what needs support and what is due', () => {
    const d = join(
      q({ skill: 'area_rect', ctx: 'bridge_plan', at: 0 }),
      q({ skill: 'divide_equal', ctx: 'wheel_plan', at: 2 * DAY, answers: [{ correct: false, tag: 'multiplied_not_divided' }, { correct: false, tag: 'multiplied_not_divided' }, { correct: true }] }),
      q({ skill: 'divide_equal', ctx: 'regulator_draw', at: 2 * DAY + HOUR, answers: [{ correct: false, tag: 'subtracted' }], result: 'revealed' }),
      q({ skill: 'divide_equal', ctx: 'regulator_draw', at: 2 * DAY + 2 * HOUR, answers: [], result: 'abandoned' }),
    );
    const r = parentReport(d, 3 * DAY, day);
    expect(r).toMatchObject({ visits: 4, days: 2, finished: 3, independent: 1, assisted: 1, revealed: 1, firstAt: 0 });
    expect(r.skills.map((s) => s.skillId)).toEqual(['divide_equal', 'area_rect']);
    const div = r.skills[0]!;
    expect(div).toMatchObject({ status: 'emerging', finished: 2, independent: 0, assisted: 1, revealed: 1, setAside: 1, firstTryRight: 0, firstTryOf: 2, sample: 2, contexts: ['regulator_draw', 'wheel_plan'], needsSupport: true });
    expect(div.slips.map((s) => [s.tag, s.count, s.contextId])).toEqual([['multiplied_not_divided', 2, 'wheel_plan'], ['subtracted', 1, 'regulator_draw']]);
    expect(r.support).toEqual(['divide_equal']);
    // area: solved alone on day 0, next go suggested 3 days later; not due on day 3 minus a minute, due after
    expect(r.skills[1]!.reviewAt).toBe(MIN + 3 * DAY);
    expect(parentReport(d, 3 * DAY, day).due).toEqual([]);
    expect(parentReport(d, 3 * DAY + MIN, day).due).toEqual(['area_rect']);
    expect(r.recent.map((a) => [a.skillId, a.result, a.answers])).toEqual([['divide_equal', 'abandoned', 0], ['divide_equal', 'revealed', 1], ['divide_equal', 'assisted', 3], ['area_rect', 'independent', 1]]);
  });

  it('moves the next go further out with each right first try in a row, back to a day after a wrong one; building skills are worth doing together', () => {
    const right = Array.from({ length: 5 }, (_, i) => q({ skill: 'sequence_pattern', at: i * HOUR }));
    const s1 = parentReport(join(...right), 0, day).skills[0]!;
    expect(s1.reviewAt).toBe(s1.lastAt + 30 * DAY);
    const thenWrong = join(...right, q({ skill: 'sequence_pattern', at: 6 * HOUR, answers: [{ correct: false }, { correct: true }] }));
    const s2 = parentReport(thenWrong, 0, day).skills[0]!;
    expect(s2.reviewAt).toBe(s2.lastAt + DAY);
    // mostly wrong first tries but finished alone more often than not: still flagged as building
    const mixed = join(...[true, false, false, true, false].map((c, i) => q({ skill: 'divide_equal', at: i * DAY, answers: c ? [{ correct: true }] : [{ correct: false }, { correct: true }], result: c ? 'independent' : 'independent' })));
    const r = parentReport(mixed, 0, day);
    expect(r.skills[0]).toMatchObject({ status: 'developing', needsSupport: true });
    expect(r.support).toEqual(['divide_equal']);
  });

  it('never counts a shown answer as evidence, however many', () => {
    const shown = Array.from({ length: 20 }, (_, i) => q({ at: i * DAY, ctx: `c${i % 4}`, answers: [{ correct: true, hints: 2 }], result: 'revealed' }));
    const s = parentReport(join(...shown), 30 * DAY, day).skills[0]!;
    expect(s).toMatchObject({ status: 'unassessed', sample: 0, revealed: 20, needsSupport: true });
  });

  it('keeps at most the latest 12 puzzles in the recent list', () => {
    const many = Array.from({ length: 15 }, (_, i) => q({ at: i * HOUR }));
    const r = parentReport(join(...many), 0, day);
    expect(r.recent).toHaveLength(EVIDENCE.recent);
    expect(r.recent[0]!.at).toBeGreaterThan(r.recent[11]!.at);
  });
});

describe('the steps still missing for "looks secure"', () => {
  it('counts the fewest right first tries, and the visits, days and places still needed', () => {
    expect(toSecure([], day)).toEqual({ rightTries: 12, visits: 3, days: 2, places: 3 });
    // 7 first tries, 3 wrong: 5 more right make 12 in all but only 9 of 12 right; 9 more push the first two wrong ones out of the latest 12
    const seven = [true, false, true, false, true, false, true].map((c, i) => fr(i * MIN, c, 'a'));
    expect(toSecure(seven, day)).toEqual({ rightTries: 9, visits: 2, days: 1, places: 2 });
    // once everything else is met, nothing is left but the slip rule
    expect(toSecure(secure(), day)).toEqual({ rightTries: 0, visits: 0, days: 0, places: 0 });
    // the report carries it until the bar is met, then drops it
    const d = join(q({ at: 0 }));
    expect(parentReport(d, 0, day).skills[0]!.toSecure).toEqual({ rightTries: 11, visits: 2, days: 1, places: 2 });
  });
});

describe('the last 7 days', () => {
  it('counts effort worth praising: solved after a wrong answer, solved after a hint, new skills; older puzzles and shown answers left out', () => {
    const now = 20 * DAY;
    const d = join(
      q({ skill: 'area_rect', at: 2 * DAY }), // old: not this week, and makes area not new
      q({ skill: 'area_rect', at: now - DAY, answers: [{ correct: false }, { correct: true }] }), // persisted
      q({ skill: 'divide_equal', at: now - 2 * DAY, answers: [{ correct: true, hints: 1 }] }), // hint then solved, new
      q({ skill: 'divide_equal', at: now - 2 * DAY + HOUR, answers: [{ correct: false }, { correct: false, hints: 2 }], result: 'revealed' }), // shown: neither
    );
    const r = parentReport(d, now, day);
    expect(r.week).toEqual({ finished: 3, visits: 3, persisted: 1, hintThenSolved: 1, newSkills: ['divide_equal'] });
  });

  it('lists skills practising or better as going well', () => {
    const r = parentReport(join(...Array.from({ length: 4 }, (_, i) => q({ skill: 'sequence_pattern', at: i * HOUR }))), 0, day);
    expect(r.strengths).toEqual(['sequence_pattern']);
  });
});
