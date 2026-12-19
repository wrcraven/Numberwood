/**
 * Procedural prototype art kit (original, no external assets): terrain,
 * trees, the inventor's hollow-tree workshop, the broken crossing, the
 * water wheel, plot markers and the player's animal. Marked PROTOTYPE in
 * STATUS until replaced by a reviewed art pass.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { populateAvatar } from './avatar.ts';
import type { Appearance } from '../domain/avatar/appearance.ts';
import { cellNoise } from '../domain/math/rng.ts';
import { DIRS, terrainFaces, type Face, type Surface } from '../domain/world/mesher.ts';
import { columnKey, forEachColumn, groundHeight, type Region } from '../domain/world/region.ts';
import type { NpcDef, StoryDefs } from '../domain/narrative/story.ts';
import {
  BANK, BRIDGE_POSTS, PATH_COLUMNS, PLOT, PLOT_SIGN, PONDS, STREAM_MAX_Z, STREAM_MIN_Z, TREES, WILD_BUSHES, WILD_ROCKS, WORKSHOP, OLD_FIELDS, isMeadowColumn, isRemovableTree,
  sceneryId, surfaceAt, treeScale,
} from '../content/woodland.ts';
import { WHEEL_DEVICE } from '../content/devices.ts';
import { buildWaterworks, type Waterworks } from './waterworks.ts';
import { buildRegulator, type Regulator } from './regulator.ts';
import { buildStation, type Station } from './station.ts';
import { buildOrchard, type Orchard } from './orchard.ts';
import { buildGrassland, type Grassland } from './grassland.ts';
import { buildOldFields, type OldFields } from './oldFields.ts';
import { carvedMark } from './mark.ts';

const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...extra });

// ---------------------------------------------------------------------------
// Terrain

const SURFACE_COLORS: Record<Surface, readonly [number, number]> = {
  grass: [0x86b955, 0x9cc860],
  plot: [0x9b7a4e, 0xa98757],
  meadow: [0x9ccc62, 0xa8d46c],
  path: [0xcdb184, 0xd8bd90],
  sand: [0xe2cf9c, 0xd6c18c],
  forest: [0x6f9e45, 0x7aa94d],
  soil: [0x8a6a46, 0x7c5d3c],
  rock: [0x9a9286, 0x8a8377],
  stone: [0x8f8b80, 0x7f7b71],
  streambed: [0xbfae86, 0xa99a76],
};

/** corner offsets for each face, counter-clockwise seen from outside */
const FACE_CORNERS: Record<Face['dir'], readonly (readonly [number, number, number])[]> = {
  px: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]],
  nx: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
  py: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]],
  ny: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
  pz: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
  nz: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
};

/** The ground, in square chunks: only the chunks near the camera are drawn (the haze hides the rest). */
export interface Terrain {
  group: THREE.Group;
  /** draw only the chunks within sight of this point */
  near(at: THREE.Vector3): void;
  /** the chunks drawn now (for picking a build spot) */
  pickables(): THREE.Object3D[];
}
const TERRAIN_CHUNK = 32;
/** beyond this (from the camera's target) the fog has swallowed everything */
export const SIGHT_RANGE = 104;

