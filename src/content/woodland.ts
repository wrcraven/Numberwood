/**
 * The first curated woodland region (prototype geometry, M0).
 * 36 × 32 columns. A stream runs east–west across z 13..18 and cuts the
 * village (south) off from the water wheel meadow (north). The old crossing
 * at x 17..18 is missing its 2 × 6 deck. The personal plot sits south-west.
 */
import { cellKey, type Rotation, type Vec3i } from '../domain/world/grid.ts';
import { columnKey, type Blueprint, type BlueprintComponent, type Region, type Zone } from '../domain/world/region.ts';

export const SIZE_X = 36;
export const SIZE_Z = 32;
export const SIZE_Y = 16;
export const BANK = 2;
export const STREAM_MIN_Z = 13;
export const STREAM_MAX_Z = 18;

export const PLOT: Zone = { id: 'plot_home', kind: 'personal_plot', min: [3, 2, 2], max: [10, 9, 9] };
export const BRIDGE_ZONE: Zone = { id: 'project_bridge_01', kind: 'community_project', min: [17, 0, 13], max: [18, 3, 18] };

export const WORKSHOP = { min: [20, 5] as const, max: [24, 9] as const, trunk: { x: 22, z: 7, radius: 1 } };
export const WHEEL = { x: 29, z: 18.5, y: 2.2, radius: 1.9 };

/** tree trunk columns (one solid cell, three high) */
export const TREES: readonly (readonly [number, number])[] = [
  [16, 1], [19, 1], [25, 11], [33, 9], [32, 1], [1, 6], [1, 11], [26, 1], [34, 4], [6, 11],
  [4, 22], [9, 25], [13, 21], [22, 23], [27, 21], [31, 25], [3, 28], [18, 28], [25, 29], [34, 22], [11, 29], [7, 20],
];

export const BRIDGE_POSTS: readonly Vec3i[] = [
  [16, BANK, 12], [19, BANK, 12], [16, BANK, 19], [19, BANK, 19],
];

function heightAt(x: number, z: number): number {
  if (z >= STREAM_MIN_Z && z <= STREAM_MAX_Z) return 0;
  // south-east knoll with a gentle one-cell step all round
  if (x >= 27 && x <= 30 && z >= 3 && z <= 6) return x >= 28 && x <= 29 && z >= 4 && z <= 5 ? 4 : 3;
  // north meadow rises toward the deep woods
  if (z >= 29) return 4;
  if (z >= 26) return 3;
  return BANK;
}

function buildRegion(): Region {
  const heights: number[] = [];
  const water = new Set<string>();
  for (let z = 0; z < SIZE_Z; z++) {
    for (let x = 0; x < SIZE_X; x++) {
      heights.push(heightAt(x, z));
      if (z >= STREAM_MIN_Z && z <= STREAM_MAX_Z) water.add(columnKey(x, z));
    }
  }
  const solids = new Set<string>();
  for (const [x, z] of TREES) {
    const h = heightAt(x, z);
    for (let y = h; y < h + 3; y++) solids.add(cellKey([x, y, z]));
  }
  for (const p of BRIDGE_POSTS) solids.add(cellKey(p));
  const t = WORKSHOP.trunk;
  for (let x = t.x - t.radius; x <= t.x + t.radius; x++) {
    for (let z = t.z - t.radius; z <= t.z + t.radius; z++) {
      for (let y = BANK; y < BANK + 5; y++) solids.add(cellKey([x, y, z]));
    }
  }

  const components: BlueprintComponent[] = [];
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 2; col++) {
      components.push({ id: `deck_${col}_${row}`, offset: [col, 0, row], materialId: 'timber_deck', rotation: 0 as Rotation });
    }
  }
  const bridge: Blueprint = {
    id: 'bridge_01',
    version: 1,
    origin: [17, BANK - 1, STREAM_MIN_Z],
    rotation: 0,
    dimensions: [2, 1, 6],
    components,
    zoneId: BRIDGE_ZONE.id,
  };

  const zones: Zone[] = [
    PLOT,
    BRIDGE_ZONE,
    { id: 'stream_west', kind: 'protected', min: [0, 0, 12], max: [16, SIZE_Y - 1, 19] },
    { id: 'stream_east', kind: 'protected', min: [19, 0, 12], max: [SIZE_X - 1, SIZE_Y - 1, 19] },
    { id: 'workshop', kind: 'protected', min: [WORKSHOP.min[0], 0, WORKSHOP.min[1]], max: [WORKSHOP.max[0], SIZE_Y - 1, WORKSHOP.max[1]] },
  ];

  return {
    id: 'woodland_hub',
    contentVersion: 'woodland-m0-1',
    size: [SIZE_X, SIZE_Y, SIZE_Z],
    heights,
    waterColumns: water,
    waterSurfaceY: 1.35,
    scenerySolids: solids,
    zones,
    spawn: [13.5, BANK, 7.5],
    spawnHeading: 0.6,
    bridge,
  };
}

export const WOODLAND: Region = buildRegion();

/** Points of interest the player can inspect in M0. */
export const POINTS_OF_INTEREST = [
  {
    id: 'poi_crossing',
    at: [17.9, BANK, 11.5] as const,
    radius: 3,
    actionLabel: 'Look at the crossing',
    text: 'The old crossing is broken. Two rows of six deck planks are missing, and the water is too deep to wade.',
  },
  {
    id: 'poi_plot',
    at: [6.9, BANK, 5.9] as const,
    radius: 4.5,
    actionLabel: 'Read the plot sign',
    text: 'This patch of land is yours. Open Build to place and remove blocks here. Basic materials never run out.',
  },
  {
    id: 'poi_workshop',
    at: [19.6, BANK, 7.5] as const,
    radius: 2.5,
    actionLabel: 'Knock on the door',
    text: 'Nobody answers. Somewhere inside, something goes clunk, then whirr, then clunk again.',
  },
] as const;

/** Worn footpaths (surface tint only), as polylines rasterized two cells wide. */
const PATH_LINES: readonly (readonly (readonly [number, number])[])[] = [
  [[11, 5], [13, 7], [15, 9], [17, 11], [17, 12]],
  [[13, 7], [16, 7], [19, 7]],
  [[17, 19], [19, 21], [24, 21], [28, 21]],
];

function rasterizePaths(): ReadonlySet<string> {
  const cells = new Set<string>();
  for (const line of PATH_LINES) {
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, az] = line[i]!;
      const [bx, bz] = line[i + 1]!;
      const steps = Math.max(Math.abs(bx - ax), Math.abs(bz - az)) * 2;
      for (let s = 0; s <= steps; s++) {
        const x = Math.round(ax + ((bx - ax) * s) / steps);
        const z = Math.round(az + ((bz - az) * s) / steps);
        for (const [dx, dz] of [[0, 0], [1, 0], [0, 1]] as const) cells.add(columnKey(x + dx, z + dz));
      }
    }
  }
  return cells;
}

export const PATH_COLUMNS = rasterizePaths();
export const isPlotColumn = (x: number, z: number): boolean => x >= PLOT.min[0] && x <= PLOT.max[0] && z >= PLOT.min[2] && z <= PLOT.max[2];
