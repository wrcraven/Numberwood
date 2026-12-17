/**
 * Challenge lifecycle for a world context (request → submit/hint/reveal →
 * resolve → single-use token), with learning evidence kept separate from
 * game progress. Pure and serializable; the clock is passed in.
 *
 * Evidence rules (design/LEARNING_ENGINE.md):
 * - a hint before the first answer makes the result assisted;
 * - only the first submitted answer per instance counts as first-attempt evidence;
 * - a revealed solution is never independent evidence;
 * - unreadable input (format errors) is not a maths attempt;
 * - closing the panel keeps the same question; nothing is re-rolled on reload.
 */
import { evaluateResponse, type Evaluation } from '../math/rational.ts';
import { hashSeed } from '../math/rng.ts';
import type { SliceSkillId, VariantInstance } from './sliceVariants.ts';

export type Readiness = 'counting' | 'adding' | 'multiplying' | 'fractions_ratios' | 'unsure';
export const READINESS: readonly Readiness[] = ['counting', 'adding', 'multiplying', 'fractions_ratios', 'unsure'];

/**
 * The grade the child (or a grown-up) gives at the start. Optional, kept only
 * in the local save, never shown as a label; it picks the starting tier (each
 * job has a question written for every grade, tier = grade), then performance
 * adapts grade by grade (chooseTier). Same outcomes and rewards for all.
 */
export type Grade = 'K' | '1' | '2' | '3' | '4' | '5' | '6';
export const GRADES: readonly Grade[] = ['K', '1', '2', '3', '4', '5', '6'];
export const GRADE_START: Readonly<Record<Grade, Readiness>> = {
  K: 'counting', '1': 'adding', '2': 'adding', '3': 'multiplying', '4': 'multiplying', '5': 'fractions_ratios', '6': 'fractions_ratios',
};
export const readinessForGrade = (g: Grade | null): Readiness => (g ? GRADE_START[g] : 'unsure');
export type ResultType = 'independent' | 'assisted' | 'revealed' | 'abandoned';

export interface ChallengeContext {
  readonly id: string;
  readonly version: number;
  /** the question panel's heading ("The deck plan") */
  readonly title: string;
  /** variants in increasing tier order; index = tier */
  readonly tiers: readonly VariantInstance[];
  /** optional same-tier alternatives (e.g. fraction instead of ratio) */
  readonly alternates: readonly VariantInstance[];
  /** fixed world outcome applied by the token whatever the variant */
  readonly energyConfiguration: readonly number[];
  /**
   * A job that can be done again (drawing light during an encounter): each
   * time its token is used up, the next request asks a new question. A
   * one-off plan keeps its single token for good.
   */
  readonly repeatable?: boolean;
}

export interface Pending {
  readonly instanceId: string;
  readonly contextId: string;
  readonly contextVersion: number;
  readonly skillId: SliceSkillId;
  readonly tier: number;
  readonly seed: number;
  readonly attempts: number;
  /** null until the first readable answer */
  readonly firstCorrect: boolean | null;
  readonly hintsBeforeFirst: number;
  readonly hintsShown: number;
  readonly revealed: boolean;
  readonly solved: boolean;
  readonly submissionIds: readonly string[];
  /** the animated explainer was shown (support, like a hint; it never states the answer) */
  readonly explained?: boolean;
  /** asked one grade below the working grade as spaced review (repeatable jobs); never moves the working grade */
  readonly review?: boolean;
}

export interface AttemptRecord {
  readonly attemptId: string;
  readonly instanceId: string;
  readonly skillId: string;
  readonly templateId: string;
  readonly representation: string;
  readonly seed: number;
  readonly response: string;
  readonly correct: boolean;
  readonly attemptNumber: number;
  readonly hintsShown: number;
  readonly misconception: string | null;
  readonly at: number;
  /** the grade the question was written for (missing on records from before grade questions) */
  readonly grade?: number;
}

export interface ResolutionRecord {
  readonly instanceId: string;
  readonly contextId: string;
  readonly skillId: string;
  readonly result: ResultType;
  readonly at: number;
  /** the grade the question was written for (missing on records from before grade questions) */
  readonly grade?: number;
}