function terrainChunk(region: Region, x0: number, z0: number, mat: THREE.Material): THREE.Mesh | null {
  const faces = terrainFaces(region, { top: (x, z) => surfaceAt(x, z) }, { x0, z0, x1: x0 + TERRAIN_CHUNK - 1, z1: z0 + TERRAIN_CHUNK - 1 });
  if (!faces.length) return null;
  const pos = new Float32Array(faces.length * 4 * 3);
  const nor = new Float32Array(faces.length * 4 * 3);
  const col = new Float32Array(faces.length * 4 * 3);
  const idx = new Uint32Array(faces.length * 6);
  const c = new THREE.Color();
  const c2 = new THREE.Color();
  faces.forEach((f, i) => {
    const [x, y, z] = f.cell;
    const [a, b] = SURFACE_COLORS[f.surface];
    const n = cellNoise(x, y, z, 7);
    c.setHex(a).lerp(c2.setHex(b), n);
    if (f.surface === 'plot' && (x + z) % 2 === 0) c.multiplyScalar(0.94); // tilled rows
    if (f.surface === 'meadow' && f.dir === 'py' && Math.floor(z / 2) % 2 === 0) c.multiplyScalar(0.93); // mown stripes mark the builder's meadow
    if (f.dir !== 'py') c.multiplyScalar(f.dir === 'ny' ? 0.6 : Math.min(1.05, 0.82 + 0.05 * y));
    const d = DIRS[f.dir];
    FACE_CORNERS[f.dir].forEach((k, j) => {
      const o = (i * 4 + j) * 3;
      pos[o] = x + k[0]; pos[o + 1] = y + k[1]; pos[o + 2] = z + k[2];
      nor[o] = d[0]; nor[o + 1] = d[1]; nor[o + 2] = d[2];
      // soft vertical gradient on sides so cliffs read as earth, not boxes
      const shade = f.dir === 'py' ? 1 : 0.9 + 0.1 * k[1];
      col[o] = c.r * shade; col[o + 1] = c.g * shade; col[o + 2] = c.b * shade;
    });
    const v = i * 4;
    idx.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  mesh.name = `terrain-${x0},${z0}`;
  return mesh;
}

export function buildTerrain(region: Region): Terrain {
  const group = new THREE.Group();
  group.name = 'terrain';
  const mat = std(0xffffff, { vertexColors: true, roughness: 0.95 });
  const chunks: { mesh: THREE.Mesh; box: THREE.Box3 }[] = [];
  for (let z0 = region.origin[1]; z0 < region.origin[1] + region.size[2]; z0 += TERRAIN_CHUNK) {
    for (let x0 = region.origin[0]; x0 < region.origin[0] + region.size[0]; x0 += TERRAIN_CHUNK) {
      const mesh = terrainChunk(region, x0, z0, mat);
      if (!mesh) continue;
      chunks.push({ mesh, box: mesh.geometry.boundingBox!.clone() });
      group.add(mesh);
    }
  }
  return {
    group,
    near(at) {
      for (const ch of chunks) ch.mesh.visible = ch.box.distanceToPoint(at) < SIGHT_RANGE;
    },
    pickables: () => chunks.filter((ch) => ch.mesh.visible).map((ch) => ch.mesh),
  };
}

// ---------------------------------------------------------------------------
// Water

export interface Water {
  mesh: THREE.Object3D;
  update(t: number, animate: boolean): void;
}

/**
 * The stream (across the whole region) and the pond: rippling planes at the
 * water surface. The banks stand above them, so a plane can be a simple
 * rectangle; whatever lies under the banks is hidden.
 */
export function buildWater(region: Region): Water {
  const group = new THREE.Group();
  group.name = 'water';
  const mat = std(0x4aa3c9, { transparent: true, opacity: 0.82, roughness: 0.15, metalness: 0.05 });
  const ripples: { geo: THREE.BufferGeometry; base: Float32Array; stream: boolean }[] = [];
  const plane = (x0: number, z0: number, w: number, d: number, perCell: number, stream: boolean) => {
    const geo = new THREE.PlaneGeometry(w, d, Math.ceil(w * perCell), Math.ceil(d * perCell));
    geo.rotateX(-Math.PI / 2);
    geo.translate(x0 + w / 2, region.waterSurfaceY, z0 + d / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
    ripples.push({ geo, base: Float32Array.from(geo.attributes.position!.array as Float32Array), stream });
  };
  plane(region.origin[0], STREAM_MIN_Z, region.size[0], STREAM_MAX_Z - STREAM_MIN_Z + 1, 2, true);
  for (const pond of PONDS) {
    const r = Math.ceil(pond.radius) + 1;
    plane(Math.floor(pond.x) - r, Math.floor(pond.z) - r, 2 * r, 2 * r, 2, false);
  }
  return {
    mesh: group,
    update(t, animate) {
      if (!animate) return;
      for (const { geo, base, stream } of ripples) {
        const p = geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) {
          const x = base[i * 3]!, z = base[i * 3 + 2]!;
          // the stream flows; the pond only breathes
          const y = stream ? 0.05 * Math.sin(x * 1.3 - t * 1.6) + 0.03 * Math.sin(z * 2.1 + t * 1.1 + x * 0.4) : 0.02 * Math.sin(x * 1.7 + z * 1.3 + t * 0.8);
          p.setY(i, base[i * 3 + 1]! + y);
        }
        p.needsUpdate = true;
        geo.computeVertexNormals();
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Scenery

const leafColors = [0x4f8f3a, 0x5d9c3f, 0x6aa647, 0x3f7d36, 0x77b04c];

/** All the trees, drawn as two instanced meshes, with a way to keep them out of the camera's view of the explorer. */
export interface Forest {
  group: THREE.Group;
  /** Hide the trees between the explorer and the camera, or right up against the camera (and bring back the rest). */
  clearView(target: THREE.Vector3, camera: THREE.Vector3): void;
  /** how many trees are hidden right now (a test aid) */
  hidden(): number;
  /** full detail for trees near this point, simpler clumps far away, nothing beyond sight */
  near(at: THREE.Vector3): void;
  /** the wild trees the explorer has cleared away stay hidden (scenery ids, D63) */
  setCleared(ids: ReadonlySet<string>): void;
  /** the tree meshes close enough to tap */
  pickables(): THREE.Object3D[];
  /** the column of the tree a tapped instance belongs to */
  treeAt(object: THREE.Object3D, instanceId: number | undefined): readonly [number, number] | null;
}
const TREE_DETAIL_RANGE = 34;

/** Trees and ground details are split into square chunks of the map, so the camera and the sun's shadow only draw the chunks they can see. */
const CHUNK = 24;
const chunkOf = (region: Region, x: number, z: number) => `${Math.floor((x - region.origin[0]) / CHUNK)},${Math.floor((z - region.origin[1]) / CHUNK)}`;

/**
 * Every tree as instanced trunks and leaf clumps, one pair of meshes per map
 * chunk, so hundreds of trees cost a few draw calls and only nearby chunks
 * are drawn into the sun's shadow. Each tree keeps the shape the first
 * hand-made trees had: a tapering trunk and three to five leafy clumps.
 */
function buildForest(region: Region): Forest {
  const g = new THREE.Group();
  g.name = 'forest';
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 1, 7);
  trunkGeo.translate(0, 0.5, 0);
  const leafGeo = new THREE.IcosahedronGeometry(1, 1);
  // far away (in the haze) a clump needs a quarter of the facets
  const leafGeoFar = new THREE.IcosahedronGeometry(1, 0);
  const trunkMat = std(0xffffff);
  const leafMat = std(0xffffff, { flatShading: true });
  const blobsOf = (x: number, z: number) => 3 + Math.floor(cellNoise(x, 0, z, 3) * 3);
  // which trees live in which chunk
  const byChunk = new Map<string, number[]>();
  TREES.forEach(([x, z], i) => {
    const key = chunkOf(region, x, z);
    const list = byChunk.get(key);
    if (list) list.push(i);
    else byChunk.set(key, [i]);
  });
  interface Chunk {
    trunks: THREE.InstancedMesh; leaves: THREE.InstancedMesh; leavesFar: THREE.InstancedMesh; box: THREE.Box3; trunkBase: Float32Array; leafBase: Float32Array;
    /** tree index of each trunk instance and of each leaf clump instance */
    trunkOwner: readonly number[]; leafOwner: number[];
  }
  /** each tree's crown (a sphere round its leaves), its chunk and its own instances there */
  const crowns: { x: number; y: number; z: number; r: number; chunk: Chunk; trunk: number; first: number; count: number }[] = new Array(TREES.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const c = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const chunks: Chunk[] = [];
  for (const [key, ids] of byChunk) {
    const clumps = ids.reduce((sum, i) => sum + blobsOf(TREES[i]![0], TREES[i]![1]), 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, ids.length);
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, clumps);
    trunks.castShadow = leaves.castShadow = true;
    trunks.name = `tree-trunks-${key}`;
    leaves.name = `tree-leaves-${key}`;
    const leavesFar = new THREE.InstancedMesh(leafGeoFar, leafMat, clumps);
    leavesFar.castShadow = true;
    leavesFar.name = `tree-leaves-far-${key}`;
    leavesFar.visible = false;
    const [cx, cz] = key.split(',').map(Number) as [number, number];
    const x0 = region.origin[0] + cx * CHUNK, z0 = region.origin[1] + cz * CHUNK;
    const box = new THREE.Box3(new THREE.Vector3(x0, -8, z0), new THREE.Vector3(x0 + CHUNK, 40, z0 + CHUNK));
    const chunk: Chunk = { trunks, leaves, leavesFar, box, trunkBase: new Float32Array(0), leafBase: new Float32Array(0), trunkOwner: ids, leafOwner: [] };
    let k = 0;
    ids.forEach((i, local) => {
      const [x, z] = TREES[i]!;
      const ground = groundHeight(region, x, z);
      const scale = treeScale(x, z);
      const n = cellNoise(x, 0, z, 3);
      const trunkH = (2.6 + n) * scale;
      const turn = n * Math.PI * 2;
      m.compose(new THREE.Vector3(x + 0.5, ground, z + 0.5), q.setFromAxisAngle(up, turn), new THREE.Vector3(scale, trunkH, scale));
      trunks.setMatrixAt(local, m);
      trunks.setColorAt(local, c.setHex(0x6d4a2e).multiplyScalar(0.9 + cellNoise(x, 7, z, 3) * 0.2));
      const blobs = blobsOf(x, z);
      crowns[i] = { x: x + 0.5, y: ground + trunkH + 0.25 * scale, z: z + 0.5, r: 1.75 * scale, chunk, trunk: local, first: k, count: blobs };
      for (let j = 0; j < blobs; j++) {
        const r = (0.9 + cellNoise(x, j, z, 9) * 0.6) * scale;
        const a = (j / blobs) * Math.PI * 2 + n * 6 + turn;
        const p = new THREE.Vector3(x + 0.5 + Math.cos(a) * 0.6 * scale, ground + trunkH + (j % 2) * 0.5 * scale - 0.2, z + 0.5 - Math.sin(a) * 0.6 * scale);
        m.compose(p, q.setFromAxisAngle(up, a), new THREE.Vector3(r, r, r));
        leaves.setMatrixAt(k, m);
        chunk.leafOwner[k] = i;
        leaves.setColorAt(k++, c.setHex(leafColors[(j + Math.floor(n * 5)) % leafColors.length]!));
      }
    });
    for (const mesh of [trunks, leaves]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    chunk.trunkBase = Float32Array.from(trunks.instanceMatrix.array as Float32Array);
    chunk.leafBase = Float32Array.from(leaves.instanceMatrix.array as Float32Array);
    // the far clumps share the near ones' places and colours (hiding a tree hides both)
    leavesFar.instanceMatrix = leaves.instanceMatrix;
    leavesFar.instanceColor = leaves.instanceColor;
    leavesFar.boundingSphere = leaves.boundingSphere;
    chunks.push(chunk);
    g.add(trunks, leaves, leavesFar);
  }

  // a finer grid of tree ids for the camera check
  const BUCKET = 8;
  const buckets = new Map<string, number[]>();
  TREES.forEach(([x, z], i) => {
    const key = `${Math.floor(x / BUCKET)},${Math.floor(z / BUCKET)}`;
    const list = buckets.get(key);
    if (list) list.push(i);
    else buckets.set(key, [i]);
  });
  const hidden = new Set<number>();
  /** trees the explorer cleared away (never shown again until the save says so) */
  const cleared = new Set<number>();
  const treeIds = TREES.map(([x, z]) => (isRemovableTree(x, z) ? sceneryId('tree', x, z) : null));
  const meshChunk = new Map<THREE.Object3D, Chunk>();
  for (const ch of chunks) meshChunk.set(ch.trunks, ch).set(ch.leaves, ch).set(ch.leavesFar, ch);
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3(), closest = new THREE.Vector3();
  const look = new THREE.Vector3(), toTree = new THREE.Vector3();
  const seg = new THREE.Line3(a, b);
  const show = (i: number, wanted: boolean, dirty: Set<THREE.InstancedMesh>) => {
    const on = wanted && !cleared.has(i);
    const t = crowns[i]!;
    const { trunks, leaves, trunkBase, leafBase } = t.chunk;
    for (let j = t.first; j < t.first + t.count; j++) leaves.setMatrixAt(j, on ? m.fromArray(leafBase, j * 16) : zero);
    trunks.setMatrixAt(t.trunk, on ? m.fromArray(trunkBase, t.trunk * 16) : zero);
    dirty.add(trunks).add(leaves);
  };
  return {
    group: g,
    hidden: () => hidden.size,
    near(at) {
      for (const ch of chunks) {
        const d = ch.box.distanceToPoint(at);
        const close = d < TREE_DETAIL_RANGE;
        ch.leaves.visible = close;
        ch.leavesFar.visible = !close && d < SIGHT_RANGE;
        ch.trunks.visible = d < SIGHT_RANGE;
      }
    },
    setCleared(ids) {
      const dirty = new Set<THREE.InstancedMesh>();
      treeIds.forEach((id, i) => {
        const want = !!id && ids.has(id);
        if (want === cleared.has(i)) return;
        if (want) cleared.add(i);
        else cleared.delete(i);
        show(i, !hidden.has(i), dirty);
      });
      for (const mesh of dirty) mesh.instanceMatrix.needsUpdate = true;
    },
    pickables: () => chunks.filter((ch) => ch.leaves.visible).flatMap((ch) => [ch.trunks, ch.leaves]),
    treeAt(object, instanceId) {
      const ch = meshChunk.get(object);
      if (!ch || instanceId === undefined) return null;
      const i = object === ch.trunks ? ch.trunkOwner[instanceId] : ch.leafOwner[instanceId];
      if (i === undefined || cleared.has(i)) return null;
      return TREES[i]!;
    },
    clearView(target, camera) {
      a.copy(target);
      b.copy(camera);
      look.subVectors(a, b);
      const now = new Set<number>();
      const bx0 = Math.floor((Math.min(a.x, b.x) - 9) / BUCKET), bx1 = Math.floor((Math.max(a.x, b.x) + 9) / BUCKET);
      const bz0 = Math.floor((Math.min(a.z, b.z) - 9) / BUCKET), bz1 = Math.floor((Math.max(a.z, b.z) + 9) / BUCKET);
      for (let bx = bx0; bx <= bx1; bx++) {
        for (let bz = bz0; bz <= bz1; bz++) {
          for (const i of buckets.get(`${bx},${bz}`) ?? []) {
            const t = crowns[i]!;
            seg.closestPointToPoint(p.set(t.x, t.y, t.z), true, closest);
            // in the way of the explorer, so close to the camera that it would fill the screen,
            // or just in front of the camera (a big blur across the bottom of the view)
            const fromCam = p.distanceTo(b);
            if (closest.distanceTo(p) < t.r || fromCam < t.r + 1.2 || (fromCam < t.r + 6 && toTree.subVectors(p, b).dot(look) > 0)) now.add(i);
          }
        }
      }
      const dirty = new Set<THREE.InstancedMesh>();
      for (const i of hidden) if (!now.has(i)) { show(i, true, dirty); hidden.delete(i); }
      for (const i of now) if (!hidden.has(i)) { show(i, false, dirty); hidden.add(i); }
      for (const mesh of dirty) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

function workshop(): THREE.Group {
  const g = new THREE.Group();
  const cx = WORKSHOP.trunk.x + 0.5, cz = WORKSHOP.trunk.z + 0.5;
  const bark = std(0x7a5435);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.75, 5.2, 10), bark);
  trunk.position.set(cx, BANK + 2.6, cz);
  trunk.castShadow = trunk.receiveShadow = true;
  g.add(trunk);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    const root = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.6, 5), bark);
    root.position.set(cx + Math.cos(a) * 1.6, BANK + 0.4, cz + Math.sin(a) * 1.6);
    root.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
    g.add(root);
  }
  // round door facing west, with a little awning
  const door = new THREE.Mesh(new THREE.CircleGeometry(0.62, 20), std(0x3e6f8f));
  door.position.set(cx - 1.52, BANK + 0.62, cz);
  door.rotation.y = -Math.PI / 2;
  g.add(door);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), std(0xe0b84a, { metalness: 0.6, roughness: 0.3 }));
  knob.position.set(cx - 1.56, BANK + 0.6, cz + 0.3);
  g.add(knob);
  const awning = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 1.6), std(0xb5543a));
  awning.position.set(cx - 1.7, BANK + 1.4, cz);
  awning.rotation.z = -0.35;
  g.add(awning);
  // glowing round windows
  const glow = std(0xffd27a, { emissive: 0xffb347, emissiveIntensity: 1.1 });
  for (const [dy, dz] of [[2.4, -0.6], [3.5, 0.5]] as const) {
    const win = new THREE.Mesh(new THREE.CircleGeometry(0.3, 16), glow);
    win.position.set(cx - 1.45 + dy * 0.02, BANK + dy, cz + dz);
    win.rotation.y = -Math.PI / 2;
    g.add(win);
  }
  // inventor's chimney pipe with a gear
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.4, 8), std(0x9a9488, { metalness: 0.5, roughness: 0.4 }));
  pipe.position.set(cx + 0.7, BANK + 5.6, cz - 0.4);
  g.add(pipe);
  const gear = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.1, 6, 10), std(0xc9963a, { metalness: 0.5, roughness: 0.4 }));
  gear.position.set(cx - 1.2, BANK + 4.4, cz - 1.0);
  gear.rotation.y = Math.PI / 2;
  gear.name = 'workshop-gear';
  g.add(gear);
  // canopy
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5 + (i % 2) * 0.4, 1), std(leafColors[i % leafColors.length]!, { flatShading: true }));
    leaf.position.set(cx + Math.cos(a) * 1.3, BANK + 5.6 + (i % 2) * 0.6, cz + Math.sin(a) * 1.3);
    leaf.castShadow = true;
    g.add(leaf);
  }
  // lantern post by the door
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.5, 6), std(0x4b3423));
  post.position.set(cx - 2.4, BANK + 0.75, cz - 1.3);
  g.add(post);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), glow);
  lamp.position.set(cx - 2.4, BANK + 1.6, cz - 1.3);
  g.add(lamp);
  return g;
}

