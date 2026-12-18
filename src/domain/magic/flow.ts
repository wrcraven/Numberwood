/**
 * Sharing out a stored source: the conservation model behind the water
 * wheel (SLICE_CONTRACT.wheel). The tank already holds its units (it is
 * charged; nothing here makes water). Gates decide how many units each branch
 * receives. Nothing is made up and nothing is lost: what leaves the source
 * arrives in a branch. A share is committed only when every unit has left the
 * source and each branch receives exactly its share; anything else is refused
 * with the reasons, and nothing changes.
 * Pure and serializable: no clock, no storage, no rendering.
 */

export interface FlowDeviceDef {
  readonly id: string;
  /** units stored in the source before anything is shared */
  readonly source: number;
  /** what each branch must receive (equal troughs: equal shares); they add up to the source */
  readonly shares: readonly number[];
}

export interface FlowState {
  /** units still in the source */
  readonly source: number;
  /** units each branch has received */
  readonly branches: readonly number[];
}

export type FlowProblem = 'wrong_count' | 'not_whole' | 'more_than_source' | 'all_shut' | 'left_in_source' | 'overflow' | 'short';

export interface AllocationCheck {
  readonly ok: boolean;
  /** most helpful first */
  readonly problems: readonly FlowProblem[];
  /** units the gates would leave in the source (negative: more than the source holds) */
  readonly left: number;
  /** branches that would receive more than their share, and less */
  readonly over: readonly number[];
  readonly under: readonly number[];
}

const isCount = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

/** Problems with a device definition (content validation): whole shares that use exactly the whole source. */
export function deviceProblems(d: FlowDeviceDef): string[] {
  const errors: string[] = [];
  if (!isCount(d.source) || d.source === 0) errors.push(`${d.id}: source must be a positive whole number`);
  if (d.shares.length < 2) errors.push(`${d.id}: needs at least two branches`);
  if (!d.shares.every((s) => isCount(s) && s > 0)) errors.push(`${d.id}: every share must be a positive whole number`);
  else if (sum(d.shares) !== d.source) errors.push(`${d.id}: shares add up to ${sum(d.shares)}, the source holds ${d.source} (nothing may be made up or left over)`);
  return errors;
}

export const initialFlow = (d: FlowDeviceDef): FlowState => ({ source: d.source, branches: d.shares.map(() => 0) });

/** The state after a correct share: the source drained, every branch holding its share. */
export const sharedFlow = (d: FlowDeviceDef): FlowState => ({ source: d.source - sum(d.shares), branches: [...d.shares] });

/** Nothing made up, nothing lost: what is left in the source plus what the branches hold is what was stored. */
export function conserved(d: FlowDeviceDef, s: FlowState): boolean {
  return isCount(s.source) && s.branches.length === d.shares.length && s.branches.every(isCount) && s.source + sum(s.branches) === d.source;
}

/** What would happen if the gates were opened with this allocation (units per branch). */
export function checkAllocation(d: FlowDeviceDef, alloc: readonly number[]): AllocationCheck {
  if (alloc.length !== d.shares.length) return { ok: false, problems: ['wrong_count'], left: d.source, over: [], under: [] };
  if (!alloc.every(isCount)) return { ok: false, problems: ['not_whole'], left: d.source, over: [], under: [] };
  const left = d.source - sum(alloc);
  const over = alloc.flatMap((a, i) => (a > d.shares[i]! ? [i] : []));
  const under = alloc.flatMap((a, i) => (a < d.shares[i]! ? [i] : []));
  const problems: FlowProblem[] = [];
  if (left < 0) problems.push('more_than_source');
  if (left === d.source) problems.push('all_shut');
  if (over.length) problems.push('overflow');
  if (left > 0 && left < d.source) problems.push('left_in_source');
  if (under.length && !problems.length) problems.push('short');
  return { ok: problems.length === 0, problems, left, over, under };
}

export type CommitResult =
  | { readonly ok: true; readonly state: FlowState }
  | { readonly ok: false; readonly check: AllocationCheck | null };

