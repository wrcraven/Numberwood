import { describe, expect, it } from 'vitest';
import { BRIDGE_PLAN as ctx } from '../../content/challenges.ts';
import {
  chooseTier, classify, consumeToken, initialLearning, requestChallenge, readinessForGrade, resolveChallenge, revealSolution, setGrade, setReadiness, showHint, GRADES,
  submitAnswer, switchQuestion, validateLearningState, type Grade, type LearningState, type Readiness,
} from './challenge.ts';
import { toString } from '../math/rational.ts';

const PID = 'local-test0001';
let sub = 0;
const open = (r: Readiness = 'unsure') => {
  const res = requestChallenge(initialLearning(r), ctx, PID);
  if (res.kind === 'already_resolved') throw new Error('unexpected');
  return res;
};
const answerOf = (ls: LearningState) => {
  const v = ctx.tiers.find((t) => t.skillId === ls.pending!.skillId) ?? ctx.alternates.find((t) => t.skillId === ls.pending!.skillId)!;
  return v.answer.map(toString);
};
const submit = (ls: LearningState, inputs: string[]) => submitAnswer(ls, ctx, inputs, `s${++sub}`, 1000 + sub);

describe('readiness picks a variant; world outcome never changes', () => {
  it.each<[Readiness, string]>([
    ['counting', 'count_objects'], ['adding', 'add_within_20'], ['unsure', 'add_within_20'],
    ['multiplying', 'multiply_facts'], ['fractions_ratios', 'ratio_share'],
  ])('%s → %s', (r, skill) => expect(open(r).pending.skillId).toBe(skill));

  it('every readiness level resolves to the same token energy [4, 8]', () => {
    for (const r of ['counting', 'adding', 'multiplying', 'fractions_ratios', 'unsure'] as Readiness[]) {
      let ls = open(r).state;
      const e = submit(ls, answerOf(ls));
      if (e.kind !== 'evaluated') throw new Error(e.kind);
      ls = e.state;
      const { token } = resolveChallenge(ls, ctx, 5);
      expect(token).toMatchObject({ contextId: 'bridge_plan', energy: [4, 8], result: 'independent', consumed: false });
    }
  });

  it('changing readiness does not change an open question', () => {
    let ls = open('counting').state;
    ls = setReadiness(ls, 'fractions_ratios');
    const again = requestChallenge(ls, ctx, PID);
    expect(again.kind).toBe('resumed');
    if (again.kind === 'resumed') expect(again.pending.skillId).toBe('count_objects');
  });
});

