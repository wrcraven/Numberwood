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
import { BANK, SECOND_POST, secondPostCells } from '../content/woodland.ts';

export interface StationFrame {
  /** cups on the board, one per beat (12) */
  readonly cups: readonly boolean[];
  /** the station has caught the rhythm (its quest is done) */
  readonly listening: boolean;
  /** beats (1-based) that chime */
  readonly chimes: readonly number[];
  /** the shutter's row (chapter 2, quest 2): a knock tag above each bell marked for it */
  readonly knocks?: readonly boolean[];
  /** beats (1-based) the shutter knocks on */
  readonly knockBeats?: readonly number[];
  /** the shutter's row is set: its bells ring orange with the shutter */
  readonly knocksSet?: boolean;
  /** the mill hut's shutter */
  readonly shutter?: 'still' | 'knocking' | 'latched';
  /** the second listening post (chapter 2, quest 3) */
  readonly post?: { readonly stakes: boolean; readonly outline: readonly boolean[]; readonly bells: boolean };
}

export interface Station {
  readonly group: THREE.Group;
  /** the middle of the bells, for the camera */
  readonly bells: THREE.Vector3;
  update(f: StationFrame, t: number, reducedMotion: boolean): void;
  /** test hook: what is drawn right now */
  state(): { cups: number; listening: boolean; beat: number; glowing: number; knocks: number; knocking: number; shutter: string; shutterOpen: number; stakes: boolean; outline: number; postBells: boolean; postGlowing: number };
}

