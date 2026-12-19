/**
 * The woodland region: one curated, deterministic world (nothing random at
 * run time; every "natural" variation comes from fixed cell noise).
 *
 * 356 × 328 columns: ten times the 112 × 104 valley of D41, which was ten
 * times the first prototype (36 × 32). The prototype survives unchanged as the
 * "core" at x 0..35, z 0..31, and the D41 valley keeps its ground, trees and
 * places, so every coordinate in older saves, story data and tests means the
 * same place (D65). (Only the D41 rim of cliffs is gone: it is rolling land now.)
 *
 * Everything outside the village and the rim is open land (D65): it can be
 * built on anywhere, and its wild trees, rocks and bushes can be taken away
 * with the Remove tool to make room (the save remembers what was cleared).
 *
 * Open-feeling but linear by design:
 * - a stream runs east–west across the whole region (z 13..18); the old
 *   crossing at x 17..18 is the only way over, so the north half opens only
 *   once the deck is built;
 * - a ring of stepped, forested cliffs (2-cell steps, too tall to climb or
 *   jump) closes the world at every edge, so it reads as a valley, not a wall;
 * - every story beat stays inside the compact core, a few steps apart, while
 *   the rest (the builder's meadow, hills, a pond, a lookout, deep woods) is
 *   there to see and roam without ever being on the way.
 */
import { cellNoise } from '../domain/math/rng.ts';
import { cellKey, type Rotation, type Vec3i } from '../domain/world/grid.ts';
import type { Surface } from '../domain/world/mesher.ts';
import { columnKey, type Blueprint, type BlueprintComponent, type Region, type Zone } from '../domain/world/region.ts';

export const ORIGIN_X = -160;
export const ORIGIN_Z = -150;
export const SIZE_X = 356;
export const SIZE_Z = 328;
/** cells y < SIZE_Y can hold blocks (tall builds) */
export const SIZE_Y = 24;
export const MAX_X = ORIGIN_X + SIZE_X - 1;
export const MAX_Z = ORIGIN_Z + SIZE_Z - 1;
export const BANK = 2;
export const STREAM_MIN_Z = 13;
export const STREAM_MAX_Z = 18;
/** standing at or beyond this line (on the ground) is standing on the far bank */
export const NORTH_BANK_Z = STREAM_MAX_Z + 1.5;

/** The first prototype map: kept exactly (heights, trees, story places). */
export const CORE = { min: [0, 0] as const, max: [35, 31] as const };
/** how many columns of stepped cliffs close the world at each edge */
export const RIM = 8;

/**
 * The builder's meadow: the explorer's own land, flat, open and free to build
 * on (26 × 25 = 650 columns, about ten times the old 8 × 8 plot, which sits
 * inside it so older builds stay where they were).
 */
export const PLOT: Zone = { id: 'plot_home', kind: 'personal_plot', min: [-15, BANK, -15], max: [10, SIZE_Y - 1, 9] };
export const BRIDGE_ZONE: Zone = { id: 'project_bridge_01', kind: 'community_project', min: [17, 0, 13], max: [18, 3, 18] };

export const WORKSHOP = { min: [20, 5] as const, max: [24, 9] as const, trunk: { x: 22, z: 7, radius: 1 } };
export const WHEEL = { x: 29, z: 18.5, y: 2.2, radius: 1.9 };
/** the mill hut the wheel's axle runs into (whole cells, so its walls are where the explorer bumps) */
export const MILL_HUT = { min: [28, 20] as const, max: [30, 22] as const, height: 2 };

/**
 * The waterworks beside the wheel (whole cells): the tank on the bank just
 * east of the wheel, so its overflow pours down a chute onto the wheel's
 * downstream side; a raised channel (flume) running east along the bank, with
 * one gate over each of three equal troughs; and a garden bed behind each
 * trough (carrots, cabbages, sunflowers).
 */
export const WATERWORKS = {
  tank: { min: [31, 19] as const, max: [32, 20] as const, height: 3 },
  flume: { x0: 33, x1: 40, z: 19, y: BANK + 1 },
  /** each trough: two cells long, on the row just north of the flume; its garden bed is the 2 × 2 cells behind it */
  troughs: [{ x: 33 }, { x: 36 }, { x: 39 }] as const,
  troughZ: 20,
  bedZ: [21, 22] as const,
  crops: ['carrots', 'cabbages', 'sunflowers'] as const,
  /** nothing wild grows here: keep the compound and the view of it clear */
  clear: { min: [26, 19] as const, max: [43, 26] as const },
} as const;

