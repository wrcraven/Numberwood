import { describe, expect, it } from 'vitest';
import { aimPoint, findPath, straightWalkable, type GuideGrid } from './guide.ts';

/** a small map: '.' ground (y 2), '#' wall (cannot stand), '~' water, '^' a 1-high step (y 3), 'M' a 2-high block (y 4) */
function grid(rows: string[]): GuideGrid {
  return {
    minX: 0, minZ: 0, maxX: rows[0]!.length - 1, maxZ: rows.length - 1,
    standY: (x, z) => {
      const ch = rows[z]?.[x];
      if (ch === '.') return 2;
      if (ch === '^') return 3;
      if (ch === 'M') return 4;
      return null;
    },
  };
}

describe('guide route', () => {
  it('goes around a wall, never through it, and reaches the goal', () => {
    const g = grid([
      '..........',
      '....#.....',
      '....#.....',
      '....#.....',
      '..........',
    ]);
    const path = findPath(g, [1, 2], { x: 8.5, z: 2.5 }, 0.6)!;
    expect(path[0]).toEqual([1, 2]);
    expect(path.at(-1)).toEqual([8, 2]);
    expect(path.some(([x, z]) => x === 4 && z >= 1 && z <= 3)).toBe(false);
    // the arrow aims along the route (toward the gap at the top or bottom), not into the wall
    const aim = aimPoint(g, path)!;
    expect(straightWalkable(g, [1, 2], aim)).toBe(true);
    expect(aim[0]).toBeLessThanOrEqual(4);
  });

  it('crosses water only where there is a deck, and climbs only one step at a time', () => {
    const g = grid([
      '..~~..',
      '......',
      '..~M..',
    ]);
    // the only way over the water is the deck in the middle row
    expect(findPath(g, [0, 1], { x: 5.5, z: 1.5 }, 0.5)).not.toBeNull();
    const blocked = grid([
      '..~~..',
      '..~M..',
      '..~M..',
    ]);
    expect(findPath(blocked, [0, 1], { x: 5.5, z: 1.5 }, 0.5)).toBeNull();
    const steps = grid(['..^M']);
    expect(findPath(steps, [0, 0], { x: 3.5, z: 0.5 }, 0.5)?.length).toBe(4);
  });

  it('does not cut corners diagonally past a wall', () => {
    const g = grid([
      '.#',
      '..',
    ]);
    const path = findPath(g, [0, 0], { x: 1.5, z: 1.5 }, 0.2)!;
    expect(path).toEqual([[0, 0], [0, 1], [1, 1]]);
  });

  it('aims straight at the goal when nothing is in the way', () => {
    const g = grid(['.........']);
    const path = findPath(g, [0, 0], { x: 8.5, z: 0.5 }, 0.5)!;
    expect(aimPoint(g, path)).toEqual([8, 0]);
  });
});
