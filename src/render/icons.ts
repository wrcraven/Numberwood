/**
 * Little pictures of every building piece for the build panel, drawn once
 * from the same models the world uses (so the icon is exactly the piece).
 * Uses its own tiny WebGL canvas, released as soon as the pictures exist.
 * Returns an empty map when drawing is not possible (the panel then shows
 * emoji and names, which work everywhere).
 */
import * as THREE from 'three';
import type { ShapeId } from '../domain/world/shapes.ts';
import { glassMaterial, NATURAL_COLOR, pieceGeometry, trimMaterial, WARM_LIGHT } from './pieces.ts';

const ICON_WOOD = 0xd2a26c;

export function renderPieceIcons(shapes: readonly ShapeId[], size = 96): Map<ShapeId, string> {
  const out = new Map<ShapeId, string>();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch {
    return out;
  }
  try {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xf4fbff, 0x7a6a4a, 1.7));
    const sun = new THREE.DirectionalLight(0xfff2da, 2.4);
    sun.position.set(-2, 4, -3);
    scene.add(sun);
    // a three-quarter view from the south-west, a little above: shows front, side and top
    const camera = new THREE.OrthographicCamera(-0.95, 0.95, 0.95, -0.95, 0.1, 20);
    camera.position.set(-2.2, 2.0, -3.0);
    camera.lookAt(0, -0.05, 0);
    const body = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
    const trim = trimMaterial();
    const glow = new THREE.MeshStandardMaterial({ color: WARM_LIGHT, emissive: WARM_LIGHT, emissiveIntensity: 1.1 });
    const glass = glassMaterial();
    const holder = new THREE.Group();
    scene.add(holder);
    for (const shape of shapes) {
      holder.clear();
      const g = pieceGeometry(shape);
      body.color.setHex(NATURAL_COLOR[shape] ?? ICON_WOOD);
      if (g.body) holder.add(new THREE.Mesh(g.body, body));
      if (g.trim) holder.add(new THREE.Mesh(g.trim, trim));
      if (g.glow) holder.add(new THREE.Mesh(g.glow, glow));
      if (g.glass) holder.add(new THREE.Mesh(g.glass, glass));
      renderer.render(scene, camera);
      out.set(shape, canvas.toDataURL('image/png'));
    }
    holder.clear();
    for (const m of [body, trim, glow, glass]) m.dispose();
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return out;
}
