import { describe, expect, it } from 'vitest';
import { BRIDGE_PLAN as ctx, REGULATOR_DRAW } from '../../content/challenges.ts';
import {
  chooseTier, classify, consumeToken, initialLearning, KEEP_USED_REPEATABLE_TOKENS, liveToken, requestChallenge, readinessForGrade, resolveChallenge, revealSolution, setGrade, setReadiness, showHint, GRADES,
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
    ['multiplying', 'area_rect'], ['fractions_ratios', 'multiplicative_compare'],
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
    const req = requestChallenge(setGrade(initialLearning(), '6'), ctx, PID);
    if (req.kind === 'already_resolved') throw new Error();
    expect(req.pending.skillId).toBe('ratio_share');
    let ls = req.state;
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

  it('switching question records the old one as abandoned (not incorrect) and steps down one grade', () => {
    const start = open('multiplying');
    expect(start.pending.skillId).toBe('area_rect');
    const sw = switchQuestion(start.state, ctx, PID, 7);
    if (sw.kind === 'already_resolved') throw new Error();
    expect(sw.pending.skillId).toBe('equal_groups');
    expect(sw.state.resolutions.at(-1)).toMatchObject({ result: 'abandoned', skillId: 'area_rect' });
    expect(sw.state.attempts).toHaveLength(0);
  });

  it('switching offers a same-grade alternative first (grade 6: the equation), then one grade easier', () => {
    const six = requestChallenge(setGrade(initialLearning(), '6'), ctx, PID);
    if (six.kind === 'already_resolved') throw new Error();
    const sw = switchQuestion(six.state, ctx, PID, 7);
    if (sw.kind === 'already_resolved') throw new Error();
    expect(sw.pending.skillId).toBe('one_step_equation');
    const again = switchQuestion(sw.state, ctx, PID, 8);
    expect(again.kind !== 'already_resolved' && again.pending.skillId).toBe('multiplicative_compare');
  });

  it('one error never changes placement; two first-attempt errors in the last three step down one grade', () => {
    const rec = (correct: boolean, i: number, grade = 3) => ({ attemptId: `x${i}`, instanceId: `i${i}`, skillId: 'area_rect', templateId: 't', representation: 'array', seed: 1, response: '1', correct, attemptNumber: 1, hintsShown: 0, misconception: null, at: i, grade });
    const base = setGrade(initialLearning(), '3');
    expect(chooseTier({ ...base, attempts: [rec(false, 1)] }, ctx)).toBe(3);
    expect(chooseTier({ ...base, attempts: [rec(false, 1), rec(true, 2), rec(false, 3)] }, ctx)).toBe(2);
    // errors on questions written for another grade (a review) never move the working grade
    expect(chooseTier({ ...base, attempts: [rec(false, 1, 2), rec(false, 2, 2)] }, ctx)).toBe(3);
    // records from before grade questions carry no grade and are ignored
    const { grade: _g, ...old } = rec(false, 1);
    expect(chooseTier({ ...base, attempts: [old, { ...old, at: 2 }] }, ctx)).toBe(3);
    const indep = (i: number, grade: number) => ({ instanceId: `i${i}`, contextId: 'bridge_plan', skillId: 'area_rect', result: 'independent' as const, at: i, grade });
    expect(chooseTier({ ...base, resolutions: [indep(1, 3), indep(2, 3)] }, ctx)).toBe(4);
    // it keeps adapting from there: two more at grade 4 reach grade 5
    expect(chooseTier({ ...base, resolutions: [indep(1, 3), indep(2, 3), indep(3, 4), indep(4, 4)] }, ctx)).toBe(5);
    // a step down starts a fresh count, and success at the lower grade can climb back
    const down = [rec(false, 1), rec(false, 2)];
    expect(chooseTier({ ...base, attempts: down, resolutions: [indep(3, 2), indep(4, 2)] }, ctx)).toBe(3);
    // never below kindergarten, never above grade 6
    const k = setGrade(initialLearning(), 'K');
    expect(chooseTier({ ...k, attempts: [rec(false, 1, 0), rec(false, 2, 0)] }, ctx)).toBe(0);
    const six = setGrade(initialLearning(), '6');
    expect(chooseTier({ ...six, resolutions: [indep(1, 6), indep(2, 6)] }, ctx)).toBe(6);
  });

  it('a pending question from before the grade questions is dropped on load, not the whole save', () => {
    let ls = open().state;
    const raw = JSON.parse(JSON.stringify(ls));
    raw.pending.skillId = 'multiply_facts';
    const back = validateLearningState(raw, [ctx]);
    expect(back).not.toBeNull();
    expect(back!.pending).toBeNull();
    ls = back!;
    expect(requestChallenge(ls, ctx, PID).kind).toBe('new');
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
    expect(start('2')).toBe('equal_groups');
    expect(start('3')).toBe('area_rect');
    expect(start('4')).toBe('fraction_of_quantity');
    expect(start('5')).toBe('multiplicative_compare');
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
    expect(r.kind !== 'already_resolved' && r.variant.skillId).toBe('multiplicative_compare');
  });
  it('stored grade is validated; an old save without one reads as not given', () => {
    const raw = JSON.parse(JSON.stringify(setGrade(initialLearning(), '3')));
    expect(validateLearningState(raw, [ctx])?.grade).toBe('3');
    const { grade: _g, ...old } = raw;
    expect(validateLearningState(old, [ctx])?.grade).toBeNull();
    expect(validateLearningState({ ...raw, grade: '9' }, [ctx])).toBeNull();
  });
});

