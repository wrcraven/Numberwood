/**
 * The water wheel and its waterworks (PROTOTYPE art, original): the wheel and
 * the mill hut, the tank whose overflow pours down a chute onto the wheel's
 * downstream side, the raised channel with a gate over each of three equal
 * troughs, and a garden bed behind each trough.
 *
 * Everything shown comes from the game's WheelView: the tank and trough
 * levels are the units the flow model says they hold (a marker lights on a
 * trough for every unit it has), and the wheel turns backward until the water
 * is shared. When the share happens while it is on screen, the change plays
 * out over a few seconds: the gates lift, water runs along the channel into
 * the troughs, the spill stops, the wheel slows and turns the right way, the
 * plants lift their heads. After a reload it is simply already so.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BANK, MILL_HUT, PULSE, WATERWORKS, WHEEL } from '../content/woodland.ts';

/** What the game says about the wheel (see Game.wheelView). */
export interface WheelFrame {
  readonly fixed: boolean;
  readonly tank: number;
  readonly troughs: readonly number[];
  readonly shares: readonly number[];
}

export interface Waterworks {
  readonly group: THREE.Group;
  /** the wheel's hub, for the camera's look when it turns around */
  readonly hub: THREE.Vector3;
  update(w: WheelFrame, t: number, dt: number, reducedMotion: boolean): void;
  /** test hook: what is drawn right now */
  state(): { wheelSpeed: number; tankUnits: number; troughUnits: number[]; litMarkers: number; spill: boolean; pulses: number; droop: number };
}

const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...extra });

/** Give a geometry one flat colour (so differently coloured parts can be merged into one mesh). */
function tint(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/** Move (and turn) a geometry in place. */
function put(g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s: readonly [number, number, number] = [1, 1, 1]): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(...s));
  return g.applyMatrix4(m);
}

const merged = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  // some primitives come indexed and some not: merge them all as plain triangles
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)), false);
  if (!g) throw new Error('waterworks: could not merge parts');
  return g;
};

const vertexColored = (extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, ...extra });

const WOOD = 0x8b5e34;
const WOOD_LIGHT = 0x9c6b3c;
const WOOD_DARK = 0x5e4229;
const IRON = 0x5b5e63;
const WATER = 0x4aa3c9;

/** rad/s: backward while the spill pushes the wheel's downstream side down; with the stream once it stops */
const SPEED_BACKWARD = -0.42;
const SPEED_FORWARD = 0.5;
/** seconds the share takes to play out on screen */
const FILL_SECONDS = 3.5;

const easeInOut = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

// ---------------------------------------------------------------------------
// the parts

function wheelRotor(): THREE.Group {
  const rotor = new THREE.Group();
  rotor.name = 'wheel-rotor';
  const frame: THREE.BufferGeometry[] = [];
  for (const z of [0, 0.6]) frame.push(tint(put(new THREE.TorusGeometry(WHEEL.radius, 0.09, 6, 24), 0, 0, z), WOOD));
  const paddles: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    frame.push(tint(put(new THREE.BoxGeometry(0.08, WHEEL.radius * 2, 0.08), 0, 0, 0.3, 0, 0, a), WOOD));
    paddles.push(tint(put(new THREE.BoxGeometry(0.5, 0.08, 0.7), Math.cos(a) * WHEEL.radius, Math.sin(a) * WHEEL.radius, 0.3, 0, 0, a + Math.PI / 2), WOOD_LIGHT));
  }
  frame.push(tint(put(new THREE.CylinderGeometry(0.2, 0.2, 0.7, 10), 0, 0, 0.3, Math.PI / 2), WOOD_DARK));
  const mesh = new THREE.Mesh(merged([...frame, ...paddles]), vertexColored());
  mesh.castShadow = true;
  mesh.name = 'wheel';
  rotor.add(mesh);
  rotor.position.set(WHEEL.x, WHEEL.y, WHEEL.z - 0.3);
  return rotor;
}