export interface Token {
  readonly id: string;
  readonly contextId: string;
  readonly contextVersion: number;
  readonly instanceId: string;
  readonly result: Exclude<ResultType, 'abandoned'>;
  readonly energy: readonly number[];
  readonly consumed: boolean;
}

export interface LearningState {
  readonly readiness: Readiness;
  /** null = not given ("Not sure") */
  readonly grade: Grade | null;
  readonly counter: number;
  readonly pending: Pending | null;
  readonly attempts: readonly AttemptRecord[];
  readonly resolutions: readonly ResolutionRecord[];
  readonly tokens: readonly Token[];
}

export const MAX_ATTEMPT_RECORDS = 500;

export const initialLearning = (readiness: Readiness = 'unsure', grade: Grade | null = null): LearningState => ({
  readiness, grade, counter: 0, pending: null, attempts: [], resolutions: [], tokens: [],
});

/** Starting tier (= grade) when no grade was given, from the older readiness choice. */
const START_TIER: Readonly<Record<Readiness, number>> = { counting: 0, adding: 1, multiplying: 3, fractions_ratios: 5, unsure: 1 };
const GRADE_INDEX: Readonly<Record<Grade, number>> = { K: 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6 };

/** The tier a child starts from: the grade they gave, or their readiness. */
export const startTier = (ls: Pick<LearningState, 'grade' | 'readiness'>): number => (ls.grade ? GRADE_INDEX[ls.grade] : START_TIER[ls.readiness]);

export function variantFor(ctx: ChallengeContext, p: Pick<Pending, 'skillId' | 'tier'>): VariantInstance {
  const v = ctx.tiers.find((t) => t.skillId === p.skillId) ?? ctx.alternates.find((t) => t.skillId === p.skillId);
  if (!v) throw new Error(`no variant ${p.skillId} in ${ctx.id}`);
  return v;
}

/** Adaptation thresholds (versioned with the learning engine, design/LEARNING_ENGINE.md). */
export const ADAPT = { stepDownErrors: 2, errorWindow: 3, stepUpIndependent: 2, reviewEvery: 3 } as const;

/**
 * The child's working grade, adapted from their starting grade (v2).
 * Replays the evidence in time order: at the working grade, 2 first-attempt
 * errors among the last 3 first answers step down one grade; 2 independent
 * solves (no hint, first answer right) step up one grade. Each step starts a
 * fresh count. Only questions written for the working grade count (review
 * questions from the grade below never move it). One error never changes
 * placement. Records from before grade questions carry no grade and are
 * ignored. Evidence from every job counts, so the grade follows the child,
 * not the job.
 */
export function workingGrade(ls: LearningState, maxGrade = 6): number {
  let g = Math.min(maxGrade, startTier(ls));
  type Ev = { at: number; kind: 'first_error' | 'first_right' | 'independent' };
  const events: (Ev & { grade: number })[] = [];
  for (const a of ls.attempts) if (a.grade !== undefined && a.attemptNumber === 1) events.push({ at: a.at, grade: a.grade, kind: a.correct ? 'first_right' : 'first_error' });
  for (const r of ls.resolutions) if (r.grade !== undefined && r.result === 'independent') events.push({ at: r.at, grade: r.grade, kind: 'independent' });
  // stable sort keeps an attempt before the resolution it led to
  events.sort((x, y) => x.at - y.at);
  let firsts: boolean[] = [];
  let independent = 0;
  for (const e of events) {
    if (e.grade !== g) continue;
    if (e.kind === 'independent') independent++;
    else firsts = [...firsts, e.kind === 'first_right'].slice(-ADAPT.errorWindow);
    if (firsts.filter((ok) => !ok).length >= ADAPT.stepDownErrors && g > 0) {
      g--;
      firsts = [];
      independent = 0;
    } else if (independent >= ADAPT.stepUpIndependent && g < maxGrade) {
      g++;
      firsts = [];
      independent = 0;
    }
  }
  return g;
}