describe('a repeatable question: the regulator dial, asked for every draw', () => {
  const dial = REGULATOR_DRAW;
  /** request, answer with its own answer, resolve: one draw's question */
  const solveDial = (ls: LearningState, at: number) => {
    const req = requestChallenge(ls, dial, PID);
    if (req.kind === 'already_resolved') throw new Error('a token is still waiting');
    const v = dial.tiers.find((t) => t.skillId === req.pending.skillId)!;
    const e = submitAnswer(req.state, dial, v.answer.map(toString), `d${at}`, at);
    if (e.kind !== 'evaluated') throw new Error(e.kind);
    const r = resolveChallenge(e.state, dial, at);
    return { state: r.state, token: r.token!, skill: req.pending.skillId, instance: req.pending.instanceId };
  };

  it.each<[Readiness, string, string]>([
    ['counting', 'count_objects', '12'], ['adding', 'subtract_within_20', '9'], ['unsure', 'subtract_within_20', '9'],
    ['multiplying', 'divide_equal', '3'], ['fractions_ratios', 'decimal_operations', '3'],
  ])('%s → %s (answer %s); every one lets out the same section of 3', (r, skill, answer) => {
    const req = requestChallenge(initialLearning(r), dial, PID);
    if (req.kind === 'already_resolved') throw new Error();
    const v = dial.tiers.find((t) => t.skillId === req.pending.skillId)!;
    expect([v.skillId, v.answer.map(toString).join()]).toEqual([skill, answer]);
    expect(v.worked).toMatch(/One turn of the dial lets out one section: 3 units of energy\.$/);
    expect(solveDial(initialLearning(r), 5).token).toMatchObject({ contextId: 'regulator_draw', energy: [3], consumed: false });
  });

  it('the seven questions, one per grade, are about one dial: 12 marks in 4 sections of 3', () => {
    expect(dial.tiers.map((v) => v.prompt)).toEqual([
      'The dial has 4 sections of marks. Count all the marks. How many marks are there?',
      'A full dial has 12 lit marks. One turn lets out one section of 3 marks. How many marks stay lit? 12 − 3 = ?',
      'The dial has 4 sections with 3 marks in each. 3 + 3 + 3 + 3 = ? Jump by 3s on the number line.',
      "The dial's 12 marks are in 4 equal sections. 4 × ? = 12. How many marks are in one section?",
      'One section is 1/4 of the dial. Each mark is 1/12 of the dial. Fill in: 1/4 = ?/12.',
      'One turn lets out 0.25 of the full store. The full store is 12 units. 0.25 × 12 = ?',
      'One turn lets out 25% of the full store. The full store holds 12 units. How many units is 25% of 12?',
    ]);
    expect(dial.alternates).toEqual([]);
    expect(dial.tiers[2]!.misconceptions.map((m) => m.answer)).toEqual(['9', '7']);
  });

  it('an unused token is handed back; once it is used up, the next draw asks a new question with a new seed', () => {
    const a = solveDial(initialLearning('adding'), 10);
    expect(requestChallenge(a.state, dial, PID)).toMatchObject({ kind: 'already_resolved', token: { id: a.token.id } });
    expect(resolveChallenge(a.state, dial, 11).token!.id).toBe(a.token.id); // resolving again changes nothing
    const used = consumeToken(a.state, a.token.id, dial.id);
    expect(used.ok).toBe(true);
    expect(liveToken(used.state, dial)).toBeUndefined();
    const b = solveDial(used.state, 20);
    expect(b.instance).not.toBe(a.instance);
    expect(b.token.id).not.toBe(a.token.id);
    expect(b.state.resolutions.filter((r) => r.contextId === 'regulator_draw')).toHaveLength(2);
  });

  it(`a used-up token is no longer needed: only the newest ${KEEP_USED_REPEATABLE_TOKENS} are kept, the evidence is all kept`, () => {
    let ls = initialLearning('multiplying');
    for (let i = 0; i < 9; i++) {
      const r = solveDial(ls, 100 + i);
      ls = consumeToken(r.state, r.token.id, dial.id).state;
    }
    const tokens = ls.tokens.filter((t) => t.contextId === 'regulator_draw');
    expect(tokens).toHaveLength(KEEP_USED_REPEATABLE_TOKENS);
    expect(tokens.every((t) => t.consumed)).toBe(true);
    expect(ls.resolutions).toHaveLength(9);
    expect(validateLearningState(JSON.parse(JSON.stringify(ls)), [ctx, dial])).toEqual(ls);
  });

  it('adapts like any question, and every third draw reviews the grade below (spaced, interleaved practice)', () => {
    let ls = setGrade(initialLearning(), '2');
    const skills: string[] = [];
    for (let i = 0; i < 6; i++) {
      const r = solveDial(ls, 200 + i);
      skills.push(r.skill);
      ls = consumeToken(r.state, r.token.id, dial.id).state;
    }
    // grade 2, grade 2 (two independent: up to grade 3), review from grade 2, grade 3, grade 3 (up to 4), review from grade 3
    expect(skills).toEqual(['equal_groups', 'equal_groups', 'equal_groups', 'divide_equal', 'divide_equal', 'divide_equal']);
    // review answers carry no grade, so they never move the working grade
    const reviews = ls.resolutions.filter((r) => r.grade === undefined);
    expect(reviews).toHaveLength(2);
    // kindergarten has no grade below it: after two independent counts the child moves to grade 1, and the third draw reviews counting
    let k = setGrade(initialLearning(), 'K');
    const ks: string[] = [];
    for (let i = 0; i < 4; i++) {
      const r = solveDial(k, 300 + i);
      ks.push(r.skill);
      k = consumeToken(r.state, r.token.id, dial.id).state;
    }
    expect(ks).toEqual(['count_objects', 'count_objects', 'count_objects', 'subtract_within_20']);
  });

  it('a one-off plan keeps its single token for good, used or not', () => {
    let ls = open().state;
    const r = submit(ls, ['12']);
    if (r.kind !== 'evaluated') throw new Error();
    ls = resolveChallenge(r.state, ctx, 1).state;
    const tok = ls.tokens[0]!;
    ls = consumeToken(ls, tok.id, ctx.id).state;
    expect(requestChallenge(ls, ctx, PID)).toMatchObject({ kind: 'already_resolved', token: { id: tok.id, consumed: true } });
  });
});
