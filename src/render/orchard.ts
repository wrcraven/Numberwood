/**
 * The old orchard (chapter 3; PROTOTYPE art, original). Four rows of three
 * fruit trees east of the old sluice: two rows of apples (red fruit) and two
 * of pears (yellow fruit). While the inventor's "Growth Booster" boards send
 * every drop to the pears, the apple trees lean over towards the wet ground;
 * once the water is shared they stand nearly straight. A channel runs from
 * the sluice along each row, and later one along each sapling bed; water
 * shows in a channel when the game says it gets some. When the sluice's
 * pulse has been heard, the water surges every 3rd beat (the same clock as
 * the chime-wings). Under the moss on the sluice, once found, is the ring
 * with three dots.
 *
 * Everything shown comes from the game (OrchardFrame); the beat is just the clock.
 */
import * as THREE from 'three';
import { std } from './waterworks.ts';
import { BEAT } from './station.ts';
import { ORCHARD, ORCHARD_BEDS, orchardBedCells } from '../content/woodland.ts';

export interface OrchardFrame {
  /** 1 = the apple rows lean right over, 0 = upright */
  readonly lean: number;
  /** water running down each row's channel (units, 4 rows) */
  readonly rows: readonly number[];
  /** water running along each sapling bed (units, 2 beds) */
  readonly beds: readonly number[];
  /** the inventor's boards are on the sluice */
  readonly booster: boolean;
  /** the saplings stand in their beds */
  readonly saplings: boolean;
  /** the water surges every few beats (the pulse has been heard) */
  readonly surgeEvery: number | null;
  /** the ring with three dots shows on the sluice */
  readonly mark: boolean;
  /** while the beds are being built: for each bed cell, whether it still needs a block */
  readonly outline: readonly boolean[];
}

export interface Orchard {
  readonly group: THREE.Group;
  update(f: OrchardFrame, t: number, reducedMotion: boolean): void;
  /** test hook: what is drawn right now */
  state(): { lean: number; wetRows: number; wetBeds: number; booster: boolean; saplings: number; surging: boolean; mark: boolean; outline: number };
}

export const ORCHARD_AT_START: OrchardFrame = { lean: 1, rows: [0, 0, 6, 6], beds: [0, 0], booster: true, saplings: false, surgeEvery: null, mark: false, outline: [] };

const LEAN = 0.42; // radians, at lean 1
const BEDS_Y = 4;