/** The tier to ask in this context now: the working grade (contexts have one tier per grade). */
export function chooseTier(ls: LearningState, ctx: ChallengeContext): number {
  return Math.min(ctx.tiers.length - 1, workingGrade(ls, ctx.tiers.length - 1));
}

/**
 * Spaced, interleaved review for a job asked again and again (the dial):
 * every third question in it comes from one grade below the working grade,
 * so earlier skills are retrieved again between the new ones.
 */
export function isReviewTurn(ls: LearningState, ctx: ChallengeContext): boolean {
  if (!ctx.repeatable) return false;
  const done = ls.resolutions.filter((r) => r.contextId === ctx.id && r.result !== 'abandoned').length;
  return done % ADAPT.reviewEvery === ADAPT.reviewEvery - 1;
}

export type RequestResult =
  | { kind: 'new' | 'resumed'; state: LearningState; pending: Pending; variant: VariantInstance }
  | { kind: 'already_resolved'; state: LearningState; token: Token };

/**
 * The token that answers this context now: a one-off context's only token,
 * or a repeatable context's token that has not been used yet.
 */
export const liveToken = (ls: LearningState, ctx: ChallengeContext): Token | undefined =>
  ls.tokens.find((t) => t.contextId === ctx.id && t.contextVersion === ctx.version && !(ctx.repeatable && t.consumed));

/** Used-up tokens of a repeatable context that are kept (the newest ones); older ones are dropped so a save cannot grow without end. */
export const KEEP_USED_REPEATABLE_TOKENS = 4;

export function requestChallenge(ls: LearningState, ctx: ChallengeContext, profileId: string): RequestResult {
  const token = liveToken(ls, ctx);
  if (token) return { kind: 'already_resolved', state: ls, token };
  if (ls.pending && ls.pending.contextId === ctx.id) {
    if (ls.pending.contextVersion === ctx.version) return { kind: 'resumed', state: ls, pending: ls.pending, variant: variantFor(ctx, ls.pending) };
  }
  const tier = chooseTier(ls, ctx);
  if (tier > 0 && isReviewTurn(ls, ctx)) return startPending(ls, ctx, profileId, tier - 1, undefined, true);
  return startPending(ls, ctx, profileId, tier);
}

function startPending(ls: LearningState, ctx: ChallengeContext, profileId: string, tier: number, skill?: SliceSkillId, review = false): RequestResult & { kind: 'new' } {
  const variant = skill ? variantFor(ctx, { skillId: skill, tier }) : ctx.tiers[tier]!;
  const counter = ls.counter + 1;
  const instanceId = `${ctx.id}#${counter}`;
  const pending: Pending = {
    instanceId, contextId: ctx.id, contextVersion: ctx.version, skillId: variant.skillId, tier,
    seed: hashSeed(`${profileId}:${instanceId}`), attempts: 0, firstCorrect: null, hintsBeforeFirst: 0,
    hintsShown: 0, revealed: false, solved: false, submissionIds: [], ...(review ? { review: true } : {}),
  };
  return { kind: 'new', state: { ...ls, counter, pending }, pending, variant };
}

export interface Feedback {
  readonly tone: 'correct' | 'try_again' | 'format';
  readonly text: string;
  readonly misconception: string | null;
  /** true once a worked solution may be offered */
  readonly offerReveal: boolean;
}

export const FORMAT_TEXT: Readonly<Record<string, string>> = {
  empty: 'Type a number in each box first.',
  invalid_format: 'Use digits, like 12.',
  too_long: 'That number is too long. Try a shorter one.',
  zero_denominator: 'A fraction cannot have 0 on the bottom.',
  wrong_count: 'Fill in every box.',
};

export const TRY_AGAIN_TEXT = {
  offerReveal: 'Not quite yet. You can look at a hint, or I can show you how it works.',
  plain: 'Not quite. Look at the picture again, or try a hint.',
} as const;
export const correctText = (worked: string): string => `Yes! ${worked}`;

export function canReveal(p: Pending, v: VariantInstance): boolean {
  return !p.solved && (p.attempts >= 2 || p.hintsShown >= v.hints.length);
}

