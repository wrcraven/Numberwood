import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LAYERS, pieceGeometry } from './pieces.ts';
import { SHAPE_IDS } from '../domain/world/shapes.ts';
import { KIT_SHAPE_IDS } from '../domain/world/kitShapes.ts';

describe('every piece in the kit has a model (D64)', () => {
  it.each(SHAPE_IDS.map((s) => [s]))('%s: drawn, finite, small, and inside its cell (an open door may swing out of it)', (shape) => {
    const g = pieceGeometry(shape);
    const box = new THREE.Box3();
    let triangles = 0;
    for (const l of LAYERS) {
      const geo = g[l];
      if (!geo) continue;
      const pos = geo.getAttribute('position').array as Float32Array;
      expect(pos.every(Number.isFinite)).toBe(true);
      geo.computeBoundingBox();
      box.union(geo.boundingBox!);
      triangles += pos.length / 9;
    }
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThan(6000);
    for (const v of [box.min.x, box.max.x, box.min.z, box.max.z]) expect(Math.abs(v)).toBeLessThanOrEqual(0.95);
    expect(box.min.y).toBeGreaterThanOrEqual(-0.7);
    expect(box.max.y).toBeLessThanOrEqual(0.8);
  });

  it('the big kit adds hundreds of pieces', () => {
    expect(KIT_SHAPE_IDS.length).toBeGreaterThanOrEqual(300);
  });
});
