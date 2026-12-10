import { describe, expect, it } from 'vitest';
import { applyEncounterAction, type EncounterRules, type EncounterState } from './encounter.ts';

const rules: EncounterRules = { maxVitality: 60, maxEnergy: 6, pulseDamage: 6, stabilizeCost: 2, stabilizeReduction: 2, protectCost: 1, restoreCost: 2, restoreAmount: 12, calibrateMaxTransfer: 3 };
const start: EncounterState = { vitality: 60, energy: 3, reservoir: 12, disturbance: 6, protectedNext: false, outcome: 'active', turn: 0 };

const run = (actions: ('stabilize' | 'calibrate' | 'protect' | 'restore')[]) => {
  let s = start;
  for (const a of actions) {
    const r = applyEncounterAction(rules, s, a === 'calibrate' ? { type: a, challengeResolved: true } : { type: a });
    if (!r.ok) throw new Error(r.reason);
    s = r.state;
  }
  return s;
};

describe('first encounter rules', () => {
  it('golden path wins with vitality 42, energy 0, no pulse after the winning action', () => {
    expect(run(['stabilize', 'calibrate', 'stabilize', 'stabilize'])).toMatchObject({ vitality: 42, energy: 0, reservoir: 9, disturbance: 0, outcome: 'won', turn: 4 });
  });
  it('an unresolved calibration (wrong answer) changes nothing and consumes no turn', () => {
    const r = applyEncounterAction(rules, start, { type: 'calibrate', challengeResolved: false });
    expect(r).toEqual({ ok: false, reason: 'challenge_unresolved' });
  });
  it('protect blocks exactly one pulse', () => {
    expect(run(['protect'])).toMatchObject({ vitality: 60, energy: 2, protectedNext: false });
  });
  it('calibrate transfers min(3, free capacity, reservoir) and refuses when full', () => {
    const full = { ...start, energy: 6 };
    expect(applyEncounterAction(rules, full, { type: 'calibrate', challengeResolved: true })).toEqual({ ok: false, reason: 'no_transfer_possible' });
    const r = applyEncounterAction(rules, { ...start, energy: 5 }, { type: 'calibrate', challengeResolved: true });
    expect(r.ok && r.transferred).toBe(1);
    const low = applyEncounterAction(rules, { ...start, energy: 0, reservoir: 2 }, { type: 'calibrate', challengeResolved: true });
    expect(low.ok && low.transferred).toBe(2);
  });
  it('insufficient energy is rejected without side effects; restore caps at max', () => {
    expect(applyEncounterAction(rules, { ...start, energy: 1 }, { type: 'stabilize' })).toEqual({ ok: false, reason: 'not_enough_energy' });
    const r = applyEncounterAction(rules, { ...start, vitality: 55 }, { type: 'restore' });
    expect(r.ok && r.state.vitality).toBe(54); // healed to 60 then pulsed 6
  });
  it('reaching zero vitality ends active play; finished encounters accept nothing', () => {
    const r = applyEncounterAction(rules, { ...start, vitality: 6 }, { type: 'protect' });
    expect(r.ok && r.state.outcome).toBe('active');
    const lost = applyEncounterAction(rules, { ...start, vitality: 6, energy: 2 }, { type: 'restore' });
    expect(lost.ok && lost.state.vitality).toBe(12);
    const dead = applyEncounterAction(rules, { ...start, vitality: 6 }, { type: 'stabilize' });
    expect(dead.ok && dead.state.outcome).toBe('lost');
    if (dead.ok) expect(applyEncounterAction(rules, dead.state, { type: 'protect' })).toEqual({ ok: false, reason: 'not_active' });
  });
});
