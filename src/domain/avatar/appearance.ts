/**
 * The player's explorer: original animal silhouettes and dress-up choices.
 * Pure data; the renderer builds the model from it. Nothing here is personal
 * data: the name is picked from a fixed list (no typing, so no real names), and
 * there are no photos. Every choice is cosmetic: no stats, no prices.
 */

/** Explorer names: a fixed, gender-neutral woodland list. Children choose; they never type. */
export const NAMES = [
  'Pip', 'Bramble', 'Juniper', 'Rowan', 'Sage', 'Wren', 'Clover', 'Ember', 'Fern', 'Hazel',
  'Moss', 'Pebble', 'River', 'Maple', 'Robin', 'Quill', 'Sunny', 'Birch', 'Indigo', 'Poppy',
  'Tumble', 'Acorn', 'Sparrow', 'Willow', 'Basil', 'Comet', 'Dewdrop', 'Echo', 'Finch', 'Nutmeg',
] as const;
export type ExplorerName = (typeof NAMES)[number];
export const SPECIES = ['cub', 'fox', 'rabbit', 'hedgehog', 'otter', 'owlet'] as const;
export type Species = (typeof SPECIES)[number];

export interface Swatch {
  readonly id: string;
  readonly label: string;
  readonly color: number;
}

export const FUR: readonly Swatch[] = [
  { id: 'honey', label: 'Honey', color: 0xc68b55 },
  { id: 'russet', label: 'Russet', color: 0xc8643a },
  { id: 'cocoa', label: 'Cocoa', color: 0x7a5236 },
  { id: 'cream', label: 'Cream', color: 0xe8d2a6 },
  { id: 'slate', label: 'Slate', color: 0x8a8f9a },
  { id: 'midnight', label: 'Midnight', color: 0x3d3a48 },
  { id: 'snow', label: 'Snow', color: 0xf3efe6 },
  { id: 'moss', label: 'Mossy', color: 0x8f9f63 },
  { id: 'ginger', label: 'Ginger', color: 0xd98a3d },
  { id: 'chestnut', label: 'Chestnut', color: 0x8b4a2b },
  { id: 'sand', label: 'Sand', color: 0xd9b98a },
  { id: 'ash', label: 'Ash', color: 0xb8b2a6 },
  { id: 'charcoal', label: 'Charcoal', color: 0x4a4744 },
  { id: 'silver', label: 'Silver', color: 0xcfd3d6 },
  { id: 'peach', label: 'Peach', color: 0xf0b996 },
  { id: 'rose', label: 'Rose', color: 0xd99aa5 },
  { id: 'lilac', label: 'Lilac', color: 0xb9a3d1 },
  { id: 'sky', label: 'Sky blue', color: 0x9cc3e6 },
  { id: 'mint', label: 'Mint', color: 0xa8d8b9 },
  { id: 'butter', label: 'Butter', color: 0xf2d16b },
  { id: 'plum', label: 'Plum', color: 0x8e4f78 },
  { id: 'ocean', label: 'Ocean', color: 0x3f7fa6 },
  { id: 'fern', label: 'Fern', color: 0x5f8f4e },
  { id: 'cinnamon', label: 'Cinnamon', color: 0xa8643c },
];

export const CLOTH: readonly Swatch[] = [
  { id: 'teal', label: 'Teal', color: 0x2f8f83 },
  { id: 'berry', label: 'Berry', color: 0xb8406a },
  { id: 'sun', label: 'Sunflower', color: 0xe9b33b },
  { id: 'sky', label: 'Sky', color: 0x4d8fd6 },
  { id: 'plum', label: 'Plum', color: 0x7a4fa3 },
  { id: 'leaf', label: 'Leaf', color: 0x4f9a46 },
  { id: 'ember', label: 'Ember', color: 0xd4572e },
  { id: 'cloud', label: 'Cloud', color: 0xeeeeee },
  { id: 'coral', label: 'Coral', color: 0xf07c6c },
  { id: 'apricot', label: 'Apricot', color: 0xf6b38a },
  { id: 'gold', label: 'Gold', color: 0xd6a21e },
  { id: 'lemon', label: 'Lemon', color: 0xf4e04d },
  { id: 'lime', label: 'Lime', color: 0x9ccc3c },
  { id: 'mint', label: 'Mint', color: 0x7fd1ae },
  { id: 'forest', label: 'Forest', color: 0x2f6b3a },
  { id: 'lagoon', label: 'Lagoon', color: 0x2a9fb0 },
  { id: 'navy', label: 'Navy', color: 0x2b4a7d },
  { id: 'indigo', label: 'Indigo', color: 0x4a3f9c },
  { id: 'lavender', label: 'Lavender', color: 0xb39ddb },
  { id: 'rose', label: 'Rose', color: 0xe58fb0 },
  { id: 'ruby', label: 'Ruby', color: 0xb3213a },
  { id: 'rust', label: 'Rust', color: 0xa8502a },
  { id: 'bark', label: 'Bark', color: 0x7a5236 },
  { id: 'oat', label: 'Oat', color: 0xd8c39a },
  { id: 'pebble', label: 'Pebble', color: 0x8f8f8a },
  { id: 'charcoal', label: 'Charcoal', color: 0x3c3c40 },
  { id: 'snow', label: 'Snow white', color: 0xfafafa },
  { id: 'night', label: 'Night', color: 0x1f1f24 },
  { id: 'candy', label: 'Candy pink', color: 0xff7eb6 },
  { id: 'aqua', label: 'Aqua', color: 0x4fd1e0 },
  { id: 'tangerine', label: 'Tangerine', color: 0xff9a2e },
  { id: 'olive', label: 'Olive', color: 0x7d8f3a },
];

