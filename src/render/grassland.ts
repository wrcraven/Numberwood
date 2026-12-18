/**
 * The edge of the wandering grasslands (chapter 4; PROTOTYPE art, original).
 * An old stump where the field mouse's stone path starts, stepping stones
 * running 12 steps east to a patch of giant wildflowers, and a long root
 * ridge humped across the path (the stones beside it pushed out of line).
 * Once the roots have been felt, the ridge swells and creaks every 4th beat
 * (the same clock as the chime-wings). Outlines show where waymarkers and
 * the flag are still to be built; a pennant flies from the flag once set;
 * after the night the ridge lies one step on, and an old boundary stone with
 * the ring and three dots shows where it was.
 *
 * Everything shown comes from the game (GrassFrame); the beat is just the clock.
 */
import * as THREE from 'three';
import { std } from './waterworks.ts';
import { BEAT } from './station.ts';
import { GRASS_EDGE, endMarkerCells, pathMarkerCells, ridgeFlagCells } from '../content/woodland.ts';

export interface GrassFrame {
  /** steps from the stump to the ridge's crest */
  readonly ridgeStep: number;
  /** the roots creak every this many beats (once felt), or never */
  readonly creakEvery: number | null;
  /** for each cell of the end marker, the path markers and the flag (in that order): still to be built */
  readonly outline: readonly boolean[];
  /** the pennant on the flag */
  readonly pennant: boolean;
  /** the old boundary stone with its mark */
  readonly boundary: boolean;
}

export interface Grassland {
  readonly group: THREE.Group;
  update(f: GrassFrame, t: number, reducedMotion: boolean): void;
  /** test hook: what is drawn right now */
  state(): { ridgeX: number; creaking: boolean; outline: number; pennant: boolean; boundary: boolean };
}

export const GRASS_AT_START: GrassFrame = { ridgeStep: GRASS_EDGE.ridgeStep, creakEvery: null, outline: [], pennant: false, boundary: false };

const G = GRASS_EDGE;
const stepX = (step: number): number => G.stumpX + 0.5 + step;

