/**
 * Basic owned-plot building materials (unlimited on the personal plot).
 * Display text is kept as locale-ready strings here; colours are original
 * prototype palette values (procedural, no textures).
 */
export interface MaterialDef {
  readonly id: string;
  readonly label: string;
  readonly solid: boolean;
  readonly color: number;
  readonly accent: number;
  readonly icon: string;
  readonly basic: boolean;
}

export const MATERIALS: readonly MaterialDef[] = [
  { id: 'timber', label: 'Timber', solid: true, color: 0xb07a45, accent: 0x7a4f2a, icon: '🪵', basic: true },
  { id: 'stone', label: 'Stone', solid: true, color: 0xa8a59b, accent: 0x7d7a72, icon: '🪨', basic: true },
  { id: 'moss', label: 'Moss', solid: true, color: 0x6f9b4a, accent: 0x4d7533, icon: '🌿', basic: true },
  { id: 'clay', label: 'Clay', solid: true, color: 0xc8845e, accent: 0x9d5d3e, icon: '🧱', basic: true },
  // Guided-project material: reserved for the bridge, not placeable in free build.
  { id: 'timber_deck', label: 'Deck plank', solid: true, color: 0x9c6b3c, accent: 0x6e4826, icon: '🪵', basic: false },
];

export const MATERIAL_BY_ID: ReadonlyMap<string, MaterialDef> = new Map(MATERIALS.map((m) => [m.id, m]));
export const MATERIAL_IDS: ReadonlySet<string> = new Set(MATERIALS.map((m) => m.id));
export const BASIC_MATERIAL_IDS: ReadonlySet<string> = new Set(MATERIALS.filter((m) => m.basic).map((m) => m.id));
