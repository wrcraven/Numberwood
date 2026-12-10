/**
 * Visible-face extraction for the authored terrain heightfield. Pure, so
 * face counts are unit-tested; the renderer turns faces into geometry.
 * The region is drawn as a diorama: a bedrock layer at y = -1 and open sides.
 */
import { inBoundsXZ, groundHeight, type Region } from './region.ts';
import type { Vec3i } from './grid.ts';

export type FaceDir = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz';
export type Surface = 'grass' | 'plot' | 'soil' | 'stone' | 'streambed' | 'path';

export interface Face {
  readonly cell: Vec3i;
  readonly dir: FaceDir;
  readonly surface: Surface;
}

export const DIRS: Readonly<Record<FaceDir, Vec3i>> = {
  px: [1, 0, 0], nx: [-1, 0, 0], py: [0, 1, 0], ny: [0, -1, 0], pz: [0, 0, 1], nz: [0, 0, -1],
};

export const BEDROCK_Y = -1;

/** Terrain-only solidity used for meshing; outside the region is open air. */
function terrainSolid(r: Region, x: number, y: number, z: number): boolean {
  if (!inBoundsXZ(r, x, z)) return false;
  if (y < BEDROCK_Y) return true; // never draw underside
  return y < Math.max(groundHeight(r, x, z), 0);
}

export interface SurfaceRules {
  isPlot(x: number, z: number): boolean;
  isPath(x: number, z: number): boolean;
}

export function terrainFaces(r: Region, rules: SurfaceRules): Face[] {
  const faces: Face[] = [];
  for (let z = 0; z < r.size[2]; z++) {
    for (let x = 0; x < r.size[0]; x++) {
      const top = Math.max(groundHeight(r, x, z), 0);
      for (let y = BEDROCK_Y; y < top; y++) {
        for (const dir of Object.keys(DIRS) as FaceDir[]) {
          const d = DIRS[dir];
          if (terrainSolid(r, x + d[0], y + d[1], z + d[2])) continue;
          if (dir === 'ny') continue;
          let surface: Surface;
          if (dir === 'py') {
            if (y === BEDROCK_Y) surface = 'streambed';
            else if (rules.isPlot(x, z)) surface = 'plot';
            else if (rules.isPath(x, z)) surface = 'path';
            else surface = 'grass';
          } else {
            surface = y === BEDROCK_Y ? 'stone' : 'soil';
          }
          faces.push({ cell: [x, y, z], dir, surface });
        }
      }
    }
  }
  return faces;
}
