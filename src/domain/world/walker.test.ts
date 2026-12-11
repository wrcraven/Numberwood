import { describe, expect, it } from 'vitest';
import { explorerInTheWay, loopSeconds, pointAlong, routeLength, walkerPose, type RoutePoint } from './walker.ts';

const route: RoutePoint[] = [[0, 0], [0, 4], [3, 4]]; // 4 north, then 3 east: 7 cells

describe('a resident walking an authored route', () => {
  it('measures the route and finds points along it', () => {
    expect(routeLength(route)).toBe(7);
    expect(pointAlong(route, 2)).toMatchObject({ x: 0, z: 2 });
    expect(pointAlong(route, 5.5)).toMatchObject({ x: 1.5, z: 4 });
    expect(pointAlong(route, 99)).toMatchObject({ x: 3, z: 4 }); // clamped to the far end
    expect(pointAlong(route, 1).heading).toBeCloseTo(0); // heading north (+z)
    expect(pointAlong(route, 6).heading).toBeCloseTo(Math.PI / 2); // heading east (+x)
  });

  it('goes out, pauses, comes back and pauses, the same way every loop', () => {
    const speed = 2, pause = 3; // 3.5 s each way
    expect(loopSeconds(route, speed, pause)).toBe(13);
    expect(walkerPose(route, speed, pause, 0)).toMatchObject({ x: 0, z: 0, moving: true });
    expect(walkerPose(route, speed, pause, 1)).toMatchObject({ x: 0, z: 2, moving: true });
    expect(walkerPose(route, speed, pause, 4)).toMatchObject({ x: 3, z: 4, moving: false }); // resting at the far end
    const back = walkerPose(route, speed, pause, 6.5 + 1); // 1 s into the walk back: 2 cells from the far end
    expect(back).toMatchObject({ moving: true });
    expect(back.x).toBeCloseTo(1);
    expect(back.heading).toBeCloseTo(Math.PI / 2 + Math.PI); // facing west, the way it walks
    expect(walkerPose(route, speed, pause, 11)).toMatchObject({ x: 0, z: 0, moving: false });
    expect(walkerPose(route, speed, pause, 13 + 1)).toEqual(walkerPose(route, speed, pause, 1)); // next loop is identical
  });

  it('waits for an explorer standing close in front, not for one behind or far away', () => {
    const pose = walkerPose(route, 2, 3, 1); // at (0, 2), heading north
    expect(explorerInTheWay(pose, { x: 0, z: 2.9 })).toBe(true);
    expect(explorerInTheWay(pose, { x: 0.1, z: 2.2 })).toBe(true); // right on top of it
    expect(explorerInTheWay(pose, { x: 0, z: 1.2 })).toBe(false); // behind
    expect(explorerInTheWay(pose, { x: 0, z: 5 })).toBe(false); // far ahead
    expect(explorerInTheWay(pose, { x: 1, z: 2.1 })).toBe(false); // off to the side
  });
});
