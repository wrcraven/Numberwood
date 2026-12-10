/** Load-time validation of guided-project blueprints against an authored region. */
import { addCells, cellKey, isCell, rotateOffset, ROTATIONS, type Vec3i } from './grid.ts';
import { groundHeight, isAuthoredSolid, zoneAt, zoneById, type Blueprint, type Region } from './region.ts';

export function blueprintCells(bp: Blueprint): Vec3i[] {
  return bp.components.map((c) => addCells(bp.origin, rotateOffset(c.offset, bp.rotation)));
}

export function validateBlueprint(region: Region, bp: Blueprint, knownMaterials: ReadonlySet<string>): string[] {
  const errors: string[] = [];
  const zone = zoneById(region, bp.zoneId);
  if (!zone) errors.push(`${bp.id}: unknown zone ${bp.zoneId}`);
  else if (zone.kind !== 'community_project') errors.push(`${bp.id}: zone must be a community project`);
  if (!ROTATIONS.includes(bp.rotation)) errors.push(`${bp.id}: bad rotation`);

  const [dx, dy, dz] = bp.dimensions;
  if (bp.components.length !== dx * dy * dz) errors.push(`${bp.id}: expected ${dx * dy * dz} components, found ${bp.components.length}`);

  const ids = new Set<string>();
  const offsets = new Set<string>();
  for (const c of bp.components) {
    if (ids.has(c.id)) errors.push(`${bp.id}: duplicate component id ${c.id}`);
    ids.add(c.id);
    if (!isCell(c.offset)) errors.push(`${c.id}: offset must be integers`);
    const k = cellKey(c.offset);
    if (offsets.has(k)) errors.push(`${c.id}: duplicate offset ${k}`);
    offsets.add(k);
    const [ox, oy, oz] = c.offset;
    if (ox < 0 || oy < 0 || oz < 0 || ox >= dx || oy >= dy || oz >= dz) errors.push(`${c.id}: offset outside dimensions`);
    if (!knownMaterials.has(c.materialId)) errors.push(`${c.id}: unknown material ${c.materialId}`);
    if (!ROTATIONS.includes(c.rotation)) errors.push(`${c.id}: bad rotation`);
  }

  for (const cell of blueprintCells(bp)) {
    const z = zoneAt(region, cell);
    if (z.zone?.id !== bp.zoneId) errors.push(`${bp.id}: cell ${cellKey(cell)} resolves to ${z.permission}, not the project zone`);
    if (isAuthoredSolid(region, cell)) errors.push(`${bp.id}: cell ${cellKey(cell)} is already solid`);
  }
  return errors;
}

/**
 * Functional check for a deck: the walking surface (top of deck) must be flush
 * with the bank ground at both ends along its length axis (z for rotation 0).
 */
export function deckMeetsBanks(region: Region, bp: Blueprint): boolean {
  const cells = blueprintCells(bp);
  const top = bp.origin[1] + 1;
  const minZ = Math.min(...cells.map((c) => c[2]));
  const maxZ = Math.max(...cells.map((c) => c[2]));
  const xs = [...new Set(cells.map((c) => c[0]))];
  return xs.every((x) => groundHeight(region, x, minZ - 1) === top && groundHeight(region, x, maxZ + 1) === top);
}