export function buildOrchard(): Orchard {
  const group = new THREE.Group();
  group.name = 'orchard';
  const y = ORCHARD.y;
  const bark = std(0x6b4a2b);
  const leaf = std(0x4f8f3a);
  const pearLeaf = std(0x6f9a3c);
  const apple = std(0xc8322a, { roughness: 0.5 });
  const pear = std(0xd9c23e, { roughness: 0.5 });
  const stone = std(0x8d8a80);
  const plank = std(0x9a6a36);
  const trunkGeo = new THREE.CylinderGeometry(0.09, 0.13, 1.3, 6);
  const crownGeo = new THREE.IcosahedronGeometry(0.62, 1);
  const fruitGeo = new THREE.SphereGeometry(0.08, 6, 5);

  // the trees: a pivot at the foot of each, so the whole tree tips over
  const leaners: THREE.Group[] = [];
  ORCHARD.rowsZ.forEach((z, row) => {
    const isApple = row < 2;
    for (const x of ORCHARD.treesX) {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z);
      const trunk = new THREE.Mesh(trunkGeo, bark);
      trunk.position.y = 0.65;
      trunk.castShadow = true;
      pivot.add(trunk);
      const crown = new THREE.Mesh(crownGeo, isApple ? leaf : pearLeaf);
      crown.position.y = 1.55;
      crown.scale.set(1, 0.85, 1);
      crown.castShadow = true;
      pivot.add(crown);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + x;
        const fruit = new THREE.Mesh(fruitGeo, isApple ? apple : pear);
        fruit.position.set(Math.cos(a) * 0.5, 1.35 + (k % 2) * 0.25, Math.sin(a) * 0.5);
        pivot.add(fruit);
      }
      group.add(pivot);
      if (isApple) leaners.push(pivot);
    }
  });

  // the old sluice: a mossy stone box with four mouths facing the rows
  const S = ORCHARD.sluice;
  const sluice = new THREE.Group();
  sluice.position.set(S.x, y, S.z);
  group.add(sluice);
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 5.0), stone);
  box.position.y = 0.4;
  box.castShadow = true;
  sluice.add(box);
  const moss = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.12, 5.04), std(0x5d8a3a));
  moss.position.y = 0.82;
  sluice.add(moss);
  // where the moss has slipped away: bare stone round the mark
  const mossGap = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.13, 0.9), stone);
  mossGap.position.y = 0.83;
  mossGap.visible = false;
  sluice.add(mossGap);
  const boards = new THREE.Group();
  boards.name = 'growth-booster';
  for (const i of [0, 1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.6, 0.9), plank);
    b.position.set(0.58, 0.4, ORCHARD.rowsZ[i]! - S.z);
    boards.add(b);
  }
  const sign = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.7), std(0xd9b36a));
  sign.position.set(0.62, 0.95, ORCHARD.rowsZ[0]! - S.z + 0.75);
  boards.add(sign);
  sluice.add(boards);
  // the mark: a ring with three dots on the top of the sluice, where the moss slipped away
  const markMat = new THREE.MeshStandardMaterial({ color: 0x3c3a36, emissive: 0x7fd0ff, emissiveIntensity: 0.4 });
  const mark = new THREE.Group();
  mark.name = 'sluice-mark';
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 6, 24), markMat);
  ring.rotation.x = Math.PI / 2;
  mark.add(ring);
  for (let i = 0; i < 3; i++) {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), markMat);
    const a = Math.PI / 2 + (i * Math.PI * 2) / 3;
    dot.position.set(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12);
    mark.add(dot);
  }
  mark.position.set(0, 0.9, 0);
  mark.visible = false;
  sluice.add(mark);

  // the channels: a dark bed and a strip of water along each row and each sapling bed
  const ditch = std(0x5a4632);
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x5fb6e6, emissive: 0x2f7fb0, emissiveIntensity: 0.2, transparent: true, opacity: 0.85, roughness: 0.2 });
  const channel = (x0: number, x1: number, z: number, cy: number): THREE.Mesh => {
    const bed = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.03, 0.3), ditch);
    bed.position.set((x0 + x1) / 2, cy + 0.015, z);
    group.add(bed);
    const w = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.03, 0.24), waterMat);
    w.position.set((x0 + x1) / 2, cy + 0.04, z);
    w.visible = false;
    group.add(w);
    return w;
  };
  const rowWater = ORCHARD.rowsZ.map((z) => channel(S.x + 0.55, ORCHARD.treesX[2]! + 0.9, z + 0.45, y));
  const bedWater = ORCHARD_BEDS.map((b) => channel(b.x - 0.6, b.x + b.length, b.z - 0.2, BEDS_Y));

  // the saplings: two in each bed cell's middle, apple bed then pear bed
  const saplings = new THREE.Group();
  saplings.name = 'saplings';
  const stemGeo = new THREE.CylinderGeometry(0.03, 0.04, 0.45, 5);
  const tuftGeo = new THREE.ConeGeometry(0.2, 0.4, 6);
  ORCHARD_BEDS.forEach((b, i) => {
    for (let k = 0; k < b.length; k++) {
      const s = new THREE.Group();
      s.position.set(b.x + k + 0.5, BEDS_Y + b.layers, b.z + 0.5);
      const stem = new THREE.Mesh(stemGeo, bark);
      stem.position.y = 0.22;
      s.add(stem);
      const tuft = new THREE.Mesh(tuftGeo, i === 0 ? leaf : pearLeaf);
      tuft.position.y = 0.55;
      s.add(tuft);
      saplings.add(s);
    }
  });
  saplings.visible = false;
  group.add(saplings);

  // the outline of the beds still to build
  const ghostMat = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, emissive: 0x4fa8e0, emissiveIntensity: 0.35, transparent: true, opacity: 0.32, depthWrite: false });
  const ghostGeo = new THREE.BoxGeometry(0.94, 0.94, 0.94);
  const ghosts = orchardBedCells().map(([x, gy, z]) => {
    const g = new THREE.Mesh(ghostGeo, ghostMat);
    g.position.set(x + 0.5, gy + 0.5, z + 0.5);
    g.visible = false;
    group.add(g);
    return g;
  });

  let shown = { lean: 1, wetRows: 0, wetBeds: 0, booster: true, saplings: 0, surging: false, mark: false, outline: 0 };
  return {
    group,
    update(f, t, reducedMotion) {
      const tilt = f.lean * LEAN;
      for (const p of leaners) p.rotation.x = tilt;
      boards.visible = f.booster;
      mark.visible = f.mark;
      mossGap.visible = f.mark;
      markMat.emissiveIntensity = f.mark && !reducedMotion ? 0.4 + Math.sin(t * 2) * 0.2 : 0.4;
      // a surge: the water swells and brightens on every surging beat
      let surge = 0;
      if (f.surgeEvery) {
        const beatF = t / BEAT;
        const beat = (Math.floor(beatF) % 12) + 1;
        if (beat % f.surgeEvery === 0) surge = Math.max(0, 1 - (beatF - Math.floor(beatF)) * 1.6);
      }
      waterMat.emissiveIntensity = 0.2 + surge * 1.1;
      let wetRows = 0, wetBeds = 0;
      const show = (m: THREE.Mesh, units: number): boolean => {
        m.visible = units > 0;
        // deeper water for more units (3 units is a full channel)
        m.scale.set(1, 0.5 + Math.min(units, 6) / 3 + (reducedMotion ? 0 : surge * 0.8), Math.min(1, 0.45 + units / 5));
        return m.visible;
      };
      rowWater.forEach((m, i) => { if (show(m, f.rows[i] ?? 0)) wetRows++; });
      bedWater.forEach((m, i) => { if (show(m, f.beds[i] ?? 0)) wetBeds++; });
      saplings.visible = f.saplings;
      let outline = 0;
      ghosts.forEach((g, i) => {
        g.visible = f.outline[i] === true;
        if (g.visible) outline++;
      });
      ghostMat.opacity = reducedMotion ? 0.32 : 0.26 + Math.sin(t * 2.4) * 0.08;
      shown = { lean: f.lean, wetRows, wetBeds, booster: f.booster, saplings: f.saplings ? saplings.children.length : 0, surging: surge > 0.05, mark: f.mark, outline };
    },
    state: () => shown,
  };
}