/** seconds per beat (the chime-wings chime every 3 beats: a flash about every 1.5 s) */
export const BEAT = 0.5;
export const HOLLOW = { x: 19.6, y: 4, z: 30.1 } as const;
export const STATION = { x: 22.6, y: 4, z: 30.0 } as const;
/** the mill hut's north wall (x 28..31, z 23, floor y 2): the window with the loose shutter, east of the door */
export const SHUTTER = { x: 30.25, y: 2 + 1.3, z: 23.0 } as const;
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
  // a knock tag: a little wooden peg with a red tip, hung beside each bell the shutter's row marks
  const tagGeo = new THREE.BoxGeometry(0.05, 0.12, 0.03);
  const tagMat = std(0xb5482e, { roughness: 0.7 });
  const bells: { pivot: THREE.Group; mat: THREE.MeshStandardMaterial; cup: THREE.Mesh; tag: THREE.Mesh }[] = [];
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
    const tag = new THREE.Mesh(tagGeo, tagMat);
    tag.position.set(0.12, 0.02, 0.05);
    tag.rotation.z = 0.25;
    tag.visible = false;
    pivot.add(tag);
    bells.push({ pivot, mat, cup, tag });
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

  // the mill hut's window and its loose shutter, hinged on the west side
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.04), std(0x2c3540));
  win.position.set(SHUTTER.x + 0.3, SHUTTER.y, SHUTTER.z + 0.02);
  group.add(win);
  const hinge = new THREE.Group();
  hinge.position.set(SHUTTER.x, SHUTTER.y, SHUTTER.z + 0.06);
  group.add(hinge);
  const shutterBoard = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.05), std(0x5f7a4a, { roughness: 0.8 }));
  shutterBoard.position.x = 0.3;
  shutterBoard.castShadow = true;
  hinge.add(shutterBoard);
  for (const y of [-0.18, 0.18]) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 0.02), darkWood);
    slat.position.set(0.3, y, 0.03);
    hinge.add(slat);
  }
  const latch = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.04), std(0x3a3a3a, { metalness: 0.5, roughness: 0.4 }));
  latch.position.set(SHUTTER.x + 0.62, SHUTTER.y, SHUTTER.z + 0.1);
  latch.visible = false;
  group.add(latch);
  const OPEN = 1.1;

  // the mark, a third time: a ring with three dots scratched into the frame's right post
  const carved = std(0x3b2614, { roughness: 0.9 });
  const markAt = new THREE.Group();
  markAt.position.set(STATION.x + half + 0.065, STATION.y + 0.55, STATION.z);
  markAt.rotation.y = Math.PI / 2;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 5, 18), carved);
  markAt.add(ring);
  for (let k = 0; k < 3; k++) {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 4), carved);
    const a = Math.PI / 2 + (k * Math.PI * 2) / 3;
    dot.position.set(Math.cos(a) * 0.022, Math.sin(a) * 0.022, 0);
    markAt.add(dot);
  }
  frame.add(markAt);
  markAt.position.sub(frame.position);

  // the second listening post (chapter 2, quest 3): the hedgehog's stakes and string, an outline of every block still to place, then its bells
  const P = SECOND_POST;
  const stakes = new THREE.Group();
  stakes.name = 'post-stakes';
  for (const [sx, sz] of [[P.x, P.z], [P.x + P.length, P.z], [P.x, P.z + P.width], [P.x + P.length, P.z + P.width]] as const) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.7, 0.07), wood);
    st.position.set(sx, BANK + 0.35, sz);
    st.castShadow = true;
    stakes.add(st);
  }
  const stringMat = std(0xf0e6c8);
  for (const [ax, az, bx, bz] of [[P.x, P.z, P.x + P.length, P.z], [P.x, P.z + P.width, P.x + P.length, P.z + P.width], [P.x, P.z, P.x, P.z + P.width], [P.x + P.length, P.z, P.x + P.length, P.z + P.width]] as const) {
    const len = Math.hypot(bx - ax, bz - az);
    const str = new THREE.Mesh(new THREE.BoxGeometry(ax === bx ? 0.015 : len, 0.015, az === bz ? 0.015 : len), stringMat);
    str.position.set((ax + bx) / 2, BANK + 0.55, (az + bz) / 2);
    stakes.add(str);
  }
  stakes.visible = false;
  group.add(stakes);
  const ghostMat = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, emissive: 0x4fa8e0, emissiveIntensity: 0.35, transparent: true, opacity: 0.32, depthWrite: false });
  const ghostGeo = new THREE.BoxGeometry(0.94, 0.94, 0.94);
  const ghosts = secondPostCells().map(([x, y, z]) => {
    const g = new THREE.Mesh(ghostGeo, ghostMat);
    g.position.set(x + 0.5, y + 0.5, z + 0.5);
    g.visible = false;
    group.add(g);
    return g;
  });
  const postBells = new THREE.Group();
  postBells.name = 'post-bells';
  const topY = BANK + P.layers;
  const railZ = P.z + P.width / 2;
  for (const sx of [P.x + 0.15, P.x + P.length - 0.15]) {
    const up = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.1), wood);
    up.position.set(sx, topY + 0.45, railZ);
    postBells.add(up);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(P.length - 0.2, 0.07, 0.08), darkWood);
  rail.position.set(P.x + P.length / 2, topY + 0.86, railZ);
  postBells.add(rail);
  const pBells: { pivot: THREE.Group; mat: THREE.MeshStandardMaterial }[] = [];
  const step = (P.length - 0.5) / (BELLS - 1);
  for (let i = 0; i < BELLS; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(P.x + 0.25 + i * step, topY + 0.83, railZ);
    const mat = brass.clone();
    mat.side = THREE.DoubleSide;
    const bell = new THREE.Mesh(bellGeo, mat);
    bell.position.y = -0.1;
    bell.scale.setScalar(0.8);
    pivot.add(bell);
    postBells.add(pivot);
    pBells.push({ pivot, mat });
  }
  postBells.visible = false;
  group.add(postBells);

  let shown = { cups: 0, listening: false, beat: 0, glowing: 0, knocks: 0, knocking: 0, shutter: 'still', shutterOpen: 0, stakes: false, outline: 0, postBells: false, postGlowing: 0 };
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
      const knockBeats = f.knockBeats ?? [];
      const knockNow = knockBeats.includes(beat);
      const knockFlash = knockNow ? Math.max(0, 1 - since * 1.6) : 0;
      // the shutter swings out and slams back on every knocking beat
      const shutterMode = f.shutter ?? 'still';
      let open = 0;
      if (shutterMode === 'knocking' && knockBeats.length > 0) {
        const every = knockBeats[0]!;
        const sinceKnock = (((beatF - (every - 1)) % every) + every) % every; // 0 right at a knock
        open = reducedMotion ? 0.4 : OPEN * Math.pow(Math.sin((Math.PI * sinceKnock) / every), 0.6);
      }
      hinge.rotation.y = -open;
      latch.visible = shutterMode === 'latched';
      let cups = 0, glowing = 0, knocks = 0, knocking = 0;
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
        const tagged = f.knocks?.[i] === true;
        if (tagged) knocks++;
        b.tag.visible = tagged;
        // once the shutter's row is set, its bells ring orange with the shutter (both colours on beat 12)
        const knockRing = f.knocksSet === true && tagged && beat === i + 1;
        const kGlow = knockRing ? knockFlash : 0;
        if (kGlow > 0.05) knocking++;
        if (knockRing && !ringing && !reducedMotion) b.pivot.rotation.x = Math.sin(since * Math.PI * 4) * 0.35 * (1 - since);
        b.mat.emissive.setHex(kGlow > glow ? 0xff8a3a : 0xffd84a);
        b.mat.emissiveIntensity = Math.max(glow, kGlow) * 0.9;
      });
      // the second post: stakes, the outline of what is still to build, and its bells ringing with the chimes
      const post = f.post;
      stakes.visible = post?.stakes === true;
      let outline = 0;
      ghosts.forEach((g, i) => {
        g.visible = post?.outline[i] === true;
        if (g.visible) outline++;
      });
      ghostMat.opacity = reducedMotion ? 0.32 : 0.26 + Math.sin(t * 2.4) * 0.08;
      postBells.visible = post?.bells === true;
      let postGlowing = 0;
      pBells.forEach((b, i) => {
        const ringing = postBells.visible && chiming && beat === i + 1;
        b.pivot.rotation.x = ringing && !reducedMotion ? Math.sin(since * Math.PI * 4) * 0.35 * (1 - since) : 0;
        b.mat.emissive.setHex(0xffd84a);
        b.mat.emissiveIntensity = ringing ? flash * 0.9 : 0;
        if (ringing && flash > 0.05) postGlowing++;
      });
      shown = { cups, listening: f.listening, beat, glowing, knocks, knocking, shutter: shutterMode, shutterOpen: open, stakes: stakes.visible, outline, postBells: postBells.visible, postGlowing };
    },
    state: () => shown,
  };
}
