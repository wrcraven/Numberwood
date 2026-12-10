/**
 * Carrying the deck planks by hand (bridge repair). The explorer bumps into
 * the plank stack to pick some up, then walks out to the gap: walking into
 * an open outline spot lays a plank there. No button presses.
 *
 * Pure rules. Carried planks are not a save field: the stack holds
 * total - placed - carried, so a reload simply puts carried planks back on the
 * stack and nothing is ever lost or duplicated.
 *
 * A plank can only go into a "ready" spot: one in the bank row of the
 * outline, or beside a plank already laid. So the deck always grows out from
 * the bank and never floats, in whatever order the explorer works. While the
 * deck is being built the open spots are railed off, so the explorer stops at
 * the edge instead of falling into the stream.
 */
import { addCells, cellKey, rotateOffset, type Vec3i } from './grid.ts';
import type { ProjectCell, ProjectRules } from './project.ts';
import type { WorldState } from './state.ts';

/** how many planks the explorer can carry in one trip: one row of the deck (the plan is 2 rows of 6) */
export const CARRY_CAPACITY = 6;
/** how close (cells, centre to centre) the explorer must be to lay a plank */
export const LAY_REACH = 1.5;
/** how close to the stack counts as bumping it */
export const STACK_REACH = 1.15;
/** how sharply the explorer must be heading toward a spot to lay a plank there (cosine; 0.5 = within 60°) */
export const LAY_FACING = 0.5;

export interface Point {
  readonly x: number;
  readonly z: number;
}

const isLaid = (world: WorldState, p: ProjectCell): boolean => world.edits.has(cellKey(p.cell));

/** Planks still on the stack. */
export function stackCount(rules: ProjectRules, world: WorldState, carried: number): number {
  const placed = rules.ordered.filter((p) => isLaid(world, p)).length;
  return Math.max(0, rules.ordered.length - placed - carried);
}

/** How many planks a bump on the stack picks up (fills the explorer's arms, never more than is left). */
export function pickUpCount(carried: number, onStack: number, capacity = CARRY_CAPACITY): number {
  return Math.max(0, Math.min(capacity - carried, onStack));
}

/**
 * Open spots that can take a plank now: the bank row of the outline (the
 * first row in authored order, offset z 0) and any spot beside a laid plank.
 */
export function readySpots(rules: ProjectRules, world: WorldState): ProjectCell[] {
  const comps = rules.blueprint.components;
  const firstRow = Math.min(...comps.map((c) => c.offset[2]));
  const byOffset = new Map<string, ProjectCell>();
  comps.forEach((c, i) => byOffset.set(`${c.offset[0]},${c.offset[2]}`, rules.ordered[i]!));
  const out: ProjectCell[] = [];
  comps.forEach((c, i) => {
    const p = rules.ordered[i]!;
    if (isLaid(world, p)) return;
    const besideLaid = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).some(([dx, dz]) => {
      const q = byOffset.get(`${c.offset[0] + dx},${c.offset[2] + dz}`);
      return !!q && isLaid(world, q);
    });
    if (c.offset[2] === firstRow || besideLaid) out.push(p);
  });
  return out;
}

/**
 * The deck's long rows ("2 rows of 6") run away from the bank. Two spots are
 * in the same row when they share the cross-gap coordinate.
 */
function rowOf(rules: ProjectRules, cell: Vec3i): number {
  return rules.blueprint.rotation % 2 === 0 ? cell[0] : cell[2];
}

const centre = (p: ProjectCell): Point => ({ x: p.cell[0] + 0.5, z: p.cell[2] + 0.5 });

/**
 * Where the next plank should go, seen from a point (the guide leads here):
 * the nearest ready spot in the row the explorer is standing in, so one row is
 * finished before the next; otherwise the nearest ready spot anywhere.
 */
export function nextSpot(rules: ProjectRules, world: WorldState, at: Point): ProjectCell | null {
  const ready = readySpots(rules, world);
  if (!ready.length) return null;
  const here = rowOf(rules, [Math.floor(at.x), 0, Math.floor(at.z)]);
  const sameRow = ready.filter((p) => rowOf(rules, p.cell) === here);
  const pool = sameRow.length ? sameRow : ready;
  let best = pool[0]!;
  let bestD = Infinity;
  for (const p of pool) {
    const c = centre(p);
    const d = Math.hypot(c.x - at.x, c.z - at.z);
    if (d < bestD - 1e-9) {
      best = p;
      bestD = d;
    }
  }
  return best;
}

/**
 * The ready spot the explorer, standing at `feet` and heading in `dir`, is
 * walking into: within reach, level with the explorer's feet (the deck top is
 * where they stand), and the one most squarely ahead.
 */
export function layTarget(rules: ProjectRules, world: WorldState, feet: readonly [number, number, number], dir: Point): ProjectCell | null {
  const len = Math.hypot(dir.x, dir.z);
  if (len < 0.3) return null; // not walking anywhere
  let best: ProjectCell | null = null;
  let bestFacing = -Infinity;
  let bestD = Infinity;
  for (const p of readySpots(rules, world)) {
    if (Math.abs(feet[1] - (p.cell[1] + 1)) > 0.35) continue;
    const c = centre(p);
    const dx = c.x - feet[0], dz = c.z - feet[2];
    const d = Math.hypot(dx, dz);
    if (d > LAY_REACH || d < 1e-6) continue;
    const facing = (dx * dir.x + dz * dir.z) / (d * len);
    if (facing < LAY_FACING) continue;
    if (facing > bestFacing + 1e-9 || (Math.abs(facing - bestFacing) <= 1e-9 && d < bestD)) {
      best = p;
      bestFacing = facing;
      bestD = d;
    }
  }
  return best;
}

/**
 * The far end of the deck: the cells just past its last row, on the far
 * bank. A rope hangs there until the deck is finished, so nobody crosses a
 * half-built bridge (and the story stays in order).
 */
export function farEndCells(rules: ProjectRules): Vec3i[] {
  const bp = rules.blueprint;
  const lastRow = Math.max(...bp.components.map((c) => c.offset[2]));
  return bp.components
    .filter((c) => c.offset[2] === lastRow)
    .map((c) => addCells(bp.origin, rotateOffset([c.offset[0], c.offset[1], c.offset[2] + 1], bp.rotation)));
}

/**
 * The rail while the deck is being built: the two cells above each open
 * outline spot (taller than a jump can clear), and the roped-off far end.
 * Walking into an open spot lays a plank if the explorer carries one;
 * otherwise the rail simply stops them at the edge.
 */
export function railCells(rules: ProjectRules, world: WorldState): ReadonlySet<string> {
  const out = new Set<string>();
  const fence = (c: Vec3i) => {
    out.add(cellKey([c[0], c[1] + 1, c[2]]));
    out.add(cellKey([c[0], c[1] + 2, c[2]]));
  };
  for (const p of rules.ordered) if (!isLaid(world, p)) fence(p.cell);
  for (const c of farEndCells(rules)) fence(c);
  return out;
}

/** Is the explorer walking into the stack (a bump)? */
export function bumpsStack(feet: readonly [number, number, number], dir: Point, stack: Point): boolean {
  const len = Math.hypot(dir.x, dir.z);
  if (len < 0.3) return false;
  const dx = stack.x - feet[0], dz = stack.z - feet[2];
  const d = Math.hypot(dx, dz);
  if (d > STACK_REACH) return false;
  return d < 1e-6 || (dx * dir.x + dz * dir.z) / (d * len) >= 0.35;
}
