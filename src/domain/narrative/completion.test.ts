import { describe, expect, it } from 'vitest';
import { BRIDGE_PLAN, BRIDGE_SOURCE_ENERGY } from '../../content/challenges.ts';
import { BRIDGE_QUEST, STORY } from '../../content/story.ts';
import { initialLearning, requestChallenge, resolveChallenge, revealSolution, submitAnswer, type LearningState, type Readiness } from '../learning/challenge.ts';
import { toString } from '../math/rational.ts';
import { grant, initialProgress, validateProgress } from '../progress/progress.ts';
import { completeQuest, completionConsistent, knownReceipts, questDone, type CompletionFacts, type QuestSnapshot } from './completion.ts';
import { applyEvent, hasNews, initialStory, interact } from './story.ts';

const PID = 'local-test0001';
const facts: CompletionFacts = { matched: true, walkable: true, energy: { expected: BRIDGE_PLAN.energyConfiguration, source: BRIDGE_SOURCE_ENERGY } };
const answerOf = (ls: LearningState) => {
  const v = [...BRIDGE_PLAN.tiers, ...BRIDGE_PLAN.alternates].find((t) => t.skillId === ls.pending!.skillId)!;
  return v.answer.map(toString);
};

/** Story at "tell the inventor" (deck laid), with the plan solved (or shown after two wrong tries). */
function readyToFinish(readiness: Readiness, how: 'solve' | 'reveal' = 'solve'): QuestSnapshot {
  let story = initialStory(STORY);
  for (const t of ['npc_inventor', 'poi_crossing', 'npc_inventor']) story = interact(STORY, story, t).state;
  const req = requestChallenge(initialLearning(readiness), BRIDGE_PLAN, PID);
  if (req.kind === 'already_resolved') throw new Error('unexpected');
  let ls = req.state;
  if (how === 'solve') {
    const e = submitAnswer(ls, BRIDGE_PLAN, answerOf(ls), 's1', 10);
    if (e.kind !== 'evaluated') throw new Error(e.kind);
    ls = e.state;
  } else {
    for (const id of ['w1', 'w2']) {
      const e = submitAnswer(ls, BRIDGE_PLAN, answerOf(ls).map(() => '999'), id, 10);
      if (e.kind !== 'evaluated') throw new Error(e.kind);
      ls = e.state;
    }
    ls = revealSolution(ls, BRIDGE_PLAN).state;
  }
  ls = resolveChallenge(ls, BRIDGE_PLAN, 20).state;
  story = applyEvent(STORY, story, 'ev_bridge_plan_resolved');
  story = applyEvent(STORY, story, 'ev_bridge_deck_laid');
  expect(story.quests[BRIDGE_QUEST]!.stage).toBe('finish');
  return { story, learning: ls, progress: initialProgress() };
}

