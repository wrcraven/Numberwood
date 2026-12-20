/**
 * The parent view (D95): what the learning records on this device say, per
 * skill, as honest descriptive evidence (design/LEARNING_ENGINE.md, "Parent
 * display"). Pure: built from the saved attempts and resolutions, never
 * stored, with the clock and the calendar day (the family's local day) passed in.
 *
 * Status follows the learning engine's names (unassessed, emerging,
 * developing, practising, mastery candidate, review-confirmed, revisit).
 * Only unaided first responses count towards a status: the first readable
 * answer to a question, with no hint or explainer before it. A shown answer is
 * never evidence of mastery. Small samples stay visible: every status comes
 * with the number of questions it rests on. No grade is shown.
 */
import type { AttemptRecord, LearningState, ResolutionRecord, ResultType } from './challenge.ts';

export type SkillStatus = 'unassessed' | 'emerging' | 'developing' | 'practising' | 'mastery_candidate' | 'review_confirmed' | 'revisit';

/** One unaided first response: the evidence a status rests on. */
export interface FirstResponse {
  readonly instanceId: string;
  readonly contextId: string;
  readonly representation: string;
  readonly correct: boolean;
  readonly at: number;
}

export interface Slip {
  readonly tag: string;
  readonly count: number;
  readonly lastAt: number;
  readonly contextId: string;
}

export interface SkillEvidence {
  readonly skillId: string;
  readonly status: SkillStatus;
  /** questions finished (solved, solved with help, or answer shown) */
  readonly finished: number;
  readonly independent: number;
  readonly assisted: number;
  readonly revealed: number;
  /** put aside for later (not a failure, not counted as finished) */
  readonly setAside: number;
  /** unaided first answers that were right, of all unaided first answers (the latest 12 at most) */
  readonly firstTryRight: number;
  readonly firstTryOf: number;
  /** all unaided first answers ever (the sample size) */
  readonly sample: number;
  readonly lastAt: number;
  /** a suggestion: when another go would help most (1, 3, 7, 14 or 30 days after the last try, by the right first tries in a row at the end) */
  readonly reviewAt: number;
  /** the places in the woods it came up: the same idea in different settings */
  readonly contexts: readonly string[];
  /** wrong answers that matched a known slip, most frequent first */
  readonly slips: readonly Slip[];
  /** more help than not, building, or worth revisiting: worth doing together */
  readonly needsSupport: boolean;
  /** when it first met the "looks secure" bar, if it has */
  readonly candidateAt: number | null;
  /** what is still missing for "looks secure", in concrete steps (null once it has looked secure) */
  readonly toSecure: ToSecure | null;
  /** first time this skill came up */
  readonly firstAt: number;
}

/** The concrete steps still missing for the bar (each 0 when met). */
export interface ToSecure {
  /** the fewest more right first tries that would make 12 in all with 11 of the latest 12 right */
  readonly rightTries: number;
  readonly visits: number;
  readonly days: number;
  readonly places: number;
}

/** The last 7 days: moments that show effort and strategy, worth praising (design/PARENT_VIEW.md, finding 4). */
export interface Week {
  readonly finished: number;
  readonly visits: number;
  /** solved after at least one wrong answer, without the answer shown */
  readonly persisted: number;
  /** solved after a hint, without the answer shown */
  readonly hintThenSolved: number;
  /** skills met for the first time this week */
  readonly newSkills: readonly string[];
}

export interface Activity {
  readonly instanceId: string;
  readonly contextId: string;
  readonly skillId: string;
  readonly result: ResultType;
  readonly at: number;
  /** answers given to this question */
  readonly answers: number;
}

export interface ParentReport {
  readonly skills: readonly SkillEvidence[];
  /** learning visits: runs of activity with at least 30 minutes between them */
  readonly visits: number;
  /** calendar days with any number puzzle */
  readonly days: number;
  readonly finished: number;
  readonly independent: number;
  readonly assisted: number;
  readonly revealed: number;
  readonly firstAt: number | null;
  readonly lastAt: number | null;
  /** newest first */
  readonly recent: readonly Activity[];
  /** skill ids worth doing together (more help than not, building, or worth revisiting), most recent first */
  readonly support: readonly string[];
  readonly week: Week;
  /** skill ids that are practising or better, most recent first */
  readonly strengths: readonly string[];
  /** skill ids whose suggested next go has come, soonest first (skills needing support left out: they are listed already) */
  readonly due: readonly string[];
}

