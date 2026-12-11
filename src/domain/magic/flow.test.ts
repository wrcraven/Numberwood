import { describe, expect, it } from 'vitest';
import { checkAllocation, commitAllocation, conserved, dealSteps, deviceProblems, initialFlow, sharedFlow, turnGate, validateFlowState, type FlowDeviceDef } from './flow.ts';

// SLICE_CONTRACT.wheel: 12 stored units, three equal branches of 4
const WHEEL: FlowDeviceDef = { id: 'wheel_01', source: 12, shares: [4, 4, 4] };

describe('sharing a stored source (water wheel)', () => {
  it('a device must use exactly its whole source', () => {
    expect(deviceProblems(WHEEL)).toEqual([]);
    expect(deviceProblems({ id: 'x', source: 12, shares: [4, 4, 3] })[0]).toMatch(/add up to 11/);
    expect(deviceProblems({ id: 'x', source: 12, shares: [12] })[0]).toMatch(/two branches/);
    expect(deviceProblems({ id: 'x', source: 12, shares: [6, 6.5] })[0]).toMatch(/whole/);
  });

  it('only 4, 4, 4 is a correct share; every other allocation says why', () => {
    expect(checkAllocation(WHEEL, [4, 4, 4])).toMatchObject({ ok: true, problems: [], left: 0 });
    expect(checkAllocation(WHEEL, [0, 0, 0])).toMatchObject({ ok: false, problems: ['all_shut'], left: 12 });
    // some left behind keeps spilling
    expect(checkAllocation(WHEEL, [3, 3, 3])).toMatchObject({ ok: false, problems: ['left_in_source'], left: 3, under: [0, 1, 2] });
    // all used but unequal: one trough overflows
    expect(checkAllocation(WHEEL, [6, 3, 3])).toMatchObject({ ok: false, problems: ['overflow'], over: [0], under: [1, 2], left: 0 });
    // overflow and leftovers together: overflow is named first
    expect(checkAllocation(WHEEL, [5, 4, 0]).problems).toEqual(['overflow', 'left_in_source']);
    expect(checkAllocation(WHEEL, [12, 1, 0]).problems).toEqual(['more_than_source', 'overflow']);
    expect(checkAllocation(WHEEL, [4, 4]).problems).toEqual(['wrong_count']);
    expect(checkAllocation(WHEEL, [4, 4, 3.5]).problems).toEqual(['not_whole']);
    expect(checkAllocation(WHEEL, [4, -1, 9]).problems).toEqual(['not_whole']);
  });

  it('committing drains the source by 12 and gives each branch 4, once; nothing is made up or lost', () => {
    const start = initialFlow(WHEEL);
    expect(start).toEqual({ source: 12, branches: [0, 0, 0] });
    expect(conserved(WHEEL, start)).toBe(true);
    const r = commitAllocation(WHEEL, start, [4, 4, 4]);
    expect(r).toEqual({ ok: true, state: { source: 0, branches: [4, 4, 4] } });
    if (!r.ok) return;
    expect(r.state).toEqual(sharedFlow(WHEEL));
    expect(conserved(WHEEL, r.state)).toBe(true);
    // a second commit (repeat callback, double tap) changes nothing
    expect(commitAllocation(WHEEL, r.state, [4, 4, 4])).toEqual({ ok: false, check: null });
  });

  it('a wrong allocation changes nothing', () => {
    const start = initialFlow(WHEEL);
    const r = commitAllocation(WHEEL, start, [5, 4, 3]);
    expect(r.ok).toBe(false);
    expect(start).toEqual({ source: 12, branches: [0, 0, 0] });
  });

  it('gates turn one unit at a time, never below shut and never past what the tank holds', () => {
    let alloc: readonly number[] = [0, 0, 0];
    expect(turnGate(WHEEL, alloc, 0, -1)).toEqual({ alloc, refused: 'shut' });
    for (let i = 0; i < 12; i++) alloc = turnGate(WHEEL, alloc, i % 3, 1).alloc;
    expect(alloc).toEqual([4, 4, 4]);
    expect(turnGate(WHEEL, alloc, 1, 1)).toEqual({ alloc, refused: 'source_empty' });
    expect(turnGate(WHEEL, alloc, 1, -1).alloc).toEqual([4, 3, 4]);
    expect(turnGate(WHEEL, alloc, 3, 1).refused).toBe('shut');
  });

  it('dealing one at a time, round and round, ends with equal shares', () => {
    const steps = dealSteps(WHEEL);
    expect(steps).toHaveLength(12);
    expect(steps[0]).toEqual([1, 0, 0]);
    expect(steps[2]).toEqual([1, 1, 1]);
    expect(steps.at(-1)).toEqual([4, 4, 4]);
  });

  it('stored state must conserve the source', () => {
    expect(validateFlowState(WHEEL, { source: 0, branches: [4, 4, 4] })).toEqual({ source: 0, branches: [4, 4, 4] });
    expect(validateFlowState(WHEEL, { source: 12, branches: [0, 0, 0] })).not.toBeNull();
    expect(validateFlowState(WHEEL, { source: 0, branches: [4, 4, 5] })).toBeNull();
    expect(validateFlowState(WHEEL, { source: 1, branches: [4, 4, 4] })).toBeNull();
    expect(validateFlowState(WHEEL, { source: 0, branches: [6, 6] })).toBeNull();
    expect(validateFlowState(WHEEL, null)).toBeNull();
  });
});