describe('finishing the bridge quest (one transaction)', () => {
  it('pays 40 XP once, consumes the plan token, moves the story to done and writes the journal', () => {
    const s = readyToFinish('adding');
    expect(hasNews(STORY, s.story, 'npc_inventor')).toBe(true); // the "!" shows: the inventor has something to say
    const r = completeQuest(STORY, BRIDGE_QUEST, s, facts, 5_000);
    expect(r.kind).toBe('completed');
    if (r.kind !== 'completed') return;
    expect(r.receipt).toEqual({ id: 'rcpt_q_bridge_01_v1', source: BRIDGE_QUEST, xp: 40, at: 5_000 });
    expect(r.state.progress).toEqual({ xp: 40, receipts: [r.receipt] });
    expect(r.state.story.quests[BRIDGE_QUEST]!.stage).toBe('done');
    expect(r.state.story.flags).toContain('crossing_open');
    expect(r.state.story.journal.at(-1)).toBe('j_crossing_open');
    expect(r.state.learning.tokens.find((t) => t.contextId === 'bridge_plan')).toMatchObject({ consumed: true, energy: [4, 8] });
    expect(completionConsistent(STORY, r.state)).toBe(true);
    expect(questDone(STORY, r.state, BRIDGE_QUEST)).toBe(true);
    // the input snapshot was not touched (all or nothing)
    expect(s.progress.xp).toBe(0);
    expect(s.learning.tokens[0]!.consumed).toBe(false);
  });

  it('asking again (repeat, reload, double tap) never pays twice', () => {
    const first = completeQuest(STORY, BRIDGE_QUEST, readyToFinish('counting'), facts, 1);
    if (first.kind !== 'completed') throw new Error(first.kind);
    const again = completeQuest(STORY, BRIDGE_QUEST, first.state, facts, 2);
    expect(again.kind).toBe('already_completed');
    expect(again.state).toBe(first.state);
    // even a snapshot that was rolled back to "finish" but kept its receipt pays nothing
    const rolled = { ...first.state, story: readyToFinish('counting').story };
    expect(completeQuest(STORY, BRIDGE_QUEST, rolled, facts, 3).kind).toBe('already_completed');
    expect(grant(first.state.progress, first.receipt).granted).toBe(false);
  });

  it('the same reward at every readiness, and when the plan was shown rather than solved', () => {
    const results = (['counting', 'adding', 'multiplying', 'fractions_ratios', 'unsure'] as Readiness[]).map((r) => completeQuest(STORY, BRIDGE_QUEST, readyToFinish(r), facts, 9));
    const shown = completeQuest(STORY, BRIDGE_QUEST, readyToFinish('counting', 'reveal'), facts, 9);
    for (const r of [...results, shown]) {
      expect(r.kind).toBe('completed');
      if (r.kind !== 'completed') continue;
      expect(r.state.progress.xp).toBe(40);
      expect(r.state.story.quests[BRIDGE_QUEST]!.stage).toBe('done');
      expect([...r.state.story.flags].sort()).toEqual([...results[0]!.state.story.flags].sort());
    }
    // learning evidence stays honest: the shown plan is recorded as revealed
    if (shown.kind === 'completed') expect(shown.state.learning.tokens[0]!.result).toBe('revealed');
  });

  it.each<[string, Partial<CompletionFacts>, string]>([
    ['a missing plank', { matched: false }, 'matched_components'],
    ['no walk from bank to bank', { walkable: false }, 'walkable_connection'],
    ['a different energy split', { energy: { expected: [6, 6], source: 12 } }, 'energy_configuration'],
    ['energy that does not use the whole source', { energy: { expected: [4, 8], source: 14 } }, 'energy_configuration'],
  ])('refuses with %s and changes nothing', (_l, change, missing) => {
    const s = readyToFinish('adding');
    const r = completeQuest(STORY, BRIDGE_QUEST, s, { ...facts, ...change }, 1);
    expect(r).toMatchObject({ kind: 'not_ready', missing: [missing] });
    expect(r.state).toBe(s);
  });

  it('needs the plan: no token, no completion', () => {
    const s = readyToFinish('adding');
    const r = completeQuest(STORY, BRIDGE_QUEST, { ...s, learning: { ...s.learning, tokens: [] } }, facts, 1);
    expect(r).toMatchObject({ kind: 'not_ready', missing: ['learning_resolution', 'energy_configuration'] });
  });

  it('only from "tell the inventor": an earlier stage is refused', () => {
    const s = readyToFinish('adding');
    const early = { ...s, story: { ...s.story, quests: { [BRIDGE_QUEST]: { stage: 'build', version: 1 } } } };
    expect(completeQuest(STORY, BRIDGE_QUEST, early, facts, 1)).toMatchObject({ kind: 'not_ready', missing: ['wrong_stage'] });
    expect(completeQuest(STORY, 'q_unknown', s, facts, 1)).toMatchObject({ kind: 'not_ready', missing: ['wrong_stage'] });
  });

  it('a half-written state (story done without receipt, or receipt without story) is not whole', () => {
    const r = completeQuest(STORY, BRIDGE_QUEST, readyToFinish('adding'), facts, 1);
    if (r.kind !== 'completed') throw new Error(r.kind);
    const before = readyToFinish('adding');
    expect(completionConsistent(STORY, before)).toBe(true);
    expect(completionConsistent(STORY, { ...r.state, progress: initialProgress() })).toBe(false);
    expect(completionConsistent(STORY, { ...before, progress: r.state.progress })).toBe(false);
    expect(completionConsistent(STORY, { ...r.state, learning: before.learning })).toBe(false); // paid but the plan was never used up
  });
});

describe('stored rewards', () => {
  const known = knownReceipts(STORY);
  it('knows the bridge receipt and its XP', () => {
    expect([...known]).toEqual([['rcpt_q_bridge_01_v1', { source: BRIDGE_QUEST, xp: 40 }]]);
  });
  it('accepts exactly what was paid and refuses anything else', () => {
    const paid = { xp: 40, receipts: [{ id: 'rcpt_q_bridge_01_v1', source: BRIDGE_QUEST, xp: 40, at: 1 }] };
    expect(validateProgress(paid, known)).toEqual(paid);
    expect(validateProgress(initialProgress(), known)).toEqual(initialProgress());
    expect(validateProgress({ ...paid, xp: 400 }, known)).toBeNull(); // total does not add up
    expect(validateProgress({ xp: 80, receipts: [paid.receipts[0], paid.receipts[0]] }, known)).toBeNull(); // paid twice
    expect(validateProgress({ xp: 99, receipts: [{ ...paid.receipts[0], xp: 99 }] }, known)).toBeNull(); // changed amount
    expect(validateProgress({ xp: 5, receipts: [{ id: 'rcpt_made_up', source: 'x', xp: 5, at: 1 }] }, known)).toBeNull();
    expect(validateProgress({ xp: 0 }, known)).toBeNull();
  });
});