/** when another go would help most, in days after the last try: further apart with each right first try in a row */
export const REVIEW_DAYS: readonly number[] = [1, 3, 7, 14, 30];
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** The thresholds from design/LEARNING_ENGINE.md (mastery candidate) and D95 (the steps below it). */
export const EVIDENCE = {
  sessionGap: 30 * MINUTE,
  candidateResponses: 12,
  candidateSessions: 3,
  candidateDays: 2,
  /** 11 of the latest 12 */
  candidateRight: 11,
  window: 12,
  /** distinct places in the woods: the "varied context" rule, as each skill has one picture per grade (D95) */
  candidateContexts: 3,
  /** first tries in a place met for the first time that were right ("unfamiliar applications") */
  candidateUnfamiliar: 2,
  reviewDelay: DAY,
  /** fewer unaided first answers than this: still emerging, whatever the score */
  emergingBelow: 4,
  /** share right in the latest 12 at or above which it is practising rather than developing */
  practisingFrom: 0.75,
  recent: 12,
} as const;

/** Count runs of activity separated by at least the session gap. */
export function countVisits(times: readonly number[]): number {
  const t = [...times].sort((a, b) => a - b);
  let visits = 0;
  let prev = -Infinity;
  for (const x of t) {
    if (x - prev >= EVIDENCE.sessionGap) visits += 1;
    prev = x;
  }
  return visits;
}

/**
 * Unaided first responses, oldest first: the first readable answer to each
 * question when no hint came before it. A right first answer whose question
 * did not end "independent" had an explainer before it, so it is left out.
 */
export function firstResponses(attempts: readonly AttemptRecord[], resolutions: readonly ResolutionRecord[]): Map<string, FirstResponse[]> {
  const result = new Map<string, ResultType>(resolutions.map((r) => [r.instanceId, r.result]));
  const context = new Map<string, string>(resolutions.map((r) => [r.instanceId, r.contextId]));
  const seen = new Set<string>();
  const by = new Map<string, FirstResponse[]>();
  for (const a of [...attempts].sort((x, y) => x.at - y.at)) {
    if (seen.has(a.instanceId)) continue;
    seen.add(a.instanceId);
    if (a.attemptNumber !== 1 || a.hintsShown > 0) continue;
    const res = result.get(a.instanceId);
    if (a.correct && res !== undefined && res !== 'independent') continue;
    const list = by.get(a.skillId) ?? [];
    list.push({ instanceId: a.instanceId, contextId: context.get(a.instanceId) ?? '', representation: a.representation, correct: a.correct, at: a.at });
    by.set(a.skillId, list);
  }
  return by;
}

/** Does this run of first responses (oldest first) meet the mastery-candidate bar? */
function meetsCandidate(rs: readonly FirstResponse[], slipsInWindow: number, day: (at: number) => string): boolean {
  if (rs.length < EVIDENCE.candidateResponses) return false;
  const latest = rs.slice(-EVIDENCE.window);
  if (latest.filter((r) => r.correct).length < EVIDENCE.candidateRight) return false;
  if (countVisits(rs.map((r) => r.at)) < EVIDENCE.candidateSessions) return false;
  if (new Set(rs.map((r) => day(r.at))).size < EVIDENCE.candidateDays) return false;
  if (new Set(rs.map((r) => r.contextId)).size < EVIDENCE.candidateContexts) return false;
  const met = new Set<string>();
  let unfamiliar = 0;
  rs.forEach((r, i) => {
    if (i > 0 && !met.has(r.contextId) && r.correct) unfamiliar += 1;
    met.add(r.contextId);
  });
  if (unfamiliar < EVIDENCE.candidateUnfamiliar) return false;
  // a recurring slip (the same mistake twice in the window) is not resolved yet
  return slipsInWindow < 2;
}

