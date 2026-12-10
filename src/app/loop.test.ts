import { describe, expect, it } from 'vitest';
import { createFixedStep } from './loop.ts';

describe('fixed step', () => {
  it('accumulates partial frames into whole ticks', () => {
    const f = createFixedStep(30);
    expect(f.advance(16).ticks).toBe(0);
    expect(f.advance(20).ticks).toBe(1);
    const r = f.advance(1000 / 30);
    expect(r.ticks).toBe(1);
    expect(r.alpha).toBeGreaterThan(0);
  });
  it('caps a long suspended frame so there is no catch-up burst', () => {
    const f = createFixedStep(30, 250);
    expect(f.advance(60_000).ticks).toBe(7);
  });
  it('ignores negative and non-finite elapsed time', () => {
    const f = createFixedStep(30);
    expect(f.advance(-5).ticks).toBe(0);
    expect(f.advance(Number.NaN).ticks).toBe(0);
  });
});