export interface Crossing {
  readonly group: THREE.Group;
  /** snapped ropes and planks hanging off the banks: shown until the repair is accepted */
  readonly broken: THREE.Group;
  /** hand ropes and the stabilizer's lit channels: shown once the crossing is open */
  readonly finished: THREE.Group;
}

/**
 * The crossing: four posts on the banks and the old supports in the stream.
 * Broken, ropes dangle and planks hang off the banks. Finished, hand ropes
 * run along both sides and the stabilizer's channels glow on the posts:
 * 4 lights on the channel A side (west), 8 on the channel B side (east),
 * exactly the plan's 12 units split 4 and 8.
 */
function crossing(): Crossing {
  const group = new THREE.Group();
  group.name = 'crossing';
  const broken = new THREE.Group();
  broken.name = 'crossing-broken';
  const finished = new THREE.Group();
  finished.name = 'crossing-finished';
  finished.visible = false;
  group.add(broken, finished);
  const timber = std(0x8c6239);
  const rope = std(0xcbb68b);
  for (const [x, y, z] of BRIDGE_POSTS) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.5, 0.34), timber);
    post.position.set(x + 0.5, y + 0.75, z + 0.5);
    post.castShadow = true;
    group.add(post);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), timber);
    cap.position.set(x + 0.5, y + 1.55, z + 0.5);
    group.add(cap);
  }
  // snapped hand ropes dangling toward the water
  for (const [x, z, dir] of [[16.5, 12.5, 1], [19.5, 12.5, 1], [16.5, 19.5, -1], [19.5, 19.5, -1]] as const) {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.6, 5), rope);
    r.position.set(x, BANK + 0.85, z + dir * 0.7);
    r.rotation.x = dir * 0.9;
    broken.add(r);
  }
  // two broken planks hanging off the south bank, one off the north bank
  const plank = std(0x9c6b3c);
  for (const [x, z, tilt] of [[17.5, 13.2, 0.7], [18.5, 13.1, 0.95], [18.0, 18.8, -0.8]] as const) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.9), plank);
    p.position.set(x, BANK - 0.35, z);
    p.rotation.x = tilt;
    p.castShadow = true;
    broken.add(p);
  }
  // support beams still standing in the stream
  for (const z of [15, 17]) {
    for (const x of [16.85, 19.15]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.6, 0.22), std(0x5e4229));
      beam.position.set(x, 0.8, z);
      group.add(beam);
    }
  }
  // finished: a hand rope on each side, sagging gently between the posts, tied to the old supports on the way
  for (const x of [16.5, 19.5]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, BANK + 1.25, 12.5), new THREE.Vector3(x, BANK + 0.98, 14.5), new THREE.Vector3(x, BANK + 0.92, 16), new THREE.Vector3(x, BANK + 0.98, 17.5), new THREE.Vector3(x, BANK + 1.25, 19.5),
    ]);
    const handRope = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.04, 6, false), std(0xd8c08e, { roughness: 0.95 }));
    handRope.castShadow = true;
    finished.add(handRope);
    for (const z of [15, 17]) {
      const stanchion = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.0, 6), timber);
      stanchion.position.set(x, BANK + 0.45, z);
      finished.add(stanchion);
    }
  }
  // the stabilizer's channels: small lights set into the posts, 4 on the west (A), 8 on the east (B)
  const glow = std(0xfff1b8, { emissive: 0xffc94a, emissiveIntensity: 1.3, roughness: 0.4 });
  const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 8, 6), glow, 12);
  lights.name = 'stabilizer-lights';
  const m = new THREE.Matrix4();
  let n = 0;
  for (const [x, , z] of BRIDGE_POSTS) {
    const perPost = x < 18 ? 2 : 4; // two west posts × 2 = 4 (channel A), two east posts × 4 = 8 (channel B)
    const face = z < 16 ? 0.18 : -0.18; // on the side that faces the deck's ends, where a walker sees them
    for (let i = 0; i < perPost; i++) {
      m.makeTranslation(x + 0.5, BANK + 0.35 + i * 0.27, z + 0.5 + face);
      lights.setMatrixAt(n++, m);
    }
  }
  lights.count = n;
  finished.add(lights);
  return { group, broken, finished };
}

function markedStone(x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.name = 'marked-stone';
  const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.14, 9), std(0xa29e93, { roughness: 1, flatShading: true }));
  stone.scale.set(1.15, 1, 0.9);
  stone.position.y = 0.07;
  stone.receiveShadow = true;
  g.add(stone);
  const mark = carvedMark(0.2);
  mark.position.y = 0.145;
  g.add(mark);
  g.position.set(x, BANK, z);
  g.rotation.y = 0.4;
  return g;
}

/**
 * Things the residents bring across for the gathering once they can cross:
 * a picnic blanket, baskets and a string of little flags. Only there once
 * the crossing is open (the otter's route ends beside it).
 */