/** The mill hut over the wheel's axle: three cells by three, its door on the north side (the old ash tree stands by the west wall). */
function millHut(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'mill-hut';
  const [x0, z0] = MILL_HUT.min;
  const [x1, z1] = MILL_HUT.max;
  const cx = (x0 + x1 + 1) / 2, cz = (z0 + z1 + 1) / 2;
  const w = x1 - x0 + 1, d = z1 - z0 + 1, h = MILL_HUT.height;
  const walls = new THREE.Mesh(merged([
    tint(put(new THREE.BoxGeometry(w, h, d), cx, BANK + h / 2, cz), 0xd9c7a1),
    // corner posts and a sill
    ...[[x0, z0], [x1 + 1, z0], [x0, z1 + 1], [x1 + 1, z1 + 1]].map(([px, pz]) => tint(put(new THREE.BoxGeometry(0.16, h, 0.16), px!, BANK + h / 2, pz!), WOOD)),
    tint(put(new THREE.BoxGeometry(w + 0.1, 0.14, d + 0.1), cx, BANK + 0.07, cz), WOOD_DARK),
    // the door (north) and a little window looking at the wheel (south)
    tint(put(new THREE.BoxGeometry(0.75, 1.3, 0.05), cx, BANK + 0.65, z1 + 1.01), 0x6b4428),
    tint(put(new THREE.SphereGeometry(0.04, 6, 4), cx + 0.25, BANK + 0.65, z1 + 1.05), 0xd9b25a),
    tint(put(new THREE.BoxGeometry(0.6, 0.5, 0.05), cx + 0.6, BANK + 1.25, z0 - 0.01), 0x3b4a5a),
    tint(put(new THREE.BoxGeometry(0.7, 0.07, 0.08), cx + 0.6, BANK + 0.98, z0 - 0.02), WOOD),
  ]), vertexColored());
  walls.castShadow = true;
  walls.receiveShadow = true;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, d) / 2 + 0.35, 1.5, 4), std(0x7f5a3a));
  roof.position.set(cx, BANK + h + 0.75, cz);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.6, 8), std(WOOD_DARK));
  axle.rotation.x = Math.PI / 2;
  axle.position.set(WHEEL.x, WHEEL.y, 19.5);
  axle.castShadow = true;
  g.add(walls, roof, axle);
  return g;
}

interface TankParts {
  group: THREE.Group;
  water: THREE.Mesh;
  float: THREE.Mesh;
  /** water level y for 0 and for every unit stored */
  y0: number;
  y12: number;
}

/** The tank: banded staves, a gauge with a mark for each of its 12 units, the inventor's note, the water inside. */
function tank(source: number): TankParts {
  const g = new THREE.Group();
  g.name = 'tank';
  const t = WATERWORKS.tank;
  const cx = (t.min[0] + t.max[0] + 1) / 2, cz = (t.min[1] + t.max[1] + 1) / 2;
  const r = 0.95, h = 2.6;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.97, h, 20, 1, true), std(0x9a6a3c, { side: THREE.DoubleSide }));
  body.position.set(cx, BANK + h / 2, cz);
  body.castShadow = true;
  body.receiveShadow = true;
  const front = cz + r + 0.02;
  const trim = new THREE.Mesh(merged([
    tint(put(new THREE.TorusGeometry(r + 0.02, 0.035, 5, 24), cx, BANK + 0.45, cz, Math.PI / 2), IRON),
    tint(put(new THREE.TorusGeometry(r + 0.02, 0.035, 5, 24), cx, BANK + h - 0.35, cz, Math.PI / 2), IRON),
    tint(put(new THREE.CircleGeometry(r * 0.97, 20), cx, BANK + 0.04, cz, -Math.PI / 2), 0x6f4a2a),
    // the gauge: a board with a notch for every unit the tank holds
    tint(put(new THREE.BoxGeometry(0.2, h - 0.5, 0.04), cx - 0.45, BANK + h / 2, front - 0.06), 0xe8dcc0),
    ...Array.from({ length: source + 1 }, (_, i) => tint(put(new THREE.BoxGeometry(i % 4 === 0 ? 0.16 : 0.1, 0.018, 0.02), cx - 0.45, BANK + 0.3 + (i / source) * (h - 0.6), front - 0.03), 0x3a3028)),
    // the inventor's note, pinned on: "Efficiency improvement! All gates shut."
    tint(put(new THREE.BoxGeometry(0.34, 0.26, 0.02), cx + 0.2, BANK + 1.55, front - 0.02, 0, 0, 0.06), 0xfaf6e8),
    tint(put(new THREE.BoxGeometry(0.22, 0.02, 0.01), cx + 0.2, BANK + 1.6, front, 0, 0, 0.06), 0x6a5a4a),
    tint(put(new THREE.BoxGeometry(0.18, 0.02, 0.01), cx + 0.2, BANK + 1.53, front, 0, 0, 0.06), 0x6a5a4a),
  ]), vertexColored());
  trim.castShadow = true;
  const water = new THREE.Mesh(new THREE.CircleGeometry(r * 0.95, 20), std(WATER, { transparent: true, opacity: 0.88, roughness: 0.15 }));
  water.rotation.x = -Math.PI / 2;
  water.name = 'tank-water';
  const float = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.06), std(0xe0574f, { emissive: 0x7a1d12, emissiveIntensity: 0.4 }));
  float.name = 'tank-gauge';
  g.add(body, trim, water, float);
  const y0 = BANK + 0.3, y12 = BANK + h - 0.3;
  water.position.set(cx, y12, cz);
  float.position.set(cx - 0.45, y12, front);
  return { group: g, water, float, y0, y12 };
}