/**
 * The old regulator (D57): a mossy stone box standing in the stream's edge
 * past the troughs (one cell; its brass dial faces the bank, where the
 * explorer looks at it from).
 */
export const REGULATOR_SITE = { x: 42, z: 18, top: 3.1 } as const;

/**
 * The second listening post (chapter 2, quest 3): a staked plot on the open
 * land east of the old regulator, `length` blocks along x and `width` along z,
 * built `layers` blocks high by the explorer (3 × 2 × 2 = 12 blocks, one for
 * each bell). Flat ground (y = BANK), nothing wild grows on it.
 */
export const SECOND_POST = { x: 47, z: 21, length: 3, width: 2, layers: 2 } as const;

/**
 * The old orchard (chapter 3): four rows of three fruit trees running east
 * from an old stone sluice, on the flat open land east of the second post
 * (ground y 3). Rows 1 and 2 are the field mouse's apples, rows 3 and 4 the
 * inventor's pears. Nothing wild grows inside `clear`.
 */
export const ORCHARD = {
  sluice: { x: 50.5, z: 22.75 },
  rowsZ: [20.5, 22.0, 23.5, 25.0] as const,
  treesX: [53.5, 55.5, 57.5] as const,
  y: 3,
  clear: { min: [50, 20] as const, max: [58, 25] as const },
} as const;

/** The two raised beds for the saplings (chapter 3, quest 2): 4 blocks long, 1 wide, 1 high, on the terrace north of the orchard (ground y 4). */
export const ORCHARD_BEDS = [
  { x: 52, z: 26, length: 4, width: 1, layers: 1 },
  { x: 52, z: 28, length: 4, width: 1, layers: 1 },
] as const;
const BEDS_Y = 4;

/** Every cell of the two sapling beds, the first bed first (along x). */
export function orchardBedCells(): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const b of ORCHARD_BEDS)
    for (let y = 0; y < b.layers; y++)
      for (let dz = 0; dz < b.width; dz++)
        for (let dx = 0; dx < b.length; dx++) out.push([b.x + dx, BEDS_Y + y, b.z + dz]);
  return out;
}

/**
 * The edge of the wandering grasslands (chapter 4): a flat rise past the
 * orchard (ground y 4) where the field mouse's stone path runs 12 steps east
 * from an old stump to a patch of giant wildflowers. Roots move under it: a
 * root ridge crosses the path, 6 steps along now, 1 step further each
 * morning. Waymarkers (2 blocks high) stand every 4 steps beside the path
 * (z 21), the last one at the flower patch; the flag goes where the ridge
 * will surface next (step 7, at the ridge's north end, z 22). Nothing wild
 * grows inside `clear`.
 */
export const GRASS_EDGE = {
  stumpX: 62,
  pathZ: 20,
  y: 4,
  steps: 12,
  markerEvery: 4,
  markerZ: 21,
  markerHeight: 2,
  ridgeStep: 6,
  flagZ: 22,
  clear: { min: [59, 19] as const, max: [76, 23] as const },
} as const;

/** The waymarker at the flower patch, at the path's end (chapter 4, quest 1). */
export function endMarkerCells(): [number, number, number][] {
  const g = GRASS_EDGE;
  return Array.from({ length: g.markerHeight }, (_, y) => [g.stumpX + g.steps, g.y + y, g.markerZ] as [number, number, number]);
}

/** The other waymarkers, every 4 steps from the stump (steps 0, 4 and 8; chapter 4, quest 3), bottom block first. */
export function pathMarkerCells(): [number, number, number][] {
  const g = GRASS_EDGE;
  const out: [number, number, number][] = [];
  for (let step = 0; step < g.steps; step += g.markerEvery)
    for (let y = 0; y < g.markerHeight; y++) out.push([g.stumpX + step, g.y + y, g.markerZ]);
  return out;
}

/** The flag where the ridge will surface tomorrow (one step past today's, chapter 4, quest 4). */
export function ridgeFlagCells(): [number, number, number][] {
  const g = GRASS_EDGE;
  return [[g.stumpX + g.ridgeStep + 1, g.y, g.flagZ]];
}

