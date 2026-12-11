/**
 * Pure rules for the first stabilization encounter (SLICE_CONTRACT.encounter):
 * the turn rules, which actions can be chosen and why not, whether the
 * thump can still be brought to zero, and a session with a checkpoint (the
 * start) for a safe retry. No clock, no randomness: the same choices always
 * give the same result. The question that comes before a calibration lives
 * in the learning engine; a wrong answer never reaches these rules.
 */
export interface EncounterRules {
  readonly maxVitality: number;
  readonly maxEnergy: number;
  readonly pulseDamage: number;
  readonly stabilizeCost: number;
  readonly stabilizeReduction: number;
  readonly protectCost: number;
  readonly restoreCost: number;
  readonly restoreAmount: number;
  readonly calibrateMaxTransfer: number;
}

export interface EncounterState {
  readonly vitality: number;
  readonly energy: number;
  readonly reservoir: number;
  readonly disturbance: number;
  readonly protectedNext: boolean;
  readonly outcome: 'active' | 'won' | 'lost';
  readonly turn: number;
}

export type EncounterAction =
  | { type: 'stabilize' }
  | { type: 'protect' }
  | { type: 'restore' }
  /** requires a resolved calibration challenge; a wrong answer never reaches here */
  | { type: 'calibrate'; challengeResolved: boolean };

export type ActionResult =
  | { ok: true; state: EncounterState; transferred?: number }
  | { ok: false; reason: 'not_active' | 'not_enough_energy' | 'no_transfer_possible' | 'challenge_unresolved' };

export function applyEncounterAction(rules: EncounterRules, s: EncounterState, a: EncounterAction): ActionResult {
  if (s.outcome !== 'active') return { ok: false, reason: 'not_active' };
  let next: EncounterState;
  let transferred: number | undefined;
  switch (a.type) {
    case 'stabilize':
      if (s.energy < rules.stabilizeCost) return { ok: false, reason: 'not_enough_energy' };
      next = { ...s, energy: s.energy - rules.stabilizeCost, disturbance: Math.max(0, s.disturbance - rules.stabilizeReduction) };
      break;
    case 'protect':
      if (s.energy < rules.protectCost) return { ok: false, reason: 'not_enough_energy' };
      next = { ...s, energy: s.energy - rules.protectCost, protectedNext: true };
      break;
    case 'restore':
      if (s.energy < rules.restoreCost) return { ok: false, reason: 'not_enough_energy' };
      next = { ...s, energy: s.energy - rules.restoreCost, vitality: Math.min(rules.maxVitality, s.vitality + rules.restoreAmount) };
      break;
    case 'calibrate': {
      if (!a.challengeResolved) return { ok: false, reason: 'challenge_unresolved' };
      transferred = Math.min(rules.calibrateMaxTransfer, rules.maxEnergy - s.energy, s.reservoir);
      if (transferred <= 0) return { ok: false, reason: 'no_transfer_possible' };
      next = { ...s, energy: s.energy + transferred, reservoir: s.reservoir - transferred };
      break;
    }
  }
  next = { ...next, turn: s.turn + 1 };
  if (next.disturbance === 0) return withTransfer({ ...next, outcome: 'won' }, transferred);
  // Disturbance responds after every valid non-winning action.
  if (next.protectedNext) next = { ...next, protectedNext: false };
  else next = { ...next, vitality: Math.max(0, next.vitality - rules.pulseDamage) };
  if (next.vitality === 0) next = { ...next, outcome: 'lost' };
  return withTransfer(next, transferred);
}

const withTransfer = (state: EncounterState, transferred: number | undefined): ActionResult =>
  transferred === undefined ? { ok: true, state } : { ok: true, state, transferred };

export type ActionType = EncounterAction['type'];
export const ACTION_TYPES: readonly ActionType[] = ['stabilize', 'protect', 'restore', 'calibrate'];

/** Why an action cannot be chosen right now (nothing is spent and no turn passes). */
export type Refusal = 'not_active' | 'not_enough_energy' | 'lantern_full' | 'store_empty';

/** An encounter as authored: its rules and its starting state, which is also the retry checkpoint. */
export interface EncounterDef {
  readonly id: string;
  readonly rules: EncounterRules;
  readonly start: EncounterState;
}

/** For each action: null when it can be chosen now, otherwise the reason it cannot. */
export function actionOptions(rules: EncounterRules, s: EncounterState): Readonly<Record<ActionType, Refusal | null>> {
  if (s.outcome !== 'active') return { stabilize: 'not_active', protect: 'not_active', restore: 'not_active', calibrate: 'not_active' };
  const afford = (cost: number): Refusal | null => (s.energy >= cost ? null : 'not_enough_energy');
  return {
    stabilize: afford(rules.stabilizeCost),
    protect: afford(rules.protectCost),
    restore: afford(rules.restoreCost),
    calibrate: s.energy >= rules.maxEnergy ? 'lantern_full' : s.reservoir <= 0 ? 'store_empty' : null,
  };
}

