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
}

export const DEFAULT_APPEARANCE: Appearance = { name: 'Pip', species: 'cub', fur: 'honey', cloth: 'teal', hat: 'none', hatColor: 'sun', pack: 'satchel', marking: 'plain' };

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
  return { name: r.name as ExplorerName, species: r.species as Species, fur: r.fur as string, cloth: r.cloth as string, hat: r.hat as Hat, hatColor: r.hatColor as string, pack: r.pack as Pack, marking: r.marking as Marking };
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
  };
}
