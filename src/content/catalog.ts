/**
 * The builder's kit as the player sees it: every piece with a name, the
 * shelf it sits on, and whether turning it makes a difference. Shapes and
 * their rules live in the domain (src/domain/world/shapes.ts); how they
 * look lives in the renderer. Locale-ready strings.
 */
import { SHAPE_IDS, type ShapeId } from '../domain/world/shapes.ts';
import { KIT_SHAPE_IDS } from '../domain/world/kitShapes.ts';
import { KIT_CATALOG, type KitShelf } from './kitCatalog.ts';

export type Shelf = 'blocks' | 'roofs' | KitShelf;

export interface PieceDef {
  readonly id: ShapeId;
  readonly label: string;
  readonly shelf: Shelf;
  /** does turning it change how it looks (stairs do, a cube does not) */
  readonly turns: boolean;
  /** a picture for small screens and screen readers when the drawn icon is not enough */
  readonly emoji?: string;
}

export const SHELVES: readonly { id: Shelf; label: string }[] = [
  { id: 'blocks', label: 'Blocks' },
  { id: 'roofs', label: 'Roofs' },
  { id: 'walls', label: 'Walls & doors' },
  { id: 'garden', label: 'Garden' },
  { id: 'home', label: 'Home' },
  // D64: more shelves for the big kit
  { id: 'floors', label: 'Paths & floors' },
  { id: 'lights', label: 'Lights' },
  { id: 'play', label: 'Play & park' },
  { id: 'village', label: 'Village & market' },
  { id: 'water', label: 'Water & boats' },
];

const p = (id: ShapeId, label: string, shelf: Shelf, turns: boolean, emoji?: string): PieceDef => (emoji ? { id, label, shelf, turns, emoji } : { id, label, shelf, turns });

export const PIECES: readonly PieceDef[] = [
  p('cube', 'Block', 'blocks', false),
  p('slab', 'Half block', 'blocks', false),
  p('slab_top', 'High half block', 'blocks', false),
  p('stairs', 'Stairs', 'blocks', true),
  p('stairs_top', 'Upside-down stairs', 'blocks', true),
  p('round', 'Round block', 'blocks', false),
  p('pillar', 'Pillar', 'blocks', false),
  p('post', 'Post', 'blocks', false),
  p('beam', 'Beam', 'blocks', true),
  p('slope', 'Roof slope', 'roofs', true),
  p('slope_top', 'Upside-down slope', 'roofs', true),
  p('corner', 'Roof corner', 'roofs', true),
  p('pyramid', 'Pointed roof', 'roofs', false),
  p('dome', 'Dome', 'roofs', false),
  p('cone', 'Tower top', 'roofs', false),
  p('wall', 'Thin wall', 'walls', true),
  p('fence', 'Fence', 'walls', true),
  p('window', 'Window', 'walls', true),
  p('arch', 'Arch', 'walls', true),
  p('door', 'Door', 'walls', true),
  p('flower', 'Flower', 'garden', false, '🌼'),
  p('tulips', 'Tulips', 'garden', false, '🌷'),
  p('bush', 'Bush', 'garden', false, '🌳'),
  p('sapling', 'Little tree', 'garden', false, '🌱'),
  p('potted_plant', 'Potted plant', 'garden', false, '🪴'),
  p('mushroom', 'Mushroom', 'garden', false, '🍄'),
  p('pumpkin', 'Pumpkin', 'garden', false, '🎃'),
  // a companion's habitat first on its shelf, so it is easy to find once it joins (D68)
  p('moss_nook', 'Moss nook', 'home', true, '🪵'),
  p('lantern', 'Lantern', 'home', false, '🏮'),
  p('crate', 'Crate', 'home', false, '📦'),
  p('barrel', 'Barrel', 'home', false, '🛢️'),
  p('bench', 'Bench', 'home', true, '🪑'),
  p('table', 'Table', 'home', false, '🍽️'),
  p('chair', 'Chair', 'home', true, '🪑'),
  p('rug', 'Rug', 'home', true, '🟥'),
  p('banner', 'Banner', 'home', true, '🚩'),
  p('sign', 'Sign', 'home', true, '🪧'),
  p('bookshelf', 'Bookshelf', 'home', true, '📚'),
  p('birdhouse', 'Birdhouse', 'home', true, '🐦'),
  p('bed', 'Bed', 'home', true, '🛏️'),
  p('clock', 'Clock', 'home', true, '🕰️'),
  // the big kit (D64), shelf by shelf after the first pieces on each
  ...KIT_SHAPE_IDS.map((id) => { const [label, shelf, turns, emoji] = KIT_CATALOG[id]; return p(id, label, shelf, turns, emoji); }),
];

export const PIECE_BY_ID: ReadonlyMap<ShapeId, PieceDef> = new Map(PIECES.map((x) => [x.id, x]));

/** Every shape the domain knows has exactly one entry in the kit (checked by tests and content validation). */
export function catalogProblems(): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const x of PIECES) {
    if (seen.has(x.id)) problems.push(`catalog: ${x.id} listed twice`);
    seen.add(x.id);
  }
  for (const id of SHAPE_IDS) if (!seen.has(id)) problems.push(`catalog: ${id} missing`);
  return problems;
}
