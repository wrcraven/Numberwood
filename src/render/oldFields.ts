/**
 * The old fields (chapter 5; PROTOTYPE art, original). An abandoned barn at
 * the stream's edge: a plank floor, posts, a broken back wall and bare
 * rafters (so the camera can see in), and a heavy hatch in the floor under a
 * sagging roof beam. Outlines show where the explorer's two props go; once
 * they stand, the beam is straight and the hatch lies open over dark water,
 * then over dry stone steps once the cellar is let out. Three old wooden
 * flumes run south into dry, furrowed fields, filling with water (one unit
 * a step) and turning the fields green. Once felt, the hum spreads a faint
 * ring from the hatch every 6th beat. The counting stone stands on its
 * plinth once lifted: three rings of little cups (4, 3 and 2) round the ring
 * with three dots; once it runs, its cups hold water and each ring tips and
 * glows on its own beats (every 3rd, 4th and 6th).
 *
 * Everything shown comes from the game (FieldsFrame); the beat is just the clock.
 */
import * as THREE from 'three';
import { std } from './waterworks.ts';
import { BEAT } from './station.ts';
import { carvedMark } from './mark.ts';
import { OLD_FIELDS, ORIGIN_X, ORIGIN_Z, SIZE_X, WOODLAND, barnPropCells } from '../content/woodland.ts';
import { COUNTING_RINGS } from '../content/devices.ts';

export interface FieldsFrame {
  readonly hatch: 'shut' | 'flooded' | 'drained';
  /** for each prop cell: still to be built */
  readonly outline: readonly boolean[];
  /** units of water in each flume (short, middle, long) */
  readonly flumes: readonly number[];
  readonly green: boolean;
  /** the hum comes every this many beats (once felt), or never */
  readonly humEvery: number | null;
  readonly stone: 'cellar' | 'plinth' | 'running';
}

export interface OldFields {
  readonly group: THREE.Group;
  update(f: FieldsFrame, t: number, reducedMotion: boolean): void;
  /** test hook: what is drawn right now */
  state(): { hatch: string; beamSag: number; outline: number; water: number; green: boolean; humming: boolean; stone: string; ringsLit: number };
}

export const FIELDS_AT_START: FieldsFrame = { hatch: 'shut', outline: [], flumes: [0, 0, 0], green: false, humEvery: null, stone: 'cellar' };

const F = OLD_FIELDS;
const ground = (x: number, z: number): number => WOODLAND.heights[x - ORIGIN_X + (z - ORIGIN_Z) * SIZE_X]!;

/** A flat label carved into stone (a number on a ring of the counting stone). */
function carvedLabel(text: string): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#3d3a33';
    g.font = 'bold 48px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 32, 34);
  }
  const tex = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