describe('evidence classification', () => {
  it('first answer correct with no hint → independent', () => {
    let ls = open().state;
    const r = submit(ls, ['12']);
    if (r.kind !== 'evaluated') throw new Error();
    expect(r.feedback.tone).toBe('correct');
    expect(r.feedback.text).toContain('6 + 6 = 12');
    ls = r.state;
    expect(classify(ls.pending!)).toBe('independent');
  });

  it('a hint before the first answer → assisted, same token', () => {
    let ls = open().state;
    const h = showHint(ls, ctx);
    expect(h.hint).toContain('6 + 6');
    ls = h.state;
    const r = submit(ls, ['12']);
    if (r.kind !== 'evaluated') throw new Error();
    const res = resolveChallenge(r.state, ctx, 9);
    expect(res.token).toMatchObject({ result: 'assisted', energy: [4, 8] });
    expect(res.state.resolutions.at(-1)!.result).toBe('assisted');
  });

  it('a wrong first answer then correct → assisted; only the first counts as first-attempt evidence', () => {
    let ls = open().state;
    const w = submit(ls, ['6']);
    if (w.kind !== 'evaluated') throw new Error();
    expect(w.feedback.misconception).toBe('one_addend');
    expect(w.feedback.text).toMatch(/one row/);
    ls = w.state;
    const c = submit(ls, ['12']);
    if (c.kind !== 'evaluated') throw new Error();
    expect(c.state.attempts.map((a) => [a.attemptNumber, a.correct])).toEqual([[1, false], [2, true]]);
    expect(classify(c.state.pending!)).toBe('assisted');
  });

  it('reveal is offered after two wrong answers; applying it is recorded as revealed, never independent', () => {
    let ls = open().state;
    expect(revealSolution(ls, ctx).worked).toBeNull(); // not before trying
    for (const a of ['10', '11']) {
      const r = submit(ls, [a]);
      if (r.kind !== 'evaluated') throw new Error();
      ls = r.state;
      if (a === '11') expect(r.feedback.offerReveal).toBe(true);
    }
    const rv = revealSolution(ls, ctx);
    expect(rv.worked).toContain('12');
    const res = resolveChallenge(rv.state, ctx, 9);
    expect(res.token).toMatchObject({ result: 'revealed', energy: [4, 8] }); // same game outcome
    expect(res.state.resolutions.filter((x) => x.result === 'independent')).toHaveLength(0);
  });

  it('reveal is also available after using every hint', () => {
    let ls = open().state;
    ls = showHint(ls, ctx).state;
    ls = showHint(ls, ctx).state;
    expect(showHint(ls, ctx).hint).toBeNull();
    expect(revealSolution(ls, ctx).worked).not.toBeNull();
  });

  it('format errors cost nothing and are not attempts', () => {
    const ls = open().state;
    const r = submit(ls, ['twelve']);
    if (r.kind !== 'evaluated') throw new Error();
    expect(r.feedback.tone).toBe('format');
    expect(r.state.attempts).toHaveLength(0);
    expect(r.state.pending!.attempts).toBe(0);
  });

  it('duplicate submissions and answers after solving change nothing', () => {
    let ls = open().state;
    const first = submitAnswer(ls, ctx, ['12'], 'dup-1', 1);
    if (first.kind !== 'evaluated') throw new Error();
    ls = first.state;
    expect(submitAnswer(ls, ctx, ['12'], 'dup-1', 2)).toMatchObject({ kind: 'duplicate', state: ls });
    expect(submitAnswer(ls, ctx, ['13'], 'dup-2', 3)).toMatchObject({ kind: 'already_solved', state: ls });
  });

  it('an unsolved, unrevealed challenge cannot be resolved', () => {
    const ls = open().state;
    expect(resolveChallenge(ls, ctx, 1).token).toBeNull();
  });
});

describe('ratio variant', () => {
  it('accepts 4 and 8, explains reversed and equal splits', () => {
    let ls = open('fractions_ratios').state;
    const rev = submit(ls, ['8', '4']);
    if (rev.kind !== 'evaluated') throw new Error();
    expect(rev.feedback.misconception).toBe('ratio_reversed');
    ls = rev.state;
    const eq = submit(ls, ['6', '6']);
    if (eq.kind !== 'evaluated') throw new Error();
    expect(eq.feedback.misconception).toBe('equal_split');
    const ok = submit(eq.state, ['4', '8']);
    expect(ok.kind === 'evaluated' && ok.feedback.tone).toBe('correct');
  });
});

