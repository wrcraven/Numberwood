import { describe, expect, it } from 'vitest';
import { BRIDGE_PLAN, BRIDGE_SOURCE_ENERGY, REGULATOR_DRAW, WHEEL_PLAN } from '../../content/challenges.ts';
import { WHEEL_DEVICE } from '../../content/devices.ts';
import { BRIDGE_QUEST, STORY } from '../../content/story.ts';
import { consumeToken, initialLearning, requestChallenge, resolveChallenge, revealSolution, submitAnswer, type LearningState, type Readiness } from '../learning/challenge.ts';
import { toString } from '../math/rational.ts';
import { grant, initialProgress, validateProgress } from '../progress/progress.ts';
import { activeQuest, completeQuest, completionConsistent, encounterAllowed, knownReceipts, questDone, type CompletionFacts, type QuestSnapshot } from './completion.ts';
import { applyEvent, hasNews, initialStory, interact } from './story.ts';

const PID = 'local-test0001';
const facts: CompletionFacts = { matched: true, walkable: true, energy: { expected: BRIDGE_PLAN.energyConfiguration, source: BRIDGE_SOURCE_ENERGY }, allocation: false, encounterWon: false };
const answerOf = (ls: LearningState, ctx = BRIDGE_PLAN) => {
  const v = [...ctx.tiers, ...ctx.alternates].find((t) => t.skillId === ls.pending!.skillId)!;
  return v.answer.map(toString);
};
const WHEEL_QUEST = 'q_wheel_01';
/** the wheel: no deck or walk to check, but the gates must share all 12 units, 4 to each trough */
const wheelFacts: CompletionFacts = { matched: false, walkable: false, energy: { expected: WHEEL_DEVICE.shares, source: WHEEL_DEVICE.source }, allocation: true, encounterWon: false };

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
  it('knows each quest receipt and its XP', () => {
    expect([...known]).toEqual([
      ['rcpt_q_bridge_01_v1', { source: BRIDGE_QUEST, xp: 40 }],
      ['rcpt_q_wheel_01_v1', { source: WHEEL_QUEST, xp: 40 }],
      ['rcpt_q_regulator_01_v1', { source: 'q_regulator_01', xp: 60 }],
      ['rcpt_q_moss_01_v1', { source: 'q_moss_01', xp: 20 }],
      ['rcpt_q_notes_01_v1', { source: 'q_notes_01', xp: 40 }],
      ['rcpt_q_notes_02_v1', { source: 'q_notes_02', xp: 40 }],
      ['rcpt_q_notes_03_v1', { source: 'q_notes_03', xp: 40 }],
      ['rcpt_q_notes_04_v1', { source: 'q_notes_04', xp: 40 }],
      ['rcpt_q_orchard_01_v1', { source: 'q_orchard_01', xp: 40 }],
      ['rcpt_q_orchard_02_v1', { source: 'q_orchard_02', xp: 40 }],
      ['rcpt_q_orchard_03_v1', { source: 'q_orchard_03', xp: 40 }],
      ['rcpt_q_orchard_04_v1', { source: 'q_orchard_04', xp: 40 }],
      ['rcpt_q_map_01_v1', { source: 'q_map_01', xp: 40 }],
      ['rcpt_q_map_02_v1', { source: 'q_map_02', xp: 40 }],
      ['rcpt_q_map_03_v1', { source: 'q_map_03', xp: 40 }],
      ['rcpt_q_map_04_v1', { source: 'q_map_04', xp: 40 }],
      ['rcpt_q_fields_01_v1', { source: 'q_fields_01', xp: 40 }],
      ['rcpt_q_fields_02_v1', { source: 'q_fields_02', xp: 40 }],
      ['rcpt_q_fields_03_v1', { source: 'q_fields_03', xp: 40 }],
      ['rcpt_q_fields_04_v1', { source: 'q_fields_04', xp: 40 }],
    ]);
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

/** The bridge finished, then the wheel quest walked to "share the water" with its plan solved (or shown). */
function readyToShare(readiness: Readiness, how: 'solve' | 'reveal' = 'solve'): QuestSnapshot {
  const bridge = completeQuest(STORY, BRIDGE_QUEST, readyToFinish(readiness), facts, 100);
  if (bridge.kind !== 'completed') throw new Error(bridge.kind);
  let story = bridge.state.story;
  expect(activeQuest(STORY, { story, progress: bridge.state.progress })).toBe(WHEEL_QUEST);
  for (const t of ['poi_wheel', 'poi_troughs', 'poi_tank']) story = interact(STORY, story, t).state;
  expect(story.quests[WHEEL_QUEST]!.stage).toBe('plan');
  const req = requestChallenge(bridge.state.learning, WHEEL_PLAN, PID);
  if (req.kind === 'already_resolved') throw new Error('unexpected');
  let ls = req.state;
  if (how === 'solve') {
    const e = submitAnswer(ls, WHEEL_PLAN, answerOf(ls, WHEEL_PLAN), 'ws1', 110);
    if (e.kind !== 'evaluated') throw new Error(e.kind);
    ls = e.state;
  } else {
    for (const id of ['ww1', 'ww2']) {
      const e = submitAnswer(ls, WHEEL_PLAN, answerOf(ls, WHEEL_PLAN).map(() => '999'), id, 110);
      if (e.kind !== 'evaluated') throw new Error(e.kind);
      ls = e.state;
    }
    ls = revealSolution(ls, WHEEL_PLAN).state;
  }
  ls = resolveChallenge(ls, WHEEL_PLAN, 120).state;
  story = applyEvent(STORY, story, 'ev_wheel_plan_resolved');
  expect(story.quests[WHEEL_QUEST]!.stage).toBe('share');
  return { story, learning: ls, progress: bridge.state.progress };
}

describe('finishing the wheel quest (one transaction)', () => {
  it('opens only after the crossing, then pays 40 XP once for an actual correct share', () => {
    const fresh = { story: initialStory(STORY), progress: initialProgress() };
    expect(activeQuest(STORY, fresh)).toBe(BRIDGE_QUEST);
    const s = readyToShare('adding');
    const r = completeQuest(STORY, WHEEL_QUEST, s, wheelFacts, 9_000);
    expect(r.kind).toBe('completed');
    if (r.kind !== 'completed') return;
    expect(r.receipt).toEqual({ id: 'rcpt_q_wheel_01_v1', source: WHEEL_QUEST, xp: 40, at: 9_000 });
    expect(r.state.progress.xp).toBe(80);
    expect(r.state.story.quests[WHEEL_QUEST]!.stage).toBe('done');
    expect(r.state.story.flags).toContain('wheel_fixed');
    expect(r.state.story.journal.slice(-2)).toEqual(['j_wheel_fixed', 'j_pulse_still']);
    expect(r.state.learning.tokens.find((t) => t.contextId === 'wheel_plan')).toMatchObject({ consumed: true, energy: [4, 4, 4] });
    expect(completionConsistent(STORY, r.state)).toBe(true);
    // the wheel's fix opens the next quest: the thump is still there
    expect(activeQuest(STORY, r.state)).toBe('q_regulator_01');
    expect(completeQuest(STORY, WHEEL_QUEST, r.state, wheelFacts, 9_001).kind).toBe('already_completed');
  });

  it('a plan answer alone is not enough: gates that do not share 4, 4, 4 change nothing', () => {
    const s = readyToShare('counting');
    const r = completeQuest(STORY, WHEEL_QUEST, s, { ...wheelFacts, allocation: false }, 1);
    expect(r).toMatchObject({ kind: 'not_ready', missing: ['allocation_matched'] });
    expect(r.state).toBe(s);
    const unequal = completeQuest(STORY, WHEEL_QUEST, s, { ...wheelFacts, energy: { expected: [6, 3, 3], source: 12 } }, 1);
    expect(unequal).toMatchObject({ kind: 'not_ready', missing: ['energy_configuration'] });
  });

  it('the same reward and world at every readiness, and when the plan was shown', () => {
    const all = (['counting', 'adding', 'multiplying', 'fractions_ratios', 'unsure'] as Readiness[]).map((r) => completeQuest(STORY, WHEEL_QUEST, readyToShare(r), wheelFacts, 9));
    const shown = completeQuest(STORY, WHEEL_QUEST, readyToShare('counting', 'reveal'), wheelFacts, 9);
    for (const r of [...all, shown]) {
      if (r.kind !== 'completed') throw new Error(r.kind);
      expect(r.state.progress.xp).toBe(80);
      expect([...r.state.story.flags].sort()).toEqual([...(all[0] as { state: QuestSnapshot }).state.story.flags].sort());
    }
    if (shown.kind === 'completed') expect(shown.state.learning.tokens.find((t) => t.contextId === 'wheel_plan')!.result).toBe('revealed');
  });
});

describe('finishing the regulator quest (the winning move, one transaction)', () => {
  const REG = 'q_regulator_01';
  const won: CompletionFacts = { matched: false, walkable: false, energy: { expected: [], source: 0 }, allocation: false, encounterWon: true };
  /** wheel fixed and paid, the regulator found (stage steady), and n draws taken (each draw's question solved and its token used) */
  function steadyStage(draws: number, readiness: Readiness = 'adding'): QuestSnapshot {
    const wheel = completeQuest(STORY, WHEEL_QUEST, readyToShare(readiness), wheelFacts, 9_000);
    if (wheel.kind !== 'completed') throw new Error(wheel.kind);
    const story = interact(STORY, applyEvent(STORY, wheel.state.story, 'ev_reached_north_bank'), 'poi_regulator').state;
    expect(story.quests[REG]!.stage).toBe('steady');
    let ls = wheel.state.learning;
    for (let i = 0; i < draws; i++) {
      const req = requestChallenge(ls, REGULATOR_DRAW, PID);
      if (req.kind === 'already_resolved') throw new Error('unexpected');
      const e = submitAnswer(req.state, REGULATOR_DRAW, answerOf(req.state, REGULATOR_DRAW), `rd${i}`, 200 + i);
      if (e.kind !== 'evaluated') throw new Error(e.kind);
      const r = resolveChallenge(e.state, REGULATOR_DRAW, 210 + i);
      ls = consumeToken(r.state, r.token!.id, REGULATOR_DRAW.id).state;
    }
    return { story, learning: ls, progress: wheel.state.progress };
  }

  it('an encounter can be under way only in its stage, before its quest is paid', () => {
    const s = steadyStage(0);
    expect(encounterAllowed(STORY, s, 'regulator_01')).toBe(true);
    expect(encounterAllowed(STORY, s, 'dragon_01')).toBe(false);
    const found = { ...s, story: { ...s.story, quests: { ...s.story.quests, [REG]: { stage: 'find', version: 1 } } } };
    expect(encounterAllowed(STORY, found, 'regulator_01')).toBe(false);
  });

  it('pays 60 XP once, only for a won encounter that drew energy through its question', () => {
    const s = steadyStage(1);
    expect(completeQuest(STORY, REG, s, { ...won, encounterWon: false }, 1)).toMatchObject({ kind: 'not_ready', missing: ['encounter_won'] });
    expect(completeQuest(STORY, REG, steadyStage(0), won, 1)).toMatchObject({ kind: 'not_ready', missing: ['learning_resolution'] });
    const r = completeQuest(STORY, REG, s, won, 9_500);
    if (r.kind !== 'completed') throw new Error(r.kind);
    expect(r.receipt).toEqual({ id: 'rcpt_q_regulator_01_v1', source: REG, xp: 60, at: 9_500 });
    expect(r.state.progress.xp).toBe(140);
    expect(r.state.story.quests[REG]!.stage).toBe('done');
    expect(r.state.story.flags).toContain('regulator_steady');
    expect(r.state.story.journal.at(-1)).toBe('j_regulator_steady');
    expect(completionConsistent(STORY, r.state)).toBe(true);
    expect(encounterAllowed(STORY, r.state, 'regulator_01')).toBe(false);
    expect(questDone(STORY, r.state, REG)).toBe(true);
    expect(activeQuest(STORY, r.state)).toBe(REG); // the story rests on the last quest
    expect(completeQuest(STORY, REG, r.state, won, 9_501).kind).toBe('already_completed');
    // paid without a draw ever being used up: not a state a completion writes
    expect(completionConsistent(STORY, { ...r.state, learning: steadyStage(0).learning })).toBe(false);
  });

  it('the same reward and world at every readiness (and the 160 XP of the whole slice so far: 40 + 40 + 60 + 20 to come)', () => {
    const flags: string[][] = [];
    for (const readiness of ['counting', 'adding', 'multiplying', 'fractions_ratios', 'unsure'] as Readiness[]) {
      const r = completeQuest(STORY, REG, steadyStage(1, readiness), won, 9);
      if (r.kind !== 'completed') throw new Error(r.kind);
      expect(r.state.progress.xp).toBe(140);
      flags.push([...r.state.story.flags].sort());
    }
    expect(new Set(flags.map((f) => f.join())).size).toBe(1);
  });
});