export function buildOldFields(): OldFields {
  const group = new THREE.Group();
  group.name = 'old-fields';
  const y = F.y;
  const [bx0, bz0] = F.barn.min;
  const [bx1, bz1] = F.barn.max;
  const w = bx1 + 1 - bx0, d = bz1 + 1 - bz0;
  const cx = bx0 + w / 2, cz = bz0 + d / 2;
  const wood = std(0x8a6440, { roughness: 0.9 });
  const oldWood = std(0x6e5034, { roughness: 0.95 });
  const pale = std(0xa98a62, { roughness: 0.9 });

  // the plank floor
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), pale);
  floor.position.set(cx, y + 0.03, cz);
  floor.receiveShadow = true;
  group.add(floor);
  for (let i = 1; i < d * 2; i++) {
    const seam = new THREE.Mesh(new THREE.BoxGeometry(w, 0.065, 0.02), oldWood);
    seam.position.set(cx, y + 0.031, bz0 + i * 0.5);
    group.add(seam);
  }

  // posts at the corners and along the long sides, walls 3 blocks high
  const wallTop = y + 3;
  const postGeo = new THREE.BoxGeometry(0.22, 3, 0.22);
  for (const px of [bx0 + 0.11, bx0 + w / 3, bx0 + (2 * w) / 3, bx1 + 0.89])
    for (const pz of [bz0 + 0.11, bz1 + 0.89]) {
      const p = new THREE.Mesh(postGeo, wood);
      p.position.set(px, y + 1.5, pz);
      p.castShadow = true;
      group.add(p);
    }
  // the back wall (north, by the stream): weathered boards, most fallen low (so the camera can see in from any side)
  const board = new THREE.BoxGeometry(0.06, 1, 0.42);
  for (let i = 0; i < w * 2; i++) {
    if (i % 5 === 3) continue;
    const h = 0.6 + ((i * 37) % 7) / 10;
    const b = new THREE.Mesh(board, i % 2 ? wood : oldWood);
    b.scale.y = h;
    b.position.set(bx0 + 0.25 + i * 0.5, y + h / 2, bz0 + 0.06);
    b.rotation.y = Math.PI / 2;
    group.add(b);
  }
  // the west wall: half its boards, low and broken
  for (let i = 0; i < d * 2; i++) {
    if (i % 2) continue;
    const b = new THREE.Mesh(board, oldWood);
    b.scale.y = 0.9 + (i % 3) * 0.25;
    b.position.set(bx0 + 0.06, y + b.scale.y / 2, bz0 + 0.25 + i * 0.5);
    group.add(b);
  }
  // wall plates and bare rafters up to the ridge (2 times as high as the beam: 6 blocks above the floor)
  const ridgeY = y + 6;
  for (const pz of [bz0 + 0.11, bz1 + 0.89]) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, 0.18), wood);
    plate.position.set(cx, wallTop, pz);
    group.add(plate);
  }
  const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.2, 0.2), wood);
  ridgeBeam.position.set(cx, ridgeY, cz);
  group.add(ridgeBeam);
  const rise = ridgeY - wallTop, run = d / 2;
  const rafterLen = Math.hypot(rise, run);
  const slope = Math.atan2(rise, run);
  for (let i = 0; i <= w; i += 2) {
    for (const side of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, rafterLen), oldWood);
      r.position.set(bx0 + i + (i === w ? -0.1 : 0.1), (wallTop + ridgeY) / 2, cz + side * run / 2);
      r.rotation.x = side * slope;
      group.add(r);
    }
  }
  // the roof beam over the hatch: sagging in the middle until the props hold it (bottom at the top of the props)
  const beamY = y + F.propHeight + 0.1;
  const beam = new THREE.Group();
  beam.name = 'barn-beam';
  const halfLen = (F.propXs[1] - F.propXs[0] + 3) / 2;
  const halves = [-1, 1].map((side) => {
    const h = new THREE.Mesh(new THREE.BoxGeometry(halfLen, 0.2, 0.22), wood);
    h.castShadow = true;
    const pivot = new THREE.Group();
    pivot.position.x = side * halfLen;
    h.position.x = -side * halfLen / 2;
    pivot.add(h);
    beam.add(pivot);
    return pivot;
  });
  beam.position.set(F.hatch.x + 0.5, beamY, F.hatch.z + 0.5);
  group.add(beam);

  // the hatch: a heavy lid, then an opening (dark water, or dry steps going down)
  const hx = F.hatch.x + 0.5, hz = F.hatch.z + 0.5;
  const hinge = new THREE.Group();
  hinge.position.set(hx, y + 0.07, hz - 0.45);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.9), std(0x5a3f26, { roughness: 0.9 }));
  lid.position.z = 0.45;
  hinge.add(lid);
  const ringPull = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.015, 6, 14), std(0x8a8a86, { metalness: 0.5, roughness: 0.4 }));
  ringPull.rotation.x = Math.PI / 2;
  ringPull.position.set(0, 0.05, 0.6);
  hinge.add(ringPull);
  group.add(hinge);
  const pitWater = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.86), std(0x1d3346, { roughness: 0.2, metalness: 0.1 }));
  pitWater.rotation.x = -Math.PI / 2;
  pitWater.position.set(hx, y + 0.065, hz);
  pitWater.visible = false;
  group.add(pitWater);
  const steps = new THREE.Group();
  steps.position.set(hx, y + 0.064, hz);
  const dark = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.86), new THREE.MeshBasicMaterial({ color: 0x15120e }));
  dark.rotation.x = -Math.PI / 2;
  steps.add(dark);
  for (let i = 0; i < 3; i++) {
    const st = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.18), new THREE.MeshBasicMaterial({ color: [0x8d8778, 0x6a655a, 0x47433b][i]! }));
    st.rotation.x = -Math.PI / 2;
    st.position.set(0, 0.001, 0.3 - i * 0.24);
    steps.add(st);
  }
  steps.visible = false;
  group.add(steps);

  // outlines of the two props still to build
  const ghostMat = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, emissive: 0x4fa8e0, emissiveIntensity: 0.35, transparent: true, opacity: 0.32, depthWrite: false });
  const ghostGeo = new THREE.BoxGeometry(0.94, 0.94, 0.94);
  const ghosts = barnPropCells().map(([x, gy, z]) => {
    const g = new THREE.Mesh(ghostGeo, ghostMat);
    g.position.set(x + 0.5, gy + 0.5, z + 0.5);
    g.visible = false;
    group.add(g);
    return g;
  });

  // the three flumes: wooden troughs on legs, one cell a step, running south from the barn's front
  const flumeTop = y + 0.45;
  const waterMat = std(0x4aa3d8, { roughness: 0.15, emissive: 0x1a5f8a, emissiveIntensity: 0.25 });
  const flumeWater: THREE.Mesh[][] = [];
  for (const fl of F.flumes) {
    const cells: THREE.Mesh[] = [];
    for (let s = 0; s < fl.length; s++) {
      const z = F.flumeZ + s;
      const top = flumeTop - s * 0.04;
      const seg = new THREE.Group();
      seg.position.set(fl.x + 0.5, top, z + 0.5);
      const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 1), wood);
      seg.add(bottom);
      for (const sx of [-1, 1]) {
        const side = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 1), oldWood);
        side.position.set(sx * 0.21, 0.1, 0);
        seg.add(side);
      }
      const legH = top - ground(fl.x, z);
      if (legH > 0.05) {
        for (const sx of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, legH, 0.06), oldWood);
          leg.position.set(sx * 0.17, -legH / 2, 0);
          seg.add(leg);
        }
      }
      const wtr = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.98), waterMat);
      wtr.position.y = 0.08;
      wtr.visible = false;
      seg.add(wtr);
      cells.push(wtr);
      group.add(seg);
    }
    flumeWater.push(cells);
  }

  // the old fields: furrows south and east of the flumes, dry and cracked until watered
  const dryMat = std(0x9c7b52, { roughness: 1 });
  const greenMat = std(0x5f9e3c, { roughness: 1 });
  const furrows: THREE.Mesh[] = [];
  const sprouts = new THREE.Group();
  sprouts.name = 'field-sprouts';
  const sproutGeo = new THREE.ConeGeometry(0.06, 0.26, 5);
  const sproutMat = std(0x7cc44a);
  for (let z = F.flumeZ + 1; z <= F.clear.max[1]; z++) {
    for (let x = F.barn.min[0]; x <= F.clear.max[0]; x++) {
      if (F.flumes.some((fl) => (fl.x as number) === x && z < F.flumeZ + fl.length)) continue;
      const gy = ground(x, z);
      const fur = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.3), dryMat);
      fur.position.set(x + 0.5, gy + 0.02, z + 0.3);
      furrows.push(fur);
      group.add(fur);
      if ((x * 7 + z * 3) % 2 === 0) {
        for (let k = 0; k < 3; k++) {
          const sp = new THREE.Mesh(sproutGeo, sproutMat);
          sp.position.set(x + 0.2 + k * 0.3, gy + 0.13, z + 0.3);
          sprouts.add(sp);
        }
      }
    }
  }
  sprouts.visible = false;
  group.add(sprouts);

  // the hum: a faint ring spreading from the hatch on its beats
  const humRing = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40), new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  humRing.rotation.x = -Math.PI / 2;
  humRing.position.set(hx, y + 0.12, hz);
  group.add(humRing);

  // the plinth at the barn's east end, and the counting stone on it once lifted
  const px = F.plinth.x + 0.5, pz = F.plinth.z + 0.5;
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 1.1), std(0x8d8a80, { roughness: 0.95 }));
  plinth.position.set(px, y + 0.25, pz);
  plinth.castShadow = true;
  group.add(plinth);
  const stone = new THREE.Group();
  stone.name = 'counting-stone';
  stone.position.set(px, y + 0.5, pz);
  stone.scale.setScalar(1.25);
  const stoneMat = std(0x9d988a, { roughness: 0.9 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.82, 0.22, 28), stoneMat);
  disc.position.y = 0.11;
  disc.castShadow = true;
  stone.add(disc);
  const mark = carvedMark(0.14, 0x3c3a36);
  mark.position.y = 0.225;
  stone.add(mark);
  const markGlow = mark.children.map((c) => (c as THREE.Mesh).material as THREE.MeshStandardMaterial)[0]!;
  // three rings of cups: the ring of 3 beats outermost (4 cups), then 4 (3 cups), then 6 (2 cups)
  const radii = [0.66, 0.48, 0.3];
  const emptyCup = std(0x77726a, { roughness: 0.9 });
  const rings = COUNTING_RINGS.map((every, r) => {
    const ring = new THREE.Group();
    ring.position.y = 0.22;
    const groove = new THREE.Mesh(new THREE.TorusGeometry(radii[r]!, 0.012, 4, 36), std(0x6d695f));
    groove.rotation.x = Math.PI / 2;
    ring.add(groove);
    const cupCount = 12 / every;
    const fills: THREE.Mesh[] = [];
    const glow = new THREE.MeshStandardMaterial({ color: 0x4aa3d8, emissive: 0x7fd0ff, emissiveIntensity: 0.2, roughness: 0.2 });
    for (let k = 0; k < cupCount; k++) {
      const a = (k * Math.PI * 2) / cupCount;
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.04, 0.07, 8, 1, true), emptyCup);
      cup.position.set(Math.sin(a) * radii[r]!, 0.035, Math.cos(a) * radii[r]!);
      ring.add(cup);
      const fill = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.02, 8), glow);
      fill.position.set(cup.position.x, 0.055, cup.position.z);
      fill.visible = false;
      ring.add(fill);
      fills.push(fill);
    }
    const label = carvedLabel(String(every));
    const la = Math.PI / cupCount;
    label.position.set(Math.sin(la) * radii[r]!, 0.004, Math.cos(la) * radii[r]!);
    ring.add(label);
    stone.add(ring);
    return { ring, fills, glow, every, cupCount };
  });
  // the basin on a short pillar at the back
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.4, 8), stoneMat);
  pillar.position.set(0, 0.42, -0.72);
  stone.add(pillar);
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.1, 0.12, 12, 1, true), stoneMat);
  basin.position.set(0, 0.66, -0.72);
  stone.add(basin);
  const basinWater = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 12), waterMat);
  basinWater.position.set(0, 0.69, -0.72);
  basinWater.visible = false;
  stone.add(basinWater);
  stone.visible = false;
  group.add(stone);

  let shown = { hatch: 'shut', beamSag: 1, outline: 0, water: 0, green: false, humming: false, stone: 'cellar', ringsLit: 0 };
  return {
    group,
    update(f, t, reducedMotion) {
      const propped = f.hatch !== 'shut';
      const sag = propped ? 0 : 1;
      halves[0]!.rotation.z = -0.09 * sag;
      halves[1]!.rotation.z = 0.09 * sag;
      beam.position.y = beamY + (propped ? 0 : 0.04 + (reducedMotion ? 0 : Math.sin(t * 1.3) * 0.015));
      hinge.rotation.x = propped ? -1.9 : 0;
      pitWater.visible = f.hatch === 'flooded';
      steps.visible = f.hatch === 'drained';
      let outline = 0;
      ghosts.forEach((g, i) => {
        g.visible = f.outline[i] === true;
        if (g.visible) outline++;
      });
      ghostMat.opacity = reducedMotion ? 0.32 : 0.26 + Math.sin(t * 2.4) * 0.08;
      let water = 0;
      flumeWater.forEach((cells, i) => cells.forEach((c, s) => {
        c.visible = s < (f.flumes[i] ?? 0);
        if (c.visible) water++;
      }));
      for (const fur of furrows) fur.material = f.green ? greenMat : dryMat;
      sprouts.visible = f.green;
      const beatF = t / BEAT;
      const beat = (Math.floor(beatF) % 12) + 1;
      const into = beatF - Math.floor(beatF);
      let humming = false;
      const hm = humRing.material as THREE.MeshBasicMaterial;
      if (f.humEvery && beat % f.humEvery === 0) {
        humming = true;
        const s = reducedMotion ? 1.2 : 0.6 + into * 1.8;
        humRing.scale.set(s, s, s);
        hm.opacity = reducedMotion ? 0.35 : 0.55 * (1 - into);
      } else hm.opacity = 0;
      stone.visible = f.stone !== 'cellar';
      const running = f.stone === 'running';
      basinWater.visible = running;
      let lit = 0;
      for (const r of rings) {
        for (const fill of r.fills) fill.visible = running;
        const on = running && beat % r.every === 0;
        r.glow.emissiveIntensity = on ? 1.1 - (reducedMotion ? 0 : into * 0.6) : 0.2;
        if (on) lit++;
        // each ring steps on by one cup on its beat (a short turn while it tips)
        const before = Math.floor(Math.floor(beatF) / r.every);
        const step = (Math.PI * 2) / r.cupCount;
        r.ring.rotation.y = running ? (before + (on ? (reducedMotion ? 1 : Math.min(1, into * 2)) : 0)) * step : 0;
      }
      markGlow.emissive.setHex(0x7fd0ff);
      markGlow.emissiveIntensity = running ? (lit ? 0.9 : 0.35) : 0;
      shown = { hatch: f.hatch, beamSag: sag, outline, water, green: f.green, humming, stone: f.stone, ringsLit: lit };
    },
    state: () => shown,
  };
}