function gatheringSpot(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'gathering';
  g.visible = false;
  // an old flat stone with a carved mark: a circle with three dots in a triangle (the chapter's recurring clue, D69)
  g.add(markedStone(25.4, 23.9));
  const cx = 21.6, cz = 24.6;
  const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.04, 1.3), std(0xe9e1cf, { roughness: 1 }));
  blanket.position.set(cx, BANK + 0.02, cz);
  blanket.rotation.y = 0.15;
  blanket.receiveShadow = true;
  g.add(blanket);
  // a woven check: red squares on the cream blanket
  const check = std(0xc8493f, { roughness: 1 });
  for (let i = 0; i < 4; i++) {
    for (let k = 0; k < 3; k++) {
      if ((i + k) % 2) continue;
      const sq = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.045, 0.38), check);
      sq.position.set(-0.71 + i * 0.47, 0, -0.42 + k * 0.42);
      blanket.add(sq);
    }
  }
  const wicker = std(0xb98a4b, { roughness: 0.95 });
  for (const [dx, dz, s] of [[-0.55, 0.25, 1], [0.45, -0.2, 0.8], [0.9, 0.35, 0.7]] as const) {
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * s, 0.16 * s, 0.22 * s, 12, 1, true), wicker);
    basket.position.set(cx + dx, BANK + 0.12 * s, cz + dz);
    basket.castShadow = true;
    g.add(basket);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.15 * s, 0.018, 5, 12, Math.PI), wicker);
    handle.position.set(cx + dx, BANK + 0.22 * s, cz + dz);
    g.add(handle);
    const apples = new THREE.Mesh(new THREE.SphereGeometry(0.15 * s, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), std(0xd2553b, { roughness: 0.6 }));
    apples.position.set(cx + dx, BANK + 0.17 * s, cz + dz);
    apples.scale.y = 0.5;
    g.add(apples);
  }
  // bunting between two poles behind the blanket
  const poleMat = std(0x8c6239);
  const ends = [new THREE.Vector3(cx - 1.3, BANK + 1.7, cz + 1.0), new THREE.Vector3(cx + 1.4, BANK + 1.7, cz + 0.8)];
  for (const e of ends) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.75, 6), poleMat);
    pole.position.set(e.x, BANK + 0.87, e.z);
    pole.castShadow = true;
    g.add(pole);
  }
  const sag = new THREE.QuadraticBezierCurve3(ends[0]!, new THREE.Vector3(cx, BANK + 1.25, cz + 0.9), ends[1]!);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(sag, 16, 0.015, 4, false), std(0xe8dcc0)));
  const flagColors = [0xe0574f, 0xf2c14e, 0x5fa8d3, 0x7cc46a, 0xb07cc6];
  for (let i = 1; i < 9; i++) {
    const p = sag.getPoint(i / 9);
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 3), std(flagColors[i % flagColors.length]!, { side: THREE.DoubleSide }));
    flag.position.set(p.x, p.y - 0.12, p.z);
    flag.rotation.x = Math.PI;
    g.add(flag);
  }
  return g;
}

/** Stakes with little flags around the builder's meadow (corners and every few steps), and the sign beside it. */
function plotMarkers(): THREE.Group {
  const g = new THREE.Group();
  const stake = std(0xc69a62);
  const flag = std(0xe8b04b);
  const [x0, , z0] = PLOT.min;
  const [x1, , z1] = PLOT.max;
  const spots: [number, number, boolean][] = [];
  for (let x = x0; x <= x1 + 1; x += 1) {
    const corner = x === x0 || x === x1 + 1;
    if (corner || (x - x0) % 5 === 0) spots.push([x, z0, corner], [x, z1 + 1, corner]);
  }
  for (let z = z0 + 5; z <= z1; z += 5) spots.push([x0, z, false], [x1 + 1, z, false]);
  const stakeGeo = new THREE.CylinderGeometry(0.06, 0.08, 0.9, 6);
  const flagGeo = new THREE.ConeGeometry(0.16, 0.34, 3);
  for (const [x, z, corner] of spots) {
    const s = new THREE.Mesh(stakeGeo, stake);
    s.position.set(x, BANK + 0.45, z);
    g.add(s);
    if (!corner) continue;
    const f = new THREE.Mesh(flagGeo, flag);
    f.position.set(x + 0.12, BANK + 0.8, z);
    f.rotation.z = -Math.PI / 2;
    g.add(f);
  }
  // sign beside the meadow
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 0.12), stake);
  post.position.set(PLOT_SIGN.x, BANK + 0.55, PLOT_SIGN.z);
  g.add(post);
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.9), std(0xd4a96f));
  board.position.set(PLOT_SIGN.x, BANK + 1.0, PLOT_SIGN.z);
  g.add(board);
  const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.16, 6), std(0x4f8f3a));
  leaf.position.set(PLOT_SIGN.x - 0.05, BANK + 1.0, PLOT_SIGN.z);
  leaf.rotation.y = -Math.PI / 2;
  g.add(leaf);
  return g;
}

/**
 * The open land's wild rocks and bushes (D63), by map chunk like the trees:
 * a mossy boulder or a round bush filling one cell each. Together with the
 * wild trees they can be cleared away, and they stay cleared.
 */
export interface Wild {
  group: THREE.Group;
  near(at: THREE.Vector3): void;
  setCleared(ids: ReadonlySet<string>): void;
  /** rock, bush and tree meshes close enough to tap */
  pickables(): THREE.Object3D[];
  /** the ground cell of the wild thing a tapped instance belongs to (a tree's trunk foot) */
  cellAt(object: THREE.Object3D, instanceId: number | undefined): [number, number, number] | null;
}
const WILD_RANGE = 60;