export const EYES: readonly Swatch[] = [
  { id: 'dark', label: 'Deep brown', color: 0x2a1d14 },
  { id: 'brown', label: 'Brown', color: 0x6b3e1f },
  { id: 'hazel', label: 'Hazel', color: 0x8a6a2a },
  { id: 'amber', label: 'Amber', color: 0xd08a1e },
  { id: 'gold', label: 'Gold', color: 0xc9a227 },
  { id: 'green', label: 'Green', color: 0x3f8a4f },
  { id: 'teal', label: 'Teal', color: 0x2a8a8a },
  { id: 'blue', label: 'Blue', color: 0x3d74c4 },
  { id: 'grey', label: 'Grey', color: 0x7c8794 },
  { id: 'violet', label: 'Violet', color: 0x7a4fb0 },
  { id: 'black', label: 'Black', color: 0x111111 },
  { id: 'rose', label: 'Rose', color: 0xb04a6a },
];

/** Bag and pack colours: leather and canvas, then every scarf colour. */
export const PACK_COLORS: readonly Swatch[] = [
  { id: 'leather', label: 'Leather', color: 0x8a5a3a },
  { id: 'canvas', label: 'Canvas', color: 0xc9b48a },
  ...CLOTH,
];

/** Marking colours: a darker shade of the fur (the natural look), then every fur colour. */
export const MARK_COLORS: readonly Swatch[] = [
  { id: 'shade', label: 'Darker fur', color: 0x5a4636 },
  ...FUR,
];

export const HATS = ['none', 'acorn_cap', 'leaf_sprig', 'flower_crown', 'mushroom_cap', 'knit_beanie', 'star_hood'] as const;
export type Hat = (typeof HATS)[number];
export const PACKS = ['satchel', 'backpack', 'lantern', 'none'] as const;
export type Pack = (typeof PACKS)[number];
export const MARKINGS = ['plain', 'freckles', 'socks', 'mask'] as const;
export type Marking = (typeof MARKINGS)[number];

export interface Appearance {
  readonly name: ExplorerName;
  readonly species: Species;
  readonly fur: string;
  readonly cloth: string;
  readonly hat: Hat;
  readonly hatColor: string;
  readonly pack: Pack;
  readonly marking: Marking;
  readonly eyes: string;
  readonly packColor: string;
  readonly markColor: string;
}

export const DEFAULT_APPEARANCE: Appearance = { name: 'Pip', species: 'cub', fur: 'honey', cloth: 'teal', hat: 'none', hatColor: 'sun', pack: 'satchel', marking: 'plain', eyes: 'dark', packColor: 'leather', markColor: 'shade' };

export const SPECIES_LABEL: Readonly<Record<Species, string>> = {
  cub: 'Bear cub', fox: 'Fox', rabbit: 'Rabbit', hedgehog: 'Hedgehog', otter: 'Otter', owlet: 'Owlet',
};
export const HAT_LABEL: Readonly<Record<Hat, string>> = {
  none: 'No hat', acorn_cap: 'Acorn cap', leaf_sprig: 'Leaf sprig', flower_crown: 'Flower crown', mushroom_cap: 'Mushroom cap', knit_beanie: 'Knit beanie', star_hood: 'Star hood',
};
export const PACK_LABEL: Readonly<Record<Pack, string>> = { satchel: 'Satchel', backpack: 'Backpack', lantern: 'Little lantern', none: 'Nothing' };
export const MARKING_LABEL: Readonly<Record<Marking, string>> = { plain: 'Plain', freckles: 'Freckles', socks: 'Socks', mask: 'Eye mask' };

const has = (list: readonly Swatch[], id: unknown) => typeof id === 'string' && list.some((s) => s.id === id);
export const swatch = (list: readonly Swatch[], id: string): Swatch => list.find((s) => s.id === id) ?? list[0]!;

export function validateAppearance(raw: unknown): Appearance | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (!NAMES.includes(r.name as ExplorerName)) return null;
  if (!SPECIES.includes(r.species as Species) || !has(FUR, r.fur) || !has(CLOTH, r.cloth) || !HATS.includes(r.hat as Hat)) return null;
  if (!has(CLOTH, r.hatColor) || !PACKS.includes(r.pack as Pack) || !MARKINGS.includes(r.marking as Marking)) return null;
  if (!has(EYES, r.eyes) || !has(PACK_COLORS, r.packColor) || !has(MARK_COLORS, r.markColor)) return null;
  return {
    name: r.name as ExplorerName, species: r.species as Species, fur: r.fur as string, cloth: r.cloth as string, hat: r.hat as Hat, hatColor: r.hatColor as string,
    pack: r.pack as Pack, marking: r.marking as Marking, eyes: r.eyes as string, packColor: r.packColor as string, markColor: r.markColor as string,
  };
}

/** "Surprise me": a deterministic pick from a seed (the caller supplies randomness). Keeps the chosen name. */
export function surpriseAppearance(seed: number, name: ExplorerName = DEFAULT_APPEARANCE.name): Appearance {
  let s = seed >>> 0 || 1;
  const next = (n: number) => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s % n;
  };
  return {
    name,
    species: SPECIES[next(SPECIES.length)]!, fur: FUR[next(FUR.length)]!.id, cloth: CLOTH[next(CLOTH.length)]!.id,
    hat: HATS[next(HATS.length)]!, hatColor: CLOTH[next(CLOTH.length)]!.id, pack: PACKS[next(PACKS.length)]!, marking: MARKINGS[next(MARKINGS.length)]!,
    eyes: EYES[next(EYES.length)]!.id, packColor: PACK_COLORS[next(PACK_COLORS.length)]!.id, markColor: MARK_COLORS[next(MARK_COLORS.length)]!.id,
  };
}