/**
 * The old fields (chapter 5): low land past the grassland edge (ground y 3),
 * where the old turtle farmed long ago. An abandoned barn stands at the
 * stream's edge (x 78–85, z 19–21) with a cellar hatch in its floor at
 * (81, 20) under a sagging beam. Two props, 3 blocks high, go either side of
 * the hatch (x 80 and 82). Three old wooden flumes run south from the barn's
 * front into the fields, 2, 4 and 6 steps long (x 79, 81, 83). Once lifted
 * out of the cellar, the old counting stone stands on a plinth at the barn's
 * east end. Nothing wild grows inside `clear`.
 */
export const OLD_FIELDS = {
  y: 3,
  barn: { min: [78, 19] as const, max: [85, 21] as const },
  hatch: { x: 81, z: 20 },
  propXs: [80, 82] as const,
  propHeight: 3,
  flumes: [{ x: 79, length: 2 }, { x: 81, length: 4 }, { x: 83, length: 6 }] as const,
  flumeZ: 22,
  plinth: { x: 84, z: 20 },
  clear: { min: [76, 19] as const, max: [88, 28] as const },
} as const;

/** The two props under the barn's sagging beam (chapter 5, quest 1), each bottom block first. */
export function barnPropCells(): [number, number, number][] {
  const f = OLD_FIELDS;
  return f.propXs.flatMap((x) => Array.from({ length: f.propHeight }, (_, y) => [x, f.y + y, f.hatch.z] as [number, number, number]));
}

/** Every cell of the second post, bottom layer first (row by row along x). */
export function secondPostCells(): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let y = 0; y < SECOND_POST.layers; y++)
    for (let dz = 0; dz < SECOND_POST.width; dz++)
      for (let dx = 0; dx < SECOND_POST.length; dx++) out.push([SECOND_POST.x + dx, BANK + y, SECOND_POST.z + dz]);
  return out;
}

/**
 * The steady thump the field mouse calls the thrum: every few seconds the
 * regulator jolts, a ring spreads on the stream around it and the wheel
 * shudders. It keeps going after the wheel is fixed (it is not the wheel),
 * and stops once the regulator is calm (D57, replacing D54's proposed spot).
 */
export const PULSE = { x: REGULATOR_SITE.x + 0.5, z: REGULATOR_SITE.z + 0.4, period: 4.2 } as const;

/** Is this column one of the garden beds behind the troughs? */
export const isBedColumn = (x: number, z: number): boolean =>
  z >= WATERWORKS.bedZ[0] && z <= WATERWORKS.bedZ[1] && WATERWORKS.troughs.some((t) => x === t.x || x === t.x + 1);
/** the orchard, its sluice and the sapling terrace stay clear of wild things (one column of margin) */
const inOrchardClearing = (x: number, z: number): boolean =>
  x >= ORCHARD.clear.min[0] - 1 && x <= ORCHARD.clear.max[0] + 1 && z >= ORCHARD.clear.min[1] - 1 && z <= ORCHARD_BEDS[1].z + 1;
/** the old fields' barn, flumes and fields stay clear of wild things (one column of margin) */
const inOldFieldsClearing = (x: number, z: number): boolean =>
  x >= OLD_FIELDS.clear.min[0] - 1 && x <= OLD_FIELDS.clear.max[0] + 1 && z >= OLD_FIELDS.clear.min[1] - 1 && z <= OLD_FIELDS.clear.max[1] + 1;
/** the grassland edge's path, markers and ridge stay clear of wild things (one column of margin) */
const inGrassEdgeClearing = (x: number, z: number): boolean =>
  x >= GRASS_EDGE.clear.min[0] - 1 && x <= GRASS_EDGE.clear.max[0] + 1 && z >= GRASS_EDGE.clear.min[1] - 1 && z <= GRASS_EDGE.clear.max[1] + 1;
const inWaterworksClearing = (x: number, z: number): boolean =>
  x >= WATERWORKS.clear.min[0] && x <= WATERWORKS.clear.max[0] && z >= WATERWORKS.clear.min[1] && z <= WATERWORKS.clear.max[1];