export function skillStatus(rs: readonly FirstResponse[], slipTagsByTime: readonly { tag: string; at: number }[], day: (at: number) => string): { status: SkillStatus; candidateAt: number | null } {
  if (rs.length === 0) return { status: 'unassessed', candidateAt: null };
  // the first moment the bar was met, looking at the evidence as it was then
  let candidateAt: number | null = null;
  for (let i = EVIDENCE.candidateResponses; i <= rs.length && candidateAt === null; i++) {
    const upto = rs.slice(0, i);
    const from = upto.slice(-EVIDENCE.window)[0]!.at;
    const until = upto[upto.length - 1]!.at;
    const counts = new Map<string, number>();
    for (const s of slipTagsByTime) if (s.at >= from && s.at <= until) counts.set(s.tag, (counts.get(s.tag) ?? 0) + 1);
    if (meetsCandidate(upto, Math.max(0, ...counts.values()), day)) candidateAt = until;
  }
  if (candidateAt !== null) {
    const reviews = rs.filter((r) => r.at - candidateAt! >= EVIDENCE.reviewDelay);
    const last = reviews[reviews.length - 1];
    if (!last) return { status: 'mastery_candidate', candidateAt };
    return { status: last.correct ? 'review_confirmed' : 'revisit', candidateAt };
  }
  if (rs.length < EVIDENCE.emergingBelow) return { status: 'emerging', candidateAt: null };
  const latest = rs.slice(-EVIDENCE.window);
  const share = latest.filter((r) => r.correct).length / latest.length;
  return { status: share >= EVIDENCE.practisingFrom ? 'practising' : 'developing', candidateAt: null };
}

/** What is still missing for the bar, counted the same way the bar is checked. */
export function toSecure(rs: readonly FirstResponse[], day: (at: number) => string): ToSecure {
  const results = rs.map((r) => r.correct);
  let rightTries = 0;
  const met = () => results.length >= EVIDENCE.candidateResponses && results.slice(-EVIDENCE.window).filter(Boolean).length >= EVIDENCE.candidateRight;
  while (!met()) { results.push(true); rightTries += 1; }
  return {
    rightTries,
    visits: Math.max(0, EVIDENCE.candidateSessions - countVisits(rs.map((r) => r.at))),
    days: Math.max(0, EVIDENCE.candidateDays - new Set(rs.map((r) => day(r.at))).size),
    places: Math.max(0, EVIDENCE.candidateContexts - new Set(rs.map((r) => r.contextId)).size),
  };
}

