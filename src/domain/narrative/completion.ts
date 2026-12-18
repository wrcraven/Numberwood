/**
 * Quest completion as one transaction (SLICE_CONTRACT bridge.completion_requires;
 * the wheel commits only an actual correct allocation; the regulator only a
 * won encounter, in the same step as the winning move).
 *
 * Every requirement is checked against the real state the caller passes in
 * (built cells, the walk grid, the learning token), never a counter. When all
 * hold, the planning token is consumed, the story moves on and the reward is
 * paid, all in one new snapshot: either everything changes or nothing does.
 * A receipt id can only be paid once, so repeating the conversation, a reload
 * or a duplicate call never doubles the reward.
 * Pure: the caller passes the time.
 */
import { consumeToken, type LearningState } from '../learning/challenge.ts';
import { grant, hasReceipt, type ProgressState, type Receipt } from '../progress/progress.ts';
import { applyEvent, isPastStage, questOpen, type CompletionRequirement, type StoryDefs, type StoryState } from './story.ts';

export interface QuestSnapshot {
  readonly story: StoryState;
  readonly learning: LearningState;
  readonly progress: ProgressState;
}

/** What the world says right now, worked out by the caller from the real cells and walk grid. */
export interface CompletionFacts {
  /** every blueprint cell holds exactly its required piece */
  readonly matched: boolean;
  /** the explorer can walk from one bank to the other over what was built */
  readonly walkable: boolean;
  /** the energy split the project needs, and the size of the source it is drawn from */
  readonly energy: { readonly expected: readonly number[]; readonly source: number };
  /** the gates send every stored unit to a branch and each branch gets exactly its share */
  readonly allocation: boolean;
  /** the encounter this quest is about has just been won (its thump brought to zero) */
  readonly encounterWon: boolean;
  /** the habitat piece stands on the explorer's own meadow (in the world, not a counter) */
  readonly habitatPlaced?: boolean;
  /** the listening station's cups hang on exactly the beats that chime (rhythm.ts) */
  readonly patternMatched?: boolean;
  /** every outlined cell of the quest's build site holds a block (the second post, the sapling beds; looked up in the world) */
  readonly siteBuilt?: boolean;
}

export type Missing = CompletionRequirement | 'wrong_stage';

export type CompletionResult =
  | { readonly kind: 'completed'; readonly state: QuestSnapshot; readonly receipt: Receipt }
  | { readonly kind: 'already_completed'; readonly state: QuestSnapshot }
  | { readonly kind: 'not_ready'; readonly state: QuestSnapshot; readonly missing: readonly Missing[] };

const sameNumbers = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((n, i) => n === b[i]);

export function completeQuest(defs: StoryDefs, questId: string, s: QuestSnapshot, facts: CompletionFacts, now: number): CompletionResult {
  const q = defs.quests.get(questId);
  const c = q?.completion;
  if (!q || !c) return { kind: 'not_ready', state: s, missing: ['wrong_stage'] };
  if (hasReceipt(s.progress, q.rewardReceiptId)) return { kind: 'already_completed', state: s };
  if (s.story.quests[q.id]?.stage !== c.stage) return { kind: 'not_ready', state: s, missing: ['wrong_stage'] };

  const token = c.challenge === null ? null : s.learning.tokens.find((t) => t.contextId === c.challenge) ?? null;
  const holds: Record<CompletionRequirement, boolean> = {
    matched_components: facts.matched,
    // the plan was solved, taught or shown: any resolution counts, so a child who needed help finishes the same way
    learning_resolution: token !== null,
    // the stabilizer split recorded with the plan is exactly the project's, and uses the whole source (no energy made up)
    energy_configuration:
      token !== null && sameNumbers(token.energy, facts.energy.expected) && token.energy.every((n) => Number.isSafeInteger(n) && n >= 0) && token.energy.reduce((a, n) => a + n, 0) === facts.energy.source,
    walkable_connection: facts.walkable,
    allocation_matched: facts.allocation,
    encounter_won: facts.encounterWon,
    habitat_placed: facts.habitatPlaced === true,
    pattern_matched: facts.patternMatched === true,
    site_built: facts.siteBuilt === true,
  };
  const missing = c.requires.filter((r) => !holds[r]);
  // a quest with a question needs its plan's token (one without, such as a habitat, needs none)
  if (missing.length > 0 || (c.challenge !== null && !token)) return { kind: 'not_ready', state: s, missing };

  const learning = !token || token.consumed || c.challenge === null ? s.learning : consumeToken(s.learning, token.id, c.challenge).state;
  const story = applyEvent(defs, s.story, c.event);
  const receipt: Receipt = { id: q.rewardReceiptId, source: q.id, xp: c.rewardXp, at: now };
  const progress = grant(s.progress, receipt).state;
  return { kind: 'completed', state: { story, learning, progress }, receipt };
}

/** Every receipt the content can pay, with its XP (for validating a stored save). */
export function knownReceipts(defs: StoryDefs): Map<string, { source: string; xp: number }> {
  const out = new Map<string, { source: string; xp: number }>();
  for (const q of defs.quests.values()) if (q.completion) out.set(q.rewardReceiptId, { source: q.id, xp: q.completion.rewardXp });
  return out;
}

/**
 * Is this a whole state? A quest past its completion stage must have its
 * receipt and a consumed token, and a receipt must never be ahead of its
 * quest. A save that fails this was not written by a completed transaction.
 */
export function completionConsistent(defs: StoryDefs, s: QuestSnapshot): boolean {
  for (const q of defs.quests.values()) {
    const c = q.completion;
    if (!c) continue;
    const past = isPastStage(defs, s.story, q.id, c.stage);
    const paid = hasReceipt(s.progress, q.rewardReceiptId);
    if (past !== paid) return false;
    if (paid && c.challenge !== null && !s.learning.tokens.some((t) => t.contextId === c.challenge && t.consumed)) return false;
  }
  return true;
}

/**
 * The quest the objective card is about: the first quest (in story order)
 * that has appeared and is not finished; once every open quest is finished,
 * the last one (its "done" objective lets the story rest).
 */
export function activeQuest(defs: StoryDefs, s: Pick<QuestSnapshot, 'story' | 'progress'>): string | null {
  let last: string | null = null;
  for (const q of defs.quests.values()) {
    if (!questOpen(defs, s.story, q.id)) continue;
    // a quest with no completion (the chapter ending) is finished once it reaches its last stage
    const finished = q.completion ? hasReceipt(s.progress, q.rewardReceiptId) : s.story.quests[q.id]?.stage === q.stages.at(-1)?.id;
    if (!finished) return q.id;
    last = q.id;
  }
  return last;
}

/**
 * May this encounter be under way? Only while its quest has appeared, stands
 * in the encounter's stage and is not yet paid (winning pays and ends it in
 * one step, so a finished quest never keeps a session).
 */
export function encounterAllowed(defs: StoryDefs, s: Pick<QuestSnapshot, 'story' | 'progress'>, encounterId: string): boolean {
  const e = defs.encounters.get(encounterId);
  if (!e || !questOpen(defs, s.story, e.quest) || s.story.quests[e.quest]?.stage !== e.stage) return false;
  return !questDone(defs, s, e.quest);
}

/** Is the quest finished (paid)? */
export function questDone(defs: StoryDefs, s: Pick<QuestSnapshot, 'progress'>, questId: string): boolean {
  const q = defs.quests.get(questId);
  return !!q && hasReceipt(s.progress, q.rewardReceiptId);
}