export type SubmitResult =
  | { kind: 'evaluated'; state: LearningState; evaluation: Evaluation; feedback: Feedback }
  | { kind: 'duplicate' | 'no_pending' | 'already_solved'; state: LearningState };

export function submitAnswer(ls: LearningState, ctx: ChallengeContext, inputs: readonly string[], submissionId: string, now: number): SubmitResult {
  const p = ls.pending;
  if (!p || p.contextId !== ctx.id) return { kind: 'no_pending', state: ls };
  if (p.submissionIds.includes(submissionId)) return { kind: 'duplicate', state: ls };
  if (p.solved) return { kind: 'already_solved', state: ls };
  const v = variantFor(ctx, p);
  const evaluation = evaluateResponse(v.schema, v.answer, inputs);
  const submissionIds = [...p.submissionIds, submissionId].slice(-32);
  if (evaluation.status === 'invalid') {
    // a reading/typing problem is not maths evidence and costs nothing
    return { kind: 'evaluated', state: { ...ls, pending: { ...p, submissionIds } }, evaluation, feedback: { tone: 'format', text: FORMAT_TEXT[evaluation.reason] ?? FORMAT_TEXT.invalid_format!, misconception: null, offerReveal: canReveal(p, v) } };
  }
  const correct = evaluation.status === 'correct' || evaluation.status === 'equivalent_not_simplified';
  const attemptNumber = p.attempts + 1;
  const mis = correct ? null : (v.misconceptions.find((m) => m.answer === evaluation.normalized) ?? null);
  const record: AttemptRecord = {
    attemptId: `${p.instanceId}:${attemptNumber}`, instanceId: p.instanceId, skillId: v.skillId, templateId: v.templateId,
    representation: v.representation.kind, seed: p.seed, response: evaluation.normalized, correct, attemptNumber,
    hintsShown: p.hintsShown, misconception: mis?.tag ?? null, at: now, ...(p.review ? {} : { grade: v.grade }),
  };
  const next: Pending = {
    ...p, submissionIds, attempts: attemptNumber, solved: correct,
    firstCorrect: p.firstCorrect ?? correct, hintsBeforeFirst: p.firstCorrect === null ? p.hintsShown : p.hintsBeforeFirst,
  };
  const attempts = [...ls.attempts, record].slice(-MAX_ATTEMPT_RECORDS);
  const offerReveal = !correct && canReveal(next, v);
  const text = correct
    ? correctText(v.worked)
    : mis
      ? mis.feedback
      : offerReveal
        ? TRY_AGAIN_TEXT.offerReveal
        : TRY_AGAIN_TEXT.plain;
  return { kind: 'evaluated', state: { ...ls, attempts, pending: next }, evaluation, feedback: { tone: correct ? 'correct' : 'try_again', text, misconception: mis?.tag ?? null, offerReveal } };
}

export function showHint(ls: LearningState, ctx: ChallengeContext): { state: LearningState; hint: string | null } {
  const p = ls.pending;
  if (!p || p.contextId !== ctx.id || p.solved) return { state: ls, hint: null };
  const v = variantFor(ctx, p);
  if (p.hintsShown >= v.hints.length) return { state: ls, hint: null };
  return { state: { ...ls, pending: { ...p, hintsShown: p.hintsShown + 1 } }, hint: v.hints[p.hintsShown]! };
}

export function revealSolution(ls: LearningState, ctx: ChallengeContext): { state: LearningState; worked: string | null } {
  const p = ls.pending;
  if (!p || p.contextId !== ctx.id) return { state: ls, worked: null };
  const v = variantFor(ctx, p);
  if (!canReveal(p, v) && !p.revealed) return { state: ls, worked: null };
  return { state: { ...ls, pending: { ...p, revealed: true } }, worked: v.worked };
}

