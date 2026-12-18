/** The chapter's recurring clue (D69): a carved ring with three dots inside, in a triangle. PROTOTYPE art, original. */
import * as THREE from 'three';

const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, ...extra });

/** The carved mark (a ring with three dots in a triangle), lying flat, centred on the origin, radius r. */
export function carvedMark(r: number, color = 0x4a463e): THREE.Group {
  const g = new THREE.Group();
  g.name = 'mark';
  const mat = std(color, { roughness: 1 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.12, 6, 28), mat);
  ring.rotation.x = -Math.PI / 2;
  g.add(ring);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(r * 0.17, 8, 6), mat);
    dot.scale.y = 0.4;
    dot.position.set(Math.sin(a) * r * 0.45, 0, -Math.cos(a) * r * 0.45);
    g.add(dot);
  }
  return g;
}

