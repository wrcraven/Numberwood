/**
 * Way-finding for the guide arrow: the shortest walkable route from the
 * explorer to the next goal, over the column grid (8 directions, no cutting
 * corners, step up at most one cell, any drop). The arrow points at the
 * farthest route point that can be walked to in a straight line, so it bends
 * around the workshop, trees and water instead of pointing into them.
 * Pure: the caller describes the world through GuideGrid.
 */

export interface GuideGrid {
  /** inclusive column bounds */
  readonly minX: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxZ: number;
  /** height the explorer's feet would be at when standing in this column, or null if it cannot stand there */
  standY(x: number, z: number): number | null;
}

export type Column = readonly [number, number];

const DIRS: readonly (readonly [number, number, number])[] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

/** Can the explorer walk directly from column a to its neighbour b? */
export function canStep(g: GuideGrid, ax: number, az: number, bx: number, bz: number): boolean {
  const ya = g.standY(ax, az), yb = g.standY(bx, bz);
  if (ya === null || yb === null) return false;
  if (yb - ya > 1) return false; // one-cell step up at most (dropping down is fine)
  if (ax !== bx && az !== bz) {
    // diagonal: both side columns must be passable too, so the route never cuts a corner
    const s1 = g.standY(bx, az), s2 = g.standY(ax, bz);
    if (s1 === null || s2 === null || s1 - ya > 1 || s2 - ya > 1) return false;
  }
  return true;
}

/** Binary min-heap keyed by f. */
class Heap {
  private readonly items: { k: number; f: number }[] = [];
  get size(): number {
    return this.items.length;
  }
  push(k: number, f: number): void {
    const a = this.items;
    a.push({ k, f });
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p]!.f <= a[i]!.f) break;
      [a[p], a[i]] = [a[i]!, a[p]!];
      i = p;
    }
  }
  pop(): number {
    const a = this.items;
    const top = a[0]!.k;
    const last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l]!.f < a[m]!.f) m = l;
        if (r < a.length && a[r]!.f < a[m]!.f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i]!, a[m]!];
        i = m;
      }
    }
    return top;
  }
}

/**
 * A* from `start` to any column within `radius` of `goal` (centre to centre).
 * Returns the columns from start to the goal, or null when it cannot be reached.
 */
export function findPath(g: GuideGrid, start: Column, goal: { x: number; z: number }, radius: number, maxNodes = 40000): Column[] | null {
  const w = g.maxX - g.minX + 1;
  const h = g.maxZ - g.minZ + 1;
  const inside = (x: number, z: number) => x >= g.minX && x <= g.maxX && z >= g.minZ && z <= g.maxZ;
  if (!inside(start[0], start[1])) return null;
  const key = (x: number, z: number) => (x - g.minX) + (z - g.minZ) * w;
  const near = (x: number, z: number) => Math.hypot(x + 0.5 - goal.x, z + 0.5 - goal.z) <= radius;
  const heuristic = (x: number, z: number) => {
    const dx = Math.max(0, Math.abs(x + 0.5 - goal.x) - radius), dz = Math.max(0, Math.abs(z + 0.5 - goal.z) - radius);
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  };
  const cost = new Float64Array(w * h).fill(Infinity);
  const from = new Int32Array(w * h).fill(-1);
  const open = new Heap();
  const s = key(start[0], start[1]);
  cost[s] = 0;
  open.push(s, heuristic(start[0], start[1]));
  let expanded = 0;
  while (open.size > 0 && expanded < maxNodes) {
    const k = open.pop();
    const x = (k % w) + g.minX, z = Math.floor(k / w) + g.minZ;
    if (near(x, z)) {
      const path: Column[] = [];
      for (let c = k; c !== -1; c = from[c]!) path.push([(c % w) + g.minX, Math.floor(c / w) + g.minZ]);
      return path.reverse();
    }
    expanded++;
    for (const [dx, dz, step] of DIRS) {
      const nx = x + dx, nz = z + dz;
      if (!inside(nx, nz) || !canStep(g, x, z, nx, nz)) continue;
      const nk = key(nx, nz);
      const c = cost[k]! + step;
      if (c < cost[nk]!) {
        cost[nk] = c;
        from[nk] = k;
        open.push(nk, c + heuristic(nx, nz));
      }
    }
  }
  return null;
}

/** Can the explorer walk in a straight line between two columns (every column crossed is a legal step)? */
export function straightWalkable(g: GuideGrid, a: Column, b: Column): boolean {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) * 3);
  let px = a[0], pz = a[1];
  for (let i = 1; i <= n; i++) {
    const x = Math.floor(a[0] + 0.5 + (dx * i) / n), z = Math.floor(a[1] + 0.5 + (dz * i) / n);
    if (x === px && z === pz) continue;
    if (Math.abs(x - px) + Math.abs(z - pz) > 1) {
      // crossing a corner: both ways round must be open
      if (!canStep(g, px, pz, x, pz) || !canStep(g, x, pz, x, z) || !canStep(g, px, pz, px, z) || !canStep(g, px, z, x, z)) return false;
    } else if (!canStep(g, px, pz, x, z)) return false;
    px = x;
    pz = z;
  }
  return true;
}

/** The point the arrow should aim at: the farthest route column (up to `maxAhead` steps) still in a straight walkable line. */
export function aimPoint(g: GuideGrid, path: readonly Column[], maxAhead = 8): Column | null {
  if (path.length === 0) return null;
  const start = path[0]!;
  let best = path[Math.min(1, path.length - 1)]!;
  for (let i = 2; i < Math.min(path.length, maxAhead + 1); i++) {
    if (straightWalkable(g, start, path[i]!)) best = path[i]!;
    else break;
  }
  return best;
}