/** where the inventor stacks the 12 deck planks once the plan is done (one column on the south bank, beside the crossing) */
export const PLANK_STACK = { x: 20, z: 11 } as const;
/** the plot sign beside the meadow (the "Read the plot sign" spot is near it) */
export const PLOT_SIGN = { x: 11.6, z: 5.5 } as const;
/** still ponds (too deep to wade, like the stream); the first is the east meadow's, from D41 */
export const PONDS: readonly { readonly x: number; readonly z: number; readonly radius: number }[] = [
  { x: 52, z: -6, radius: 4.6 },
  { x: -70, z: -40, radius: 7.5 },
  { x: 110, z: -70, radius: 6.2 },
  { x: -40, z: -110, radius: 5.4 },
  { x: 60, z: 95, radius: 8.5 },
  { x: -95, z: 70, radius: 6.8 },
  { x: 150, z: 40, radius: 5.6 },
];
export const POND = PONDS[0]!;
/** stepped hills (every step one cell, so they can be climbed for the view); the first is D41's, in the south-east */
export const LOOKOUTS: readonly { readonly x: number; readonly z: number; readonly top: number }[] = [
  { x: 46, z: -22, top: 8 },
  { x: -110, z: -95, top: 11 },
  { x: 140, z: -120, top: 10 },
  { x: -120, z: 130, top: 14 },
  { x: 120, z: 120, top: 13 },
];
export const LOOKOUT = LOOKOUTS[0]!;
/**
 * The village and its close surroundings (the first prototype, the waterworks
 * and the regulator, with a margin): only the meadow and the crossing are
 * built on here. Everything else inside the rim is open land.
 */
export const VILLAGE = { min: [-2, -3] as const, max: [46, 34] as const };

/** tree trunk columns in the core (one solid cell, three high), as first authored */
const CORE_TREES: readonly (readonly [number, number])[] = [
  [16, 1], [19, 1], [25, 11], [33, 9], [32, 1], [1, 6], [1, 11], [26, 1], [34, 4], [6, 11],
  [4, 22], [9, 25], [13, 21], [22, 23], [27, 21], [31, 25], [3, 28], [18, 28], [25, 29], [11, 29], [7, 20],
  // stood where the first garden bed is now: moved a little way north-east, behind the gardens
  [38, 25],
];

export const BRIDGE_POSTS: readonly Vec3i[] = [
  [16, BANK, 12], [19, BANK, 12], [16, BANK, 19], [19, BANK, 19],
];

export const inCore = (x: number, z: number): boolean => x >= CORE.min[0] && x <= CORE.max[0] && z >= CORE.min[1] && z <= CORE.max[1];
export const isMeadowColumn = (x: number, z: number): boolean => x >= PLOT.min[0] && x <= PLOT.max[0] && z >= PLOT.min[2] && z <= PLOT.max[2];
/** @deprecated the plot is now the whole builder's meadow */
export const isPlotColumn = isMeadowColumn;
const isStream = (z: number): boolean => z >= STREAM_MIN_Z && z <= STREAM_MAX_Z;
function pondDistance(x: number, z: number): number {
  let best = Infinity;
  for (const p of PONDS) {
    const dx = x + 0.5 - p.x, dz = z + 0.5 - p.z;
    const d = Math.sqrt(dx * dx + dz * dz) - p.radius;
    if (d < best) best = d;
  }
  return best;
}
const inPond = (x: number, z: number): boolean => pondDistance(x, z) <= 0;
function lookoutDistance(x: number, z: number): number {
  let best = Infinity;
  for (const l of LOOKOUTS) {
    const dx = x + 0.5 - l.x, dz = z + 0.5 - l.z;
    best = Math.min(best, Math.sqrt(dx * dx + dz * dz));
  }
  return best;
}
export const inVillage = (x: number, z: number): boolean => x >= VILLAGE.min[0] && x <= VILLAGE.max[0] && z >= VILLAGE.min[1] && z <= VILLAGE.max[1];
/** columns from the nearest edge of the region (0 at the edge) */
const edgeDistance = (x: number, z: number): number => Math.min(x - ORIGIN_X, MAX_X - x, z - ORIGIN_Z, MAX_Z - z);

