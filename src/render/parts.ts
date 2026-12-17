/**
 * The small toolkit every building piece is modelled with: parts on layers
 * (body painted, trim fixed colours, glow lit, glass clear), boxes, rounded
 * boxes, cylinders, balls, wedges and cut-out panels, all in a unit cell
 * centred on the origin (y from -0.5 to 0.5). Original procedural shapes.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const LAYERS = ['body', 'trim', 'glow', 'glass'] as const;
export type Layer = (typeof LAYERS)[number];
export type PieceGeometry = Readonly<Record<Layer, THREE.BufferGeometry | null>>;

export interface Part {
  readonly geo: THREE.BufferGeometry;
  readonly layer: Layer;
  readonly color: number;
}

export const H = 0.49;
export const BOTTOM = -0.5;
export const WOOD = 0x6e4826, IRON = 0x3b3d42, LEAF = 0x4f8f3a, STEM = 0x5d8a35, CREAM = 0xf2ead6;

/** Put a geometry where it belongs, in plain triangles with position, normal and colour only (so parts can merge). */
export function part(geo: THREE.BufferGeometry, layer: Layer, color: number, at: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]): Part {
  let g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  g.deleteAttribute('uv1');
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale));
  g.applyMatrix4(m);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const c = new THREE.Color(color);
  const n = g.getAttribute('position')!.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  g = g.clone();
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
  return { geo: g, layer, color };
}

export const box = (w: number, h: number, d: number, at: [number, number, number], layer: Layer = 'body', color = 0xffffff, rot?: [number, number, number]) =>
  part(new THREE.BoxGeometry(w, h, d), layer, color, at, rot);
export const rbox = (w: number, h: number, d: number, at: [number, number, number], layer: Layer = 'body', color = 0xffffff, r = 0.06) =>
  part(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)), layer, color, at);
export const cyl = (rt: number, rb: number, h: number, seg: number, at: [number, number, number], layer: Layer = 'body', color = 0xffffff, rot?: [number, number, number]) =>
  part(new THREE.CylinderGeometry(rt, rb, h, seg), layer, color, at, rot);
export const ball = (r: number, at: [number, number, number], layer: Layer = 'body', color = 0xffffff, scale: [number, number, number] = [1, 1, 1], detail = 1) =>
  part(new THREE.IcosahedronGeometry(r, detail), layer, color, at, [0, 0, 0], scale);

/** A right-angled wedge rising toward +z (or hanging from the top when upside down). */
export function wedge(upsideDown: boolean): THREE.BufferGeometry {
  const s = new THREE.Shape();
  if (upsideDown) {
    s.moveTo(-H, H); s.lineTo(H, H); s.lineTo(H, -H);
  } else {
    s.moveTo(-H, -H); s.lineTo(H, -H); s.lineTo(H, H);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 2 * H, bevelEnabled: false });
  g.translate(0, 0, -H);
  g.rotateY(-Math.PI / 2); // shape u → +z, extrusion → x
  return g;
}

/** An outer roof corner: square base, rising to the north-east corner. */
export function cornerGeo(): THREE.BufferGeometry {
  const a = [-H, -H, -H], b = [H, -H, -H], c = [H, -H, H], d = [-H, -H, H], e = [H, H, H];
  const tris = [a, c, b, a, d, c, b, c, e, c, d, e, a, b, e, d, a, e];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  return g;
}

/** A wall panel with a round-topped doorway through it. */
export function archGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-H, -H); s.lineTo(H, -H); s.lineTo(H, H); s.lineTo(-H, H); s.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-0.3, -H); hole.lineTo(0.3, -H); hole.lineTo(0.3, 0.05);
  hole.absarc(0, 0.05, 0.3, 0, Math.PI, false);
  hole.lineTo(-0.3, -H);
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false, curveSegments: 10 });
  g.translate(0, 0, -0.15);
  return g;
}

export function barrelGeo(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push(new THREE.Vector2(0.3 + Math.sin(t * Math.PI) * 0.06, -0.45 + t * 0.86));
  }
  return new THREE.LatheGeometry(pts, 16);
}

/** Turn a surface inside out (the inside of a hollow log shows its own wall). */
export function inward(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.scale(-1, 1, 1);
  g.computeVertexNormals();
  return g;
}

