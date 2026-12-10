import { describe, expect, it } from 'vitest';
import { cellNoise, createRng, fixedClock, hashSeed } from './rng.ts';

describe('seeded rng', () => {
  it('is deterministic per seed', () => {
    const a = createRng('bridge_01:attempt-1');
    const b = createRng('bridge_01:attempt-1');
    const seqA = Array.from({ length: 20 }, () => a.nextUint32());
    expect(Array.from({ length: 20 }, () => b.nextUint32())).toEqual(seqA);
    expect(createRng('other').nextUint32()).not.toBe(seqA[0]);
  });
  it('nextInt stays inside the inclusive range and hits both ends', () => {
    const r = createRng(42);
    const seen = new Set<number>();
    for (let i = 0; i < 5000; i++) {
      const v = r.nextInt(2, 6);
      expect(v).toBeGreaterThanOrEqual(2);
      expect(v).toBeLessThanOrEqual(6);
      seen.add(v);
    }
    expect([...seen].sort()).toEqual([2, 3, 4, 5, 6]);
    expect(() => r.nextInt(3, 2)).toThrow();
  });
  it('hash and noise are stable', () => {
    expect(hashSeed('a')).toBe(hashSeed('a'));
    expect(cellNoise(1, 2, 3)).toBe(cellNoise(1, 2, 3));
    expect(cellNoise(-1, 2, 3)).toBeGreaterThanOrEqual(0);
  });
  it('fixed clock is injectable', () => {
    const c = fixedClock(100);
    c.advance(50);
    expect(c.now()).toBe(150);
  });
});
