/**
 * Authored region model: a curated heightfield, authored solid scenery cells,
 * permission zones, water columns and one guided-project blueprint. Player
 * edits are layered on top as a sparse map; nothing here is random.
 */
import { cellKey, type Rotation, type Vec3i } from './grid.ts';

/**
 * protected: the village's own (never built on); community_project: a guided
 * repair; personal_plot: the explorer's meadow; wilderness: looked at, not
 * built on; open_land: the wide land around the village, free to build on,
 * with wild scenery that can be cleared (D65). Unzoned cells are wilderness.
 */
export type ZoneKind = 'protected' | 'community_project' | 'personal_plot' | 'wilderness' | 'open_land';
export type Permission = ZoneKind | 'out_of_bounds';

export interface Zone {
  readonly id: string;
  readonly kind: ZoneKind;
  /** inclusive cell bounds */
  readonly min: Vec3i;
  readonly max: Vec3i;
}

export interface BlueprintComponent {
  readonly id: string;
  readonly offset: Vec3i;
  readonly materialId: string;
  readonly rotation: Rotation;
}

export interface Blueprint {
  readonly id: string;
  readonly version: number;
  readonly origin: Vec3i;
  readonly rotation: Rotation;
  readonly dimensions: Vec3i;
  readonly components: readonly BlueprintComponent[];
  /** the zone in which this project's cells are allowed */
  readonly zoneId: string;
}

export interface Region {
  readonly id: string;
  readonly contentVersion: string;
  /** earlier content versions of this region whose saves still mean the same places (the region only grew) */
  readonly olderContent?: readonly string[];
  /** cells in x and z; y limit for edits */
  readonly size: readonly [number, number, number];
  /** the lowest x and z column: the region spans origin .. origin + size - 1 (so it can reach below 0) */
  readonly origin: readonly [number, number];
  /** ground height per column, index columnIndex(r, x, z); cells y < h are solid terrain */
  readonly heights: readonly number[];
  readonly waterColumns: ReadonlySet<string>;
  readonly waterSurfaceY: number;
  /** authored solid scenery cells (tree trunks, workshop walls) keyed by cellKey */
  readonly scenerySolids: ReadonlySet<string>;
  /** scenery cells the explorer may clear (wild trees, rocks, bushes in the open land): cellKey → scenery id (D65) */
  readonly removableScenery?: ReadonlyMap<string, string>;
  readonly zones: readonly Zone[];
  readonly spawn: readonly [number, number, number];
  /** radians, 0 = facing +z (north) */
  readonly spawnHeading: number;
  readonly bridge: Blueprint;
}

export const columnKey = (x: number, z: number): string => `${x},${z}`;

export function inBoundsXZ(r: Region, x: number, z: number): boolean {
  const [ox, oz] = r.origin;
  return x >= ox && z >= oz && x < ox + r.size[0] && z < oz + r.size[2];
}

/** Index of a column in per-column arrays such as heights (only for columns in bounds). */
export const columnIndex = (r: Region, x: number, z: number): number => x - r.origin[0] + (z - r.origin[1]) * r.size[0];

/** Every column of the region, row by row. */
export function forEachColumn(r: Region, fn: (x: number, z: number) => void): void {
  const [ox, oz] = r.origin;
  for (let z = oz; z < oz + r.size[2]; z++) for (let x = ox; x < ox + r.size[0]; x++) fn(x, z);
}

/** The middle of the region on the ground plane. */
export const regionCentre = (r: Region): [number, number] => [r.origin[0] + r.size[0] / 2, r.origin[1] + r.size[2] / 2];

export function groundHeight(r: Region, x: number, z: number): number {
  if (!inBoundsXZ(r, x, z)) return Number.POSITIVE_INFINITY;
  return r.heights[columnIndex(r, x, z)]!;
}

/** Terrain + authored scenery only (no player edits). */
export function isAuthoredSolid(r: Region, c: Vec3i): boolean {
  const [x, y, z] = c;
  if (y < 0) return true; // bedrock
  if (!inBoundsXZ(r, x, z)) return true; // invisible region boundary
  if (y < groundHeight(r, x, z)) return true;
  return r.scenerySolids.has(cellKey(c));
}

/** The scenery id of a cell the explorer could clear, if it is one (whether or not it is cleared already). */
export const removableAt = (r: Region, c: Vec3i): string | undefined => r.removableScenery?.get(cellKey(c));

const PRIORITY: Readonly<Record<ZoneKind, number>> = { protected: 4, community_project: 3, personal_plot: 2, wilderness: 1, open_land: 0 };

const inZone = (z: Zone, c: Vec3i): boolean =>
  c[0] >= z.min[0] && c[0] <= z.max[0] && c[1] >= z.min[1] && c[1] <= z.max[1] && c[2] >= z.min[2] && c[2] <= z.max[2];

/** Overlapping zones resolve in favour of protection. Unzoned in-bounds cells are wilderness. */
export function zoneAt(r: Region, c: Vec3i): { permission: Permission; zone?: Zone } {
  if (!inBoundsXZ(r, c[0], c[2]) || c[1] < 0 || c[1] >= r.size[1]) return { permission: 'out_of_bounds' };
  let best: Zone | undefined;
  for (const z of r.zones) {
    if (inZone(z, c) && (!best || PRIORITY[z.kind] > PRIORITY[best.kind])) best = z;
  }
  return best ? { permission: best.kind, zone: best } : { permission: 'wilderness' };
}

export const zoneById = (r: Region, id: string): Zone | undefined => r.zones.find((z) => z.id === id);