export function buildGrassland(): Grassland {
  const group = new THREE.Group();
  group.name = 'grassland-edge';
  const y = G.y;
  const pathZ = G.pathZ + 0.5;

  // the old stump
  const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.55, 9), std(0x7a5634));
  stump.position.set(stepX(0), y + 0.27, pathZ);
  stump.castShadow = true;
  group.add(stump);
  const rings = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.02, 9), std(0xc79a64));
  rings.position.set(stepX(0), y + 0.56, pathZ);
  group.add(rings);

  // the stepping stones, one per step between the stump and the flowers
  const stoneMat = std(0xb9b2a2);
  const stoneGeo = new THREE.CylinderGeometry(0.3, 0.34, 0.08, 7);
  const stones: THREE.Mesh[] = [];
  for (let s = 1; s < G.steps; s++) {
    const m = new THREE.Mesh(stoneGeo, stoneMat);
    m.position.set(stepX(s), y + 0.04, pathZ);
    group.add(m);
    stones.push(m);
  }

  // the giant wildflowers at the path's end
  const stemMat = std(0x4f8f3a);
  const blooms = [0xf2a7c3, 0xf7d64a, 0xa98ee8, 0xf08a5d, 0xffffff];
  const flowers = new THREE.Group();
  flowers.name = 'giant-wildflowers';
  const spots: [number, number, number][] = [[0.6, -1.3, 2.6], [1.5, -0.4, 3.2], [1.2, 1.4, 2.4], [2.3, 0.6, 2.9], [0.3, 1.9, 2.2], [2.6, -1.6, 2.5], [3.1, 1.8, 3.0]];
  spots.forEach(([dx, dz, h], i) => {
    const x = stepX(G.steps) + dx, z = pathZ + dz;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, h, 5), stemMat);
    stem.position.set(x, y + h / 2, z);
    flowers.add(stem);
    const bloom = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.45, 7, 1, true), std(blooms[i % blooms.length]!, { side: THREE.DoubleSide }));
    bloom.position.set(x, y + h + 0.1, z);
    bloom.rotation.x = Math.PI;
    flowers.add(bloom);
    const heart = new THREE.Mesh(new THREE.SphereGeometry(0.16, 7, 5), std(0xe7b43a));
    heart.position.set(x, y + h + 0.12, z);
    flowers.add(heart);
  });
  group.add(flowers);

  // the root ridge: a long grassy hump across the path, a woody root showing along its crest
  const ridge = new THREE.Group();
  ridge.name = 'root-ridge';
  const hump = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0x6f9a46));
  hump.scale.set(0.75, 0.45, 2.3);
  ridge.add(hump);
  const root = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 3.4, 4, 8), std(0x7a5634));
  root.rotation.x = Math.PI / 2;
  root.position.y = 0.4;
  ridge.add(root);
  ridge.position.set(0, y, pathZ + 0.7);
  group.add(ridge);

  // outlines of the waymarkers and the flag still to build
  const ghostMat = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, emissive: 0x4fa8e0, emissiveIntensity: 0.35, transparent: true, opacity: 0.32, depthWrite: false });
  const ghostGeo = new THREE.BoxGeometry(0.94, 0.94, 0.94);
  const ghosts = [...endMarkerCells(), ...pathMarkerCells(), ...ridgeFlagCells()].map(([x, gy, z]) => {
    const g = new THREE.Mesh(ghostGeo, ghostMat);
    g.position.set(x + 0.5, gy + 0.5, z + 0.5);
    g.visible = false;
    group.add(g);
    return g;
  });

  // the pennant on top of the flag block
  const [fx, fy, fz] = ridgeFlagCells()[0]!;
  const pennant = new THREE.Group();
  pennant.name = 'ridge-pennant';
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 5), std(0x8a5a2b));
  pole.position.y = 0.55;
  pennant.add(pole);
  const cloth = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 1.05, 0), new THREE.Vector3(0, 0.7, 0), new THREE.Vector3(0.55, 0.88, 0)]), std(0xe0574f, { side: THREE.DoubleSide }));
  cloth.geometry.computeVertexNormals();
  pennant.add(cloth);
  pennant.position.set(fx + 0.5, fy + 1, fz + 0.5);
  pennant.visible = false;
  group.add(pennant);

  // the old boundary stone, where the ridge lay before it moved on
  const boundary = new THREE.Group();
  boundary.name = 'boundary-stone';
  const slab = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.5), std(0x8d8a80));
  slab.position.y = 0.35;
  slab.castShadow = true;
  boundary.add(slab);
  const markMat = new THREE.MeshStandardMaterial({ color: 0x3c3a36, emissive: 0x7fd0ff, emissiveIntensity: 0.4 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 6, 20), markMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.71;
  boundary.add(ring);
  for (let i = 0; i < 3; i++) {
    const a = Math.PI / 2 + (i * Math.PI * 2) / 3;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), markMat);
    dot.position.set(Math.cos(a) * 0.08, 0.72, Math.sin(a) * 0.08);
    boundary.add(dot);
  }
  boundary.position.set(stepX(G.ridgeStep), y, pathZ + 1.1);
  boundary.visible = false;
  group.add(boundary);

  let shown = { ridgeX: stepX(G.ridgeStep), creaking: false, outline: 0, pennant: false, boundary: false };
  return {
    group,
    update(f, t, reducedMotion) {
      const rx = stepX(f.ridgeStep);
      ridge.position.x = rx;
      // stones within a step of the ridge are shoved off the line
      stones.forEach((m, i) => {
        const d = stepX(i + 1) - rx;
        const near = Math.abs(d) <= 1.05;
        m.position.z = near ? pathZ - 0.7 - (1.05 - Math.abs(d)) * 0.3 : pathZ;
        m.rotation.z = near ? 0.25 * Math.sign(d || 1) : 0;
      });
      let creak = 0;
      if (f.creakEvery) {
        const beatF = t / BEAT;
        const beat = (Math.floor(beatF) % 12) + 1;
        if (beat % f.creakEvery === 0) creak = Math.max(0, 1 - (beatF - Math.floor(beatF)) * 1.6);
      }
      hump.scale.y = 0.45 + (reducedMotion ? 0 : creak * 0.12);
      ridge.rotation.y = reducedMotion ? 0 : Math.sin(t * 40) * 0.01 * creak;
      let outline = 0;
      ghosts.forEach((g, i) => {
        g.visible = f.outline[i] === true;
        if (g.visible) outline++;
      });
      ghostMat.opacity = reducedMotion ? 0.32 : 0.26 + Math.sin(t * 2.4) * 0.08;
      pennant.visible = f.pennant;
      if (!reducedMotion) cloth.rotation.y = Math.sin(t * 2.2) * 0.25;
      boundary.visible = f.boundary;
      markMat.emissiveIntensity = f.boundary && !reducedMotion ? 0.4 + Math.sin(t * 2) * 0.2 : 0.4;
      shown = { ridgeX: rx, creaking: creak > 0.05, outline, pennant: f.pennant, boundary: f.boundary };
    },
    state: () => shown,
  };
}