function buildWild(region: Region, forest: Forest): Wild {
  const g = new THREE.Group();
  g.name = 'wild';
  const rockGeo = new THREE.DodecahedronGeometry(0.5, 0);
  const blobGeo = new THREE.IcosahedronGeometry(0.34, 1);
  const rockMat = std(0xffffff, { flatShading: true });
  const bushMat = std(0xffffff, { flatShading: true });
  type Item = { id: string; x: number; z: number; mesh: THREE.InstancedMesh; first: number; count: number };
  const items: Item[] = [];
  const byMesh = new Map<THREE.Object3D, Item[]>();
  const chunks: { box: THREE.Box3; meshes: THREE.InstancedMesh[] }[] = [];
  const grouped = new Map<string, { rocks: (readonly [number, number])[]; bushes: (readonly [number, number])[] }>();
  for (const [kind, list] of [['rocks', WILD_ROCKS], ['bushes', WILD_BUSHES]] as const) {
    for (const p of list) {
      const key = chunkOf(region, p[0], p[1]);
      let b = grouped.get(key);
      if (!b) grouped.set(key, (b = { rocks: [], bushes: [] }));
      b[kind].push(p);
    }
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const c = new THREE.Color();
  const rockColors = [0x9a978e, 0x8d8a80, 0xa7a197, 0x857f75];
  for (const [key, b] of grouped) {
    const meshes: THREE.InstancedMesh[] = [];
    if (b.rocks.length) {
      // a boulder and a pebble beside it
      const mesh = new THREE.InstancedMesh(rockGeo, rockMat, b.rocks.length * 2);
      b.rocks.forEach(([x, z], i) => {
        const y = groundHeight(region, x, z);
        const n = cellNoise(x, 8, z, 61);
        m.compose(new THREE.Vector3(x + 0.5, y + 0.42, z + 0.5), q.setFromEuler(e.set(n * 0.6, n * 6, 0.2)), new THREE.Vector3(1.05, 0.85 + n * 0.25, 0.95));
        mesh.setMatrixAt(i * 2, m);
        mesh.setColorAt(i * 2, c.setHex(rockColors[Math.floor(n * 4)]!));
        const a = n * 9;
        m.compose(new THREE.Vector3(x + 0.5 + Math.cos(a) * 0.42, y + 0.12, z + 0.5 + Math.sin(a) * 0.42), q.setFromEuler(e.set(0, a, 0)), new THREE.Vector3(0.35, 0.28, 0.35));
        mesh.setMatrixAt(i * 2 + 1, m);
        mesh.setColorAt(i * 2 + 1, c.setHex(rockColors[(Math.floor(n * 4) + 1) % 4]!));
        const item = { id: sceneryId('rock', x, z), x, z, mesh, first: i * 2, count: 2 };
        items.push(item);
      });
      meshes.push(mesh);
    }
    if (b.bushes.length) {
      const mesh = new THREE.InstancedMesh(blobGeo, bushMat, b.bushes.length * 4);
      b.bushes.forEach(([x, z], i) => {
        const y = groundHeight(region, x, z);
        const n = cellNoise(x, 9, z, 62);
        const blobs: [number, number, number, number][] = [[0, 0.34, 0, 1.25], [0.22, 0.28, 0.12, 0.95], [-0.2, 0.26, -0.1, 0.9], [0.02, 0.6, -0.04, 0.8]];
        blobs.forEach(([dx, dy, dz, r], j) => {
          const a = n * 6;
          const rx = dx * Math.cos(a) - dz * Math.sin(a), rz = dx * Math.sin(a) + dz * Math.cos(a);
          m.compose(new THREE.Vector3(x + 0.5 + rx, y + dy, z + 0.5 + rz), q.identity(), new THREE.Vector3(r, r * 0.9, r));
          mesh.setMatrixAt(i * 4 + j, m);
          mesh.setColorAt(i * 4 + j, c.setHex(leafColors[(j + Math.floor(n * 5)) % leafColors.length]!).multiplyScalar(0.92));
        });
        items.push({ id: sceneryId('bush', x, z), x, z, mesh, first: i * 4, count: 4 });
      });
      meshes.push(mesh);
    }
    for (const mesh of meshes) {
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.name = `wild-${key}`;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.userData.base = Float32Array.from(mesh.instanceMatrix.array as Float32Array);
      g.add(mesh);
    }
    const [cx, cz] = key.split(',').map(Number) as [number, number];
    const x0 = region.origin[0] + cx * CHUNK, z0 = region.origin[1] + cz * CHUNK;
    chunks.push({ box: new THREE.Box3(new THREE.Vector3(x0, -8, z0), new THREE.Vector3(x0 + CHUNK, 40, z0 + CHUNK)), meshes });
  }
  for (const it of items) {
    const list = byMesh.get(it.mesh);
    if (list) list.push(it);
    else byMesh.set(it.mesh, [it]);
  }
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const gone = new Set<string>();
  return {
    group: g,
    near(at) {
      for (const ch of chunks) {
        const on = ch.box.distanceToPoint(at) < WILD_RANGE;
        for (const mesh of ch.meshes) mesh.visible = on;
      }
    },
    setCleared(ids) {
      forest.setCleared(ids);
      for (const it of items) {
        const want = ids.has(it.id);
        if (want === gone.has(it.id)) continue;
        if (want) gone.add(it.id);
        else gone.delete(it.id);
        const base = it.mesh.userData.base as Float32Array;
        for (let j = it.first; j < it.first + it.count; j++) it.mesh.setMatrixAt(j, want ? zero : m.fromArray(base, j * 16));
        it.mesh.instanceMatrix.needsUpdate = true;
      }
    },
    pickables: () => [...chunks.flatMap((ch) => ch.meshes.filter((x) => x.visible)), ...forest.pickables()],
    cellAt(object, instanceId) {
      if (instanceId === undefined) return null;
      const it = byMesh.get(object)?.find((x) => instanceId >= x.first && instanceId < x.first + x.count);
      if (it) return gone.has(it.id) ? null : [it.x, groundHeight(region, it.x, it.z), it.z];
      const t = forest.treeAt(object, instanceId);
      return t ? [t[0], groundHeight(region, t[0], t[1]), t[1]] : null;
    },
  };
}

/** Flowers, stones and mushrooms, by map chunk; chunks far from the explorer are not drawn (they would be a few pixels in the fog). */
export interface Details {
  group: THREE.Group;
  /** show only the chunks within reach of this point */
  near(at: THREE.Vector3): void;
}
const DETAIL_RANGE = 46;

function groundDetails(region: Region): Details {
  const g = new THREE.Group();
  g.name = 'ground-details';
  const flowerGeo = new THREE.OctahedronGeometry(0.1, 0);
  const stoneGeo = new THREE.DodecahedronGeometry(0.22, 0);
  // a mushroom is one piece: cream stem under a red cap (vertex colours)
  const cap = new THREE.SphereGeometry(0.16, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
  cap.translate(0, 0.09, 0);
  const stem = new THREE.CylinderGeometry(0.05, 0.06, 0.18, 6).toNonIndexed();
  const paint = (geo: THREE.BufferGeometry, hex: number) => {
    const col = new THREE.Color(hex);
    const n = geo.getAttribute('position')!.count;
    geo.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [col.r, col.g, col.b][i % 3]!), 3));
    geo.deleteAttribute('uv');
    return geo;
  };
  const mushroomGeo = mergeGeometries([paint(cap, 0xc4553a), paint(stem, 0xf2ead6)], false);
  const flowerColors = [0xf4d35e, 0xf28482, 0xffffff, 0xb8a1f7];
  const flowerMat = std(0xffffff);
  const stoneMat = std(0x9a978e, { flatShading: true });
  const mushroomMat = std(0xffffff, { vertexColors: true });
  type Bits = { flowers: [number, number, number, number][]; stones: [number, number, number][]; mushrooms: [number, number, number][] };
  const chunks = new Map<string, Bits>();
  const treeCols = new Set(TREES.map(([x, z]) => columnKey(x, z)));
  forEachColumn(region, (x, z) => {
    const h = groundHeight(region, x, z);
    if (h <= 0 || isMeadowColumn(x, z) || PATH_COLUMNS.has(columnKey(x, z)) || treeCols.has(columnKey(x, z))) return;
    if (x >= WORKSHOP.min[0] && x <= WORKSHOP.max[0] && z >= WORKSHOP.min[1] && z <= WORKSHOP.max[1]) return;
    // nothing pokes through the old barn's floor
    if (x >= OLD_FIELDS.barn.min[0] && x <= OLD_FIELDS.barn.max[0] && z >= OLD_FIELDS.barn.min[1] && z <= OLD_FIELDS.barn.max[1]) return;
    const key = chunkOf(region, x, z);
    let bits = chunks.get(key);
    if (!bits) chunks.set(key, (bits = { flowers: [], stones: [], mushrooms: [] }));
    const n = cellNoise(x, h, z, 11);
    const ox = 0.2 + cellNoise(x, 1, z, 12) * 0.6, oz = 0.2 + cellNoise(x, 2, z, 13) * 0.6;
    if (n < 0.16) {
      const k = Math.floor(cellNoise(x, 3, z, 14) * 4);
      for (let j = 0; j < 3; j++) bits.flowers.push([x + ox + j * 0.12, h + 0.12, z + oz - j * 0.1, k]);
    } else if (n > 0.95) bits.stones.push([x + ox, h + 0.08, z + oz]);
    else if (n > 0.9) bits.mushrooms.push([x + ox, h + 0.09, z + oz]);
  });
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  const parts: { box: THREE.Box3; meshes: THREE.InstancedMesh[] }[] = [];
  for (const [key, bits] of chunks) {
    const meshes: THREE.InstancedMesh[] = [];
    if (bits.flowers.length) {
      const f = new THREE.InstancedMesh(flowerGeo, flowerMat, bits.flowers.length);
      bits.flowers.forEach(([x, y, z, k], i) => { f.setMatrixAt(i, m.makeTranslation(x, y, z)); f.setColorAt(i, c.setHex(flowerColors[k]!)); });
      meshes.push(f);
    }
    if (bits.stones.length) {
      const st = new THREE.InstancedMesh(stoneGeo, stoneMat, bits.stones.length);
      bits.stones.forEach(([x, y, z], i) => st.setMatrixAt(i, m.makeTranslation(x, y, z)));
      meshes.push(st);
    }
    if (bits.mushrooms.length) {
      const mu = new THREE.InstancedMesh(mushroomGeo, mushroomMat, bits.mushrooms.length);
      bits.mushrooms.forEach(([x, y, z], i) => mu.setMatrixAt(i, m.makeTranslation(x, y, z)));
      meshes.push(mu);
    }
    const [cx, cz] = key.split(',').map(Number) as [number, number];
    const x0 = region.origin[0] + cx * CHUNK, z0 = region.origin[1] + cz * CHUNK;
    parts.push({ box: new THREE.Box3(new THREE.Vector3(x0, -8, z0), new THREE.Vector3(x0 + CHUNK, 32, z0 + CHUNK)), meshes });
    for (const mesh of meshes) {
      mesh.name = `details-${key}`;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      g.add(mesh);
    }
  }
  return {
    group: g,
    near(at) {
      for (const p of parts) {
        const on = p.box.distanceToPoint(at) < DETAIL_RANGE;
        for (const mesh of p.meshes) mesh.visible = on;
      }
    },
  };
}

export interface Scenery {
  group: THREE.Group;
  forest: Forest;
  /** the open land's wild rocks and bushes (and, through the forest, its trees) */
  wild: Wild;
  details: Details;
  /** the water wheel, its mill hut, tank, channel, troughs and gardens */
  waterworks: Waterworks;
  /** the old regulator in the stream's edge past the troughs (the thump's source) */
  regulator: Regulator;
  /** the chime hollow and the hedgehog's listening station (chapter 2) */
  station: Station;
  /** the old orchard, its sluice, channels and sapling beds (chapter 3) */
  orchard: Orchard;
  /** the edge of the wandering grasslands: the path, the root ridge, the wildflowers (chapter 4) */
  grassland: Grassland;
  /** the old fields: the barn, its cellar hatch, the flumes and the counting stone (chapter 5) */
  oldFields: OldFields;
  gear: THREE.Object3D | undefined;
  poiMarkers: Map<string, THREE.Object3D>;
  crossing: Crossing;
  /** picnic things the residents bring over once the crossing is open */
  gathering: THREE.Group;
}

