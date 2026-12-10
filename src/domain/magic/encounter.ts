/**
 * Pure rules for the first stabilization encounter (SLICE_CONTRACT.encounter).
 * M0 uses this only to verify the fixture's equations; the playable encounter
 * with challenges, UI and checkpoints is an M2 task.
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
