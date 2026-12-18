/**
 * The chime hollow and the hedgehog's listening station on the north meadow
 * (chapter 2, quest 1; PROTOTYPE art, original). In the hollow a small cloud
 * of chime-wings hovers: translucent insects with glowing, bell-shaped wings
 * that flash together on every chiming beat (every 3rd beat) and dim between.
 * Beside it stands the station: a wooden frame with 12 little brass bells in
 * two rows, one per beat, and a catch-cup under each bell the explorer has
 * cupped. Once it is listening, the cupped bells swing and glow on the same
 * beats as the chime-wings.
 *
 * Everything shown comes from the game (the cups, listening or not); the
 * beat itself is just the clock (BEAT seconds a beat).
 */
import * as THREE from 'three';
import { std } from './waterworks.ts';

export interface StationFrame {
  /** cups on the board, one per beat (12) */
  readonly cups: readonly boolean[];
  /** the station has caught the rhythm (its quest is done) */
  readonly listening: boolean;
  /** beats (1-based) that chime */
  readonly chimes: readonly number[];
}

export interface Station {
  readonly group: THREE.Group;
  /** the middle of the bells, for the camera */
  readonly bells: THREE.Vector3;
  update(f: StationFrame, t: number, reducedMotion: boolean): void;
  /** test hook: what is drawn right now */
  state(): { cups: number; listening: boolean; beat: number; glowing: number };
}

/** seconds per beat (the chime-wings chime every 3 beats: a flash about every 1.5 s) */
export const BEAT = 0.5;
export const HOLLOW = { x: 19.6, y: 4, z: 30.1 } as const;
export const STATION = { x: 22.6, y: 4, z: 30.0 } as const;
const BELLS = 12;
const PER_ROW = 6;
const SPACING = 0.34;
const ROW_Y = [1.45, 1.0] as const;
const WINGS = 11;

export function buildStation(): Station {
  const group = new THREE.Group();
  group.name = 'listening-station';
  const wood = std(0x8a5a2b);
  const darkWood = std(0x6a4321);
  const brass = std(0xc9a13e, { metalness: 0.6, roughness: 0.35 });
  const cupMat = std(0x4aa3c9, { roughness: 0.5 });

  // the frame: two posts, two rails, a little roof board
  const frame = new THREE.Group();
  frame.position.set(STATION.x, STATION.y, STATION.z);
  group.add(frame);
  const half = (PER_ROW * SPACING) / 2 + 0.18;
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.9, 0.12), wood);
    post.position.set(sx * half, 0.95, 0);
    post.castShadow = true;
    frame.add(post);
  }
  for (const y of ROW_Y) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.12, 0.07, 0.08), darkWood);
    rail.position.set(0, y + 0.22, 0);
    frame.add(rail);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.4, 0.06, 0.4), wood);
  roof.position.set(0, 1.93, 0);
  roof.castShadow = true;
  frame.add(roof);

  // the bells (1..12, left to right, top row first) and a cup under each
  const bellGeo = new THREE.CylinderGeometry(0.035, 0.095, 0.16, 12, 1, true);
  const cupGeo = new THREE.CylinderGeometry(0.06, 0.045, 0.07, 10);
  const bells: { pivot: THREE.Group; mat: THREE.MeshStandardMaterial; cup: THREE.Mesh }[] = [];
  for (let i = 0; i < BELLS; i++) {
    const row = Math.floor(i / PER_ROW), col = i % PER_ROW;
    const pivot = new THREE.Group();
    pivot.position.set((col - (PER_ROW - 1) / 2) * SPACING, ROW_Y[row]! + 0.19, 0);
    frame.add(pivot);
    const mat = brass.clone();
    mat.side = THREE.DoubleSide;
    const bell = new THREE.Mesh(bellGeo, mat);
    bell.position.y = -0.1;
    pivot.add(bell);
    const cup = new THREE.Mesh(cupGeo, cupMat);
    cup.position.y = -0.24;
    cup.visible = false;
    pivot.add(cup);
    bells.push({ pivot, mat, cup });
  }

  // the hollow: a ring of pale stones and the chime-wings above it
  const stoneMat = std(0x9a948a);
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12 + (k % 3) * 0.03, 0), stoneMat);
    s.position.set(HOLLOW.x + Math.cos(a) * 1.1, HOLLOW.y + 0.06, HOLLOW.z + Math.sin(a) * 1.1);
    group.add(s);
  }
  const bodyMat = std(0x3a4a3a, { roughness: 0.6 });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xbfe8ff, emissive: 0x7fd0ff, emissiveIntensity: 0.6, transparent: true, opacity: 0.8, side: THREE.DoubleSide, roughness: 0.3 });
  const wingGeo = new THREE.ConeGeometry(0.07, 0.11, 8, 1, true);
  const wings: { g: THREE.Group; phase: number; r: number; h: number }[] = [];
  for (let k = 0; k < WINGS; k++) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.05, 3, 6), bodyMat);
    body.rotation.z = Math.PI / 2;
    g.add(body);
    for (const sx of [-1, 1]) {
      const w = new THREE.Mesh(wingGeo, wingMat);
      w.position.set(0, 0.03, sx * 0.05);
      w.rotation.x = sx * 0.5;
      g.add(w);
    }
    g.scale.setScalar(2.2);
    group.add(g);
    wings.push({ g, phase: k * 2.399, r: 0.3 + ((k * 37) % 7) * 0.1, h: 0.6 + ((k * 13) % 5) * 0.12 });
  }

  let shown = { cups: 0, listening: false, beat: 0, glowing: 0 };
  return {
    group,
    bells: new THREE.Vector3(STATION.x, STATION.y + 1.2, STATION.z),
    update(f, t, reducedMotion) {
      const beatF = t / BEAT;
      const beat = (Math.floor(beatF) % BELLS) + 1;
      const since = beatF - Math.floor(beatF); // 0 at the start of a beat
      const chiming = f.chimes.includes(beat);
      const flash = chiming ? Math.max(0, 1 - since * 1.6) : 0;
      wingMat.emissiveIntensity = 0.6 + flash * 2.2;
      for (const w of wings) {
        const a = reducedMotion ? w.phase : w.phase + t * 0.6;
        w.g.position.set(HOLLOW.x + Math.cos(a) * w.r, HOLLOW.y + w.h + (reducedMotion ? 0 : Math.sin(t * 3 + w.phase) * 0.06), HOLLOW.z + Math.sin(a) * w.r);
        w.g.rotation.y = -a;
      }
      let cups = 0, glowing = 0;
      bells.forEach((b, i) => {
        const cupped = f.cups[i] === true;
        if (cupped) cups++;
        b.cup.visible = cupped;
        // a listening station rings its cupped bells with the chime-wings
        const ringing = f.listening && cupped && beat === i + 1;
        const swing = ringing && !reducedMotion ? Math.sin(since * Math.PI * 4) * 0.35 * (1 - since) : 0;
        b.pivot.rotation.x = swing;
        const glow = ringing ? flash : 0;
        if (glow > 0.05) glowing++;
        b.mat.emissive.setHex(0xffd84a);
        b.mat.emissiveIntensity = glow * 0.9;
      });
      shown = { cups, listening: f.listening, beat, glowing };
    },
    state: () => shown,
  };
}