/** Record that the explainer was watched. It counts as help: a later first answer would no longer be independent. */
export function markExplained(ls: LearningState, ctx: ChallengeContext): LearningState {
  const p = ls.pending;
  if (!p || p.contextId !== ctx.id || p.solved || p.explained) return ls;
  return { ...ls, pending: { ...p, explained: true, hintsBeforeFirst: p.firstCorrect === null ? p.hintsBeforeFirst + 1 : p.hintsBeforeFirst } };
}

export function classify(p: Pending): Exclude<ResultType, 'abandoned'> | null {
  if (p.revealed) return 'revealed';
  if (!p.solved) return null;
  return p.firstCorrect && p.hintsBeforeFirst === 0 ? 'independent' : 'assisted';
}

/** Apply the (solved or taught) result: issues exactly one token for this context. */
export function resolveChallenge(ls: LearningState, ctx: ChallengeContext, now: number): { state: LearningState; token: Token | null } {
  const existing = liveToken(ls, ctx);
  if (existing) return { state: ls, token: existing };
  const p = ls.pending;
  if (!p || p.contextId !== ctx.id) return { state: ls, token: null };
  const result = classify(p);
  if (!result) return { state: ls, token: null };
  const token: Token = { id: `tok:${p.instanceId}`, contextId: ctx.id, contextVersion: ctx.version, instanceId: p.instanceId, result, energy: [...ctx.energyConfiguration], consumed: false };
  const resolution: ResolutionRecord = { instanceId: p.instanceId, contextId: ctx.id, skillId: p.skillId, result, at: now, ...(p.review ? {} : { grade: variantFor(ctx, p).grade }) };
  return { state: { ...ls, pending: null, tokens: [...pruneUsed(ls.tokens, ctx), token], resolutions: [...ls.resolutions, resolution] }, token };
}

/** Keep only the newest used-up tokens of a repeatable context (evidence lives in attempts and resolutions, not tokens). */
function pruneUsed(tokens: readonly Token[], ctx: ChallengeContext): readonly Token[] {
  if (!ctx.repeatable) return tokens;
  const used = tokens.filter((t) => t.contextId === ctx.id && t.consumed);
  if (used.length < KEEP_USED_REPEATABLE_TOKENS) return tokens;
  const drop = new Set(used.slice(0, used.length - KEEP_USED_REPEATABLE_TOKENS + 1).map((t) => t.id));
  return tokens.filter((t) => !drop.has(t.id));
}

/** Swap to a different question for the same job: a same-grade alternative first (e.g. an equation instead of a ratio), then one grade easier (from kindergarten, grade 1). */
export function switchQuestion(ls: LearningState, ctx: ChallengeContext, profileId: string, now: number): RequestResult {
  const p = ls.pending;
  if (!p || p.contextId !== ctx.id || p.solved) return requestChallenge(ls, ctx, profileId);
  const abandoned: ResolutionRecord = { instanceId: p.instanceId, contextId: ctx.id, skillId: p.skillId, result: 'abandoned', at: now };
  const base: LearningState = { ...ls, pending: null, resolutions: [...ls.resolutions, abandoned] };
  const top = ctx.tiers.length - 1;
  const current = variantFor(ctx, p);
  // from a grade's main question, its same-grade alternative comes first; from an alternative, one grade easier
  const alt = ctx.tiers[current.grade]?.skillId === p.skillId ? ctx.alternates.find((a) => a.grade === current.grade) : undefined;
  if (alt) return startPending(base, ctx, profileId, current.grade, alt.skillId);
  const tier = p.tier > 0 ? p.tier - 1 : Math.min(top, 1);
  return startPending(base, ctx, profileId, tier);
}

/** Consume the planning token exactly once (used by project completion). */
export function consumeToken(ls: LearningState, tokenId: string, contextId: string): { state: LearningState; ok: boolean } {
  const t = ls.tokens.find((x) => x.id === tokenId);
  if (!t || t.contextId !== contextId || t.consumed) return { state: ls, ok: false };
  return { state: { ...ls, tokens: ls.tokens.map((x) => (x.id === tokenId ? { ...x, consumed: true } : x)) }, ok: true };
}

export function setReadiness(ls: LearningState, r: Readiness): LearningState {
  // never changes an open question, the blueprint or any reward
  return { ...ls, readiness: r };
}