interface SpillParts {
  group: THREE.Group;
  ribbon: THREE.Mesh;
  fall: THREE.Mesh;
  drops: THREE.InstancedMesh;
  path: THREE.CurvePath<THREE.Vector3>;
}

/** The overflow: from the brim, down a short chute, onto the paddles on the wheel's downstream side. */
function spill(): SpillParts {
  const g = new THREE.Group();
  g.name = 'spill';
  const t = WATERWORKS.tank;
  const lip = new THREE.Vector3(t.min[0] + 0.12, BANK + 2.5, 19.55);
  const end = new THREE.Vector3(WHEEL.x + 1.55, BANK + 1.95, WHEEL.z + 0.02);
  const hit = new THREE.Vector3(end.x, WHEEL.y + 1.05, end.z);
  const len = lip.distanceTo(end);
  const chute = new THREE.Group();
  chute.position.copy(lip).lerp(end, 0.5);
  chute.lookAt(end);
  chute.add(new THREE.Mesh(merged([
    tint(new THREE.BoxGeometry(0.34, 0.05, len + 0.1), WOOD),
    tint(put(new THREE.BoxGeometry(0.04, 0.14, len + 0.1), -0.17, 0.07, 0), WOOD_DARK),
    tint(put(new THREE.BoxGeometry(0.04, 0.14, len + 0.1), 0.17, 0.07, 0), WOOD_DARK),
  ]), vertexColored()));
  const waterMat = std(WATER, { transparent: true, opacity: 0.75, roughness: 0.1, emissive: 0x1d4f66, emissiveIntensity: 0.25 });
  const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, len), waterMat);
  ribbon.position.y = 0.05;
  chute.add(ribbon);
  // a prop under the chute, down to the bank
  const prop = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, lip.y - BANK, 5), std(WOOD_DARK));
  prop.position.set(lip.x - 0.25, (lip.y + BANK) / 2 - 0.1, lip.z - 0.35);
  const fall = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, end.y - hit.y, 8, 1, true), waterMat);
  fall.position.set(end.x, (end.y + hit.y) / 2, end.z);
  const path = new THREE.CurvePath<THREE.Vector3>();
  path.add(new THREE.LineCurve3(lip.clone().setY(lip.y + 0.07), end.clone().setY(end.y + 0.05)));
  path.add(new THREE.LineCurve3(end.clone().setY(end.y + 0.05), hit));
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 6, 4), waterMat, 9);
  drops.name = 'spill-drops';
  drops.frustumCulled = false;
  g.add(chute, prop, fall, drops);
  return { group: g, ribbon, fall, drops, path };
}

interface ChannelParts {
  group: THREE.Group;
  /** the water running along the channel while the gates are open */
  flow: THREE.Mesh;
  boards: THREE.Mesh[];
  falls: THREE.Mesh[];
  water: THREE.Mesh[];
  /** one per unit of each trough's share: lit when that unit has arrived */
  markers: THREE.InstancedMesh;
  markerCount: number;
}