describe('tokens, switching, adaptation', () => {
  it('issues exactly one token per context and consumes it exactly once', () => {
    let ls = open().state;
    const r = submit(ls, ['12']);
    if (r.kind !== 'evaluated') throw new Error();
    const res = resolveChallenge(r.state, ctx, 1);
    ls = res.state;
    expect(resolveChallenge(ls, ctx, 2).state).toBe(ls);
    expect(requestChallenge(ls, ctx, PID).kind).toBe('already_resolved');
    const c1 = consumeToken(ls, res.token!.id, 'bridge_plan');
    expect(c1.ok).toBe(true);
    expect(consumeToken(c1.state, res.token!.id, 'bridge_plan').ok).toBe(false);
    expect(consumeToken(ls, res.token!.id, 'wheel_plan').ok).toBe(false);
  });

  it('switching question records the old one as abandoned (not incorrect) and steps down', () => {
    const start = open('multiplying');
    const sw = switchQuestion(start.state, ctx, PID, 7);
    if (sw.kind === 'already_resolved') throw new Error();
    expect(sw.pending.skillId).toBe('add_within_20');
    expect(sw.state.resolutions.at(-1)).toMatchObject({ result: 'abandoned', skillId: 'multiply_facts' });
    expect(sw.state.attempts).toHaveLength(0);
  });

  it('at the top tier, switching offers the fraction alternative first', () => {
    const sw = switchQuestion(open('fractions_ratios').state, ctx, PID, 7);
    expect(sw.kind !== 'already_resolved' && sw.pending.skillId).toBe('fraction_of_quantity');
  });

  it('one error never changes placement; two first-attempt errors in the last three step down', () => {
    const rec = (correct: boolean, i: number) => ({ attemptId: `x${i}`, instanceId: `i${i}`, skillId: 'multiply_facts', templateId: 't', representation: 'array', seed: 1, response: '1', correct, attemptNumber: 1, hintsShown: 0, misconception: null, at: i });
    const base = initialLearning('multiplying');
    expect(chooseTier({ ...base, attempts: [rec(false, 1)] }, ctx)).toBe(2);
    expect(chooseTier({ ...base, attempts: [rec(false, 1), rec(true, 2), rec(false, 3)] }, ctx)).toBe(1);
    const indep = (i: number) => ({ instanceId: `i${i}`, contextId: 'bridge_plan', skillId: 'multiply_facts', result: 'independent' as const, at: i });
    expect(chooseTier({ ...base, resolutions: [indep(1), indep(2)] }, ctx)).toBe(3);
  });

  it('pending question, hints and attempts round-trip through JSON and validation', () => {
    let ls = open().state;
    ls = showHint(ls, ctx).state;
    const r = submit(ls, ['7']);
    if (r.kind !== 'evaluated') throw new Error();
    const back = validateLearningState(JSON.parse(JSON.stringify(r.state)), [ctx]);
    expect(back).toEqual(r.state);
    const resumed = requestChallenge(back!, ctx, PID);
    expect(resumed.kind).toBe('resumed');
    if (resumed.kind === 'resumed') expect(resumed.pending.hintsShown).toBe(1);
    expect(validateLearningState({ ...r.state, readiness: 'grade3' }, [ctx])).toBeNull();
    expect(validateLearningState({ ...r.state, pending: { ...r.state.pending, contextId: 'nope' } }, [ctx])).toBeNull();
    expect(validateLearningState({ ...r.state, pending: { ...r.state.pending, hintsShown: 9 } }, [ctx])).toBeNull();
  });
});

describe('grade sets only the starting tier (D23)', () => {
  it('maps K–6 and "not given" to a start, with the same token for every grade', () => {
    const start = (g: Grade | null) => {
      const r = requestChallenge(setGrade(initialLearning(), g), ctx, 'local-gradeprobe');
      if (r.kind === 'already_resolved') throw new Error('unexpected');
      return r.variant.skillId;
    };
    expect(start('K')).toBe('count_objects');
    expect(start('1')).toBe('add_within_20');
    expect(start('2')).toBe('add_within_20');
    expect(start('3')).toBe('multiply_facts');
    expect(start('4')).toBe('multiply_facts');
    expect(start('5')).toBe('ratio_share');
    expect(start('6')).toBe('ratio_share');
    expect(start(null)).toBe('add_within_20');
    for (const g of GRADES) expect(readinessForGrade(g)).not.toBe('unsure');
  });
  it('a grade never locks: two first-attempt errors still step down a tier', () => {
    let ls = setGrade(initialLearning(), '6');
    for (let i = 0; i < 2; i++) {
      const r = requestChallenge(ls, ctx, 'local-gradeprobe');
      if (r.kind === 'already_resolved') throw new Error('unexpected');
      const s = submitAnswer(r.state, ctx, ['6', '6'], `g${i}`, i);
      ls = switchQuestion(s.state, ctx, 'local-gradeprobe', i).state;
      ls = { ...ls, pending: null };
    }
    const r = requestChallenge(ls, ctx, 'local-gradeprobe');
    expect(r.kind !== 'already_resolved' && r.variant.skillId).toBe('multiply_facts');
  });
  it('stored grade is validated; an old save without one reads as not given', () => {
    const raw = JSON.parse(JSON.stringify(setGrade(initialLearning(), '3')));
    expect(validateLearningState(raw, [ctx])?.grade).toBe('3');
    const { grade: _g, ...old } = raw;
    expect(validateLearningState(old, [ctx])?.grade).toBeNull();
    expect(validateLearningState({ ...raw, grade: '9' }, [ctx])).toBeNull();
  });
});