export function parentReport(ls: Pick<LearningState, 'attempts' | 'resolutions'>, now: number, day: (at: number) => string): ParentReport {
  const first = firstResponses(ls.attempts, ls.resolutions);
  const skillIds = new Set<string>([...ls.attempts.map((a) => a.skillId), ...ls.resolutions.map((r) => r.skillId)]);
  const contextOf = new Map<string, string>(ls.resolutions.map((r) => [r.instanceId, r.contextId]));
  const answersOf = new Map<string, number>();
  for (const a of ls.attempts) answersOf.set(a.instanceId, (answersOf.get(a.instanceId) ?? 0) + 1);

  const skills: SkillEvidence[] = [...skillIds].map((skillId) => {
    const res = ls.resolutions.filter((r) => r.skillId === skillId);
    const atts = ls.attempts.filter((a) => a.skillId === skillId);
    const count = (t: ResultType) => res.filter((r) => r.result === t).length;
    const [independent, assisted, revealed, setAside] = [count('independent'), count('assisted'), count('revealed'), count('abandoned')];
    const finished = independent + assisted + revealed;
    const rs = first.get(skillId) ?? [];
    const latest = rs.slice(-EVIDENCE.window);
    const slipMap = new Map<string, Slip>();
    for (const a of atts) {
      if (!a.misconception) continue;
      const s = slipMap.get(a.misconception);
      slipMap.set(a.misconception, { tag: a.misconception, count: (s?.count ?? 0) + 1, lastAt: Math.max(s?.lastAt ?? 0, a.at), contextId: contextOf.get(a.instanceId) ?? s?.contextId ?? '' });
    }
    const slips = [...slipMap.values()].sort((x, y) => y.count - x.count || y.lastAt - x.lastAt || x.tag.localeCompare(y.tag));
    const { status, candidateAt } = skillStatus(rs, atts.filter((a) => a.misconception).map((a) => ({ tag: a.misconception!, at: a.at })), day);
    const lastAt = Math.max(0, ...res.map((r) => r.at), ...atts.map((a) => a.at));
    // each right first try in a row moves the next go further out; a wrong or helped one brings it back to a day
    let streak = 0;
    for (let i = rs.length - 1; i >= 0 && rs[i]!.correct; i--) streak += 1;
    if (res.length && res.reduce((a, b) => (b.at > a.at ? b : a)).result !== 'independent') streak = 0;
    return {
      skillId, status, finished, independent, assisted, revealed, setAside,
      firstTryRight: latest.filter((r) => r.correct).length, firstTryOf: latest.length, sample: rs.length, lastAt,
      reviewAt: lastAt + REVIEW_DAYS[Math.min(streak, REVIEW_DAYS.length - 1)]! * DAY,
      contexts: [...new Set(res.filter((r) => r.result !== 'abandoned').map((r) => r.contextId))].sort(),
      toSecure: candidateAt === null ? toSecure(rs, day) : null,
      firstAt: Math.min(...res.map((r) => r.at), ...atts.map((a) => a.at)),
      slips, needsSupport: (finished > 0 && assisted + revealed > independent) || status === 'developing' || status === 'revisit', candidateAt,
    };
  });
  skills.sort((x, y) => y.lastAt - x.lastAt || x.skillId.localeCompare(y.skillId));

  const times = [...ls.attempts.map((a) => a.at), ...ls.resolutions.map((r) => r.at)];
  const recent: Activity[] = [...ls.resolutions].sort((x, y) => y.at - x.at).slice(0, EVIDENCE.recent)
    .map((r) => ({ instanceId: r.instanceId, contextId: r.contextId, skillId: r.skillId, result: r.result, at: r.at, answers: answersOf.get(r.instanceId) ?? 0 }));
  const sum = (k: 'finished' | 'independent' | 'assisted' | 'revealed') => skills.reduce((n, s) => n + s[k], 0);
  const support = skills.filter((s) => s.needsSupport).map((s) => s.skillId);
  const due = skills.filter((s) => !s.needsSupport && s.finished > 0 && s.reviewAt <= now).sort((x, y) => x.reviewAt - y.reviewAt).map((s) => s.skillId);
  const weekFrom = now - 7 * DAY;
  const attemptsOf = new Map<string, AttemptRecord[]>();
  for (const a of ls.attempts) attemptsOf.set(a.instanceId, [...(attemptsOf.get(a.instanceId) ?? []), a]);
  const weekRes = ls.resolutions.filter((r) => r.at >= weekFrom && r.at <= now);
  const solvedWith = (pred: (a: AttemptRecord) => boolean) => weekRes.filter((r) => r.result === 'assisted' && (attemptsOf.get(r.instanceId) ?? []).some(pred)).length;
  const week: Week = {
    finished: weekRes.filter((r) => r.result !== 'abandoned').length,
    visits: countVisits(times.filter((t) => t >= weekFrom && t <= now)),
    persisted: solvedWith((a) => !a.correct),
    hintThenSolved: solvedWith((a) => a.hintsShown > 0),
    newSkills: skills.filter((s) => s.firstAt >= weekFrom && s.firstAt <= now).map((s) => s.skillId),
  };
  const strengths = skills.filter((s) => s.status === 'practising' || s.status === 'mastery_candidate' || s.status === 'review_confirmed').map((s) => s.skillId);
  return {
    week, strengths,
    skills, visits: countVisits(times), days: new Set(times.map(day)).size,
    finished: sum('finished'), independent: sum('independent'), assisted: sum('assisted'), revealed: sum('revealed'),
    firstAt: times.length ? Math.min(...times) : null, lastAt: times.length ? Math.max(...times) : null,
    recent, support, due,
  };
}