/** The raised channel from the tank, a gate over each trough, and the three troughs (two cells long, all the same size). */
function channelAndTroughs(shares: readonly number[]): ChannelParts {
  const g = new THREE.Group();
  g.name = 'channel';
  const f = WATERWORKS.flume;
  const x0 = WATERWORKS.tank.max[0] + 0.95, x1 = f.x1 + 1;
  const zc = f.z + 0.5, yb = f.y + 0.05;
  const len = x1 - x0, mid = (x0 + x1) / 2;
  const tz = WATERWORKS.troughZ + 0.5;
  const parts: THREE.BufferGeometry[] = [
    tint(put(new THREE.BoxGeometry(len, 0.06, 0.5), mid, yb, zc), WOOD),
    tint(put(new THREE.BoxGeometry(len, 0.3, 0.05), mid, yb + 0.15, zc - 0.25), WOOD_DARK),
    tint(put(new THREE.BoxGeometry(len, 0.3, 0.05), mid, yb + 0.15, zc + 0.25), WOOD_DARK),
    tint(put(new THREE.BoxGeometry(0.05, 0.3, 0.5), x1, yb + 0.15, zc), WOOD_DARK),
  ];
  // posts down to the bank, between the troughs
  for (const px of [x0 + 0.4, ...WATERWORKS.troughs.slice(1).map((t) => t.x - 0.5), x1 - 0.1]) {
    for (const dz of [-0.22, 0.22]) parts.push(tint(put(new THREE.BoxGeometry(0.09, yb - BANK, 0.09), px, (yb + BANK) / 2, zc + dz), WOOD_DARK));
  }
  // the troughs: open boxes, the same size, each with a row of unit markers on the side that faces the gardens
  for (const t of WATERWORKS.troughs) {
    const cx = t.x + 1;
    parts.push(
      tint(put(new THREE.BoxGeometry(1.8, 0.06, 0.72), cx, BANK + 0.05, tz), WOOD),
      tint(put(new THREE.BoxGeometry(1.8, 0.55, 0.06), cx, BANK + 0.3, tz - 0.33), WOOD_LIGHT),
      tint(put(new THREE.BoxGeometry(1.8, 0.55, 0.06), cx, BANK + 0.3, tz + 0.33), WOOD_LIGHT),
      tint(put(new THREE.BoxGeometry(0.06, 0.55, 0.72), cx - 0.87, BANK + 0.3, tz), WOOD_LIGHT),
      tint(put(new THREE.BoxGeometry(0.06, 0.55, 0.72), cx + 0.87, BANK + 0.3, tz), WOOD_LIGHT),
      // dry bed of the trough (shows until water covers it)
      tint(put(new THREE.BoxGeometry(1.68, 0.02, 0.6), cx, BANK + 0.09, tz), 0xc8ad7f),
      // the spout from the channel down to the trough, and the gate frame on the channel
      tint(put(new THREE.BoxGeometry(0.2, 0.04, 0.7), cx, yb - 0.17, zc + 0.5, 0.75), WOOD),
      tint(put(new THREE.BoxGeometry(0.05, 0.62, 0.05), cx - 0.18, yb + 0.31, zc + 0.27), WOOD_DARK),
      tint(put(new THREE.BoxGeometry(0.05, 0.62, 0.05), cx + 0.18, yb + 0.31, zc + 0.27), WOOD_DARK),
      tint(put(new THREE.BoxGeometry(0.42, 0.05, 0.07), cx, yb + 0.62, zc + 0.27), WOOD_DARK),
      tint(put(new THREE.TorusGeometry(0.09, 0.018, 4, 10), cx, yb + 0.74, zc + 0.27), IRON),
    );
  }
  const frame = new THREE.Mesh(merged(parts), vertexColored());
  frame.castShadow = true;
  frame.receiveShadow = true;
  const waterMat = std(WATER, { transparent: true, opacity: 0.85, roughness: 0.12, emissive: 0x1d4f66, emissiveIntensity: 0.2 });
  const flow = new THREE.Mesh(new THREE.BoxGeometry(len - 0.1, 0.12, 0.4), waterMat);
  flow.position.set(mid, yb + 0.09, zc);
  flow.name = 'channel-water';
  const boards: THREE.Mesh[] = [], falls: THREE.Mesh[] = [], water: THREE.Mesh[] = [];
  const boardMat = std(WOOD_LIGHT);
  const markerSpots: [number, number, number][] = [];
  WATERWORKS.troughs.forEach((t, i) => {
    const cx = t.x + 1;
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.05), boardMat);
    board.position.set(cx, yb + 0.2, zc + 0.27);
    board.name = `gate-${i}`;
    board.castShadow = true;
    boards.push(board);
    const fall = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, yb - 0.25 - BANK, 8, 1, true), waterMat);
    fall.position.set(cx, (yb - 0.25 + BANK + 0.2) / 2, tz - 0.2);
    fall.visible = false;
    falls.push(fall);
    const w = new THREE.Mesh(new THREE.BoxGeometry(1.66, 1, 0.58), waterMat);
    w.name = `trough-water-${i}`;
    w.visible = false;
    water.push(w);
    const n = shares[i] ?? 0;
    for (let k = 0; k < n; k++) markerSpots.push([cx - 0.6 + (1.2 * (k + 0.5)) / n, BANK + 0.42, tz + 0.37]);
  });
  const markers = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 10), std(0xffffff, { roughness: 0.5 }), markerSpots.length);
  markers.name = 'trough-markers';
  const m = new THREE.Matrix4();
  markerSpots.forEach(([x, y, z], i) => {
    markers.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), new THREE.Vector3(1, 1, 1)));
    markers.setColorAt(i, new THREE.Color(0x8f7d62));
  });
  g.add(frame, flow, markers, ...boards, ...falls, ...water);
  return { group: g, flow, boards, falls, water, markers, markerCount: markerSpots.length };
}

