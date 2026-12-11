import { describe, expect, it } from 'vitest';
import { catalogProblems, PIECES } from './catalog.ts';
import { BASIC_MATERIALS } from './materials.ts';
import { cssHex, nearestPaint, paintHex, paintName, PALETTE } from './palette.ts';
import { DECOR_SHAPES, SHAPE_IDS, walkSpan } from '../domain/world/shapes.ts';
import { validateBuilderKit } from './validate.ts';

describe("the builder's kit", () => {
  it('has every piece once, named, on a shelf; garden and home pieces have a picture word', () => {
    expect(catalogProblems()).toEqual([]);
    expect(PIECES).toHaveLength(SHAPE_IDS.length);
    expect(PIECES.length).toBeGreaterThanOrEqual(40);
    for (const p of PIECES) expect(p.label.trim()).not.toBe('');
    for (const d of DECOR_SHAPES) expect(PIECES.find((p) => p.id === d)?.emoji).toBeTruthy();
  });

  it('has 31 materials across every kind of surface, and 48 named paint colours', () => {
    expect(BASIC_MATERIALS).toHaveLength(31);
    expect(new Set(BASIC_MATERIALS.map((m) => m.surface))).toEqual(new Set(['matte', 'rough', 'glossy', 'metal', 'glass', 'glow']));
    expect(PALETTE).toHaveLength(48);
    expect(new Set(PALETTE.map((c) => c.hex)).size).toBe(48);
    expect(validateBuilderKit().errors).toEqual([]);
  });

  it('turns colours into drawing colours and words', () => {
    expect(paintHex(null)).toBeNull();
    expect(paintHex('sky')).toBe(0x8cc8ee);
    expect(paintHex('#0a0b0c')).toBe(0x0a0b0c);
    expect(paintHex('#FFF')).toBeNull();
    expect(paintHex('blue')).toBeNull();
    for (const c of PALETTE) expect(nearestPaint(c.hex).id).toBe(c.id);
    expect(nearestPaint(0xc9333d).id).toBe('cherry');
    expect(paintName('navy')).toBe('navy');
    expect(paintName('#8dc9ef')).toBe('your own mix, close to sky blue');
    expect(cssHex(0x0a0b0c)).toBe('#0a0b0c');
  });

  it('only small decorations can be walked through; half blocks fill half a cell', () => {
    expect(walkSpan('flower')).toBeNull();
    expect(walkSpan('door')).toBeNull();
    expect(walkSpan('cube')).toEqual([0, 1]);
    expect(walkSpan('slab')).toEqual([0, 0.5]);
    expect(walkSpan('slab_top')).toEqual([0.5, 1]);
    expect(walkSpan('bookshelf')).toEqual([0, 1]);
  });
});
