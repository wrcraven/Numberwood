/**
 * Guided project rules (exact-template mode): which cells belong to a
 * blueprint, what goes in each, and how far along the real geometry is.
 * Progress is derived from the actual world cells, never from a counter,
 * so a reload or a removed plank can never disagree with what is built.
 */
import { addCells, cellKey, rotateOffset, type Rotation, type Vec3i } from './grid.ts';
import { blueprintCells } from './blueprint.ts';
import type { Blueprint } from './region.ts';
import type { WorldState } from './state.ts';

export interface ProjectCell {
  readonly componentId: string;
  readonly index: number;
  readonly cell: Vec3i;
  readonly materialId: string;
  readonly rotation: Rotation;
}

export interface ProjectRules {
  readonly blueprint: Blueprint;
  readonly zoneId: string;
  /** in authored component order; this is also the suggested building order */
  readonly ordered: readonly ProjectCell[];
  readonly byKey: ReadonlyMap<string, ProjectCell>;
}

export function projectRules(bp: Blueprint): ProjectRules {
  const cells = blueprintCells(bp);
  const ordered = bp.components.map((c, index) => ({ componentId: c.id, index, cell: cells[index]!, materialId: c.materialId, rotation: c.rotation }));
  return { blueprint: bp, zoneId: bp.zoneId, ordered, byKey: new Map(ordered.map((p) => [cellKey(p.cell), p])) };
}

export interface ProjectProgress {
  readonly placed: number;
  readonly total: number;
  /** components whose cell holds exactly the required material */
  readonly matched: readonly string[];
  readonly complete: boolean;
}

export function projectProgress(rules: ProjectRules, world: WorldState): ProjectProgress {
  const matched = rules.ordered.filter((p) => world.edits.get(cellKey(p.cell))?.material === p.materialId).map((p) => p.componentId);
  return { placed: matched.length, total: rules.ordered.length, matched, complete: matched.length === rules.ordered.length };
}

/** The next empty blueprint cell to suggest: the first unfilled one in authored order (the deck grows out from the south bank). */
export function nextProjectCell(rules: ProjectRules, world: WorldState): ProjectCell | null {
  const empty = rules.ordered.filter((p) => !world.edits.has(cellKey(p.cell)));
  return empty[0] ?? null;
}

/** The blueprint cell in a given column, if any (used to snap taps on the gap to the outline). */
export function projectCellInColumn(rules: ProjectRules, x: number, z: number): ProjectCell | null {
  return rules.ordered.find((p) => p.cell[0] === x && p.cell[2] === z) ?? null;
}

/**
 * Hand ropes along a finished deck: the two cells above every column beside
 * the deck that is not deck itself (taller than a jump), so nobody steps off
 * the side of the finished crossing into the water. The ends stay open.
 */
export function handrailCells(rules: ProjectRules): ReadonlySet<string> {
  const deck = new Set(rules.ordered.map((p) => `${p.cell[0]},${p.cell[2]}`));
  const out = new Set<string>();
  const across: readonly (readonly [number, number])[] = rules.blueprint.rotation % 180 === 0 ? [[1, 0], [-1, 0]] : [[0, 1], [0, -1]];
  for (const p of rules.ordered) {
    for (const [dx, dz] of across) {
      const x = p.cell[0] + dx, z = p.cell[2] + dz;
      if (deck.has(`${x},${z}`)) continue;
      out.add(cellKey([x, p.cell[1] + 1, z]));
      out.add(cellKey([x, p.cell[1] + 2, z]));
    }
  }
  return out;
}

/** Columns a walk across the project may use: the blueprint's own and one beyond each end (the banks). */
export function crossingColumns(rules: ProjectRules): { columns: ReadonlySet<string>; from: readonly [number, number]; to: readonly [number, number] } {
  const bp = rules.blueprint;
  const first = Math.min(...bp.components.map((c) => c.offset[2]));
  const last = Math.max(...bp.components.map((c) => c.offset[2]));
  const columns = new Set<string>();
  let from: [number, number] = [0, 0];
  let to: [number, number] = [0, 0];
  bp.components.forEach((c, i) => {
    const cell = rules.ordered[i]!.cell;
    columns.add(`${cell[0]},${cell[2]}`);
    if (c.offset[2] === first) {
      const near = addCells(bp.origin, rotateOffset([c.offset[0], c.offset[1], first - 1], bp.rotation));
      columns.add(`${near[0]},${near[2]}`);
      if (c.offset[0] === 0) from = [near[0], near[2]];
    }
    if (c.offset[2] === last) {
      const far = addCells(bp.origin, rotateOffset([c.offset[0], c.offset[1], last + 1], bp.rotation));
      columns.add(`${far[0]},${far[2]}`);
      if (c.offset[0] === 0) to = [far[0], far[2]];
    }
  });
  return { columns, from, to };
}