interface Crop {
  mesh: THREE.InstancedMesh;
  /** where each plant stands, and a little turn of its own */
  spots: { x: number; z: number; turn: number; scale: number }[];
}

/** One merged, vertex-coloured plant per crop: carrots, cabbages, sunflowers (all original, simple shapes). */
function plantGeometry(crop: (typeof WATERWORKS.crops)[number]): THREE.BufferGeometry {
  const leaf = 0x5f9e3c, dark = 0x3f7d36;
  if (crop === 'carrots') {
    return merged([
      tint(put(new THREE.ConeGeometry(0.07, 0.09, 6), 0, 0.03, 0, Math.PI), 0xe07a2e),
      ...[0, 1, 2, 3, 4].map((i) => tint(put(new THREE.ConeGeometry(0.035, 0.38, 4), Math.cos(i * 1.26) * 0.05, 0.22, Math.sin(i * 1.26) * 0.05, Math.sin(i * 1.26) * 0.35, 0, -Math.cos(i * 1.26) * 0.35), i % 2 ? leaf : dark)),
    ]);
  }
  if (crop === 'cabbages') {
    return merged([
      tint(put(new THREE.IcosahedronGeometry(0.16, 1), 0, 0.15, 0, 0, 0, 0, [1, 0.85, 1]), 0x9ccf6a),
      ...[0, 1, 2, 3].map((i) => tint(put(new THREE.SphereGeometry(0.15, 7, 4), Math.cos(i * 1.57 + 0.4) * 0.13, 0.08, Math.sin(i * 1.57 + 0.4) * 0.13, 0, 0, 0, [1, 0.35, 0.8]), leaf)),
    ]);
  }
  // sunflowers: a tall stalk, two leaves, a big yellow head facing south-west (toward the sun)
  return merged([
    tint(put(new THREE.CylinderGeometry(0.025, 0.035, 0.95, 5), 0, 0.47, 0), dark),
    tint(put(new THREE.SphereGeometry(0.1, 6, 4), 0.09, 0.4, 0, 0, 0, 0.5, [1.3, 0.25, 0.7]), leaf),
    tint(put(new THREE.SphereGeometry(0.1, 6, 4), -0.09, 0.6, 0, 0, 0, -0.5, [1.3, 0.25, 0.7]), leaf),
    tint(put(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 14), 0, 0.98, -0.04, Math.PI / 2 - 0.35, 0, 0), 0xf2c43a),
    tint(put(new THREE.CylinderGeometry(0.09, 0.09, 0.045, 12), 0, 0.98, -0.06, Math.PI / 2 - 0.35, 0, 0), 0x6b4423),
  ]);
}

