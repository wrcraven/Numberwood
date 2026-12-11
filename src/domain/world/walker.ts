/**
 * A resident walking an authored route: out to the far end, a pause, back,
 * a pause, forever. Where the walker is depends only on how long it has been
 * walking, so the same time always gives the same place (easy to test, and
 * the walker can wait for the explorer by simply not advancing its clock).
 * Pure: points are column-centre [x, z] pairs; heights come from the caller.
 */

export type RoutePoint = readonly [number, number];

export interface WalkerPose {
  readonly x: number;
  readonly z: number;
  /** facing, as atan2(dx, dz) (0 looks along +z) */
  readonly heading: number;
  readonly moving: boolean;
  /** distance from the start of the route, in cells */
  readonly along: number;
}

export function routeLength(route: readonly RoutePoint[]): number {
  let total = 0;
  for (let i = 1; i < route.length; i++) total += Math.hypot(route[i]![0] - route[i - 1]![0], route[i]![1] - route[i - 1]![1]);
  return total;
}

/** The point `d` cells along the route (clamped to its ends), with the heading of the segment it is on. */
export function pointAlong(route: readonly RoutePoint[], d: number): { x: number; z: number; heading: number } {
  let left = Math.max(0, d);
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]!, b = route[i]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const heading = Math.atan2(b[0] - a[0], b[1] - a[1]);
    if (left <= len || i === route.length - 1) {
      const f = len > 0 ? Math.min(1, left / len) : 1;
      return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, heading };
    }
    left -= len;
  }
  const only = route[0] ?? [0, 0];
  return { x: only[0], z: only[1], heading: 0 };
}

/** Seconds for one full loop: out, pause, back, pause. */
export function loopSeconds(route: readonly RoutePoint[], speed: number, pause: number): number {
  return (2 * routeLength(route)) / speed + 2 * pause;
}

/** Where the walker is `t` seconds after setting out from the start of the route. */
export function walkerPose(route: readonly RoutePoint[], speed: number, pause: number, t: number): WalkerPose {
  const length = routeLength(route);
  const leg = length / speed;
  const period = 2 * leg + 2 * pause;
  const p = period > 0 ? ((t % period) + period) % period : 0;
  if (p < leg) {
    const at = pointAlong(route, p * speed);
    return { ...at, moving: true, along: p * speed };
  }
  if (p < leg + pause) {
    const at = pointAlong(route, length);
    return { ...at, moving: false, along: length };
  }
  if (p < 2 * leg + pause) {
    const d = length - (p - leg - pause) * speed;
    const at = pointAlong(route, d);
    return { x: at.x, z: at.z, heading: at.heading + Math.PI, moving: true, along: d };
  }
  const start = pointAlong(route, 0);
  return { x: start.x, z: start.z, heading: start.heading + Math.PI, moving: false, along: 0 };
}

/**
 * Should the walker wait? True when the explorer stands close in front of
 * it, so a resident never walks through the child (it waits politely instead).
 */
export function explorerInTheWay(pose: WalkerPose, explorer: { x: number; z: number }, reach = 1.1): boolean {
  const dx = explorer.x - pose.x, dz = explorer.z - pose.z;
  const d = Math.hypot(dx, dz);
  if (d > reach) return false;
  if (d < 0.45) return true;
  // only when the explorer is ahead (within about 70 degrees of the way it is going)
  return (dx * Math.sin(pose.heading) + dz * Math.cos(pose.heading)) / d > 0.35;
}
