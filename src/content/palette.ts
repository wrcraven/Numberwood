/**
 * The builder's paint box: 48 named colours any building piece can be
 * painted (or left in its material's own colour). Original palette values;
 * names are plain words a child can say. Order is the order shown.
 */
export interface PaintColor {
  readonly id: string;
  readonly label: string;
  readonly hex: number;
}

export const PALETTE: readonly PaintColor[] = [
  // reds and pinks
  { id: 'cherry', label: 'Cherry red', hex: 0xc8323c },
  { id: 'tomato', label: 'Tomato', hex: 0xe5533d },
  { id: 'coral', label: 'Coral', hex: 0xf07c68 },
  { id: 'salmon', label: 'Salmon', hex: 0xf4a28c },
  { id: 'rose', label: 'Rose pink', hex: 0xe9849f },
  { id: 'bubblegum', label: 'Bubblegum', hex: 0xf5a8c8 },
  { id: 'raspberry', label: 'Raspberry', hex: 0xb8336a },
  { id: 'berry', label: 'Berry', hex: 0x8a2d55 },
  // oranges and yellows
  { id: 'tangerine', label: 'Tangerine', hex: 0xf28c28 },
  { id: 'pumpkin', label: 'Pumpkin', hex: 0xd8691e },
  { id: 'apricot', label: 'Apricot', hex: 0xf6b77c },
  { id: 'honey', label: 'Honey', hex: 0xe0a73a },
  { id: 'sunflower', label: 'Sunflower', hex: 0xf5c518 },
  { id: 'lemon', label: 'Lemon', hex: 0xf7e35a },
  { id: 'butter', label: 'Butter', hex: 0xf6e7a1 },
  { id: 'mustard', label: 'Mustard', hex: 0xc59d26 },
  // greens
  { id: 'lime', label: 'Lime', hex: 0xa6d63a },
  { id: 'apple', label: 'Apple green', hex: 0x7cc045 },
  { id: 'grass', label: 'Grass', hex: 0x4fa13a },
  { id: 'fern', label: 'Fern', hex: 0x3f8a4d },
  { id: 'forest', label: 'Forest', hex: 0x2c6640 },
  { id: 'olive', label: 'Olive', hex: 0x7d8a3a },
  { id: 'sage', label: 'Sage', hex: 0x9fb594 },
  { id: 'mint', label: 'Mint', hex: 0x9fe0c0 },
  // blues and teals
  { id: 'teal', label: 'Teal', hex: 0x22918c },
  { id: 'aqua', label: 'Aqua', hex: 0x5fd0d6 },
  { id: 'sky', label: 'Sky blue', hex: 0x8cc8ee },
  { id: 'cornflower', label: 'Cornflower', hex: 0x6c8fe0 },
  { id: 'ocean', label: 'Ocean blue', hex: 0x2f74c0 },
  { id: 'royal', label: 'Royal blue', hex: 0x3a4fb8 },
  { id: 'navy', label: 'Navy', hex: 0x24346e },
  { id: 'denim', label: 'Denim', hex: 0x4f6c8f },
  // purples
  { id: 'lavender', label: 'Lavender', hex: 0xb9a6e6 },
  { id: 'lilac', label: 'Lilac', hex: 0xd0a6d9 },
  { id: 'violet', label: 'Violet', hex: 0x8158c9 },
  { id: 'grape', label: 'Grape', hex: 0x6a3d9a },
  { id: 'plum', label: 'Plum', hex: 0x7b3b6e },
  { id: 'orchid', label: 'Orchid', hex: 0xc65fbf },
  // whites, greys, browns and black
  { id: 'snow', label: 'Snow white', hex: 0xf7f7f2 },
  { id: 'cream', label: 'Cream', hex: 0xefe3c8 },
  { id: 'sand', label: 'Sand', hex: 0xd9c49a },
  { id: 'pebble', label: 'Pebble grey', hex: 0xaaa79f },
  { id: 'slate', label: 'Slate grey', hex: 0x6e7580 },
  { id: 'charcoal', label: 'Charcoal', hex: 0x3d3f44 },
  { id: 'ink', label: 'Ink black', hex: 0x1d1d22 },
  { id: 'cocoa', label: 'Cocoa', hex: 0x5a3a28 },
  { id: 'chestnut', label: 'Chestnut', hex: 0x8b4f2d },
  { id: 'caramel', label: 'Caramel', hex: 0xb9773e },
];

export const PALETTE_IDS: ReadonlySet<string> = new Set(PALETTE.map((c) => c.id));
export const PALETTE_BY_ID: ReadonlyMap<string, PaintColor> = new Map(PALETTE.map((c) => [c.id, c]));

const MIXED = /^#[0-9a-f]{6}$/;

/** The colour to draw: a paint-box colour, a mixed '#rrggbb' colour, or null for no paint. */
export function paintHex(color: string | null): number | null {
  if (color === null) return null;
  const named = PALETTE_BY_ID.get(color);
  if (named) return named.hex;
  return MIXED.test(color) ? parseInt(color.slice(1), 16) : null;
}

/** The paint-box colour nearest to any colour (weighted for how eyes see red, green and blue). */
export function nearestPaint(hex: number): PaintColor {
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  let best = PALETTE[0]!, bestD = Infinity;
  for (const c of PALETTE) {
    const dr = ((c.hex >> 16) & 255) - r, dg = ((c.hex >> 8) & 255) - g, db = (c.hex & 255) - b;
    const mr = (((c.hex >> 16) & 255) + r) / 2;
    const d = (2 + mr / 256) * dr * dr + 4 * dg * dg + (2 + (255 - mr) / 256) * db * db;
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

/** Words for a colour a child can say: "sky blue", or "your own mix, close to sky blue". */
export function paintName(color: string): string {
  const named = PALETTE_BY_ID.get(color);
  if (named) return named.label.toLowerCase();
  const hex = paintHex(color);
  return hex === null ? color : `your own mix, close to ${nearestPaint(hex).label.toLowerCase()}`;
}

/** '#rrggbb' for CSS and colour inputs. */
export const cssHex = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;
