/**
 * A companion that follows the explorer (D68): it trails along the path the
 * explorer actually walked, a small gap behind, so it goes round the same
 * corners and over the same crossing instead of cutting through walls or
 * water. Far behind (after a teleport, or a reload) it pops to the trail.
 * Pure and deterministic: the game steps it every frame; nothing is saved.
 */

export interface FollowState {
  /** the explorer's recent path, newest last ([x, z] points about STEP apart) */
  readonly trail: readonly (readonly [number, number])[];
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly moving: boolean;
}

/** how far behind the explorer it walks (cells, along the path) */
export const FOLLOW_GAP = 1.3;
/** a new trail point every this many cells walked */
const STEP = 0.25;
/** points kept (a few cells of path is plenty) */
const MAX_POINTS = 48;
/** further than this from the explorer, it catches up at once */
export const CATCH_UP = 10;
/** its top speed, cells a second (a little quicker than the explorer, so it never lags for long) */
const SPEED = 6.5;

/** Start right behind the explorer (heading: which way they face, as the walkers use it: atan2(dx, dz)). */
export function startFollow(x: number, z: number, heading: number): FollowState {
  const bx = x - Math.sin(heading) * FOLLOW_GAP, bz = z - Math.cos(heading) * FOLLOW_GAP;
  return { trail: [[bx, bz], [x, z]], x: bx, z: bz, heading, moving: false };
}

/** The point FOLLOW_GAP back along the trail from its newest end. */
export function trailPoint(trail: FollowState['trail'], gap = FOLLOW_GAP): readonly [number, number] {
  let left = gap;
  for (let i = trail.length - 1; i > 0; i--) {
    const [ax, az] = trail[i]!, [bx, bz] = trail[i - 1]!;
    const d = Math.hypot(ax - bx, az - bz);
    if (d >= left) {
      const f = d === 0 ? 0 : left / d;
      return [ax + (bx - ax) * f, az + (bz - az) * f];
    }
    left -= d;
  }
  return trail[0]!;
}

/** One frame: record where the explorer is, then walk toward the point a gap behind them. */
export function stepFollow(s: FollowState, explorer: { x: number; z: number }, dt: number): FollowState {
  const last = s.trail[s.trail.length - 1]!;
  let trail = s.trail;
  const jump = Math.hypot(explorer.x - last[0], explorer.z - last[1]);
  if (jump > CATCH_UP) {
    // the explorer moved far in one go (a teleport, a reload): start again right behind them
    const h = Math.atan2(explorer.x - last[0], explorer.z - last[1]);
    return startFollow(explorer.x, explorer.z, h);
  }
  if (jump >= STEP) trail = [...trail, [explorer.x, explorer.z] as const].slice(-MAX_POINTS);
  // where it wants to be: a gap behind the explorer along their path (counting the bit since the last point)
  const path = trail[trail.length - 1]![0] === explorer.x && trail[trail.length - 1]![1] === explorer.z ? trail : [...trail, [explorer.x, explorer.z] as const];
  const [tx, tz] = trailPoint(path);
  const dx = tx - s.x, dz = tz - s.z;
  const d = Math.hypot(dx, dz);
  if (Math.hypot(explorer.x - s.x, explorer.z - s.z) > CATCH_UP) return { trail, x: tx, z: tz, heading: s.heading, moving: false };
  const near = Math.hypot(explorer.x - s.x, explorer.z - s.z) <= FOLLOW_GAP + 0.05;
  if (d < 0.02 || near) {
    // close enough: stand still and look at the explorer
    const look = Math.atan2(explorer.x - s.x, explorer.z - s.z);
    return { trail, x: s.x, z: s.z, heading: Math.hypot(explorer.x - s.x, explorer.z - s.z) > 0.05 ? look : s.heading, moving: false };
  }
  const move = Math.min(d, SPEED * dt);
  return { trail, x: s.x + (dx / d) * move, z: s.z + (dz / d) * move, heading: Math.atan2(dx, dz), moving: move > 1e-3 };
}
