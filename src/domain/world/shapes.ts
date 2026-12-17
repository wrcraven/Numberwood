/**
 * Building pieces: every shape a player block can take, and how each one
 * behaves when the explorer walks into it. Pure rules; how a piece looks is
 * the renderer's business (src/render/pieces.ts), what it is called is
 * content (src/content/catalog.ts).
 *
 * Collision stays simple and predictable for children:
 * - most pieces fill their whole cell (you can stand on them and step up);
 * - half slabs fill the bottom or top half, so slab floors and slab steps
 *   are walked on at their real height;
 * - small decorations (flowers, rugs, lanterns, open doors...) can be walked
 *   through, so they never trap anyone.
 */
import { KIT_SHAPES, KIT_SHAPE_IDS, isKitShape, type Collide, type KitShape } from './kitShapes.ts';

export const BLOCK_SHAPES = [
  'cube', 'slab', 'slab_top', 'stairs', 'stairs_top', 'slope', 'slope_top', 'corner', 'pyramid', 'dome', 'cone',
  'pillar', 'post', 'beam', 'wall', 'fence', 'window', 'arch', 'door', 'round',
] as const;

export const DECOR_SHAPES = [
  'flower', 'tulips', 'bush', 'sapling', 'potted_plant', 'mushroom', 'lantern', 'crate', 'barrel', 'bench',
  'table', 'chair', 'rug', 'banner', 'sign', 'bookshelf', 'birdhouse', 'bed', 'clock', 'pumpkin',
  // a companion's habitat (unlocked by the story, D62)
  'moss_nook',
] as const;

export type BlockShape = (typeof BLOCK_SHAPES)[number];
export type DecorShape = (typeof DECOR_SHAPES)[number];
/** every piece: the first kit's blocks and decorations, then the big kit (D64) */
export type ShapeId = BlockShape | DecorShape | KitShape;
export const SHAPE_IDS: readonly ShapeId[] = [...BLOCK_SHAPES, ...DECOR_SHAPES, ...KIT_SHAPE_IDS];

export const DEFAULT_SHAPE: ShapeId = 'cube';

/** vertical extent of a solid piece inside its cell (0 = cell bottom, 1 = cell top) */
export type Span = readonly [number, number];
const FULL: Span = [0, 1];

/** Pieces that can be walked through (null span). Everything else is solid. */
const WALK_THROUGH: ReadonlySet<ShapeId> = new Set<ShapeId>(['door', 'flower', 'tulips', 'rug', 'lantern', 'banner', 'mushroom', 'sapling']);
const SPANS: Partial<Record<ShapeId, Span>> = { slab: [0, 0.5], slab_top: [0.5, 1], moss_nook: [0, 0.5] };

const SHAPE_SET: ReadonlySet<string> = new Set(SHAPE_IDS);
const DECOR_SET: ReadonlySet<string> = new Set([...DECOR_SHAPES, ...KIT_SHAPE_IDS]);

export const isShape = (v: unknown): v is ShapeId => typeof v === 'string' && SHAPE_SET.has(v);
export const isDecor = (s: ShapeId): boolean => DECOR_SET.has(s);

/** The part of the cell that stops the explorer, or null when the piece can be walked through. */
const KIT_SPANS: Readonly<Record<Collide, Span | null>> = { solid: FULL, low: [0, 0.5], floor: [0, 0.125], walk: null };

export function walkSpan(shape: ShapeId): Span | null {
  if (isKitShape(shape)) return KIT_SPANS[KIT_SHAPES[shape]];
  if (WALK_THROUGH.has(shape)) return null;
  return SPANS[shape] ?? FULL;
}
