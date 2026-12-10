/**
 * Integer grid conventions: x east, y up, z north; one world unit per cell.
 * Cell (x,y,z) occupies [x,x+1) × [y,y+1) × [z,z+1).
 */
export type Vec3i = readonly [number, number, number];
export type Rotation = 0 | 90 | 180 | 270;
export const ROTATIONS: readonly Rotation[] = [0, 90, 180, 270];
export const CHUNK_SIZE = 16;

export const isCell = (v: unknown): v is Vec3i =>
  Array.isArray(v) && v.length === 3 && v.every((n) => Number.isSafeInteger(n));

export const cellKey = (c: Vec3i): string => `${c[0]},${c[1]},${c[2]}`;

export function parseCellKey(key: string): Vec3i {
  const parts = key.split(',').map(Number);
  if (parts.length !== 3 || !parts.every(Number.isSafeInteger)) throw new Error(`bad cell key ${key}`);
  return [parts[0]!, parts[1]!, parts[2]!];
}

/** Floor division so negative coordinates map to the correct chunk. */
export const floorDiv = (a: number, b: number): number => Math.floor(a / b);
export const mod = (a: number, b: number): number => ((a % b) + b) % b;

export function chunkOf(c: Vec3i): { chunk: Vec3i; local: Vec3i } {
  return {
    chunk: [floorDiv(c[0], CHUNK_SIZE), floorDiv(c[1], CHUNK_SIZE), floorDiv(c[2], CHUNK_SIZE)],
    local: [mod(c[0], CHUNK_SIZE), mod(c[1], CHUNK_SIZE), mod(c[2], CHUNK_SIZE)],
  };
}

/** Rotate an anchor-relative offset about +y (counter-clockwise seen from above). */
export function rotateOffset(o: Vec3i, r: Rotation): Vec3i {
  const [x, y, z] = o;
  switch (r) {
    case 0:
      return [x, y, z];
    case 90:
      return [-z, y, x];
    case 180:
      return [-x, y, -z];
    case 270:
      return [z, y, -x];
  }
}

export const addCells = (a: Vec3i, b: Vec3i): Vec3i => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Map a continuous world point to the cell containing it. */
export const cellAt = (x: number, y: number, z: number): Vec3i => [Math.floor(x), Math.floor(y), Math.floor(z)];

export interface Box {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
}

export const boxOverlapsCell = (b: Box, c: Vec3i, eps = 1e-6): boolean =>
  b.min[0] < c[0] + 1 - eps && b.max[0] > c[0] + eps &&
  b.min[1] < c[1] + 1 - eps && b.max[1] > c[1] + eps &&
  b.min[2] < c[2] + 1 - eps && b.max[2] > c[2] + eps;