/** smooth value noise in 0..1 over a lattice of `scale` columns */
function valueNoise(x: number, z: number, scale: number, salt: number): number {
  const gx = Math.floor(x / scale), gz = Math.floor(z / scale);
  const fx = x / scale - gx, fz = z / scale - gz;
  const s = (t: number) => t * t * (3 - 2 * t);
  const a = cellNoise(gx, 0, gz, salt), b = cellNoise(gx + 1, 0, gz, salt);
  const c = cellNoise(gx, 0, gz + 1, salt), d = cellNoise(gx + 1, 0, gz + 1, salt);
  const u = s(fx), v = s(fz);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** The first prototype's ground, unchanged. */
function coreHeight(x: number, z: number): number {
  if (isStream(z)) return 0;
  // south-east knoll with a gentle one-cell step all round
  if (x >= 27 && x <= 30 && z >= 3 && z <= 6) return x >= 28 && x <= 29 && z >= 4 && z <= 5 ? 4 : 3;
  // north meadow rises toward the deep woods
  if (z >= 29) return 4;
  if (z >= 26) return 3;
  return BANK;
}

/** How far (columns) a column is from the core or the meadow: new hills grow gently away from them. */
function distanceFromSettled(x: number, z: number): number {
  const dx = (a: number, lo: number, hi: number) => (a < lo ? lo - a : a > hi ? a - hi : 0);
  const core = Math.hypot(dx(x, CORE.min[0], CORE.max[0]), dx(z, CORE.min[1], CORE.max[1]));
  const meadow = Math.hypot(dx(x, PLOT.min[0], PLOT.max[0]), dx(z, PLOT.min[2], PLOT.max[2]));
  return Math.min(core, meadow);
}

/** Wanted ground for the new land (before smoothing): terraces north, rolling hills south, a pond and a lookout. */
function wildHeight(x: number, z: number): number {
  if (isStream(z) || inPond(x, z)) return 0;
  const far = distanceFromSettled(x, z);
  const ramp = Math.min(1, far / 10);
  // beyond the D41 valley the land rolls in longer, higher swells (still smoothed to one-cell steps below)
  const swell = Math.min(1, Math.max(0, (far - 40) / 40));
  const hills = Math.floor(valueNoise(x, z, 9, 31) * 3.2 * ramp + valueNoise(x, z, 34, 32) * 6 * swell);
  let lookout = 0;
  for (const l of LOOKOUTS) {
    const dx = x + 0.5 - l.x, dz = z + 0.5 - l.z;
    lookout = Math.max(lookout, l.top - Math.floor(Math.sqrt(dx * dx + dz * dz) / 1.5));
  }
  let base = BANK;
  if (z > STREAM_MAX_Z) base = z >= 45 ? 6 : z >= 38 ? 5 : z >= 29 ? 4 : z >= 26 ? 3 : BANK;
  return Math.max(base + hills, lookout);
}

/**
 * Heights for the whole region. The core and the meadow are fixed; new land is
 * smoothed so that walkable ground never steps more than one cell (always
 * climbable), then the rim of cliffs is raised in two-cell steps (never
 * climbable). The stream runs through the rim in a gorge.
 */
function buildHeights(): number[] {
  const idx = (x: number, z: number) => x - ORIGIN_X + (z - ORIGIN_Z) * SIZE_X;
  const h = new Array<number>(SIZE_X * SIZE_Z);
  const fixed = new Uint8Array(SIZE_X * SIZE_Z);
  const water = (x: number, z: number) => isStream(z) || inPond(x, z);
  for (let z = ORIGIN_Z; z <= MAX_Z; z++) {
    for (let x = ORIGIN_X; x <= MAX_X; x++) {
      const i = idx(x, z);
      if (inCore(x, z)) h[i] = coreHeight(x, z);
      else if (isMeadowColumn(x, z)) h[i] = BANK;
      else h[i] = wildHeight(x, z);
      if (inCore(x, z) || isMeadowColumn(x, z) || water(x, z)) fixed[i] = 1;
    }
  }
  // smooth: lower any new column more than one above a dry neighbour (repeat until settled)
  for (let changed = true; changed;) {
    changed = false;
    for (let z = ORIGIN_Z; z <= MAX_Z; z++) {
      for (let x = ORIGIN_X; x <= MAX_X; x++) {
        const i = idx(x, z);
        if (fixed[i]) continue;
        for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]] as const) {
          if (nx < ORIGIN_X || nx > MAX_X || nz < ORIGIN_Z || nz > MAX_Z || water(nx, nz)) continue;
          const limit = h[idx(nx, nz)]! + 1;
          if (h[i]! > limit) {
            h[i] = limit;
            changed = true;
          }
        }
      }
    }
  }
  // the rim: stepped cliffs, two cells per step, rising toward the edge
  const inner = (v: number, lo: number, hi: number) => Math.min(hi - RIM, Math.max(lo + RIM, v));
  const smoothed = h.slice();
  for (let z = ORIGIN_Z; z <= MAX_Z; z++) {
    for (let x = ORIGIN_X; x <= MAX_X; x++) {
      const e = edgeDistance(x, z);
      // the stream runs through the rim in a gorge, then into the rock at the very edge (no window onto the void)
      if (e >= RIM || (isStream(z) && e >= 2)) continue;
      const base = smoothed[idx(inner(x, ORIGIN_X, MAX_X), inner(z, ORIGIN_Z, MAX_Z))]!;
      h[idx(x, z)] = base + 2 * (RIM / 2 - Math.floor(e / 2));
    }
  }
  return h;
}