/** How many units a calibration would move now: min(the most it draws, room in the lantern, what is left in the store). */
export const transferNow = (rules: EncounterRules, s: EncounterState): number =>
  Math.max(0, Math.min(rules.calibrateMaxTransfer, rules.maxEnergy - s.energy, s.reservoir));

/**
 * Is there still enough energy, in hand and in the store together, to bring
 * the disturbance to zero? When there is not, the child is offered a safe
 * retry from the start instead of playing on to a certain defeat.
 */
export function canStillWin(rules: EncounterRules, s: EncounterState): boolean {
  if (s.outcome !== 'active') return s.outcome === 'won';
  const needed = Math.ceil(s.disturbance / rules.stabilizeReduction) * rules.stabilizeCost;
  return s.energy + s.reservoir >= needed;
}

/** The encounter in progress: which try this is and where it stands. Saved, so a reload resumes it. */
export interface EncounterSession {
  readonly id: string;
  /** 1 for the first try, then one more for every retry from the start */
  readonly attempt: number;
  readonly state: EncounterState;
}

export const startSession = (def: EncounterDef): EncounterSession => ({ id: def.id, attempt: 1, state: def.start });

/** Back to the start (the checkpoint) for another try. Learning evidence is kept elsewhere and is not touched. */
export const retrySession = (def: EncounterDef, s: EncounterSession): EncounterSession => ({ id: def.id, attempt: s.attempt + 1, state: def.start });

/** What one committed turn did, in order: the action, then the disturbance's answer (or the win). */
export interface TurnReport {
  readonly action: ActionType;
  /** calibrate: units moved from the store into the lantern */
  readonly transferred: number;
  /** 'none' when the action won (no pulse after the winning action) */
  readonly pulse: 'hit' | 'shielded' | 'none';
  readonly before: EncounterState;
  readonly after: EncounterState;
  /** still going, but the store and lantern together can no longer finish it: offer a retry */
  readonly stuck: boolean;
}

export type TurnResult = { readonly ok: true; readonly session: EncounterSession; readonly report: TurnReport } | { readonly ok: false; readonly reason: Refusal | 'challenge_unresolved' | 'no_transfer_possible' };

/** Commit one action to a session (a calibration only after its question is resolved). */
export function takeTurn(def: EncounterDef, session: EncounterSession, action: EncounterAction): TurnResult {
  if (session.id !== def.id) return { ok: false, reason: 'not_active' };
  const before = session.state;
  const refusal = actionOptions(def.rules, before)[action.type];
  if (refusal) return { ok: false, reason: refusal };
  const r = applyEncounterAction(def.rules, before, action);
  if (!r.ok) return { ok: false, reason: r.reason };
  const after = r.state;
  const pulse = after.outcome === 'won' ? 'none' : action.type === 'protect' ? 'shielded' : 'hit';
  const stuck = after.outcome === 'active' && !canStillWin(def.rules, after);
  return { ok: true, session: { ...session, state: after }, report: { action: action.type, transferred: r.transferred ?? 0, pulse, before, after, stuck } };
}

/** Is a stored session whole and possible under these rules? (A save that fails this is refused.) */
export function validateSession(raw: unknown, def: EncounterDef): EncounterSession | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const st = r.state as Record<string, unknown> | null | undefined;
  if (r.id !== def.id || !Number.isSafeInteger(r.attempt) || (r.attempt as number) < 1 || typeof st !== 'object' || st === null) return null;
  const int = (v: unknown, lo: number, hi: number): v is number => Number.isSafeInteger(v) && (v as number) >= lo && (v as number) <= hi;
  const { rules, start } = def;
  if (!int(st.vitality, 0, rules.maxVitality) || !int(st.energy, 0, rules.maxEnergy) || !int(st.reservoir, 0, start.reservoir) || !int(st.disturbance, 0, start.disturbance)) return null;
  if (!int(st.turn, 0, 10_000) || st.protectedNext !== false || !['active', 'won', 'lost'].includes(String(st.outcome))) return null;
  const outcome = st.outcome as EncounterState['outcome'];
  // the outcome must agree with the numbers it came from
  if ((outcome === 'won') !== (st.disturbance === 0) || (outcome === 'lost') !== (st.vitality === 0)) return null;
  // light is only ever moved, never made: what is in hand and in the store can be no more than at the start
  if ((st.energy as number) + (st.reservoir as number) > start.energy + start.reservoir) return null;
  const state: EncounterState = { vitality: st.vitality as number, energy: st.energy as number, reservoir: st.reservoir as number, disturbance: st.disturbance as number, protectedNext: false, outcome, turn: st.turn as number };
  return { id: def.id, attempt: r.attempt as number, state };
}