/** Record the grade and start from its tier. Like setReadiness, it never changes an open question or reward. */
export function setGrade(ls: LearningState, g: Grade | null): LearningState {
  return { ...ls, grade: g, readiness: readinessForGrade(g) };
}

// ---------------------------------------------------------------- load validation

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const RESULTS: readonly string[] = ['independent', 'assisted', 'revealed', 'abandoned'];

/** Validate stored learning state against known contexts. Returns null when anything is off. */
export function validateLearningState(raw: unknown, contexts: readonly ChallengeContext[]): LearningState | null {
  if (!isObj(raw) || !READINESS.includes(raw.readiness as Readiness) || !isInt(raw.counter)) return null;
  // grade arrived after save v3 shipped locally; a missing grade reads as "not given"
  const grade = raw.grade === undefined || raw.grade === null ? null : GRADES.includes(raw.grade as Grade) ? (raw.grade as Grade) : undefined;
  if (grade === undefined) return null;
  if (!Array.isArray(raw.attempts) || !Array.isArray(raw.resolutions) || !Array.isArray(raw.tokens)) return null;
  if (raw.attempts.length > MAX_ATTEMPT_RECORDS) return null;
  const byId = new Map(contexts.map((c) => [c.id, c]));
  let pending: Pending | null = null;
  if (raw.pending !== null) {
    const p = raw.pending;
    if (!isObj(p)) return null;
    const ctx = byId.get(String(p.contextId));
    if (!ctx || p.contextVersion !== ctx.version) return null;
    if (!isInt(p.tier) || !isInt(p.attempts) || !isInt(p.hintsShown) || !isInt(p.hintsBeforeFirst) || !isInt(p.seed)) return null;
    if (typeof p.revealed !== 'boolean' || typeof p.solved !== 'boolean' || !(p.firstCorrect === null || typeof p.firstCorrect === 'boolean')) return null;
    if (p.explained !== undefined && typeof p.explained !== 'boolean') return null;
    if (typeof p.instanceId !== 'string' || !Array.isArray(p.submissionIds) || !p.submissionIds.every((x) => typeof x === 'string')) return null;
    if (p.review !== undefined && typeof p.review !== 'boolean') return null;
    let v: VariantInstance | null;
    try {
      v = variantFor(ctx, { skillId: p.skillId as SliceSkillId, tier: p.tier });
    } catch {
      // a question from before the grade questions: it is no longer asked, so it is dropped and the next visit asks this grade's question
      v = null;
    }
    if (v && p.hintsShown > v.hints.length) return null;
    pending = v ? ({ ...p, tier: v.grade } as unknown as Pending) : null;
  }
  for (const a of raw.attempts) {
    if (!isObj(a) || typeof a.attemptId !== 'string' || typeof a.skillId !== 'string' || typeof a.correct !== 'boolean' || !isInt(a.attemptNumber) || typeof a.response !== 'string') return null;
    if (a.grade !== undefined && !(isInt(a.grade) && a.grade <= 6)) return null;
  }
  for (const r of raw.resolutions) {
    if (!isObj(r) || typeof r.instanceId !== 'string' || !RESULTS.includes(String(r.result))) return null;
    if (r.grade !== undefined && !(isInt(r.grade) && r.grade <= 6)) return null;
  }
  const tokenIds = new Set<string>();
  for (const t of raw.tokens) {
    if (!isObj(t) || typeof t.id !== 'string' || !byId.has(String(t.contextId)) || typeof t.consumed !== 'boolean' || t.result === 'abandoned' || !RESULTS.includes(String(t.result))) return null;
    if (!Array.isArray(t.energy) || !t.energy.every(isInt) || tokenIds.has(t.id)) return null;
    tokenIds.add(t.id);
  }
  return {
    readiness: raw.readiness as Readiness, grade, counter: raw.counter, pending,
    attempts: raw.attempts as AttemptRecord[], resolutions: raw.resolutions as ResolutionRecord[], tokens: raw.tokens as Token[],
  };
}