/**
 * Open the gates: only a correct allocation, and only once (from the full
 * source). Returns the new state, or the reasons and no change.
 */
export function commitAllocation(d: FlowDeviceDef, s: FlowState, alloc: readonly number[]): CommitResult {
  if (s.source !== d.source || s.branches.some((b) => b !== 0)) return { ok: false, check: null };
  const check = checkAllocation(d, alloc);
  if (!check.ok) return { ok: false, check };
  const state: FlowState = { source: s.source - sum(alloc), branches: s.branches.map((b, i) => b + alloc[i]!) };
  return conserved(d, state) ? { ok: true, state } : { ok: false, check };
}

/**
 * Turn one gate by one step (+1 or -1 unit) while planning. A gate never goes
 * below shut, and the gates together can never ask for more than the source
 * holds. Returns the new plan, or the same plan and why it did not change.
 */
export function turnGate(d: FlowDeviceDef, alloc: readonly number[], branch: number, delta: 1 | -1): { alloc: readonly number[]; refused: 'shut' | 'source_empty' | null } {
  if (branch < 0 || branch >= d.shares.length || alloc.length !== d.shares.length) return { alloc, refused: 'shut' };
  const next = alloc[branch]! + delta;
  if (next < 0) return { alloc, refused: 'shut' };
  if (delta > 0 && sum(alloc) >= d.source) return { alloc, refused: 'source_empty' };
  return { alloc: alloc.map((a, i) => (i === branch ? next : a)), refused: null };
}

/**
 * The guided way to share equally: deal one unit at a time to each branch in
 * turn, round and round, until the source is empty. Returns every step, so a
 * view can show it one unit at a time.
 */
export function dealSteps(d: FlowDeviceDef): (readonly number[])[] {
  const steps: (readonly number[])[] = [];
  const alloc = d.shares.map(() => 0);
  const total = Math.min(d.source, sum(d.shares));
  for (let given = 0, i = 0; given < total; i = (i + 1) % alloc.length) {
    if (alloc[i]! >= d.shares[i]!) continue;
    alloc[i] = alloc[i]! + 1;
    given += 1;
    steps.push([...alloc]);
  }
  return steps;
}

/** Validate stored flow state against its device (conservation must hold). */
export function validateFlowState(d: FlowDeviceDef, raw: unknown): FlowState | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!isCount(r.source) || !Array.isArray(r.branches) || !r.branches.every(isCount)) return null;
  const s: FlowState = { source: r.source, branches: [...(r.branches as number[])] };
  return conserved(d, s) ? s : null;
}

/**
 * What the gates panel says (and reads aloud, once recorded). Fixed sentences,
 * so every one can be recorded ahead of time; the panel shows the numbers.
 */
export const WATER_TEXT = {
  intro: 'Choose how many units each gate lets through with the plus and minus buttons. Then open the gates.',
  all_shut: 'All three gates are still shut. Give each trough some water first.',
  left_in_source: 'Some water would stay in the tank and keep spilling onto the wheel. Send every unit to a trough.',
  overflow: 'One trough would overflow. The troughs are all the same size, so give each one the same amount.',
  source_empty: 'Every unit already has a trough. Take one back with minus if you want to move it.',
  deal_hint: 'Try sharing them out like cards: one to each trough, round and round, until the tank is empty.',
  dealing: 'Watch: one unit to each trough, round and round.',
  not_yet: 'That does not share the water out yet. Try again.',
} as const;

/** What a set of gates says (the tank's, the orchard sluice's): the same sentences, in its own words. */
export type GateText = Readonly<Record<keyof typeof WATER_TEXT, string>>;

/** The sentence for the most helpful problem in a check. */
export function waterFeedback(check: AllocationCheck, text: GateText = WATER_TEXT): string {
  const first = check.problems[0];
  return first === 'all_shut' || first === 'left_in_source' || first === 'overflow' ? text[first] : text.not_yet;
}
