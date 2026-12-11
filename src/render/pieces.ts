/**
 * How every building piece looks: small procedural models (original, no
 * external assets), each split into layers so hundreds of pieces draw as a
 * handful of instanced meshes:
 * - body:  painted with the chosen colour, or the material's own colour;
 * - trim:  fixed colours (a flower's stem, a barrel's iron hoops, books);
 * - glow:  lights up in the chosen colour (a lantern's flame);
 * - glass: clear panes (windows).
 * Every model sits in a unit cell centred on the origin (y from -0.5 to 0.5).
 * At turn 0 a piece's front faces south (-z, toward a camera looking north):
 * stairs and slopes climb away from it (+z), walls span east-west, and seats,
 * shelves and clock faces look back toward it.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ShapeId } from '../domain/world/shapes.ts';
import type { Surface } from '../content/materials.ts';

export const LAYERS = ['body', 'trim', 'glow', 'glass'] as const;
export type Layer = (typeof LAYERS)[number];
export type PieceGeometry = Readonly<Record<Layer, THREE.BufferGeometry | null>>;

interface Part {
  readonly geo: THREE.BufferGeometry;
  readonly layer: Layer;
  readonly color: number;
}

const H = 0.49;
const BOTTOM = -0.5;
const WOOD = 0x6e4826, IRON = 0x3b3d42, LEAF = 0x4f8f3a, STEM = 0x5d8a35, CREAM = 0xf2ead6;

/** Put a geometry where it belongs, in plain triangles with position, normal and colour only (so parts can merge). */
function part(geo: THREE.BufferGeometry, layer: Layer, color: number, at: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]): Part {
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

const box = (w: number, h: number, d: number, at: [number, number, number], layer: Layer = 'body', color = 0xffffff, rot?: [number, number, number]) =>
  part(new THREE.BoxGeometry(w, h, d), layer, color, at, rot);
const rbox = (w: number, h: number, d: number, at: [number, number, number], layer: Layer = 'body', color = 0xffffff, r = 0.06) =>
  part(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)), layer, color, at);
const cyl = (rt: number, rb: number, h: number, seg: number, at: [number, number, number], layer: Layer = 'body', color = 0xffffff, rot?: [number, number, number]) =>
  part(new THREE.CylinderGeometry(rt, rb, h, seg), layer, color, at, rot);
const ball = (r: number, at: [number, number, number], layer: Layer = 'body', color = 0xffffff, scale: [number, number, number] = [1, 1, 1], detail = 1) =>
  part(new THREE.IcosahedronGeometry(r, detail), layer, color, at, [0, 0, 0], scale);