export function buildScenery(region: Region, story: StoryDefs): Scenery {
  const group = new THREE.Group();
  group.name = 'scenery';
  const forest = buildForest(region);
  const wild = buildWild(region, forest);
  group.add(forest.group, wild.group);
  const ws = workshop();
  const details = groundDetails(region);
  const cross = crossing();
  const gathering = gatheringSpot();
  group.add(ws, cross.group, gathering, plotMarkers(), details.group);
  const waterworks = buildWaterworks(WHEEL_DEVICE);
  group.add(waterworks.group);
  const regulator = buildRegulator();
  group.add(regulator.group);
  const station = buildStation();
  group.add(station.group);
  const orchard = buildOrchard();
  group.add(orchard.group);
  const grassland = buildGrassland();
  group.add(grassland.group);
  const oldFields = buildOldFields();
  group.add(oldFields.group);
  const poiMarkers = new Map<string, THREE.Object3D>();
  const markerMat = std(0xffe08a, { emissive: 0xffc84a, emissiveIntensity: 0.9 });
  for (const p of [...story.npcs.map((n) => ({ id: n.id, at: n.position, h: 1.55 })), ...story.inspectables.map((i) => ({ id: i.id, at: i.position, h: 1.8 }))]) {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), markerMat);
    m.position.set(p.at[0], p.at[1] + p.h, p.at[2]);
    m.userData.baseY = p.at[1] + p.h;
    m.name = `marker-${p.id}`;
    poiMarkers.set(p.id, m);
    group.add(m);
  }
  return { group, forest, wild, details, waterworks, regulator, station, orchard, grassland, oldFields, gear: ws.getObjectByName('workshop-gear'), poiMarkers, crossing: cross, gathering };
}

// ---------------------------------------------------------------------------
// The player's explorer (parts in ./avatar.ts)

export interface AvatarModel {
  root: THREE.Group;
  body: THREE.Group;
  shadow: THREE.Mesh;
}

export function buildAvatar(appearance: Appearance): AvatarModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  populateAvatar(body, appearance);

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = 1;
  return { root, body, shadow };
}

// ---------------------------------------------------------------------------
// Residents (original designs). Role labels only; no final names.

export interface NpcModel {
  readonly def: NpcDef;
  readonly root: THREE.Group;
  readonly body: THREE.Group;
  /** where the story has the resident now (set by the view each frame; null until the first frame) */
  place: { readonly position: readonly [number, number, number]; readonly facing: number } | null;
}

function eyes(head: THREE.Object3D, spread: number, y: number, z: number, r = 0.04): void {
  const dark = std(0x24180f, { roughness: 0.35 });
  const shine = std(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6 });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), dark);
    e.position.set(spread * s, y, z);
    head.add(e);
    const g = new THREE.Mesh(new THREE.SphereGeometry(r * 0.3, 6, 6), shine);
    g.position.set(spread * s + r * 0.3, y + r * 0.35, z + r * 0.8);
    head.add(g);
  }
}

/** Beaver inventor: goggles pushed up, tool belt, broad flat tail. */
function beaver(): { root: THREE.Group; body: THREE.Group } {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const fur = std(0x7a4b2a, { roughness: 0.85 });
  const light = std(0xc79a6b, { roughness: 0.85 });
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 14), fur);
  torso.scale.set(1, 1.15, 0.95);
  torso.position.y = 0.5;
  torso.castShadow = true;
  body.add(torso);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), light);
  belly.scale.set(1, 1.2, 0.6);
  belly.position.set(0, 0.45, 0.2);
  body.add(belly);
  const head = new THREE.Group();
  head.position.set(0, 1.05, 0.05);
  body.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 14), fur);
  skull.castShadow = true;
  head.add(skull);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), light);
  muzzle.scale.set(1.2, 0.85, 1);
  muzzle.position.set(0, -0.07, 0.22);
  head.add(muzzle);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), std(0x2b1a10));
  nose.position.set(0, -0.01, 0.37);
  head.add(nose);
  const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.03), std(0xfff4d6));
  teeth.position.set(0, -0.17, 0.33);
  head.add(teeth);
  eyes(head, 0.12, 0.06, 0.25);
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), fur);
    ear.position.set(0.24 * sx, 0.2, -0.02);
    head.add(ear);
    // goggles pushed up on the forehead
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.022, 6, 14), std(0xc9963a, { metalness: 0.6, roughness: 0.35 }));
    ring.position.set(0.09 * sx, 0.2, 0.22);
    ring.rotation.x = -0.5;
    head.add(ring);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.06, 14), std(0x9fd4e6, { metalness: 0.2, roughness: 0.1, emissive: 0x2a6a80, emissiveIntensity: 0.3 }));
    lens.position.set(0.09 * sx, 0.2, 0.225);
    lens.rotation.x = -0.5;
    head.add(lens);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), std(0x3d2617));
    foot.scale.set(1, 0.5, 1.5);
    foot.position.set(0.18 * sx, 0.05, 0.1);
    body.add(foot);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.22, 4, 8), fur);
    arm.position.set(0.4 * sx, 0.6, 0.1);
    arm.rotation.z = 0.5 * sx;
    arm.name = sx < 0 ? 'arm-l' : 'arm-r';
    body.add(arm);
  }
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.025, 6, 20), std(0x3b2a1e));
  strap.rotation.x = Math.PI / 2;
  strap.position.y = 1.18;
  head.position.y = 1.05;
  body.add(strap);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.05, 8, 22), std(0x5b3a22));
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.38;
  body.add(belt);
  const tools = [std(0x9a9488, { metalness: 0.6, roughness: 0.4 }), std(0xc9963a, { metalness: 0.5 }), std(0xb5543a)];
  for (let i = 0; i < 3; i++) {
    const a = -0.9 + i * 0.9;
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.05), tools[i]!);
    t.position.set(Math.sin(a) * 0.44, 0.33, Math.cos(a) * 0.44);
    t.rotation.y = a;
    body.add(t);
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.55), std(0x4a3426, { roughness: 0.6 }));
  tail.position.set(0, 0.06, -0.55);
  tail.rotation.x = 0.15;
  body.add(tail);
  return { root, body };
}

/** Field mouse: big round ears, long tail, oversized satchel and a notebook. */
function fieldMouse(): { root: THREE.Group; body: THREE.Group } {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const fur = std(0xa98b72, { roughness: 0.85 });
  const pale = std(0xeadbc8, { roughness: 0.85 });
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), fur);
  torso.scale.set(1, 1.2, 0.95);
  torso.position.y = 0.3;
  torso.castShadow = true;
  body.add(torso);
  const head = new THREE.Group();
  head.position.set(0, 0.62, 0.04);
  body.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), fur);
  skull.castShadow = true;
  head.add(skull);
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 12), pale);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, -0.03, 0.22);
  head.add(snout);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), std(0xd36d7a));
  nose.position.set(0, -0.03, 0.33);
  head.add(nose);
  eyes(head, 0.08, 0.04, 0.16, 0.032);
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CircleGeometry(0.13, 18), fur);
    ear.position.set(0.17 * sx, 0.17, -0.02);
    ear.rotation.y = -0.3 * sx;
    head.add(ear);
    const inner = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), std(0xe9a3a0));
    inner.position.set(0.17 * sx, 0.17, -0.01);
    inner.rotation.y = -0.3 * sx;
    head.add(inner);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), std(0xe0b7a8));
    foot.scale.set(1, 0.5, 1.6);
    foot.position.set(0.1 * sx, 0.03, 0.08);
    body.add(foot);
  }
  const satchel = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.24, 0.12, 2, 0.04), std(0x4f7d54));
  satchel.position.set(-0.22, 0.26, 0.04);
  satchel.rotation.y = -0.3;
  body.add(satchel);
  const notebook = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.03), std(0xf2e3c2));
  notebook.position.set(0.1, 0.38, 0.24);
  notebook.rotation.set(-0.5, -0.2, 0.1);
  notebook.name = 'notebook';
  body.add(notebook);
  const pages = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.27, 0.01), std(0xb5543a));
  pages.position.set(0.1, 0.38, 0.225);
  pages.rotation.set(-0.5, -0.2, 0.1);
  body.add(pages);
  const tail = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.018, 6, 16, Math.PI * 1.2), std(0xd9a99a));
  tail.position.set(0, 0.12, -0.35);
  tail.rotation.set(Math.PI / 2, 0, 0.4);
  body.add(tail);
  return { root, body };
}

/**
 * Otter: long and lithe, a broad whiskered muzzle, small round ears, a thick
 * tapering tail, carrying a picnic basket for the gathering. Original design.
 * Named parts move while walking: leg-l, leg-r, tail, basket.
 */