function gardens(): { group: THREE.Group; crops: Crop[]; material: THREE.MeshStandardMaterial } {
  const g = new THREE.Group();
  g.name = 'gardens';
  // one material for all the plants: dry plants turn a tired yellow-brown (it multiplies their own colours)
  const material = vertexColored({ roughness: 0.85 });
  const crops: Crop[] = [];
  WATERWORKS.troughs.forEach((t, i) => {
    const crop = WATERWORKS.crops[i]!;
    const spots: Crop['spots'] = [];
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        const j = row * 3 + col;
        // sunflowers all look south-west, toward the sun; the rest face any way
        spots.push({ x: t.x + 0.36 + col * 0.64, z: WATERWORKS.bedZ[0] + 0.45 + row * 1.0, turn: crop === 'sunflowers' ? 0.5 + ((j * 0.37) % 0.3) : j * 1.7, scale: 0.9 + ((j * 0.13) % 0.25) });
      }
    }
    const mesh = new THREE.InstancedMesh(plantGeometry(crop), material, spots.length);
    mesh.name = `crop-${crop}`;
    mesh.castShadow = true;
    crops.push({ mesh, spots });
    g.add(mesh);
  });
  // a low edging of stones round each bed
  const edging: THREE.BufferGeometry[] = [];
  for (const t of WATERWORKS.troughs) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      edging.push(tint(put(new THREE.DodecahedronGeometry(0.09, 0), t.x + 1 + Math.cos(a) * 0.98, BANK + 0.04, WATERWORKS.bedZ[0] + 1 + Math.sin(a) * 0.98, a, a, 0, [1, 0.6, 1]), 0x9a9286));
    }
  }
  const stones = new THREE.Mesh(merged(edging), vertexColored());
  stones.receiveShadow = true;
  g.add(stones);
  return { group: g, crops, material };
}

// ---------------------------------------------------------------------------

