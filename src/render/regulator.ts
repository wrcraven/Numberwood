/**
 * The old regulator (PROTOTYPE art, original; D57): a mossy stone box
 * standing in the edge of the stream past the troughs, with a brass dial on
 * the face that looks at the bank. The dial has one mark for each unit its
 * store can hold (12 marks in 4 sections of 3) and a pointer that turns one
 * mark for each unit drawn out of it.
 *
 * Everything shown comes from the game: a mark glows for each unit still in
 * the store, and the thump's strength is the encounter's disturbance. While
 * it is too full it thumps: the box jolts, its marks flare and a ring spreads
 * across the water (the wheel shudders with it). It thumps on its own every
 * few seconds, except while the explorer is choosing a move or answering
 * (then only each turn's pulse shows, once). Once it is calm it stops
 * thumping and its marks glow soft and even.
 */
import * as THREE from 'three';
import { BANK, PULSE, REGULATOR_SITE } from '../content/woodland.ts';
import { merged, put, std, tint } from './waterworks.ts';
import { carvedMark } from './mark.ts';

export interface RegulatorFrame {
  /** its quest is done: no more thumps, a soft even glow */
  readonly calm: boolean;
  /** units still in its store (one glowing mark each) */
  readonly store: number;
  /** the thump's strength, 0 to 1 (its disturbance against where it started) */
  readonly strength: number;
  /** thumps on its own every few seconds (not while the explorer is choosing a move or answering) */
  readonly periodic: boolean;
  /** when a turn's pulse happened (frame time), so it shows once */
  readonly thumpAt: number | null;
  /** the little flap on its side is open (the moss carrier is out, D68) */
  readonly flapOpen?: boolean;
}

export interface Regulator {
  readonly group: THREE.Group;
  /** the dial's centre, for the camera */
  readonly dial: THREE.Vector3;
  /** Draw this frame; returns the seconds since the last thump (Infinity when there has been none, or it is calm). */
  update(f: RegulatorFrame, t: number, dt: number, reducedMotion: boolean): number;
  /** test hook: what is drawn right now */
  state(): { litMarks: number; pulses: number; calm: boolean; pointer: number; flapOpen: boolean };
}

/** the dial's marks: one for each unit of the full store, in sections of three */
const MARKS = 12;
const SECTION = 3;
const DIAL_RADIUS = 0.42;
const WATER_Y = 1.42;

const COLORS = {
  lit: new THREE.Color(0xffd84a),
  flare: new THREE.Color(0xfff6d8),
  dark: new THREE.Color(0x4a4034),
  calm: new THREE.Color(0xa8dcc4),
};

