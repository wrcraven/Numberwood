/**
 * Building materials. Basic materials are unlimited on the builder's meadow.
 * Display text is kept as locale-ready strings here; colours are original
 * prototype palette values (procedural, no textures). A material's surface
 * says how light plays on it (rough stone, glossy tile, metal, glass, glow).
 */
export type Surface = 'matte' | 'rough' | 'glossy' | 'metal' | 'glass' | 'glow';

export interface MaterialDef {
  readonly id: string;
  readonly label: string;
  readonly solid: boolean;
  readonly color: number;
  readonly accent: number;
  readonly icon: string;
  readonly basic: boolean;
  readonly surface: Surface;
  /** which shelf of the material picker it sits on */
  readonly family: 'wood' | 'stone' | 'earth' | 'nature' | 'crafted';
}

const m = (id: string, label: string, icon: string, family: MaterialDef['family'], color: number, accent: number, surface: Surface = 'matte'): MaterialDef =>
  ({ id, label, icon, family, color, accent, surface, solid: true, basic: true });

export const MATERIALS: readonly MaterialDef[] = [
  // the first four (keys 1-4), as before
  m('timber', 'Timber', '🪵', 'wood', 0xb07a45, 0x7a4f2a),
  m('stone', 'Stone', '🪨', 'stone', 0xa8a59b, 0x7d7a72, 'rough'),
  m('moss', 'Moss', '🌿', 'nature', 0x6f9b4a, 0x4d7533),
  m('clay', 'Clay', '🧱', 'earth', 0xc8845e, 0x9d5d3e),
  // woods
  m('birch', 'Birch', '🌳', 'wood', 0xe3d3b0, 0xb9a682),
  m('pine', 'Pine', '🌲', 'wood', 0x8a5a32, 0x5e3b1f),
  m('cherry_wood', 'Cherry wood', '🍒', 'wood', 0xa2513a, 0x73341f),
  m('driftwood', 'Driftwood', '🌊', 'wood', 0xb9b2a5, 0x8d867a),
  m('bamboo', 'Bamboo', '🎋', 'wood', 0xc9c26a, 0x9a9440, 'glossy'),
  // stones
  m('cobble', 'Cobblestone', '⚪', 'stone', 0x9a978f, 0x6d6a63, 'rough'),
  m('slate', 'Slate', '🔷', 'stone', 0x5e6672, 0x434a54, 'rough'),
  m('sandstone', 'Sandstone', '🏜️', 'stone', 0xdcc28d, 0xb89c66, 'rough'),
  m('marble', 'Marble', '🤍', 'stone', 0xf0eee8, 0xc9c6bf, 'glossy'),
  m('granite', 'Granite', '🩶', 'stone', 0xb39c98, 0x7f6d6a, 'rough'),
  m('pebbles', 'River pebbles', '🫧', 'stone', 0x9fb0b5, 0x71838a, 'rough'),
  // earth
  m('brick', 'Brick', '🧱', 'earth', 0xb4553e, 0x84382a, 'rough'),
  m('terracotta', 'Terracotta', '🏺', 'earth', 0xd2774a, 0xa65533),
  m('adobe', 'Adobe', '🟫', 'earth', 0xc6a27a, 0x9c7b55, 'rough'),
  m('tile', 'Glazed tile', '🔶', 'earth', 0x3f8fb5, 0x2a6a88, 'glossy'),
  // nature
  m('leaves', 'Leafy hedge', '🍃', 'nature', 0x4f8f3a, 0x356b28),
  m('thatch', 'Thatch', '🌾', 'nature', 0xd8b864, 0xa98a3d, 'rough'),
  m('sand', 'Sand', '🏖️', 'nature', 0xe8d6a6, 0xc7b27e, 'rough'),
  m('snow', 'Snow', '❄️', 'nature', 0xf8fbff, 0xdce6f0),
  m('ice', 'Ice', '🧊', 'nature', 0xbfe6f5, 0x8cc5de, 'glass'),
  // crafted
  m('glass', 'Glass', '🪟', 'crafted', 0xdff4fb, 0xb3dcea, 'glass'),
  m('wool', 'Wool', '🧶', 'crafted', 0xf2ece0, 0xd8cfbf),
  m('paper', 'Lantern paper', '🏮', 'crafted', 0xf7e3b5, 0xe8c27a, 'glow'),
  m('crystal', 'Glow crystal', '💎', 'crafted', 0x9fe7f0, 0x58b9cc, 'glow'),
  m('copper', 'Copper', '🟠', 'crafted', 0xc77b4a, 0x5f9e8a, 'metal'),
  m('iron', 'Iron', '⚙️', 'crafted', 0x6f747b, 0x4b4f55, 'metal'),
  m('gold', 'Gold leaf', '🪙', 'crafted', 0xe2b443, 0xb3862a, 'metal'),
  // Guided-project material: reserved for the bridge, not placeable in free build.
  { id: 'timber_deck', label: 'Deck plank', solid: true, color: 0x9c6b3c, accent: 0x6e4826, icon: '🪵', basic: false, surface: 'matte', family: 'wood' },
];

export const MATERIAL_BY_ID: ReadonlyMap<string, MaterialDef> = new Map(MATERIALS.map((x) => [x.id, x]));
export const MATERIAL_IDS: ReadonlySet<string> = new Set(MATERIALS.map((x) => x.id));
export const BASIC_MATERIAL_IDS: ReadonlySet<string> = new Set(MATERIALS.filter((x) => x.basic).map((x) => x.id));
export const BASIC_MATERIALS: readonly MaterialDef[] = MATERIALS.filter((x) => x.basic);