function otter(): { root: THREE.Group; body: THREE.Group } {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const fur = std(0x6b4a2e, { roughness: 0.8 });
  const cream = std(0xe6d3ad, { roughness: 0.85 });
  const dark = std(0x2a1c12, { roughness: 0.5 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.34, 6, 14), fur);
  torso.position.y = 0.52;
  torso.castShadow = true;
  body.add(torso);
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), cream);
  chest.scale.set(0.95, 1.5, 0.55);
  chest.position.set(0, 0.6, 0.11);
  body.add(chest);
  const head = new THREE.Group();
  head.position.set(0, 0.98, 0.03);
  head.name = 'head';
  body.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), fur);
  skull.scale.set(1.05, 0.95, 1);
  skull.castShadow = true;
  head.add(skull);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), cream);
  muzzle.scale.set(1.35, 0.8, 1);
  muzzle.position.set(0, -0.045, 0.13);
  head.add(muzzle);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), dark);
  nose.scale.set(1.3, 0.8, 1);
  nose.position.set(0, -0.01, 0.225);
  head.add(nose);
  eyes(head, 0.075, 0.045, 0.135, 0.027);
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), fur);
    ear.scale.set(1, 1, 0.6);
    ear.position.set(0.135 * sx, 0.1, -0.02);
    head.add(ear);
    for (let k = 0; k < 3; k++) {
      const whisker = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 3), std(0xf6f0e2));
      whisker.rotation.z = Math.PI / 2 + sx * (0.12 * (k - 1));
      whisker.position.set(0.13 * sx, -0.045 + k * 0.012, 0.16);
      head.add(whisker);
    }
    const leg = new THREE.Group();
    leg.position.set(0.09 * sx, 0.28, 0);
    leg.name = sx < 0 ? 'leg-l' : 'leg-r';
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.12, 4, 8), fur);
    thigh.position.y = -0.11;
    leg.add(thigh);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), dark);
    foot.scale.set(1, 0.45, 1.5);
    foot.position.set(0, -0.24, 0.05);
    leg.add(foot);
    body.add(leg);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.16, 4, 8), fur);
    arm.position.set(0.15 * sx, 0.62, 0.15);
    arm.rotation.set(-1.1, 0, 0.25 * sx);
    body.add(arm);
  }
  // a thick tail that tapers to a point, held just off the ground
  const tail = new THREE.Group();
  tail.position.set(0, 0.32, -0.16);
  tail.name = 'tail';
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.62, 10), fur);
  tailCone.rotation.x = -Math.PI / 2 - 0.35;
  tailCone.position.set(0, -0.1, -0.29);
  tailCone.castShadow = true;
  tail.add(tailCone);
  body.add(tail);
  // the picnic basket, held in front
  const basket = new THREE.Group();
  basket.position.set(0, 0.5, 0.27);
  basket.name = 'basket';
  const wicker = std(0xb98a4b, { roughness: 0.95 });
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.15, 12), wicker);
  pot.castShadow = true;
  basket.add(pot);
  const cloth = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), std(0xc8493f, { roughness: 1 }));
  cloth.scale.y = 0.45;
  cloth.position.y = 0.07;
  basket.add(cloth);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.014, 5, 12, Math.PI), wicker);
  handle.position.y = 0.07;
  basket.add(handle);
  body.add(basket);
  return { root, body };
}

export interface WalkerModel {
  readonly root: THREE.Group;
  readonly body: THREE.Group;
}

/**
 * The moss carrier (PROTOTYPE art, original; D68): a round, teacup-sized
 * creature with soft moss and tiny ferns growing on its back, stubby legs and
 * big dark eyes. The ferns sway like a tail (the view moves the "tail" group).
 */
function mossCarrier(): { root: THREE.Group; body: THREE.Group } {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  // teacup-sized for its world, drawn a little larger so it reads on a phone screen beside the explorer
  const size = new THREE.Group();
  size.scale.setScalar(1.45);
  root.remove(body);
  root.add(size);
  size.add(body);
  const skin = std(0x9a7f5c, { roughness: 0.85 });
  const belly = std(0xe2cfa6, { roughness: 0.9 });
  const dark = std(0x3a2a1c, { roughness: 0.6 });
  const round = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), skin);
  round.scale.set(1, 0.8, 1.15);
  round.position.y = 0.2;
  round.castShadow = true;
  body.add(round);
  const front = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), belly);
  front.scale.set(1.05, 0.9, 0.5);
  front.position.set(0, 0.17, 0.15);
  body.add(front);
  // moss over the back, in a few soft clumps
  const mosses: readonly [number, number, number, number, number][] = [
    [0, 0.33, -0.02, 0.15, 0x5d8a3a], [-0.1, 0.3, -0.1, 0.1, 0x6f9e45], [0.1, 0.3, -0.09, 0.1, 0x7aa64c], [0.02, 0.29, 0.1, 0.09, 0x6f9e45], [-0.08, 0.27, 0.06, 0.08, 0x83b052],
  ];
  for (const [x, y, z, r, c] of mosses) {
    const clump = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), std(c, { roughness: 1, flatShading: true }));
    clump.scale.set(1, 0.55, 1);
    clump.position.set(x, y, z);
    body.add(clump);
  }
  // tiny ferns standing up out of the moss: they sway as it walks
  const ferns = new THREE.Group();
  ferns.name = 'tail';
  ferns.position.set(0, 0.36, -0.04);
  const frond = std(0x4f8f3a, { roughness: 0.9, side: THREE.DoubleSide });
  for (const [a, lean, h] of [[0, 0.25, 0.2], [2.1, 0.4, 0.16], [4.2, 0.35, 0.18], [1.0, 0.55, 0.13]] as const) {
    const f = new THREE.Group();
    f.rotation.set(lean, a, 0);
    const stem = new THREE.Mesh(new THREE.ConeGeometry(0.035, h, 4), frond);
    stem.scale.set(1, 1, 0.3);
    stem.position.y = h / 2;
    f.add(stem);
    for (let k = 1; k <= 3; k++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.022, 5, 4), frond);
      leaf.scale.set(2.2, 0.5, 1);
      leaf.position.y = (h * k) / 4;
      f.add(leaf);
    }
    ferns.add(f);
  }
  body.add(ferns);
  const head = new THREE.Group();
  head.position.set(0, 0.22, 0.2);
  head.name = 'head';
  body.add(head);
  eyes(head, 0.07, 0.03, 0.02, 0.032);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), dark);
  nose.position.set(0, -0.01, 0.045);
  head.add(nose);
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), skin);
    ear.scale.set(0.7, 1, 0.4);
    ear.position.set(0.12 * sx, 0.1, -0.03);
    ear.rotation.z = -0.4 * sx;
    head.add(ear);
    // stubby legs: the front pair steps (named for the view), the back pair stays put
    for (const [z, named] of [[0.1, true], [-0.12, false]] as const) {
      const leg = new THREE.Group();
      leg.position.set(0.11 * sx, 0.1, z);
      if (named) leg.name = sx < 0 ? 'leg-l' : 'leg-r';
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), dark);
      foot.scale.set(1, 0.6, 1.3);
      foot.position.set(0, -0.07, 0.01);
      leg.add(foot);
      body.add(leg);
    }
  }
  return { root, body };
}

/**
 * The hedgehog (PROTOTYPE art, original; D69): small and round, a soft cream
 * face and belly, a coat of brown spines with pale tips, little round ears
 * and a pointed snout. Quiet and watchful: it stands very still.
 */
function hedgehog(): { root: THREE.Group; body: THREE.Group } {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const face = std(0xe3cfa8, { roughness: 0.9 });
  const dark = std(0x2a1c12, { roughness: 0.5 });
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), face);
  torso.scale.set(1, 1.05, 1.05);
  torso.position.y = 0.32;
  torso.castShadow = true;
  body.add(torso);
  // the coat of spines over the back and head: cones pointing outward from the body's centre, in rings
  const spineGeo = new THREE.ConeGeometry(0.035, 0.17, 5);
  spineGeo.translate(0, 0.085, 0);
  const spines = new THREE.InstancedMesh(spineGeo, std(0xffffff, { roughness: 0.85 }), 140);
  spines.castShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const brown = new THREE.Color(0x6e4a2c), tip = new THREE.Color(0xb89a74), c = new THREE.Color();
  let n = 0;
  for (let ring = 0; ring < 10 && n < 140; ring++) {
    const polar = 0.25 + ring * 0.2; // from the top of the head back over the body
    const count = 6 + ring * 2;
    for (let k = 0; k < count && n < 140; k++) {
      // only the back half (away from the face, which looks along +z), plus the crown
      const az = Math.PI * 0.5 + (k / (count - 1 || 1)) * Math.PI + ring * 0.13;
      dir.set(Math.sin(polar) * Math.cos(az), Math.cos(polar), Math.sin(polar) * Math.sin(az) - 0.25).normalize();
      if (dir.y < -0.35) continue;
      pos.set(dir.x * 0.25, 0.34 + dir.y * 0.26, dir.z * 0.26);
      q.setFromUnitVectors(up, dir);
      spines.setMatrixAt(n, m.compose(pos, q, one));
      spines.setColorAt(n, c.copy(brown).lerp(tip, (n * 7) % 3 === 0 ? 0.7 : 0.1));
      n++;
    }
  }
  spines.count = n;
  body.add(spines);
  const head = new THREE.Group();
  head.position.set(0, 0.42, 0.2);
  head.name = 'head';
  body.add(head);
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 12), face);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, -0.04, 0.1);
  head.add(snout);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), dark);
  nose.position.set(0, -0.04, 0.2);
  head.add(nose);
  eyes(head, 0.075, 0.02, 0.06, 0.03);
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), face);
    ear.scale.set(1, 1, 0.5);
    ear.position.set(0.12 * sx, 0.1, -0.02);
    head.add(ear);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), dark);
    foot.scale.set(1, 0.5, 1.4);
    foot.position.set(0.12 * sx, 0.03, 0.12);
    body.add(foot);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), face);
    hand.position.set(0.16 * sx, 0.3, 0.2);
    body.add(hand);
  }
  return { root, body };
}