/** The device's numbers: the units its tank stores and each trough's share. */
export function buildWaterworks(device: { readonly source: number; readonly shares: readonly number[] }): Waterworks {
  const { source, shares } = device;
  const group = new THREE.Group();
  group.name = 'waterworks';
  const rotor = wheelRotor();
  const hut = millHut();
  const tk = tank(source);
  const sp = spill();
  const ch = channelAndTroughs(shares);
  const gd = gardens();
  const pulse = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40), new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  pulse.rotation.x = -Math.PI / 2;
  pulse.position.set(PULSE.x, 1.42, PULSE.z);
  pulse.name = 'pulse-ring';
  group.add(rotor, hut, tk.group, sp.group, ch.group, gd.group, pulse);

  const hub = new THREE.Vector3(WHEEL.x, WHEEL.y, WHEEL.z);
  // animation state
  let angle = 0.3;
  let speed = SPEED_BACKWARD;
  let lastFixed: boolean | null = null;
  /** seconds since the share happened on screen (Infinity: it was already done when the woods loaded) */
  let since = Infinity;
  let lastPulse = -1;
  let pulses = 0;
  const seen = { tankUnits: 0, troughUnits: [0, 0, 0], litMarkers: 0, spill: false, droop: 1 };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const lit = new THREE.Color(0x7fd0ff), unlit = new THREE.Color(0x8f7d62);
  const healthy = new THREE.Color(0xffffff), thirsty = new THREE.Color(0xc9b27a);
  let lastDroop = -1;

  const placePlants = (droop: number) => {
    if (Math.abs(droop - lastDroop) < 0.002) return;
    lastDroop = droop;
    for (const c of gd.crops) {
      c.spots.forEach((s, i) => {
        e.set(droop * (0.55 + (i % 3) * 0.08), s.turn, droop * 0.25 * (i % 2 ? 1 : -1));
        m.compose(v.set(s.x, BANK, s.z), q.setFromEuler(e), sc.setScalar(s.scale * (1 - droop * 0.12)));
        c.mesh.setMatrixAt(i, m);
      });
      c.mesh.instanceMatrix.needsUpdate = true;
    }
    gd.material.color.copy(healthy).lerp(thirsty, droop);
  };

  return {
    group,
    hub,
    update(w, t, dt, reducedMotion) {
      if (lastFixed === null) since = w.fixed ? Infinity : 0;
      else if (w.fixed && !lastFixed) since = 0;
      lastFixed = w.fixed;
      if (w.fixed) since += dt;
      // the share plays out over a few seconds (or at once with reduced motion, or when it was already done)
      const k = !w.fixed ? 0 : reducedMotion ? 1 : easeInOut(since / FILL_SECONDS);
      const flowing = w.fixed && !reducedMotion && since < FILL_SECONDS + 0.8;

      // the pulse: a ring on the water and a shudder through the wheel, every few seconds, fixed or not
      const n = Math.floor(t / PULSE.period);
      if (n !== lastPulse) {
        lastPulse = n;
        pulses += 1;
      }
      const age = t % PULSE.period;
      const ringK = Math.min(1, age / 1.8);
      (pulse.material as THREE.MeshBasicMaterial).opacity = age < 1.8 ? 0.65 * (1 - ringK) : 0;
      pulse.scale.setScalar(reducedMotion ? 1.6 : 0.35 + ringK * 2.6);

      // the wheel: backward while the spill pushes it, slowing, then turning with the stream once the water is shared
      const target = w.fixed ? SPEED_FORWARD : SPEED_BACKWARD;
      if (since === Infinity) speed = target;
      else speed += (target - speed) * Math.min(1, dt * 0.9);
      const hitch = reducedMotion ? 1 : 1 - 0.85 * Math.exp(-age * 7);
      angle += speed * hitch * dt * (reducedMotion ? 0.5 : 1);
      rotor.rotation.z = angle;
      rotor.position.y = WHEEL.y + (reducedMotion ? 0 : Math.exp(-age * 9) * 0.03 * Math.sin(age * 70));

      // the tank empties into the troughs; the gauge's float follows the water
      const tankUnits = w.fixed ? source - (source - w.tank) * k : w.tank;
      const ty = tk.y0 + ((tk.y12 - tk.y0) * tankUnits) / source;
      tk.water.position.y = ty;
      tk.water.visible = tankUnits > 0.05;
      tk.float.position.y = ty;
      seen.tankUnits = tankUnits;

      // the spill: pouring while the tank is brim full, stopping as it drains
      const spilling = !w.fixed || (!reducedMotion && since < 1.2);
      sp.ribbon.visible = spilling;
      sp.fall.visible = spilling;
      sp.drops.visible = spilling && !reducedMotion;
      seen.spill = spilling;
      if (sp.drops.visible) {
        for (let i = 0; i < sp.drops.count; i++) {
          const u = (t * 0.9 + i / sp.drops.count) % 1;
          sp.path.getPointAt(u, v);
          sp.drops.setMatrixAt(i, m.makeTranslation(v.x + Math.sin(i * 3.1 + t * 5) * 0.03, v.y, v.z));
        }
        sp.drops.instanceMatrix.needsUpdate = true;
      }

      // gates lift when the water is shared; water runs along the channel and drops into each trough
      for (const b of ch.boards) b.position.y = WATERWORKS.flume.y + 0.25 + (w.fixed ? Math.min(1, reducedMotion ? 1 : since / 0.5) * 0.3 : 0);
      ch.flow.visible = flowing;
      if (flowing) (ch.flow.material as THREE.MeshStandardMaterial).opacity = 0.85 * Math.min(1, since * 3) * Math.min(1, (FILL_SECONDS + 0.8 - since) * 2);
      for (const f of ch.falls) f.visible = flowing && since > 0.25;
      let markerIndex = 0, litCount = 0;
      ch.water.forEach((wm, i) => {
        const share = w.shares[i] ?? 1;
        const units = (w.troughs[i] ?? 0) * (w.fixed ? k : 1);
        seen.troughUnits[i] = units;
        const h = Math.max(0.001, (0.36 * units) / Math.max(1, share));
        wm.visible = units > 0.02;
        const tx = WATERWORKS.troughs[i]!.x + 1;
        wm.scale.set(1, h, 1);
        wm.position.set(tx, BANK + 0.08 + h / 2, WATERWORKS.troughZ + 0.5);
        for (let u = 0; u < share; u++, markerIndex++) {
          const on = units >= u + 0.999;
          if (on) litCount++;
          ch.markers.setColorAt(markerIndex, on ? lit : unlit);
        }
      });
      if (ch.markers.instanceColor) ch.markers.instanceColor.needsUpdate = true;
      seen.litMarkers = litCount;

      // the gardens drink: the plants lift their heads a little after the water arrives
      const droop = !w.fixed ? 1 : reducedMotion || since === Infinity ? 0 : 1 - easeInOut((since - 1.5) / 3);
      seen.droop = droop;
      placePlants(droop);
    },
    state: () => ({ wheelSpeed: speed, tankUnits: seen.tankUnits, troughUnits: [...seen.troughUnits], litMarkers: seen.litMarkers, spill: seen.spill, pulses, droop: seen.droop }),
  };
}
