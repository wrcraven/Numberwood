/**
 * The player's explorer, built from an Appearance. Original low-poly
 * silhouettes (bear cub, fox, rabbit, hedgehog, otter, owlet) with dress-up
 * parts. Faces +z; feet at y = 0.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CLOTH, EYES, FUR, MARK_COLORS, PACK_COLORS, swatch, type Appearance } from '../domain/avatar/appearance.ts';

const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...extra });

const lighten = (c: number, t: number) => new THREE.Color(c).lerp(new THREE.Color(0xfff6e6), t).getHex();
const darken = (c: number, t: number) => new THREE.Color(c).lerp(new THREE.Color(0x1a120c), t).getHex();

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], scale?: [number, number, number], shadow = false): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos);
  if (scale) m.scale.set(...scale);
  m.castShadow = shadow;
  return m;
}

/** Fill `body` (a group at the avatar's feet) with the explorer's parts. */
export function populateAvatar(body: THREE.Group, a: Appearance): void {
  for (const c of [...body.children]) {
    body.remove(c);
    c.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
  const furHex = swatch(FUR, a.fur).color;
  const clothHex = swatch(CLOTH, a.cloth).color;
  const hatHex = swatch(CLOTH, a.hatColor).color;
  const eyeHex = swatch(EYES, a.eyes).color;
  const packHex = swatch(PACK_COLORS, a.packColor).color;
  // markings: 'shade' is a darker shade of the fur (the natural look); otherwise the chosen colour
  const markHex = (amount: number) => (a.markColor === 'shade' ? darken(furHex, amount) : swatch(MARK_COLORS, a.markColor).color);
  const fur = std(furHex);
  const light = std(a.species === 'owlet' ? lighten(furHex, 0.55) : lighten(furHex, 0.62));
  const dark = std(0x2a1d14, { roughness: 0.4 });
  const pink = std(0xe9a3a0);
  const cloth = std(clothHex, { roughness: 0.7 });
  const hatMat = std(hatHex, { roughness: 0.75 });
  const sp = a.species;

  // body
  const torsoScale: [number, number, number] = sp === 'otter' ? [0.92, 1.05, 1.15] : sp === 'owlet' ? [1.05, 1, 1] : [1, 0.95, 1.08];
  body.add(mesh(new THREE.SphereGeometry(0.34, 18, 14), fur, [0, 0.36, 0], torsoScale, true));
  body.add(mesh(new THREE.SphereGeometry(0.25, 14, 10), light, [0, 0.32, 0.16], [1, 1, 0.7]));

  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.74, 0.08);
  body.add(head);
  head.add(mesh(new THREE.SphereGeometry(0.26, 18, 14), fur, [0, 0, 0], sp === 'hedgehog' ? [1, 0.95, 1.05] : undefined, true));

  // face
  const eyeR = sp === 'owlet' ? 0.06 : 0.045;
  for (const s of [-1, 1]) {
    if (sp === 'owlet') head.add(mesh(new THREE.SphereGeometry(0.1, 12, 10), light, [0.1 * s, 0.05, 0.17], [1, 1, 0.4]));
    head.add(mesh(new THREE.SphereGeometry(eyeR, 10, 8), std(eyeHex, { roughness: 0.35 }), [0.1 * s, 0.06, 0.22 + (sp === 'owlet' ? 0.02 : 0)]));
    head.add(mesh(new THREE.SphereGeometry(eyeR * 0.5, 8, 6), dark, [0.1 * s, 0.06, 0.22 + eyeR * 0.75 + (sp === 'owlet' ? 0.02 : 0)]));
    head.add(mesh(new THREE.SphereGeometry(0.014, 6, 6), std(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6 }), [0.1 * s + 0.016, 0.08, 0.265]));
    if (sp !== 'owlet') head.add(mesh(new THREE.SphereGeometry(0.04, 8, 6), std(0xf0a39a), [0.17 * s, -0.06, 0.18]));
    if (a.marking === 'freckles') for (let i = 0; i < 3; i++) head.add(mesh(new THREE.SphereGeometry(0.011, 5, 4), std(markHex(0.5)), [s * (0.12 + i * 0.025), -0.02 - (i % 2) * 0.02, 0.215]));
  }
  if (a.marking === 'mask') head.add(mesh(new THREE.TorusGeometry(0.2, 0.05, 6, 20, Math.PI), std(markHex(0.55)), [0, 0.06, 0.06], [1.05, 0.55, 1]).rotateZ(0).rotateX(-0.2));

  if (sp === 'owlet') {
    const beak = mesh(new THREE.ConeGeometry(0.045, 0.1, 8), std(0xe9a23b), [0, -0.03, 0.27]);
    beak.rotation.x = Math.PI / 2 + 0.3;
    head.add(beak);
  } else {
    const snoutLong = sp === 'fox' || sp === 'hedgehog';
    if (snoutLong) {
      const snout = mesh(new THREE.ConeGeometry(0.1, 0.2, 12), light, [0, -0.05, 0.27]);
      snout.rotation.x = Math.PI / 2;
      head.add(snout);
      head.add(mesh(new THREE.SphereGeometry(0.035, 8, 8), dark, [0, -0.05, 0.37]));
    } else {
      head.add(mesh(new THREE.SphereGeometry(0.13, 12, 10), light, [0, -0.05, 0.2], [1.1, 0.85, 1]));
      head.add(mesh(new THREE.SphereGeometry(0.045, 8, 8), std(0xd36d7a), [0, -0.01, 0.33]));
    }
    if (sp === 'rabbit') head.add(mesh(new THREE.BoxGeometry(0.05, 0.04, 0.02), std(0xffffff), [0, -0.13, 0.29]));
    if (sp === 'otter') for (const s of [-1, 1]) head.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 4), std(0xf6efe2), [0.12 * s, -0.05, 0.28]).rotateZ(Math.PI / 2 + s * 0.15));
  }

  // ears / tufts / spines
  for (const s of [-1, 1]) {
    if (sp === 'cub') {
      head.add(mesh(new THREE.SphereGeometry(0.1, 12, 10), fur, [0.17 * s, 0.22, -0.02], [1, 1.1, 0.45]));
      head.add(mesh(new THREE.SphereGeometry(0.065, 10, 8), pink, [0.17 * s, 0.22, 0.02], [1, 1.1, 0.3]));
    } else if (sp === 'fox') {
      const ear = mesh(new THREE.ConeGeometry(0.1, 0.24, 4), fur, [0.15 * s, 0.27, -0.02]);
      ear.rotation.z = -0.25 * s;
      head.add(ear);
      const inner = mesh(new THREE.ConeGeometry(0.055, 0.15, 4), std(0xf6e8d8), [0.15 * s, 0.25, 0.03]);
      inner.rotation.z = -0.25 * s;
      head.add(inner);
    } else if (sp === 'rabbit') {
      const ear = mesh(new THREE.CapsuleGeometry(0.06, 0.32, 4, 10), fur, [0.09 * s, 0.4, -0.03]);
      ear.rotation.z = -0.15 * s;
      head.add(ear);
      const inner = mesh(new THREE.CapsuleGeometry(0.035, 0.26, 4, 8), pink, [0.09 * s, 0.4, 0.01]);
      inner.rotation.z = -0.15 * s;
      inner.scale.z = 0.5;
      head.add(inner);
    } else if (sp === 'otter' || sp === 'hedgehog') {
      head.add(mesh(new THREE.SphereGeometry(0.06, 10, 8), fur, [0.2 * s, 0.14, -0.04], [1, 1, 0.6]));
    } else if (sp === 'owlet') {
      const tuft = mesh(new THREE.ConeGeometry(0.05, 0.16, 6), fur, [0.15 * s, 0.26, 0]);
      tuft.rotation.z = -0.5 * s;
      head.add(tuft);
      const wing = mesh(new THREE.SphereGeometry(0.17, 12, 10), std(darken(furHex, 0.2)), [0.3 * s, 0.38, -0.02], [0.35, 0.9, 0.8]);
      wing.name = s < 0 ? 'arm-l' : 'arm-r';
      body.add(wing);
    }
  }
  if (sp === 'hedgehog') {
    const spineMat = std(darken(furHex, 0.45));
    const spineGeo = new THREE.ConeGeometry(0.035, 0.16, 5);
    for (let i = 0; i < 46; i++) {
      // a golden-angle spiral over the back half of the body and head
      const t = i / 46;
      const theta = i * 2.39996;
      const phi = 0.25 + t * 1.6;
      const r = 0.36;
      const dir = new THREE.Vector3(Math.sin(phi) * Math.cos(theta) * 0.95, Math.cos(phi) * 0.9 + 0.15, -Math.abs(Math.sin(phi) * Math.sin(theta)) - 0.15).normalize();
      const spine = new THREE.Mesh(spineGeo, spineMat);
      spine.position.set(dir.x * r, 0.5 + dir.y * r, dir.z * r);
      spine.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      body.add(spine);
    }
  }

  // feet (and socks)
  for (const s of [-1, 1]) {
    const footColor = sp === 'owlet' && a.marking !== 'socks' ? 0xe9a23b : a.marking === 'socks' ? markHex(0.2) : darken(furHex, 0.45);
    const foot = mesh(new THREE.SphereGeometry(0.09, 10, 8), std(footColor), [0.15 * s, 0.05, 0.08], [1, 0.55, 1.4]);
    foot.name = s < 0 ? 'foot-l' : 'foot-r';
    body.add(foot);
  }

  // tail
  if (sp === 'fox') {
    const tail = mesh(new THREE.SphereGeometry(0.14, 12, 10), fur, [0, 0.28, -0.45], [0.9, 0.9, 1.9]);
    tail.rotation.x = 0.5;
    body.add(tail);
    body.add(mesh(new THREE.SphereGeometry(0.08, 10, 8), std(0xf6efe2), [0, 0.38, -0.66]));
  } else if (sp === 'otter') {
    const tail = mesh(new THREE.ConeGeometry(0.1, 0.5, 10), fur, [0, 0.12, -0.5]);
    tail.rotation.x = -Math.PI / 2 + 0.2;
    body.add(tail);
  } else if (sp === 'owlet') {
    const tail = mesh(new THREE.ConeGeometry(0.12, 0.18, 6), std(darken(furHex, 0.2)), [0, 0.2, -0.34]);
    tail.rotation.x = -Math.PI / 2 - 0.5;
    body.add(tail);
  } else if (sp !== 'hedgehog') {
    body.add(mesh(new THREE.SphereGeometry(sp === 'rabbit' ? 0.12 : 0.1, 10, 8), std(lighten(furHex, 0.75)), [0, 0.26, -0.36]));
  }

  // scarf
  const scarf = mesh(new THREE.TorusGeometry(0.21, 0.065, 8, 18), cloth, [0, 0.56, 0]);
  scarf.rotation.x = Math.PI / 2;
  body.add(scarf);
  const tailEnd = mesh(new RoundedBoxGeometry(0.1, 0.2, 0.05, 2, 0.02), cloth, [0.12, 0.45, 0.2]);
  tailEnd.rotation.z = 0.25;
  body.add(tailEnd);

  // pack
  if (a.pack === 'satchel') {
    const satchel = mesh(new RoundedBoxGeometry(0.2, 0.18, 0.08, 2, 0.03), std(packHex), [0.27, 0.32, 0.05]);
    satchel.rotation.y = 0.4;
    body.add(satchel);
  } else if (a.pack === 'backpack') {
    body.add(mesh(new RoundedBoxGeometry(0.34, 0.32, 0.16, 2, 0.05), std(packHex), [0, 0.42, -0.32], undefined, true));
    body.add(mesh(new RoundedBoxGeometry(0.22, 0.12, 0.06, 2, 0.02), std(darken(packHex, 0.2)), [0, 0.36, -0.41]));
  } else if (a.pack === 'lantern') {
    const lantern = new THREE.Group();
    lantern.position.set(0.32, 0.26, 0.08);
    lantern.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 6), std(0xffd98a, { emissive: 0xffc04d, emissiveIntensity: 1.4 }), [0, 0, 0]));
    lantern.add(mesh(new THREE.ConeGeometry(0.07, 0.06, 6), std(0x4a3a2a), [0, 0.09, 0]));
    lantern.add(mesh(new THREE.TorusGeometry(0.03, 0.006, 4, 10), std(0x4a3a2a), [0, 0.14, 0]));
    body.add(lantern);
  }

  // hat
  const top = sp === 'rabbit' ? 0.2 : 0.21;
  if (a.hat === 'acorn_cap') {
    head.add(mesh(new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0x8a5a2e, { roughness: 1 }), [0, top - 0.02, 0], [1.1, 0.7, 1.1]));
    head.add(mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.08, 6), std(0x5a3a1e), [0, top + 0.15, 0]));
  } else if (a.hat === 'leaf_sprig') {
    const leaf = mesh(new THREE.SphereGeometry(0.12, 10, 6), std(0x5aa04a), [0.04, top + 0.1, 0], [0.45, 0.08, 1]);
    leaf.rotation.set(0.2, 0.4, 0.5);
    head.add(leaf);
    head.add(mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.1, 4), std(0x6b4a2a), [0, top + 0.04, 0]));
  } else if (a.hat === 'flower_crown') {
    const ring = mesh(new THREE.TorusGeometry(0.19, 0.025, 6, 20), std(0x5aa04a), [0, top - 0.02, 0]);
    ring.rotation.x = Math.PI / 2;
    head.add(ring);
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2;
      head.add(mesh(new THREE.SphereGeometry(0.04, 8, 6), std(i % 2 ? hatHex : 0xfff3c9), [Math.sin(ang) * 0.19, top, Math.cos(ang) * 0.19]));
    }
  } else if (a.hat === 'mushroom_cap') {
    head.add(mesh(new THREE.SphereGeometry(0.27, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), hatMat, [0, top - 0.04, 0], [1.1, 0.6, 1.1]));
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.3;
      head.add(mesh(new THREE.SphereGeometry(0.03, 6, 4), std(0xfffaf0), [Math.sin(ang) * 0.17, top + 0.08, Math.cos(ang) * 0.17]));
    }
  } else if (a.hat === 'knit_beanie') {
    head.add(mesh(new THREE.SphereGeometry(0.235, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), hatMat, [0, top - 0.1, -0.01], [1, 0.95, 1]));
    const band = mesh(new THREE.TorusGeometry(0.225, 0.03, 6, 20), std(lighten(hatHex, 0.4)), [0, top - 0.1, -0.01]);
    band.rotation.x = Math.PI / 2;
    head.add(band);
    head.add(mesh(new THREE.SphereGeometry(0.06, 10, 8), std(lighten(hatHex, 0.5)), [0, top + 0.14, -0.01]));
  } else if (a.hat === 'star_hood') {
    const hood = mesh(new THREE.ConeGeometry(0.24, 0.42, 12, 1, true), std(hatHex, { side: THREE.DoubleSide }), [0, top + 0.1, -0.03]);
    hood.rotation.x = -0.25;
    head.add(hood);
    const star = mesh(new THREE.OctahedronGeometry(0.05), std(0xffe27a, { emissive: 0xffd24d, emissiveIntensity: 1 }), [0, top + 0.3, -0.1]);
    head.add(star);
  }
}