/** The crow: glossy blue-black, a stout beak, a little bag of collected oddments, standing tall on thin legs. */
function crow(): { root: THREE.Group; body: THREE.Group } {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const feather = std(0x1d2230, { roughness: 0.45, metalness: 0.1 });
  const sheen = std(0x2f3d5c, { roughness: 0.35, metalness: 0.15 });
  const beakMat = std(0x3a3a3a, { roughness: 0.4 });
  const legMat = std(0x4a4036, { roughness: 0.7 });
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), feather);
  torso.scale.set(0.9, 1.15, 1.25);
  torso.position.y = 0.5;
  torso.rotation.x = -0.35;
  torso.castShadow = true;
  body.add(torso);
  // folded wings along each side, and a fanned tail behind
  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), sheen);
    wing.scale.set(0.35, 0.8, 1.35);
    wing.position.set(0.17 * sx, 0.5, -0.05);
    wing.rotation.x = -0.4;
    wing.castShadow = true;
    body.add(wing);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.28, 6), legMat);
    leg.position.set(0.08 * sx, 0.14, 0.02);
    body.add(leg);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.12), legMat);
    foot.position.set(0.08 * sx, 0.01, 0.05);
    body.add(foot);
  }
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.36, 8), feather);
  tail.scale.set(1, 1, 0.3);
  tail.rotation.x = -1.9;
  tail.position.set(0, 0.36, -0.32);
  body.add(tail);
  const head = new THREE.Group();
  head.position.set(0, 0.86, 0.16);
  head.name = 'head';
  body.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), feather);
  skull.castShadow = true;
  head.add(skull);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 10), beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, -0.02, 0.22);
  head.add(beak);
  eyes(head, 0.075, 0.03, 0.11, 0.032);
  // the satchel of oddments: a strap across the chest and a small bag with a brass button and a feather poking out
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.015, 6, 20), std(0x8a5a2b, { roughness: 0.8 }));
  strap.rotation.set(0.5, 0, 0.6);
  strap.position.set(0, 0.55, 0.03);
  body.add(strap);
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.08), std(0x9b6a36, { roughness: 0.85 }));
  bag.position.set(0.2, 0.36, 0.08);
  body.add(bag);
  const button = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.01, 10), std(0xd9b04a, { metalness: 0.6, roughness: 0.3 }));
  button.rotation.x = Math.PI / 2;
  button.position.set(0.2, 0.38, 0.125);
  body.add(button);
  return { root, body };
}

/** The old turtle (chapter 5): a domed, mossy shell with darker plates, a wrinkled head on a long neck, a battered straw hat and a walking stick. */
function turtle(): { root: THREE.Group; body: THREE.Group } {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = std(0x8a9a5b, { roughness: 0.9 });
  const shellMat = std(0x5e6b3a, { roughness: 0.75 });
  const plateMat = std(0x7a6a3e, { roughness: 0.8 });
  const rim = std(0xc9b27a, { roughness: 0.85 });
  // the shell: a low dome on a pale rim, with plates in two rings round a top plate
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), shellMat);
  shell.scale.set(1, 0.85, 1.15);
  shell.position.y = 0.3;
  shell.castShadow = true;
  body.add(shell);
  const edge = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.42, 0.08, 18), rim);
  edge.scale.z = 1.15;
  edge.position.y = 0.29;
  body.add(edge);
  const plateGeo = new THREE.CylinderGeometry(0.1, 0.11, 0.03, 6);
  const top = new THREE.Mesh(plateGeo, plateMat);
  top.position.y = 0.66;
  body.add(top);
  // six plates round the top one, each lying flat on the dome (its axis along the dome's normal there)
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6, polar = 0.78;
    const n = new THREE.Vector3(Math.sin(polar) * Math.sin(a) / 1, Math.cos(polar) / 0.85, Math.sin(polar) * Math.cos(a) / 1.15).normalize();
    const pl = new THREE.Mesh(plateGeo, plateMat);
    pl.position.set(0.42 * Math.sin(polar) * Math.sin(a), 0.3 + 0.42 * 0.85 * Math.cos(polar), 0.42 * 1.15 * Math.sin(polar) * Math.cos(a));
    pl.quaternion.setFromUnitVectors(up, n);
    pl.scale.set(1.2, 1, 1.2);
    body.add(pl);
  }
  // a little moss on top (it has sat by these fields a long time)
  const moss = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), std(0x6f9a46, { roughness: 1 }));
  moss.scale.set(1.4, 0.4, 1);
  moss.position.set(-0.12, 0.66, -0.1);
  body.add(moss);
  // stubby legs
  for (const [lx, lz] of [[-0.3, 0.28], [0.3, 0.28], [-0.3, -0.3], [0.3, -0.3]] as const) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.3, 8), skin);
    leg.position.set(lx, 0.15, lz);
    leg.castShadow = true;
    body.add(leg);
  }
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 6), skin);
  tail.rotation.x = -Math.PI / 2 - 0.4;
  tail.position.set(0, 0.26, -0.5);
  body.add(tail);
  // the neck and head, held up to look at you
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.3, 8), skin);
  neck.position.set(0, 0.48, 0.48);
  neck.rotation.x = 0.5;
  body.add(neck);
  const head = new THREE.Group();
  head.position.set(0, 0.68, 0.6);
  head.name = 'head';
  body.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), skin);
  skull.scale.set(1, 0.9, 1.15);
  skull.castShadow = true;
  head.add(skull);
  const beak = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), std(0x6b7a45, { roughness: 0.8 }));
  beak.scale.set(1.2, 0.6, 0.8);
  beak.position.set(0, -0.05, 0.14);
  head.add(beak);
  eyes(head, 0.07, 0.04, 0.12, 0.028);
  // heavy, kind eyelids
  for (const sx of [-1, 1]) {
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), skin);
    lid.position.set(0.07 * sx, 0.055, 0.125);
    lid.rotation.x = 0.35;
    head.add(lid);
  }
  // a battered straw hat from his farming days
  const straw = std(0xd9b866, { roughness: 0.95 });
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 14), straw);
  brim.position.y = 0.12;
  brim.rotation.z = 0.12;
  head.add(brim);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.1, 12), straw);
  crown.position.y = 0.18;
  crown.rotation.z = 0.12;
  head.add(crown);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.122, 0.025, 12), std(0xa0522d));
  band.position.y = 0.15;
  band.rotation.z = 0.12;
  head.add(band);
  // the walking stick, leaning by his front leg
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.9, 6), std(0x7a5634, { roughness: 0.9 }));
  stick.position.set(0.42, 0.42, 0.34);
  stick.rotation.z = -0.15;
  body.add(stick);
  root.scale.setScalar(1.15);
  return { root, body };
}

/** The model for a resident who walks a route, or a companion that follows (the otter for anything else). */
export function buildWalker(species: string): WalkerModel {
  return species === 'moss_carrier' ? mossCarrier() : otter();
}

export function buildNpcs(story: StoryDefs): NpcModel[] {
  return story.npcs.map((def) => {
    const m = def.species === 'beaver' ? beaver() : def.species === 'hedgehog' ? hedgehog() : def.species === 'crow' ? crow() : def.species === 'turtle' ? turtle() : fieldMouse();
    m.root.position.set(def.position[0], def.position[1], def.position[2]);
    m.root.rotation.y = def.facing;
    m.root.name = def.id;
    return { def, ...m, place: null };
  });
}

/** Plan preview: the inventor's outline of the 12 missing deck planks, drawn over the real gap. Not solid. */
export function buildPlanPreview(cells: readonly (readonly [number, number, number])[]): THREE.Group {
  const g = new THREE.Group();
  g.name = 'bridge-plan';
  const fill = new THREE.MeshBasicMaterial({ color: 0xfff1c9, transparent: true, opacity: 0.28, depthWrite: false });
  const line = new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.14, gapSize: 0.09, transparent: true, opacity: 0.95 });
  const plank = new THREE.BoxGeometry(0.96, 0.16, 0.96);
  const edges = new THREE.EdgesGeometry(plank);
  for (const [x, y, z] of cells) {
    const f = new THREE.Mesh(plank, fill);
    f.position.set(x + 0.5, y + 0.92, z + 0.5);
    g.add(f);
    const l = new THREE.LineSegments(edges, line);
    l.position.copy(f.position);
    l.computeLineDistances();
    g.add(l);
    f.userData.cell = l.userData.cell = `${x},${y},${z}`;
  }
  g.visible = false;
  return g;
}