/** The stone box with its moss, cap and courses (one merged mesh). */
function stoneBox(cx: number, cz: number): THREE.Mesh {
  const bottom = 0.5;
  const height = REGULATOR_SITE.top - bottom;
  const parts = [
    tint(put(new THREE.BoxGeometry(1.1, height, 0.9), cx, bottom + height / 2, cz), 0x8d8a80),
    tint(put(new THREE.BoxGeometry(1.26, 0.22, 1.06), cx, REGULATOR_SITE.top + 0.11, cz), 0x77746b),
    tint(put(new THREE.BoxGeometry(1.14, 0.06, 0.94), cx, 1.62, cz), 0x6f6c64),
    tint(put(new THREE.BoxGeometry(1.14, 0.06, 0.94), cx, 2.1, cz), 0x6f6c64),
  ];
  // moss on the cap and running down the sides to the waterline
  const moss: readonly [number, number, number, number, number][] = [
    [-0.38, REGULATOR_SITE.top + 0.24, -0.2, 0.34, 0x5d8a3a], [0.2, REGULATOR_SITE.top + 0.24, 0.18, 0.28, 0x6f9e45],
    [0.42, REGULATOR_SITE.top + 0.2, -0.36, 0.22, 0x5d8a3a], [-0.56, 2.5, 0.05, 0.2, 0x6f9e45],
    [0.56, 1.9, -0.15, 0.24, 0x5d8a3a], [-0.5, 1.5, 0.3, 0.22, 0x6f9e45], [0.3, 1.5, 0.46, 0.18, 0x5d8a3a],
  ];
  for (const [x, y, z, r, c] of moss) parts.push(tint(put(new THREE.IcosahedronGeometry(r, 0), cx + x, y, cz + z, 0, x * 3, 0, [1, 0.42, 1]), c));
  const g = merged(parts);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, std(0xffffff, { vertexColors: true }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'regulator-stone';
  return mesh;
}

export function buildRegulator(): Regulator {
  const group = new THREE.Group();
  group.name = 'regulator';
  const cx = REGULATOR_SITE.x + 0.5, cz = REGULATOR_SITE.z + 0.45;
  /** everything that jolts on a thump (the ring stays on the water) */
  const box = new THREE.Group();
  box.add(stoneBox(cx, cz));

  // the brass dial on the face toward the bank (+z), a little above the bank's edge so it shows over it
  const dialAt = new THREE.Vector3(cx, BANK + 0.55, cz + 0.46);
  const dial = new THREE.Group();
  dial.position.copy(dialAt);
  const face = new THREE.Mesh(new THREE.CircleGeometry(DIAL_RADIUS, 32), std(0x3b342a));
  const rimMat = std(0xc0913c, { metalness: 0.55, roughness: 0.4, emissive: 0xffd27a, emissiveIntensity: 0 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(DIAL_RADIUS + 0.02, 0.045, 8, 36), rimMat);
  dial.add(face, rim);
  // a brass divider between each section, and the marks between them (clockwise from the top, as the explorer sees it)
  const dividers = merged(Array.from({ length: MARKS / SECTION }, (_, i) => {
    const a = (i * Math.PI * 2 * SECTION) / MARKS;
    return put(new THREE.BoxGeometry(0.035, 0.14, 0.03), Math.sin(a) * 0.32, Math.cos(a) * 0.32, 0.02, 0, 0, -a);
  }));
  dial.add(new THREE.Mesh(dividers, std(0xc0913c, { metalness: 0.55, roughness: 0.4 })));
  const marks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.075, 0.13, 0.03), new THREE.MeshBasicMaterial({ color: 0xffffff }), MARKS);
  marks.name = 'regulator-marks';
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < MARKS; i++) {
    const a = ((i + 0.5) * Math.PI * 2) / MARKS;
    marks.setMatrixAt(i, m.compose(v.set(Math.sin(a) * 0.3, Math.cos(a) * 0.3, 0.02), q.setFromEuler(e.set(0, 0, -a)), one));
    marks.setColorAt(i, COLORS.lit);
  }
  dial.add(marks);
  // the pointer: one mark further round for each unit drawn
  const pointer = new THREE.Group();
  pointer.position.z = 0.04;
  pointer.add(
    new THREE.Mesh(put(new THREE.BoxGeometry(0.035, 0.24, 0.02), 0, 0.11, 0), std(0x8a6424, { metalness: 0.5, roughness: 0.45 })),
    new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12).rotateX(Math.PI / 2), std(0x8a6424, { metalness: 0.5, roughness: 0.45 })),
  );
  dial.add(pointer);
  box.add(dial);

  // a little wooden flap low on the east side, near the bank, hinged at its top (the moss carrier naps behind it)
  const flapFrame = new THREE.Mesh(merged([
    tint(put(new THREE.BoxGeometry(0.04, 0.36, 0.42), cx + 0.565, BANK + 0.28, cz + 0.2), 0x6b5236),
  ]), std(0xffffff, { vertexColors: true }));
  const flapHole = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.26), std(0x1d1710));
  flapHole.rotation.y = Math.PI / 2;
  flapHole.position.set(cx + 0.588, BANK + 0.27, cz + 0.2);
  const flap = new THREE.Group();
  flap.name = 'regulator-flap';
  flap.position.set(cx + 0.6, BANK + 0.42, cz + 0.2);
  const door = new THREE.Mesh(put(new THREE.BoxGeometry(0.035, 0.3, 0.34), 0, -0.15, 0), std(0x9a7448, { roughness: 0.85 }));
  const latch = new THREE.Mesh(put(new THREE.BoxGeometry(0.03, 0.05, 0.08), 0.03, -0.26, 0), std(0xc0913c, { metalness: 0.55, roughness: 0.4 }));
  door.castShadow = true;
  // the same carved mark as the hedgehog's stone, on the flap's outside (D69)
  const mark = carvedMark(0.075, 0x5a3f22);
  mark.rotation.z = -Math.PI / 2;
  mark.position.set(0.02, -0.14, 0);
  flap.add(door, latch, mark);
  box.add(flapFrame, flapHole, flap);
  let flapAngle = 0;

  // the ring that spreads across the water with each thump
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40), new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(PULSE.x, WATER_Y, PULSE.z);
  ring.name = 'pulse-ring';
  group.add(box, ring);

  let lastPeriod = -1;
  let lastThump = -Infinity;
  let pulses = 0;
  let pointerAngle = 0;
  let lit = MARKS;
  let calmShown = false;
  const c = new THREE.Color();

  return {
    group,
    dial: dialAt,
    update(f, t, dt, reducedMotion) {
      // when it thumps: on its own every few seconds, or once for each turn's pulse
      if (!f.calm && f.periodic) {
        const n = Math.floor(t / PULSE.period);
        if (n !== lastPeriod) {
          lastPeriod = n;
          lastThump = t;
          pulses += 1;
        }
      } else lastPeriod = Math.floor(t / PULSE.period);
      if (!f.calm && f.thumpAt !== null && f.thumpAt > lastThump) {
        lastThump = f.thumpAt;
        pulses += 1;
      }
      const age = f.calm ? Infinity : t - lastThump;
      const a = Math.min(age, 1000);
      const strength = f.calm ? 0 : 0.25 + 0.75 * Math.max(0, Math.min(1, f.strength));

      // the box jolts and the ring spreads (weaker as the thump weakens)
      box.position.y = reducedMotion ? 0 : Math.exp(-a * 9) * 0.05 * strength * Math.sin(a * 70);
      const ringK = Math.min(1, a / 1.8);
      (ring.material as THREE.MeshBasicMaterial).opacity = a < 1.8 ? 0.7 * strength * (1 - ringK) : 0;
      ring.scale.setScalar(reducedMotion ? 1.6 : 0.35 + ringK * 2.6);

      // a mark glows for each unit in the store (flaring on a thump); calm: every mark soft and even
      lit = f.calm ? 0 : Math.max(0, Math.min(MARKS, Math.round(f.store)));
      const flare = f.calm ? 0 : Math.exp(-a * 6);
      for (let i = 0; i < MARKS; i++) {
        // the drawn units are the first marks the pointer has passed
        const on = i >= MARKS - lit;
        if (f.calm) c.copy(COLORS.calm);
        else if (on) c.copy(COLORS.lit).lerp(COLORS.flare, flare * 0.8);
        else c.copy(COLORS.dark);
        marks.setColorAt(i, c);
      }
      if (marks.instanceColor) marks.instanceColor.needsUpdate = true;
      if (f.calm !== calmShown) {
        calmShown = f.calm;
        rimMat.emissiveIntensity = f.calm ? 0.35 : 0;
      }

      // the pointer turns to the drawn units (back to the top once it is calm)
      const target = f.calm ? 0 : ((MARKS - lit) * Math.PI * 2) / MARKS;
      pointerAngle = reducedMotion ? target : pointerAngle + (target - pointerAngle) * Math.min(1, dt * 3);
      pointer.rotation.z = -pointerAngle;

      // the flap swings up and out once it has been opened
      const flapTarget = f.flapOpen ? 1.25 : 0;
      flapAngle = reducedMotion ? flapTarget : flapAngle + (flapTarget - flapAngle) * Math.min(1, dt * 4);
      flap.rotation.z = flapAngle;
      return age;
    },
    state: () => ({ litMarks: lit, pulses, calm: calmShown, pointer: Math.round((pointerAngle * MARKS) / (Math.PI * 2)), flapOpen: flapAngle > 0.6 }),
  };
}
