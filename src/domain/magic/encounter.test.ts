import { describe, expect, it } from 'vitest';
import {
  actionOptions, applyEncounterAction, canStillWin, retrySession, startSession, takeTurn, transferNow, validateSession,
  type EncounterDef, type EncounterRules, type EncounterSession, type EncounterState,
} from './encounter.ts';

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

const def: EncounterDef = { id: 'regulator_01', rules, start };

describe('encounter sessions', () => {
  const play = (session: EncounterSession, actions: ('stabilize' | 'calibrate' | 'protect' | 'restore')[]) => {
    const reports = [];
    let cur = session;
    for (const a of actions) {
      const r = takeTurn(def, cur, a === 'calibrate' ? { type: a, challengeResolved: true } : { type: a });
      if (!r.ok) throw new Error(r.reason);
      cur = r.session;
      reports.push(r.report);
    }
    return { session: cur, reports };
  };

  it('every action can be chosen at the start; each refusal says why and spends nothing', () => {
    expect(actionOptions(rules, start)).toEqual({ stabilize: null, protect: null, restore: null, calibrate: null });
    expect(actionOptions(rules, { ...start, energy: 1 })).toEqual({ stabilize: 'not_enough_energy', protect: null, restore: 'not_enough_energy', calibrate: null });
    expect(actionOptions(rules, { ...start, energy: 6 }).calibrate).toBe('lantern_full');
    expect(actionOptions(rules, { ...start, reservoir: 0 }).calibrate).toBe('store_empty');
    expect(actionOptions(rules, { ...start, outcome: 'won', disturbance: 0 })).toEqual({ stabilize: 'not_active', protect: 'not_active', restore: 'not_active', calibrate: 'not_active' });
    const s0 = startSession(def);
    expect(takeTurn(def, { ...s0, state: { ...start, energy: 1 } }, { type: 'stabilize' })).toEqual({ ok: false, reason: 'not_enough_energy' });
    expect(takeTurn(def, s0, { type: 'calibrate', challengeResolved: false })).toEqual({ ok: false, reason: 'challenge_unresolved' });
  });

  it('a calibration moves min(3, room in the lantern, what is left in the store)', () => {
    expect(transferNow(rules, start)).toBe(3);
    expect(transferNow(rules, { ...start, energy: 5 })).toBe(1);
    expect(transferNow(rules, { ...start, energy: 0, reservoir: 2 })).toBe(2);
    expect(transferNow(rules, { ...start, energy: 6 })).toBe(0);
  });

  it('the golden path, turn by turn: a pulse after each action but the winning one', () => {
    const { session, reports } = play(startSession(def), ['stabilize', 'calibrate', 'stabilize', 'stabilize']);
    expect(reports.map((r) => [r.action, r.transferred, r.pulse, r.after.vitality, r.after.energy, r.after.disturbance])).toEqual([
      ['stabilize', 0, 'hit', 54, 1, 4],
      ['calibrate', 3, 'hit', 48, 4, 4],
      ['stabilize', 0, 'hit', 42, 2, 2],
      ['stabilize', 0, 'none', 42, 0, 0],
    ]);
    expect(session.state).toMatchObject({ outcome: 'won', reservoir: 9, turn: 4 });
    expect(reports.every((r) => !r.stuck)).toBe(true);
    // nothing more can happen after the win
    expect(takeTurn(def, session, { type: 'protect' })).toEqual({ ok: false, reason: 'not_active' });
  });

  it('a shield takes the pulse on its turn; the same choices always end the same way', () => {
    const a = play(startSession(def), ['protect', 'calibrate', 'restore']);
    const b = play(startSession(def), ['protect', 'calibrate', 'restore']);
    expect(a.reports[0]).toMatchObject({ pulse: 'shielded', after: { vitality: 60, energy: 2 } });
    expect(a.session).toEqual(b.session);
  });

  it('out of light with the thump still going: stuck, so a retry is offered; the retry starts over and keeps counting tries', () => {
    expect(canStillWin(rules, start)).toBe(true);
    const low: EncounterState = { ...start, energy: 1, reservoir: 0, disturbance: 4 };
    expect(canStillWin(rules, low)).toBe(false);
    const r = takeTurn(def, { ...startSession(def), state: low }, { type: 'protect' });
    expect(r.ok && r.report.stuck).toBe(true);
    const again = retrySession(def, r.ok ? r.session : startSession(def));
    expect(again).toEqual({ id: 'regulator_01', attempt: 2, state: start });
  });

  it('too many pulses: the explorer is too dizzy to go on (lost), and a retry starts from the checkpoint', () => {
    const r = takeTurn(def, { ...startSession(def), state: { ...start, vitality: 6 } }, { type: 'stabilize' });
    expect(r.ok && r.session.state).toMatchObject({ vitality: 0, outcome: 'lost' });
    expect(r.ok && canStillWin(rules, r.session.state)).toBe(false);
    if (r.ok) expect(retrySession(def, r.session).state).toEqual(start);
  });

  it('a stored session is checked: numbers in range, outcome agreeing with them, no light made up', () => {
    const { session } = play(startSession(def), ['stabilize', 'calibrate']);
    expect(validateSession(JSON.parse(JSON.stringify(session)), def)).toEqual(session);
    const bad = (state: Partial<EncounterState>, extra: Partial<EncounterSession> = {}) => validateSession({ ...session, ...extra, state: { ...session.state, ...state } }, def);
    expect(bad({ energy: 6, reservoir: 12 })).toBeNull(); // 18 units where only 15 ever existed
    expect(bad({ outcome: 'won' })).toBeNull(); // won with the thump still at 4
    expect(bad({ vitality: 0 })).toBeNull(); // dizzy to zero but still going
    expect(bad({ protectedNext: true })).toBeNull();
    expect(bad({ outcome: 'won', disturbance: 0, vitality: 0 })).toBeNull(); // the winning action never takes a pulse
    expect(bad({ outcome: 'lost' })).toBeNull(); // lost while still steady
    expect(bad({ energy: 7 })).toBeNull();
    expect(bad({}, { attempt: 0 })).toBeNull();
    expect(bad({}, { id: 'other' })).toBeNull();
    expect(validateSession(null, def)).toBeNull();
  });
});
