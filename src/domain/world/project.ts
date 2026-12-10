/**
 * Guided project rules (exact-template mode): which cells belong to a
 * blueprint, what goes in each, and how far along the real geometry is.
 * Progress is derived from the actual world cells, never from a counter,
 * so a reload or a removed plank can never disagree with what is built.
 */
import { cellKey, type Rotation, type Vec3i } from './grid.ts';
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
