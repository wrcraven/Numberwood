import { describe, expect, it } from 'vitest';
import { progressReport, REVIEW_DAYS } from './report.ts';
import type { AttemptRecord, ResolutionRecord } from './challenge.ts';

const DAY = 86_400_000;
const att = (skillId: string, correct: boolean, at: number, attemptNumber = 1): AttemptRecord => ({
  attemptId: `a${at}`, instanceId: `i${at}`, skillId, templateId: 't', representation: 'r', seed: 1, response: '1', correct, attemptNumber, hintsShown: 0, misconception: null, at,
});
const res = (skillId: string, result: ResolutionRecord['result'], at: number, contextId = 'bridge_plan'): ResolutionRecord => ({ instanceId: `i${at}`, contextId, skillId, result, at });

describe('the private progress view', () => {
  it('is empty before any question', () => {
    expect(progressReport({ attempts: [], resolutions: [] })).toEqual({ rows: [], finished: 0, independent: 0, practise: [] });
  });

  it('counts each skill: finished, independent, assisted, shown; every answer; the places it was used', () => {
    const r = progressReport({
      attempts: [att('area_rect', true, 1 * DAY), att('divide_equal', false, 2 * DAY), att('divide_equal', true, 2 * DAY + 5, 2), att('divide_equal', true, 3 * DAY)],
      resolutions: [res('area_rect', 'independent', 1 * DAY), res('divide_equal', 'assisted', 2 * DAY + 5, 'wheel_plan'), res('divide_equal', 'revealed', 3 * DAY, 'regulator_draw'), res('divide_equal', 'abandoned', 3 * DAY + 1)],
    }, (s) => s.toUpperCase());
    expect(r.finished).toBe(3);
    expect(r.independent).toBe(1);
    expect(r.rows.map((x) => x.skillId)).toEqual(['divide_equal', 'area_rect']); // most recent first
    expect(r.rows[0]).toMatchObject({ label: 'DIVIDE_EQUAL', finished: 2, independent: 0, assisted: 1, revealed: 1, answers: 3, contexts: ['regulator_draw', 'wheel_plan'] });
    expect(r.rows[1]).toMatchObject({ finished: 1, independent: 1, answers: 1 });
    // more help than not: worth another go; a giving-up is not counted as finished
    expect(r.practise).toEqual(['divide_equal']);
    // review suggested sooner for a skill not yet solved alone
    expect(r.rows[0]!.reviewAt).toBe(3 * DAY + REVIEW_DAYS[0]! * DAY);
    expect(r.rows[1]!.reviewAt).toBe(1 * DAY + REVIEW_DAYS[1]! * DAY);
  });
});