/** A right-angled wedge rising toward +z (or hanging from the top when upside down). */
function wedge(upsideDown: boolean): THREE.BufferGeometry {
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
function cornerGeo(): THREE.BufferGeometry {
  const a = [-H, -H, -H], b = [H, -H, -H], c = [H, -H, H], d = [-H, -H, H], e = [H, H, H];
  const tris = [a, c, b, a, d, c, b, c, e, c, d, e, a, b, e, d, a, e];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  return g;
}

/** A wall panel with a round-topped doorway through it. */
function archGeo(): THREE.BufferGeometry {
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

function barrelGeo(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push(new THREE.Vector2(0.3 + Math.sin(t * Math.PI) * 0.06, -0.45 + t * 0.86));
  }
  return new THREE.LatheGeometry(pts, 16);
}

/** Turn a surface inside out (the inside of a hollow log shows its own wall). */
function inward(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.scale(-1, 1, 1);
  g.computeVertexNormals();
  return g;
}

/** The parts of each piece. */
function partsOf(shape: ShapeId): Part[] {
  switch (shape) {
    case 'cube': return [rbox(0.98, 0.98, 0.98, [0, 0, 0], 'body', 0xffffff, 0.08)];
    case 'slab': return [rbox(0.98, 0.49, 0.98, [0, -0.245, 0])];
    case 'slab_top': return [rbox(0.98, 0.49, 0.98, [0, 0.245, 0])];
    case 'stairs': return [rbox(0.98, 0.49, 0.98, [0, -0.245, 0]), rbox(0.98, 0.49, 0.49, [0, 0.245, 0.245])];
    case 'stairs_top': return [rbox(0.98, 0.49, 0.98, [0, 0.245, 0]), rbox(0.98, 0.49, 0.49, [0, -0.245, 0.245])];
    case 'slope': return [part(wedge(false), 'body', 0xffffff)];
    case 'slope_top': return [part(wedge(true), 'body', 0xffffff)];
    case 'corner': return [part(cornerGeo(), 'body', 0xffffff)];
    case 'pyramid': return [part(new THREE.ConeGeometry(0.69, 0.98, 4, 1), 'body', 0xffffff, [0, 0, 0], [0, Math.PI / 4, 0])];
    case 'dome': return [part(new THREE.SphereGeometry(H, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2), 'body', 0xffffff, [0, BOTTOM, 0], [0, 0, 0], [1, 2, 1])];
    case 'cone': return [cyl(0, 0.47, 0.98, 16, [0, 0, 0])];
    case 'round': return [cyl(H, H, 0.98, 20, [0, 0, 0])];
    case 'pillar': return [rbox(0.82, 0.12, 0.82, [0, -0.43, 0]), cyl(0.3, 0.3, 0.76, 16, [0, 0, 0]), rbox(0.82, 0.12, 0.82, [0, 0.43, 0])];
    case 'post': return [rbox(0.3, 0.98, 0.3, [0, 0, 0], 'body', 0xffffff, 0.04)];
    case 'beam': return [rbox(0.98, 0.3, 0.3, [0, 0.34, 0], 'body', 0xffffff, 0.04)];
    case 'wall': return [rbox(0.98, 0.98, 0.26, [0, 0, 0])];
    case 'fence': return [
      rbox(0.16, 0.9, 0.16, [-0.36, -0.05, 0], 'body', 0xffffff, 0.03), rbox(0.16, 0.9, 0.16, [0.36, -0.05, 0], 'body', 0xffffff, 0.03),
      box(0.98, 0.1, 0.07, [0, 0.16, 0]), box(0.98, 0.1, 0.07, [0, -0.2, 0]),
    ];
    case 'window': return [
      box(0.98, 0.1, 0.2, [0, 0.44, 0]), box(0.98, 0.1, 0.2, [0, -0.44, 0]), box(0.1, 0.78, 0.2, [-0.44, 0, 0]), box(0.1, 0.78, 0.2, [0.44, 0, 0]),
      box(0.05, 0.78, 0.08, [0, 0, 0]), box(0.78, 0.05, 0.08, [0, 0, 0]),
      box(0.78, 0.78, 0.03, [0, 0, 0], 'glass'),
    ];
    case 'arch': return [part(archGeo(), 'body', 0xffffff)];
    case 'door': {
      // an open door on its hinge: it can be walked through
      const panel = box(0.84, 0.94, 0.08, [0.42, 0, 0]);
      const knob = ball(0.045, [0.74, 0, 0.07], 'trim', 0xd9b44a);
      const frame = [box(0.08, 0.98, 0.16, [-0.45, 0, 0], 'trim', WOOD), box(0.08, 0.98, 0.16, [0.45, 0, 0], 'trim', WOOD), box(0.98, 0.08, 0.16, [0, 0.45, 0], 'trim', WOOD)];
      const swing = new THREE.Matrix4().makeTranslation(-0.42, 0, 0).multiply(new THREE.Matrix4().makeRotationY(-1.2));
      for (const p of [panel, knob]) p.geo.applyMatrix4(swing);
      return [panel, knob, ...frame];
    }
    // ----- garden
    case 'flower': return [
      cyl(0.02, 0.02, 0.42, 5, [0, BOTTOM + 0.21, 0], 'trim', STEM), ball(0.07, [0.06, BOTTOM + 0.18, 0], 'trim', LEAF, [1.6, 0.5, 1]),
      ...[0, 1, 2, 3, 4].map((i) => ball(0.07, [Math.cos(i * 1.257) * 0.08, BOTTOM + 0.44, Math.sin(i * 1.257) * 0.08], 'body', 0xffffff, [1, 0.5, 1], 0)),
      ball(0.05, [0, BOTTOM + 0.46, 0], 'trim', 0xf2c14e, [1, 0.6, 1], 0),
    ];
    case 'tulips': return [-0.18, 0, 0.18].flatMap((x, i) => [
      cyl(0.018, 0.018, 0.36 + i * 0.05, 5, [x, BOTTOM + 0.18 + i * 0.025, (i - 1) * 0.1], 'trim', STEM),
      cyl(0.08, 0.05, 0.14, 7, [x, BOTTOM + 0.4 + i * 0.05, (i - 1) * 0.1]),
    ]);
    case 'bush': return [ball(0.3, [0, BOTTOM + 0.3, 0]), ball(0.24, [0.2, BOTTOM + 0.26, 0.1]), ball(0.22, [-0.18, BOTTOM + 0.24, -0.1]), ball(0.2, [0.02, BOTTOM + 0.5, -0.04])];
    case 'sapling': return [cyl(0.05, 0.07, 0.6, 6, [0, BOTTOM + 0.3, 0], 'trim', WOOD), ball(0.26, [0, BOTTOM + 0.72, 0]), ball(0.18, [0.14, BOTTOM + 0.6, 0.06])];
    case 'potted_plant': return [
      cyl(0.2, 0.15, 0.3, 12, [0, BOTTOM + 0.15, 0]), cyl(0.21, 0.21, 0.05, 12, [0, BOTTOM + 0.3, 0]),
      ball(0.16, [0, BOTTOM + 0.45, 0], 'trim', LEAF), ball(0.12, [0.1, BOTTOM + 0.56, 0.05], 'trim', 0x5d9c3f), ball(0.11, [-0.09, BOTTOM + 0.54, -0.06], 'trim', 0x6aa647),
    ];
    case 'mushroom': return [
      cyl(0.07, 0.09, 0.32, 8, [0, BOTTOM + 0.16, 0], 'trim', CREAM),
      part(new THREE.SphereGeometry(0.24, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), 'body', 0xffffff, [0, BOTTOM + 0.3, 0]),
      ball(0.035, [0.1, BOTTOM + 0.47, 0.05], 'trim', 0xffffff, [1, 0.5, 1], 0), ball(0.03, [-0.08, BOTTOM + 0.46, -0.08], 'trim', 0xffffff, [1, 0.5, 1], 0),
    ];
    case 'pumpkin': return [ball(0.28, [0, BOTTOM + 0.22, 0], 'body', 0xffffff, [1.15, 0.8, 1.15]), cyl(0.03, 0.04, 0.12, 6, [0, BOTTOM + 0.48, 0], 'trim', 0x5b6b2a)];
    // ----- home
    case 'moss_nook': return [
      // a hollow log on its side, open to the front (+z), its back end closed; moss over the top, a leaf bed inside
      part(new THREE.CylinderGeometry(0.3, 0.32, 0.8, 14, 1, true), 'body', 0xffffff, [0, BOTTOM + 0.31, 0], [Math.PI / 2, 0, 0]),
      part(inward(new THREE.CylinderGeometry(0.25, 0.27, 0.8, 14, 1, true)), 'trim', 0x5a4128, [0, BOTTOM + 0.31, 0], [Math.PI / 2, 0, 0]),
      part(new THREE.RingGeometry(0.25, 0.31, 14), 'trim', 0xc79a5e, [0, BOTTOM + 0.31, 0.4]),
      cyl(0.3, 0.3, 0.03, 14, [0, BOTTOM + 0.31, -0.4], 'body', 0xffffff, [Math.PI / 2, 0, 0]),
      part(new THREE.SphereGeometry(0.3, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), 'trim', 0x6f9e45, [0, BOTTOM + 0.5, -0.04], [0, 0, 0], [1.08, 0.42, 1.22]),
      box(0.38, 0.05, 0.66, [0, BOTTOM + 0.09, 0.02], 'trim', 0x7b8f3c),
      // a little stone dish of water by the door
      cyl(0.13, 0.11, 0.06, 12, [0.3, BOTTOM + 0.03, 0.4], 'trim', 0x8d8a80),
      cyl(0.1, 0.1, 0.012, 12, [0.3, BOTTOM + 0.066, 0.4], 'trim', 0x5fa8d0),
    ];
    case 'lantern': return [
      box(0.36, 0.05, 0.36, [0, BOTTOM + 0.025, 0], 'trim', IRON), cyl(0.04, 0.2, 0.12, 4, [0, BOTTOM + 0.56, 0], 'trim', IRON, [0, Math.PI / 4, 0]),
      ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => box(0.03, 0.46, 0.03, [x! * 0.15, BOTTOM + 0.28, z! * 0.15], 'trim', IRON)),
      box(0.26, 0.4, 0.26, [0, BOTTOM + 0.27, 0], 'glow'),
    ];
    case 'crate': return [rbox(0.74, 0.74, 0.74, [0, BOTTOM + 0.37, 0], 'body', 0xffffff, 0.03), box(0.06, 0.95, 0.76, [0, BOTTOM + 0.37, 0], 'trim', WOOD, [0, 0, 0.78]), box(0.76, 0.95, 0.06, [0, BOTTOM + 0.37, 0], 'trim', WOOD, [0.78, 0, 0])];
    case 'barrel': return [
      part(barrelGeo(), 'body', 0xffffff, [0, BOTTOM + 0.45, 0]), cyl(0.3, 0.3, 0.02, 16, [0, BOTTOM + 0.89, 0]),
      part(new THREE.TorusGeometry(0.335, 0.02, 4, 20), 'trim', IRON, [0, BOTTOM + 0.22, 0], [Math.PI / 2, 0, 0]),
      part(new THREE.TorusGeometry(0.335, 0.02, 4, 20), 'trim', IRON, [0, BOTTOM + 0.68, 0], [Math.PI / 2, 0, 0]),
    ];
    case 'bench': return [
      box(0.94, 0.07, 0.34, [0, BOTTOM + 0.42, 0]), box(0.94, 0.26, 0.06, [0, BOTTOM + 0.62, 0.16]),
      ...[-0.38, 0.38].map((x) => box(0.07, 0.4, 0.3, [x, BOTTOM + 0.2, 0])),
    ];
    case 'table': return [box(0.9, 0.07, 0.9, [0, BOTTOM + 0.7, 0]), ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => box(0.08, 0.66, 0.08, [x! * 0.36, BOTTOM + 0.33, z! * 0.36]))];
    case 'chair': return [
      box(0.5, 0.06, 0.5, [0, BOTTOM + 0.44, 0]), box(0.5, 0.5, 0.06, [0, BOTTOM + 0.72, 0.22]),
      ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => box(0.06, 0.42, 0.06, [x! * 0.2, BOTTOM + 0.21, z! * 0.2])),
    ];
    case 'rug': return [rbox(0.92, 0.03, 0.66, [0, BOTTOM + 0.015, 0], 'body', 0xffffff, 0.012), box(0.96, 0.02, 0.06, [0, BOTTOM + 0.01, 0.34], 'trim', CREAM), box(0.96, 0.02, 0.06, [0, BOTTOM + 0.01, -0.34], 'trim', CREAM)];
    case 'banner': return [
      cyl(0.03, 0.03, 0.98, 6, [-0.34, 0, 0], 'trim', WOOD), ball(0.05, [-0.34, 0.5, 0], 'trim', 0xd9b44a, [1, 1, 1], 0),
      box(0.56, 0.04, 0.04, [-0.07, 0.4, 0], 'trim', WOOD), box(0.5, 0.62, 0.02, [-0.06, 0.06, 0]),
    ];
    case 'sign': return [box(0.08, 0.6, 0.08, [0, BOTTOM + 0.3, 0], 'trim', WOOD), rbox(0.7, 0.36, 0.06, [0, BOTTOM + 0.7, 0.05], 'body', 0xffffff, 0.02)];
    case 'bookshelf': {
      const books: Part[] = [];
      const colors = [0xc8323c, 0x2f74c0, 0xf5c518, 0x3f8a4d, 0x8158c9, 0xf07c68];
      for (const y of [-0.22, 0.2]) for (let i = 0; i < 6; i++) books.push(box(0.1, 0.26 + (i % 3) * 0.03, 0.26, [-0.3 + i * 0.12, y, -0.02], 'trim', colors[(i + (y > 0 ? 2 : 0)) % colors.length]!));
      return [box(0.92, 0.06, 0.4, [0, 0.46, 0]), box(0.92, 0.06, 0.4, [0, -0.46, 0]), box(0.92, 0.05, 0.4, [0, -0.01, 0]), box(0.06, 0.98, 0.4, [-0.43, 0, 0]), box(0.06, 0.98, 0.4, [0.43, 0, 0]), box(0.92, 0.98, 0.04, [0, 0, 0.18]), ...books];
    }
    case 'birdhouse': return [
      box(0.08, 0.5, 0.08, [0, BOTTOM + 0.25, 0], 'trim', WOOD), rbox(0.36, 0.3, 0.32, [0, BOTTOM + 0.65, 0], 'body', 0xffffff, 0.02),
      part(wedge(false), 'trim', 0xb4553e, [0, BOTTOM + 0.85, -0.09], [0, 0, 0], [0.42, 0.2, 0.2]), part(wedge(false), 'trim', 0xb4553e, [0, BOTTOM + 0.85, 0.09], [0, Math.PI, 0], [0.42, 0.2, 0.2]),
      cyl(0.05, 0.05, 0.02, 10, [0, BOTTOM + 0.68, 0.165], 'trim', 0x2a2a2a, [Math.PI / 2, 0, 0]),
    ];
    case 'bed': return [
      box(0.9, 0.2, 0.96, [0, BOTTOM + 0.2, 0], 'trim', WOOD), box(0.9, 0.5, 0.08, [0, BOTTOM + 0.35, 0.44], 'trim', WOOD),
      box(0.84, 0.1, 0.86, [0, BOTTOM + 0.35, -0.02], 'trim', 0xfafafa), box(0.86, 0.06, 0.6, [0, BOTTOM + 0.42, -0.16]), rbox(0.5, 0.1, 0.2, [0, BOTTOM + 0.44, 0.28], 'trim', 0xffffff, 0.04),
    ];
    case 'clock': return [
      rbox(0.4, 0.98, 0.3, [0, 0, 0], 'body', 0xffffff, 0.03), cyl(0.15, 0.15, 0.02, 18, [0, 0.24, -0.16], 'trim', CREAM, [Math.PI / 2, 0, 0]),
      box(0.02, 0.11, 0.01, [0, 0.28, -0.175], 'trim', 0x222222), box(0.08, 0.02, 0.01, [0.03, 0.24, -0.175], 'trim', 0x222222), cyl(0.06, 0.06, 0.01, 10, [0, -0.16, -0.16], 'trim', 0xd9b44a, [Math.PI / 2, 0, 0]),
    ];
  }
}

