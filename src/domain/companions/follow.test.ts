import { describe, expect, it } from 'vitest';
import { CATCH_UP, FOLLOW_GAP, startFollow, stepFollow, trailPoint } from './follow.ts';

const walk = (from: [number, number], to: [number, number], seconds: number, start = startFollow(from[0], from[1], 0)) => {
  let s = start;
  const steps = Math.round(seconds * 60);
  for (let i = 1; i <= steps; i++) {
    const f = Math.min(1, i / (steps * 0.8));
    s = stepFollow(s, { x: from[0] + (to[0] - from[0]) * f, z: from[1] + (to[1] - from[1]) * f }, 1 / 60);
  }
  return s;
};

describe('companion follow', () => {
  it('starts a gap behind the explorer, on the side they came from', () => {
    const s = startFollow(10, 10, 0);
    expect(s.x).toBeCloseTo(10);
    expect(s.z).toBeCloseTo(10 - FOLLOW_GAP);
  });

  it('walks behind along a straight line and stops a gap behind', () => {
    const s = walk([0, 0], [0, 8], 3);
    expect(s.z).toBeGreaterThan(8 - FOLLOW_GAP - 0.3);
    expect(s.z).toBeLessThan(8);
    expect(Math.abs(s.x)).toBeLessThan(0.05);
    expect(s.moving).toBe(false);
  });

  it('goes round the corner the explorer took instead of cutting across', () => {
    let s = startFollow(0, 0, 0);
    // north 6, then east 6
    for (let i = 1; i <= 120; i++) s = stepFollow(s, { x: 0, z: Math.min(6, i * 0.06) }, 1 / 60);
    let cutCorner = false;
    for (let i = 1; i <= 240; i++) {
      s = stepFollow(s, { x: Math.min(6, i * 0.06), z: 6 }, 1 / 60);
      // anywhere strictly inside the corner's square (x > 0.4 and z < 5.6) would be a short cut
      if (s.x > 0.4 && s.z < 5.6) cutCorner = true;
    }
    expect(cutCorner).toBe(false);
    expect(s.x).toBeGreaterThan(6 - FOLLOW_GAP - 0.3);
  });

  it('catches up at once after the explorer jumps far away', () => {
    const s = stepFollow(startFollow(0, 0, 0), { x: CATCH_UP + 30, z: 0 }, 1 / 60);
    expect(Math.hypot(s.x - (CATCH_UP + 30), s.z)).toBeCloseTo(FOLLOW_GAP, 1);
  });

  it('finds the point a gap back along a bent trail', () => {
    const p = trailPoint([[0, 0], [0, 1], [1, 1]], 1.5);
    expect(p[0]).toBeCloseTo(0);
    expect(p[1]).toBeCloseTo(0.5);
  });

  it('is deterministic', () => {
    expect(walk([2, 3], [9, -4], 2)).toEqual(walk([2, 3], [9, -4], 2));
  });
});
