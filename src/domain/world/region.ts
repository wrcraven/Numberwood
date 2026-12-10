/**
 * Authored region model: a curated heightfield, authored solid scenery cells,
 * permission zones, water columns and one guided-project blueprint. Player
 * edits are layered on top as a sparse map; nothing here is random.
 */
import { cellKey, type Rotation, type Vec3i } from './grid.ts';

export type ZoneKind = 'protected' | 'community_project' | 'personal_plot' | 'wilderness';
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
  /** cells in x and z; y limit for edits */
  readonly size: readonly [number, number, number];
  /** ground height per column, index x + z*sizeX; cells y < h are solid terrain */
  readonly heights: readonly number[];
  readonly waterColumns: ReadonlySet<string>;
  readonly waterSurfaceY: number;
  /** authored solid scenery cells (tree trunks, workshop walls) keyed by cellKey */
  readonly scenerySolids: ReadonlySet<string>;
  readonly zones: readonly Zone[];
  readonly spawn: readonly [number, number, number];
  /** radians, 0 = facing +z (north) */
  readonly spawnHeading: number;
  readonly bridge: Blueprint;
}

export const columnKey = (x: number, z: number): string => `${x},${z}`;

export function inBoundsXZ(r: Region, x: number, z: number): boolean {
  return x >= 0 && z >= 0 && x < r.size[0] && z < r.size[2];
}

export function groundHeight(r: Region, x: number, z: number): number {
  if (!inBoundsXZ(r, x, z)) return Number.POSITIVE_INFINITY;
  return r.heights[x + z * r.size[0]]!;
}

/** Terrain + authored scenery only (no player edits). */
export function isAuthoredSolid(r: Region, c: Vec3i): boolean {
  const [x, y, z] = c;
  if (y < 0) return true; // bedrock
  if (!inBoundsXZ(r, x, z)) return true; // invisible region boundary
  if (y < groundHeight(r, x, z)) return true;
  return r.scenerySolids.has(cellKey(c));
}

const PRIORITY: Readonly<Record<ZoneKind, number>> = { protected: 3, community_project: 2, personal_plot: 1, wilderness: 0 };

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
