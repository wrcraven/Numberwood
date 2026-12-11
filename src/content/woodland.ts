/**
 * The woodland region: one curated, deterministic world (nothing random at
 * run time; every "natural" variation comes from fixed cell noise).
 *
 * 112 × 104 columns, about ten times the first prototype (36 × 32), which
 * survives unchanged as the "core" at x 0..35, z 0..31, so every coordinate
 * in older saves, story data and tests means the same place.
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

export const ORIGIN_X = -40;
export const ORIGIN_Z = -40;
export const SIZE_X = 112;
export const SIZE_Z = 104;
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
 * The steady thump the field mouse calls the thrum: every few seconds the
 * regulator jolts, a ring spreads on the stream around it and the wheel
 * shudders. It keeps going after the wheel is fixed (it is not the wheel),
 * and stops once the regulator is calm (D57, replacing D54's proposed spot).
 */
export const PULSE = { x: REGULATOR_SITE.x + 0.5, z: REGULATOR_SITE.z + 0.4, period: 4.2 } as const;

/** Is this column one of the garden beds behind the troughs? */
export const isBedColumn = (x: number, z: number): boolean =>
  z >= WATERWORKS.bedZ[0] && z <= WATERWORKS.bedZ[1] && WATERWORKS.troughs.some((t) => x === t.x || x === t.x + 1);
const inWaterworksClearing = (x: number, z: number): boolean =>
  x >= WATERWORKS.clear.min[0] && x <= WATERWORKS.clear.max[0] && z >= WATERWORKS.clear.min[1] && z <= WATERWORKS.clear.max[1];
/** where the inventor stacks the 12 deck planks once the plan is done (one column on the south bank, beside the crossing) */
export const PLANK_STACK = { x: 20, z: 11 } as const;
/** the plot sign beside the meadow (the "Read the plot sign" spot is near it) */
export const PLOT_SIGN = { x: 11.6, z: 5.5 } as const;
/** a still pond in the east meadow (too deep to wade, like the stream) */
export const POND = { x: 52, z: -6, radius: 4.6 } as const;
/** a stepped hill in the south-east: every step one cell, so it can be climbed for the view */
export const LOOKOUT = { x: 46, z: -22, top: 8 } as const;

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
const inPond = (x: number, z: number): boolean => Math.hypot(x + 0.5 - POND.x, z + 0.5 - POND.z) <= POND.radius;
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
  const ramp = Math.min(1, distanceFromSettled(x, z) / 10);
  const hills = Math.floor(valueNoise(x, z, 9, 31) * 3.2 * ramp);
  const lookout = Math.max(0, LOOKOUT.top - Math.floor(Math.hypot(x + 0.5 - LOOKOUT.x, z + 0.5 - LOOKOUT.z) / 1.5));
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
  if (z > STREAM_MAX_Z) return z >= 40 ? 0.75 : z >= 30 ? 0.45 : 0.18; // deep woods to the north
  if (Math.hypot(x + 0.5 - LOOKOUT.x, z + 0.5 - LOOKOUT.z) < 7) return 0.08; // keep the view clear
  if (Math.hypot(x + 0.5 - POND.x, z + 0.5 - POND.z) < POND.radius + 4) return 0.1;
  if (x < PLOT.min[0]) return 0.6; // west woods
  if (z < PLOT.min[2]) return 0.55; // south woods
  return 0.2; // the east meadow: scattered trees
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
      if (inCore(x, z) || isStream(z) || inPond(x, z) || PATH_COLUMNS.has(columnKey(x, z)) || inWaterworksClearing(x, z)) continue;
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
  const pond = Math.hypot(x + 0.5 - POND.x, z + 0.5 - POND.z);
  if (pond <= POND.radius + 1.6) return 'sand';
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

function buildRegion(): Region {
  const water = new Set<string>();
  for (let z = ORIGIN_Z; z <= MAX_Z; z++) {
    for (let x = ORIGIN_X; x <= MAX_X; x++) if ((isStream(z) && edgeDistance(x, z) >= 2) || inPond(x, z)) water.add(columnKey(x, z));
  }
  const solids = new Set<string>();
  for (const [x, z] of TREES) {
    const h = heightOf(x, z);
    for (let y = h; y < h + 3; y++) solids.add(cellKey([x, y, z]));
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
    { id: 'stream_west', kind: 'protected', min: [ORIGIN_X, 0, 12], max: [16, SIZE_Y - 1, 19] },
    { id: 'stream_east', kind: 'protected', min: [19, 0, 12], max: [MAX_X, SIZE_Y - 1, 19] },
    { id: 'workshop', kind: 'protected', min: [WORKSHOP.min[0], 0, WORKSHOP.min[1]], max: [WORKSHOP.max[0], SIZE_Y - 1, WORKSHOP.max[1]] },
  ];

  return {
    id: 'woodland_hub',
    // m2-1: the mill hut, the waterworks and the gardens are solid (saves from before load unchanged: nothing buildable moved)
    contentVersion: 'woodland-m2-1',
    olderContent: ['woodland-m0-1', 'woodland-m1-2'],
    size: [SIZE_X, SIZE_Y, SIZE_Z],
    origin: [ORIGIN_X, ORIGIN_Z],
    heights: HEIGHTS,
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