const cache = new Map<ShapeId, PieceGeometry>();

/** A piece's geometry, merged per layer (cached; shared by every placed copy). */
export function pieceGeometry(shape: ShapeId): PieceGeometry {
  const hit = cache.get(shape);
  if (hit) return hit;
  const parts = partsOf(shape);
  const out = {} as Record<Layer, THREE.BufferGeometry | null>;
  for (const layer of LAYERS) {
    const mine = parts.filter((p) => p.layer === layer).map((p) => p.geo);
    out[layer] = mine.length ? mergeGeometries(mine, false) : null;
    out[layer]?.computeBoundingSphere();
  }
  cache.set(shape, out);
  return out;
}

const outlines = new Map<ShapeId, THREE.BufferGeometry>();

/** Every layer of a piece in one geometry (for the see-through build preview and drawn icons). Cached. */
export function pieceOutline(shape: ShapeId): THREE.BufferGeometry {
  const hit = outlines.get(shape);
  if (hit) return hit;
  const g = pieceGeometry(shape);
  const all = LAYERS.map((l) => g[l]).filter((x): x is THREE.BufferGeometry => !!x);
  const out = all.length === 1 ? all[0]! : mergeGeometries(all, false);
  outlines.set(shape, out);
  return out;
}

/** Pieces whose body has a colour of its own (a flower is yellow, not the colour of timber). */
export const NATURAL_COLOR: Partial<Record<ShapeId, number>> = {
  flower: 0xf6d44a, tulips: 0xe5533d, bush: 0x4f8f3a, sapling: 0x5d9c3f, mushroom: 0xc4553a, pumpkin: 0xe07b22,
  rug: 0xb8336a, banner: 0x3a4fb8, bed: 0x6c8fe0, lantern: 0xffd27a,
};
/** the lantern's light when it is not painted */
export const WARM_LIGHT = 0xffd27a;

/** Material for a body layer, by how light plays on the material. */
export function bodyMaterial(surface: Surface): THREE.MeshStandardMaterial {
  switch (surface) {
    case 'rough': return new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.97 });
    case 'glossy': return new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32 });
    case 'metal': return new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.55 });
    case 'glass': return new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.45, depthWrite: false });
    case 'glow': return glowMaterial(0.55);
    default: return new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
  }
}

/** Lights up in each copy's own colour (the instance colour also tints the glow). */
export function glowMaterial(intensity = 1.25): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: intensity, roughness: 0.6 });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance *= vColor.rgb;\n#endif');
  };
  m.customProgramCacheKey = () => `glow-${intensity}`;
  return m;
}

export const trimMaterial = (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.8 });
export const glassMaterial = (): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color: 0xd6f1fb, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35, depthWrite: false });