const HEIGHTS = buildHeights();
const heightOf = (x: number, z: number): number => HEIGHTS[x - ORIGIN_X + (z - ORIGIN_Z) * SIZE_X]!;

/** Worn footpaths (surface tint only), as polylines rasterized two cells wide. */
const PATH_LINES: readonly (readonly (readonly [number, number])[])[] = [
  [[11, 5], [13, 7], [15, 9], [17, 11], [17, 12]],
  [[13, 7], [16, 7], [19, 7]],
  [[17, 19], [19, 21], [24, 21], [28, 21]],
  // out to the east meadow, the pond and the lookout (optional wandering)
  [[24, 7], [30, 8], [36, 6], [42, 2], [47, -2]],
  [[42, 2], [44, -8], [45, -15], [46, -19]],
  // into the deep woods north of the stream
  [[28, 21], [33, 27], [38, 33], [40, 40]],
  // the open land (D65): long trails out to the far ponds and hills, so there is always a way back
  [[-15, -2], [-35, -8], [-55, -25], [-66, -34]],
  [[-55, -25], [-80, -60], [-100, -85], [-108, -92]],
  [[-5, -15], [-8, -45], [-25, -80], [-38, -104]],
  [[47, -2], [70, -15], [95, -45], [106, -64]],
  [[95, -45], [120, -85], [136, -114]],
  [[40, 40], [50, 62], [58, 86]],
  [[50, 62], [20, 90], [-30, 100], [-70, 90], [-90, 76]],
  [[58, 86], [90, 105], [116, 116]],
  [[-90, 76], [-110, 105], [-118, 124]],
  [[46, 30], [90, 35], [144, 40]],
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

/** How thick the woods are at a column (0 = open, 1 = as dense as trees grow). */
function forestDensity(x: number, z: number): number {
  const e = edgeDistance(x, z);
  if (e < RIM) return 0.9; // the rim is forest all round
  if (lookoutDistance(x, z) < 7) return 0.08; // keep the view clear
  if (pondDistance(x, z) < 4) return 0.1;
  let d: number;
  if (z > STREAM_MAX_Z) d = z >= 40 ? 0.75 : z >= 30 ? 0.45 : 0.18; // deep woods to the north
  else if (x < PLOT.min[0]) d = 0.6; // west woods
  else if (z < PLOT.min[2]) d = 0.55; // south woods
  else d = 0.2; // the east meadow: scattered trees
  // out in the open land, groves and glades take turns, so there are clearings to build in and woods to wander
  const out = Math.min(1, Math.max(0, (distanceFromSettled(x, z) - 40) / 30));
  if (out === 0) return d;
  const grove = valueNoise(x, z, 22, 45);
  const wild = grove < 0.35 ? 0.06 : grove < 0.55 ? 0.3 : 0.7;
  return d + (wild - d) * out;
}

/**
 * Trees outside the core: at most one per 3 × 3 block, at a noise-chosen spot,
 * so they never crowd into a wall and there is always a way between them.
 */
function wildTrees(): [number, number][] {
  const out: [number, number][] = [];
  const B = 3;
  for (let bz = Math.floor(ORIGIN_Z / B); bz * B <= MAX_Z; bz++) {
    for (let bx = Math.floor(ORIGIN_X / B); bx * B <= MAX_X; bx++) {
      const x = bx * B + Math.floor(cellNoise(bx, 1, bz, 41) * B);
      const z = bz * B + Math.floor(cellNoise(bx, 2, bz, 42) * B);
      if (x < ORIGIN_X || x > MAX_X || z < ORIGIN_Z || z > MAX_Z) continue;
      if (inCore(x, z) || isStream(z) || inPond(x, z) || PATH_COLUMNS.has(columnKey(x, z)) || inWaterworksClearing(x, z) || inOrchardClearing(x, z) || inGrassEdgeClearing(x, z) || inOldFieldsClearing(x, z)) continue;
      // the meadow stays open, with a little margin so nothing hangs over it
      if (x >= PLOT.min[0] - 1 && x <= PLOT.max[0] + 1 && z >= PLOT.min[2] - 1 && z <= PLOT.max[2] + 1) continue;
      // keep the near banks of the stream clear, so the view across stays open
      if (z >= STREAM_MIN_Z - 2 && z <= STREAM_MAX_Z + 2 && edgeDistance(x, z) >= RIM) continue;
      if (cellNoise(bx, 3, bz, 43) < forestDensity(x, z)) out.push([x, z]);
    }
  }
  return out;
}

/** What the top of a land column looks like (a tint only; it never changes what is solid). */
export function surfaceAt(x: number, z: number): Surface {
  if (isMeadowColumn(x, z)) return 'meadow';
  if (isBedColumn(x, z)) return 'soil';
  if (PATH_COLUMNS.has(columnKey(x, z))) return 'path';
  if (pondDistance(x, z) <= 1.6) return 'sand';
  if (forestDensity(x, z) >= 0.55) return 'forest';
  return 'grass';
}

/** Tree size: the old core trees as before, the deep woods and the rim taller. */
export function treeScale(x: number, z: number): number {
  const n = cellNoise(x, 5, z, 44);
  if (inCore(x, z)) return z > 20 ? 1.15 : 1;
  if (edgeDistance(x, z) < RIM) return 1.25 + n * 0.45;
  if (z >= 40) return 1.15 + n * 0.35;
  return 0.9 + n * 0.4;
}

/** Every tree in the region: the core's, as authored (none on the meadow), then the wild ones. */
export const TREES: readonly (readonly [number, number])[] = [
  ...CORE_TREES.filter(([x, z]) => !isMeadowColumn(x, z)),
  ...wildTrees(),
];

/** Can this column hold wild things that the explorer may clear away (open land, dry, off the paths)? */
/** open land stops this far short of the rim, so nothing built or cleared there can lead up the cliffs */
export const OPEN_LAND_MARGIN = 3;
export const isOpenLandColumn = (x: number, z: number): boolean =>
  edgeDistance(x, z) >= RIM + OPEN_LAND_MARGIN && !inVillage(x, z) && !isMeadowColumn(x, z) && !isStream(z) && z !== STREAM_MIN_Z - 1 && z !== STREAM_MAX_Z + 1;

const TREE_COLUMNS: ReadonlySet<string> = new Set(TREES.map(([x, z]) => columnKey(x, z)));

/**
 * Wild rocks and bushes out in the open land (D65): one cell each, solid (a
 * child can climb onto a rock), at most one per 4 × 4 block, never on a path,
 * by water or on a tree. They blend the open land into the woods around it
 * and can be cleared with the Remove tool, like the wild trees.
 */
function wildThings(): { rocks: [number, number][]; bushes: [number, number][] } {
  const rocks: [number, number][] = [];
  const bushes: [number, number][] = [];
  const B = 4;
  for (let bz = Math.floor(ORIGIN_Z / B); bz * B <= MAX_Z; bz++) {
    for (let bx = Math.floor(ORIGIN_X / B); bx * B <= MAX_X; bx++) {
      const x = bx * B + Math.floor(cellNoise(bx, 4, bz, 51) * B);
      const z = bz * B + Math.floor(cellNoise(bx, 5, bz, 52) * B);
      if (!isOpenLandColumn(x, z) || inOrchardClearing(x, z) || inGrassEdgeClearing(x, z) || inOldFieldsClearing(x, z) || inPond(x, z) || pondDistance(x, z) < 1.5 || PATH_COLUMNS.has(columnKey(x, z)) || TREE_COLUMNS.has(columnKey(x, z))) continue;
      if (x >= PLOT.min[0] - 1 && x <= PLOT.max[0] + 1 && z >= PLOT.min[2] - 1 && z <= PLOT.max[2] + 1) continue;
      const n = cellNoise(bx, 6, bz, 53);
      const woods = forestDensity(x, z);
      if (n < 0.1 + woods * 0.15) rocks.push([x, z]);
      else if (n < 0.22 + woods * 0.35) bushes.push([x, z]);
    }
  }
  return { rocks, bushes };
}

const WILD = wildThings();
export const WILD_ROCKS: readonly (readonly [number, number])[] = WILD.rocks;
export const WILD_BUSHES: readonly (readonly [number, number])[] = WILD.bushes;
/** how tall a tree's solid trunk is, in cells */
export const TREE_CELLS = 3;
/** The id the save uses for a piece of wild scenery (D65). */
export const sceneryId = (kind: 'tree' | 'rock' | 'bush', x: number, z: number): string => `${kind}:${x},${z}`;
/** Can the explorer clear this tree (it stands in the open land)? */
export const isRemovableTree = (x: number, z: number): boolean => isOpenLandColumn(x, z);

function buildRegion(): Region {
  const water = new Set<string>();
  for (let z = ORIGIN_Z; z <= MAX_Z; z++) {
    for (let x = ORIGIN_X; x <= MAX_X; x++) if ((isStream(z) && edgeDistance(x, z) >= 2) || inPond(x, z)) water.add(columnKey(x, z));
  }
  const solids = new Set<string>();
  const removable = new Map<string, string>();
  for (const [x, z] of TREES) {
    const h = heightOf(x, z);
    for (let y = h; y < h + TREE_CELLS; y++) {
      solids.add(cellKey([x, y, z]));
      if (isRemovableTree(x, z)) removable.set(cellKey([x, y, z]), sceneryId('tree', x, z));
    }
  }
  for (const [kind, list] of [['rock', WILD_ROCKS], ['bush', WILD_BUSHES]] as const) {
    for (const [x, z] of list) {
      const key = cellKey([x, heightOf(x, z), z]);
      solids.add(key);
      removable.set(key, sceneryId(kind, x, z));
    }
  }
  for (const p of BRIDGE_POSTS) solids.add(cellKey(p));
  // the mill hut, the wheel's axle (too low to step over), the tank, the raised channel and the troughs
  const box = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) solids.add(cellKey([x, y, z]));
  };
  box(MILL_HUT.min[0], MILL_HUT.max[0], MILL_HUT.min[1], MILL_HUT.max[1], BANK, BANK + MILL_HUT.height - 1);
  box(WHEEL.x, WHEEL.x, STREAM_MAX_Z + 1, STREAM_MAX_Z + 1, BANK, BANK + 1);
  const w = WATERWORKS;
  box(w.tank.min[0], w.tank.max[0], w.tank.min[1], w.tank.max[1], BANK, BANK + w.tank.height - 1);
  box(w.flume.x0, w.flume.x1, w.flume.z, w.flume.z, w.flume.y, w.flume.y);
  for (const t of w.troughs) box(t.x, t.x + 1, w.troughZ, w.troughZ, BANK, BANK + 1);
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
    // D65: everything inside the rim is open land, except the village (wilderness wins over open land; the meadow over both)
    { id: 'open_land', kind: 'open_land', min: [ORIGIN_X + RIM + OPEN_LAND_MARGIN, 0, ORIGIN_Z + RIM + OPEN_LAND_MARGIN], max: [MAX_X - RIM - OPEN_LAND_MARGIN, SIZE_Y - 1, MAX_Z - RIM - OPEN_LAND_MARGIN] },
    { id: 'village', kind: 'wilderness', min: [VILLAGE.min[0], 0, VILLAGE.min[1]], max: [VILLAGE.max[0], SIZE_Y - 1, VILLAGE.max[1]] },
    { id: 'stream_west', kind: 'protected', min: [ORIGIN_X, 0, 12], max: [16, SIZE_Y - 1, 19] },
    { id: 'stream_east', kind: 'protected', min: [19, 0, 12], max: [MAX_X, SIZE_Y - 1, 19] },
    { id: 'workshop', kind: 'protected', min: [WORKSHOP.min[0], 0, WORKSHOP.min[1]], max: [WORKSHOP.max[0], SIZE_Y - 1, WORKSHOP.max[1]] },
  ];

  return {
    id: 'woodland_hub',
    // m2-1: the mill hut, the waterworks and the gardens are solid (saves from before load unchanged: nothing buildable moved)
    // m3-1 (D65): ten times the land, open land around the village (the meadow and every place stay where they were)
    contentVersion: 'woodland-m3-1',
    olderContent: ['woodland-m0-1', 'woodland-m1-2', 'woodland-m2-1'],
    size: [SIZE_X, SIZE_Y, SIZE_Z],
    origin: [ORIGIN_X, ORIGIN_Z],
    heights: HEIGHTS,
    waterColumns: water,
    waterSurfaceY: 1.35,
    scenerySolids: solids,
    removableScenery: removable,
    zones,
    spawn: [13.5, BANK, 7.5],
    spawnHeading: 0.6,
    bridge,
  };
}

export const WOODLAND: Region = buildRegion();
