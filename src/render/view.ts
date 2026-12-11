/**
 * Three.js view: consumes snapshots of authoritative state, never decides
 * game outcomes. Owns renderer, camera rig, instanced blocks, build ghost and
 * picking. Disposes GPU resources on teardown.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MATERIALS, type MaterialDef } from '../content/materials.ts';
import { BANK, BRIDGE_POSTS, PLANK_STACK, PLOT } from '../content/woodland.ts';
import { blueprintCells } from '../domain/world/blueprint.ts';
import type { StoryDefs } from '../domain/narrative/story.ts';
import { cellNoise } from '../domain/math/rng.ts';
import { parseCellKey, type Vec3i } from '../domain/world/grid.ts';
import { groundHeight, regionCentre, type Region } from '../domain/world/region.ts';
import type { WorldState } from '../domain/world/state.ts';
import { populateAvatar } from './avatar.ts';
import type { Appearance } from '../domain/avatar/appearance.ts';
import { buildAvatar, buildNpcs, buildPlanPreview, buildScenery, buildTerrain, buildWater, type AvatarModel, type NpcModel, type Scenery, type Water } from './models.ts';

export interface CameraRig {
  yaw: number;
  pitch: number;
  distance: number;
}

export interface FrameInput {
  readonly avatarPos: readonly [number, number, number];
  readonly heading: number;
  readonly moving: boolean;
  readonly onGround: boolean;
  readonly groundBelow: number;
  readonly time: number;
  readonly reducedMotion: boolean;
  readonly build: { readonly active: boolean; readonly cursor: Vec3i | null; readonly tool: 'place' | 'remove'; readonly valid: boolean; readonly material: string };
  /** targets whose next conversation changes something (show a marker) */
  readonly news: ReadonlySet<string>;
  /** show the inventor's outline of the missing deck */
  readonly showPlan: boolean;
  /** where the guide arrow points (x, z of the current goal), or null to hide it */
  readonly guide?: readonly [number, number] | null;
  /** the route column the arrow aims at (it bends around obstacles); falls back to the goal */
  readonly guideAim?: readonly [number, number] | null;
  /** the route to the goal, as columns (drawn as a short trail of glowing dots) */
  readonly guidePath?: readonly (readonly [number, number])[] | null;
  /** deck planks in the explorer's arms */
  readonly carried?: number;
  /** deck planks left on the stack by the crossing */
  readonly stack?: number;
  /** the far end of the half-built deck is roped off */
  readonly rope?: boolean;
  /** close-up of the explorer's face (the explorer creator) */
  readonly portrait?: boolean;
}

export interface Pick {
  readonly placeCell: Vec3i;
  readonly hitCell: Vec3i;
  readonly hitIsBlock: boolean;
  /** set when the tap landed on a dashed outline spot (not solid, but selectable) */
  readonly planCell?: Vec3i;
}

export const CAMERA_LIMITS = { minPitch: 0.15, maxPitch: 1.25, minDistance: 4, maxDistance: 26 } as const;

class BlockLayer {
  private readonly meshes = new Map<string, THREE.InstancedMesh>();
  private readonly geometry = new RoundedBoxGeometry(0.98, 0.98, 0.98, 2, 0.08);
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>();
  readonly group = new THREE.Group();
  /** instance index → cell, per material, for picking */
  readonly cells = new Map<string, Vec3i[]>();
  /** newly placed blocks drop in with a little bounce: cell key → start time */
  private readonly pops = new Map<string, number>();
  private known: Set<string> | null = null;
  private clock = 0;
  private readonly where = new Map<string, { mesh: THREE.InstancedMesh; index: number; color: number }>();

  constructor(defs: readonly MaterialDef[]) {
    for (const d of defs) this.materials.set(d.id, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: d.id === 'stone' ? 0.95 : 0.8 }));
    this.group.name = 'blocks';
  }

  sync(world: WorldState): void {
    const keys = new Set(world.edits.keys());
    if (this.known) for (const k of keys) if (!this.known.has(k)) this.pops.set(k, this.clock);
    this.known = keys;
    this.where.clear();
    const byMat = new Map<string, Vec3i[]>();
    for (const [k, e] of world.edits) byMat.set(e.material, [...(byMat.get(e.material) ?? []), parseCellKey(k)]);
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    for (const def of MATERIALS) {
      const cells = byMat.get(def.id) ?? [];
      let mesh = this.meshes.get(def.id);
      if (!mesh || mesh.instanceMatrix.count < cells.length) {
        if (mesh) {
          this.group.remove(mesh);
          mesh.dispose();
        }
        const cap = Math.max(64, 2 ** Math.ceil(Math.log2(Math.max(1, cells.length))));
        mesh = new THREE.InstancedMesh(this.geometry, this.materials.get(def.id)!, cap);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.name = `blocks-${def.id}`;
        mesh.userData.materialId = def.id;
        this.meshes.set(def.id, mesh);
        this.group.add(mesh);
      }
      cells.forEach((cell, i) => {
        m.makeTranslation(cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5);
        mesh!.setMatrixAt(i, m);
        this.where.set(`${cell[0]},${cell[1]},${cell[2]}`, { mesh: mesh!, index: i, color: def.color });
        const n = cellNoise(cell[0], cell[1], cell[2], 5);
        mesh!.setColorAt(i, c.setHex(def.color).lerp(new THREE.Color(def.accent), n * 0.35));
      });
      mesh.count = cells.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.cells.set(def.id, cells);
    }
  }

  /** Animate fresh blocks: they drop in from above and settle with a small squash. */
  animate(dt: number, reducedMotion: boolean): void {
    this.clock += dt;
    if (this.pops.size === 0) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (const [k, t0] of this.pops) {
      const w = this.where.get(k);
      const t = (this.clock - t0) / 0.32;
      if (!w || t >= 1 || reducedMotion) {
        if (w) {
          const [x, y, z] = k.split(',').map(Number) as [number, number, number];
          w.mesh.setMatrixAt(w.index, m.makeTranslation(x + 0.5, y + 0.5, z + 0.5));
          w.mesh.instanceMatrix.needsUpdate = true;
        }
        this.pops.delete(k);
        continue;
      }
      const [x, y, z] = k.split(',').map(Number) as [number, number, number];
      const fall = (1 - t) * (1 - t) * 0.9;
      const squash = t > 0.7 ? 1 - Math.sin(((t - 0.7) / 0.3) * Math.PI) * 0.12 : 1;
      m.compose(new THREE.Vector3(x + 0.5, y + 0.5 + fall, z + 0.5), q, new THREE.Vector3(1 + (1 - squash) * 0.5, squash, 1 + (1 - squash) * 0.5));
      w.mesh.setMatrixAt(w.index, m);
      w.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const mesh of this.meshes.values()) mesh.dispose();
    this.geometry.dispose();
    for (const mat of this.materials.values()) mat.dispose();
  }
}

export class WorldView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly rig: CameraRig = { yaw: Math.PI + 0.35, pitch: 0.55, distance: 8.5 };
  private readonly terrain: THREE.Mesh;
  private readonly water: Water;
  private readonly scenery: Scenery;
  private readonly avatar: AvatarModel;
  private readonly npcs: NpcModel[];
  private readonly plan: THREE.Group;
  private readonly blocks = new BlockLayer(MATERIALS);
  private readonly ghost: THREE.Group;
  private readonly guideArrow: THREE.Group;
  private readonly guideTrail: THREE.InstancedMesh;
  private readonly plankStack: THREE.Group;
  private readonly carriedPlanks: THREE.Group;
  private readonly deckRope: THREE.Group;
  private carryBounce = 0;
  private viewChecks = 0;
  private readonly sun: THREE.DirectionalLight;
  private readonly dome: THREE.Mesh;
  private readonly ghostFill: THREE.Mesh;
  private readonly ghostEdges: THREE.LineSegments;
  private readonly plotGrid: THREE.LineSegments;
  private readonly raycaster = new THREE.Raycaster();
  private readonly camTarget = new THREE.Vector3();
  private readonly region: Region;
  private landSquash = 0;
  private wasOnGround = true;
  private stepPhase = 0;

  constructor(canvas: HTMLCanvasElement, region: Region, story: StoryDefs, quality: { maxDpr: number; shadows: boolean; shadowSize: number }, appearance: Appearance) {
    this.region = region;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'default' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.maxDpr));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 160);
    const sky = new THREE.Color(0xbfe3f2);
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog(0xe9e4cf, 34, 96);
    this.dome = this.skyDome();
    this.scene.add(this.dome);

    const hemi = new THREE.HemisphereLight(0xdff1ff, 0x6b5a3a, 1.5);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff0d2, 2.6);
    // the sun's shadow box follows the explorer (see followSun), so a big region keeps crisp shadows nearby
    const [cx, cz] = regionCentre(region);
    sun.position.set(cx + SUN_OFFSET[0], SUN_OFFSET[1], cz + SUN_OFFSET[2]);
    sun.target.position.set(cx, 0, cz);
    this.sun = sun;
    sun.castShadow = quality.shadows;
    sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
    const sc = sun.shadow.camera;
    sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 1; sc.far = 80;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun, sun.target);

    this.terrain = buildTerrain(region);
    this.water = buildWater(region);
    this.scenery = buildScenery(region, story);
    this.avatar = buildAvatar(appearance);
    this.npcs = buildNpcs(story);
    this.plan = buildPlanPreview(blueprintCells(region.bridge));
    this.scene.add(this.terrain, this.water.mesh, this.scenery.group, this.avatar.root, this.avatar.shadow, this.blocks.group, this.plan);
    for (const n of this.npcs) this.scene.add(n.root);
    this.guideArrow = buildGuideArrow();
    this.scene.add(this.guideArrow);
    this.guideTrail = buildGuideTrail();
    this.scene.add(this.guideTrail);
    this.plankStack = buildPlankStack();
    this.scene.add(this.plankStack);
    this.carriedPlanks = buildCarriedPlanks();
    this.avatar.root.add(this.carriedPlanks);
    this.deckRope = buildDeckRope();
    this.scene.add(this.deckRope);

    // build ghost: translucent fill + outline; distinct from solid blocks, no collision
    this.ghost = new THREE.Group();
    this.ghostFill = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.02, 1.02), new THREE.MeshBasicMaterial({ color: 0xfff6d8, transparent: true, opacity: 0.35, depthWrite: false }));
    this.ghostEdges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.04, 1.04, 1.04)), new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.12, gapSize: 0.08 }));
    this.ghost.add(this.ghostFill, this.ghostEdges);
    this.ghost.visible = false;
    this.ghost.name = 'build-ghost';
    this.scene.add(this.ghost);

    this.plotGrid = this.buildPlotGrid();
    this.scene.add(this.plotGrid);
  }

  private skyDome(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(110, 24, 12);
    const colors: number[] = [];
    const top = new THREE.Color(0x8ccbe8), horizon = new THREE.Color(0xf7e9c6), c = new THREE.Color();
    const p = geo.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const t = Math.max(0, p.getY(i) / 110);
      c.copy(horizon).lerp(top, Math.pow(t, 0.6));
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    const [cx, cz] = regionCentre(this.region);
    dome.position.set(cx, 0, cz);
    dome.renderOrder = -1;
    return dome;
  }

  private buildPlotGrid(): THREE.LineSegments {
    const pts: number[] = [];
    const y = PLOT.min[1] + 0.02;
    for (let x = PLOT.min[0]; x <= PLOT.max[0] + 1; x++) pts.push(x, y, PLOT.min[2], x, y, PLOT.max[2] + 1);
    for (let z = PLOT.min[2]; z <= PLOT.max[2] + 1; z++) pts.push(PLOT.min[0], y, z, PLOT.max[0] + 1, y, z);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.55 }));
    lines.visible = false;
    return lines;
  }

  private size = { w: 1, h: 1 };
  private insets = { right: 0, bottom: 0 };

  resize(width: number, height: number): void {
    this.size = { w: width, h: height };
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.applyInsets();
  }

  /** Keep the avatar centred in the part of the screen not covered by panels. */
  setInsets(right: number, bottom: number): void {
    this.insets = { right, bottom };
    this.applyInsets();
  }

  private applyInsets(): void {
    const { w, h } = this.size;
    const { right, bottom } = this.insets;
    if (right === 0 && bottom === 0) this.camera.clearViewOffset();
    else this.camera.setViewOffset(w, h, right / 2, bottom / 2, w, h);
    this.camera.updateProjectionMatrix();
  }

  /** Test aid: is the guide arrow showing, and which way does it point (radians, 0 = +z)? */
  guideState(): { visible: boolean; angle: number; trail: number; rope: boolean; hiddenTrees: number } {
    return { visible: this.guideArrow.visible, angle: this.guideArrow.rotation.y, trail: this.guideTrail.visible ? this.guideTrail.count : 0, rope: this.deckRope.visible, hiddenTrees: this.scenery.forest.hidden() };
  }

  /** A plank was picked up or laid (the laid one drops in via the block layer). */
  carryEvent(kind: 'picked_up' | 'laid' | 'full', _cell?: Vec3i): void {
    if (kind === 'picked_up' || kind === 'full') this.carryBounce = 1;
  }

  /** Rebuild the explorer's parts (creator preview and after changes). */
  setAppearance(a: Appearance): void {
    populateAvatar(this.avatar.body, a);
  }

  syncWorld(world: WorldState): void {
    this.blocks.sync(world);
    // the outline shows only the spots still waiting for a plank
    for (const o of this.plan.children) o.visible = !world.edits.has(String(o.userData.cell));
  }

  /** Camera-relative basis for movement input. */
  cameraBasis(): { forward: [number, number]; right: [number, number] } {
    const s = Math.sin(this.rig.yaw), c = Math.cos(this.rig.yaw);
    return { forward: [-s, -c], right: [c, -s] };
  }

  render(f: FrameInput, dt: number): void {
    const [x, y, z] = f.avatarPos;
    const a = this.avatar;
    a.root.position.set(x, y, z);
    // smooth turn toward heading
    let d = f.heading - a.root.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    a.root.rotation.y += f.portrait ? Math.atan2(Math.sin(this.rig.yaw + 0.4 - a.root.rotation.y), Math.cos(this.rig.yaw + 0.4 - a.root.rotation.y)) * Math.min(1, dt * 8) : d * Math.min(1, dt * 14);
    // waddle and landing squash (disabled for reduced motion)
    if (!f.reducedMotion) {
      if (f.onGround && !this.wasOnGround) this.landSquash = 1;
      this.landSquash = Math.max(0, this.landSquash - dt * 5);
      this.stepPhase += f.moving && f.onGround ? dt * 14 : 0;
      const bob = f.moving && f.onGround ? Math.abs(Math.sin(this.stepPhase)) * 0.06 : 0;
      a.body.position.y = bob;
      a.body.rotation.z = f.moving ? Math.sin(this.stepPhase) * 0.08 : 0;
      const sq = this.landSquash * 0.18;
      a.body.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);
    } else {
      a.body.position.y = 0;
      a.body.rotation.z = 0;
      a.body.scale.set(1, 1, 1);
    }
    this.wasOnGround = f.onGround;
    a.shadow.position.set(x, f.groundBelow + 0.02, z);
    const h = Math.max(0, y - f.groundBelow);
    a.shadow.scale.setScalar(Math.max(0.4, 1 - h * 0.2));

    // camera follows smoothly; clamps above terrain at its position
    // build camera orbits the target cell; exploration camera follows the avatar
    const cur = f.build.active ? f.build.cursor : null;
    const target = cur ? new THREE.Vector3(cur[0] + 0.5, cur[1] + 0.5, cur[2] + 0.5) : f.portrait ? new THREE.Vector3(x, y + (this.size.w < this.size.h ? -0.15 : 0.6), z) : new THREE.Vector3(x, y + 0.8, z);
    if (f.portrait) {
      // close-up from the usual (clear) camera side; the explorer turns to face the camera below.
      // Tall screens: the card covers the lower half, so aim below the explorer to frame it high.
      this.rig.pitch = 0.32;
      this.rig.distance = this.size.w < this.size.h ? 3.6 : 2.6;
    }
    this.camTarget.lerp(target, f.reducedMotion ? 1 : Math.min(1, dt * 8));
    if (this.camTarget.distanceTo(target) > 12) this.camTarget.copy(target);
    const r = this.rig;
    const cp = Math.cos(r.pitch);
    const camPos = new THREE.Vector3(
      this.camTarget.x + Math.sin(r.yaw) * cp * r.distance,
      this.camTarget.y + Math.sin(r.pitch) * r.distance,
      this.camTarget.z + Math.cos(r.yaw) * cp * r.distance,
    );
    this.camera.position.copy(camPos);
    this.camera.lookAt(this.camTarget);
    this.dome.position.set(camPos.x, 0, camPos.z); // the sky is always all round, however far the explorer goes
    this.followSun(this.camTarget);
    // trees between the camera and the explorer step out of the way (the explorer is never lost in the woods)
    if (++this.viewChecks % 3 === 0 || f.portrait) this.scenery.forest.clearView(this.camTarget, camPos);

    // ambient life
    const t = f.time;
    // guide arrow: a golden chevron on the ground by the explorer, pointing at the next goal
    const g = f.guide;
    const gd = g ? Math.hypot(g[0] - x, g[1] - z) : 0;
    this.guideArrow.visible = !!g && gd > 2.2 && !f.build.active && !f.portrait;
    if (g && this.guideArrow.visible) {
      // aim along the walkable route (it bends around things), not through walls
      const aim = f.guideAim ? [f.guideAim[0] + 0.5, f.guideAim[1] + 0.5] as const : g;
      const ang = Math.atan2(aim[0] - x, aim[1] - z);
      const pulse = f.reducedMotion ? 0 : Math.sin(t * 4) * 0.08;
      this.guideArrow.position.set(x + Math.sin(ang) * (0.95 + pulse), f.groundBelow + 0.04, z + Math.cos(ang) * (0.95 + pulse));
      this.guideArrow.rotation.y = ang;
    }
    this.updateTrail(f, x, z, t);
    this.blocks.animate(dt, f.reducedMotion);
    // the plank stack by the crossing shows what is left; the explorer carries the rest
    const stackN = f.stack ?? 0;
    this.plankStack.visible = stackN > 0;
    this.plankStack.children.forEach((c) => { if (c.name === 'stack-plank') c.visible = (c.userData.i as number) < stackN; });
    this.deckRope.visible = !!f.rope;
    const carried = f.carried ?? 0;
    this.carriedPlanks.visible = carried > 0 && !f.portrait;
    this.carriedPlanks.children.forEach((c, i) => { c.visible = i < carried; });
    this.carryBounce = Math.max(0, this.carryBounce - dt * 4);
    this.carriedPlanks.position.y = 0.86 + (f.reducedMotion ? 0 : Math.sin(this.carryBounce * Math.PI) * 0.12 + (f.moving ? Math.abs(Math.sin(this.stepPhase)) * 0.03 : 0));
    this.water.update(t, !f.reducedMotion);
    // the wheel turns slowly the wrong way: a mystery for the next chapter
    this.scenery.wheel.rotor.rotation.z = f.reducedMotion ? 0.3 : t * 0.35;
    if (this.scenery.gear && !f.reducedMotion) this.scenery.gear.rotation.z = t * 0.8;
    for (const [id, m] of this.scenery.poiMarkers) {
      m.visible = f.news.has(id) && !f.build.active;
      m.position.y = (m.userData.baseY as number) + (f.reducedMotion ? 0 : Math.sin(t * 2 + m.position.x) * 0.12);
      m.rotation.y = f.reducedMotion ? 0 : t;
    }
    // residents: idle breathing, and turn to face the player when close
    for (const n of this.npcs) {
      const dx = x - n.def.position[0], dz = z - n.def.position[2];
      const near = Math.hypot(dx, dz) < n.def.talkRadius + 1;
      const want = near ? Math.atan2(dx, dz) : n.def.facing;
      let d = want - n.root.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      n.root.rotation.y += d * Math.min(1, dt * 5);
      if (!f.reducedMotion) {
        const phase = t * 2.1 + n.def.position[0];
        n.body.scale.y = 1 + Math.sin(phase) * 0.02;
        const arm = n.body.getObjectByName('arm-r');
        if (arm) arm.rotation.x = Math.sin(t * 3) * 0.35; // the inventor tinkers
        const book = n.body.getObjectByName('notebook');
        if (book) book.rotation.z = 0.1 + Math.sin(t * 1.3) * 0.08;
      }
    }
    this.plan.visible = f.showPlan;

    // build mode visuals
    this.plotGrid.visible = f.build.active;
    this.ghost.visible = cur !== null;
    if (cur) {
      this.ghost.position.set(cur[0] + 0.5, cur[1] + 0.5, cur[2] + 0.5);
      const fill = this.ghostFill.material as THREE.MeshBasicMaterial;
      const edge = this.ghostEdges.material as THREE.LineDashedMaterial;
      const removing = f.build.tool === 'remove';
      fill.color.setHex(!f.build.valid ? 0xd9534f : removing ? 0xf0a35e : (MATERIALS.find((m) => m.id === f.build.material)?.color ?? 0xffffff));
      fill.opacity = f.build.valid ? 0.45 : 0.25;
      edge.color.setHex(f.build.valid ? 0xffffff : 0x5a1f1d);
      // dashed outline when invalid, solid when valid: validity is never colour-only
      edge.dashSize = f.build.valid ? 10 : 0.1;
      edge.gapSize = f.build.valid ? 0 : 0.08;
      this.ghostEdges.computeLineDistances();
    }
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Keep the sun's shadow box centred on what the camera looks at. The centre
   * snaps to whole shadow-map texels so shadow edges do not shimmer as the
   * explorer walks.
   */
  private followSun(at: THREE.Vector3): void {
    const cam = this.sun.shadow.camera;
    const texel = (cam.right - cam.left) / Math.max(1, this.sun.shadow.mapSize.x);
    const snap = (v: number) => Math.round(v / texel) * texel;
    const x = snap(at.x), z = snap(at.z);
    this.sun.target.position.set(x, 0, z);
    this.sun.position.set(x + SUN_OFFSET[0], SUN_OFFSET[1], z + SUN_OFFSET[2]);
  }

  /** A short trail of glowing dots along the route ahead (skipping the explorer's own column). */
  private updateTrail(f: FrameInput, x: number, z: number, t: number): void {
    const path = f.guidePath ?? null;
    const show = this.guideArrow.visible && !!path && path.length > 2;
    const m = new THREE.Matrix4();
    let n = 0;
    if (show) {
      const ahead = path!.slice(1, 1 + TRAIL_DOTS);
      ahead.forEach((col, i) => {
        const cx = col[0] + 0.5, cz = col[1] + 0.5;
        if (Math.hypot(cx - x, cz - z) < 0.8) return;
        const y = this.groundY(col[0], col[1]) + 0.06;
        const pulse = f.reducedMotion ? 1 : 0.8 + 0.25 * Math.sin(t * 5 - i * 0.7);
        const s = (1 - i / (TRAIL_DOTS + 2)) * pulse;
        m.compose(new THREE.Vector3(cx, y, cz), new THREE.Quaternion(), new THREE.Vector3(s, 1, s));
        this.guideTrail.setMatrixAt(n++, m);
      });
    }
    this.guideTrail.count = n;
    this.guideTrail.instanceMatrix.needsUpdate = true;
    this.guideTrail.visible = n > 0;
  }

  private groundY(x: number, z: number): number {
    // the trail only runs where the explorer can walk: ground level, or a laid deck plank over the water
    const r = this.region;
    if (r.waterColumns.has(`${x},${z}`)) return BANK;
    const h = groundHeight(r, x, z);
    return Number.isFinite(h) ? Math.max(0, h) : BANK;
  }

  /** Screen point (CSS px relative to canvas) → build target. */
  pick(clientX: number, clientY: number): Pick | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const outline = this.plan.visible ? this.plan.children.filter((o) => o.visible && o instanceof THREE.Mesh) : [];
    const hits = this.raycaster.intersectObjects([this.terrain, ...this.blocks.group.children, ...outline], false);
    const hit = hits[0];
    if (!hit || !hit.face) return null;
    if (outline.includes(hit.object)) {
      const c = String(hit.object.userData.cell).split(',').map(Number) as unknown as Vec3i;
      return { placeCell: c, hitCell: c, hitIsBlock: false, planCell: c };
    }
    const n = hit.face.normal.clone();
    // snap bevel normals to the dominant axis
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    const axis = ax > ay && ax > az ? new THREE.Vector3(Math.sign(n.x), 0, 0) : ay > az ? new THREE.Vector3(0, Math.sign(n.y), 0) : new THREE.Vector3(0, 0, Math.sign(n.z));
    const p = hit.point;
    const out = p.clone().addScaledVector(axis, 0.5);
    const inn = p.clone().addScaledVector(axis, -0.5);
    return {
      placeCell: [Math.floor(out.x), Math.floor(out.y), Math.floor(out.z)],
      hitCell: [Math.floor(inn.x), Math.floor(inn.y), Math.floor(inn.z)],
      hitIsBlock: hit.object !== this.terrain,
    };
  }

  /** For tests and accessibility helpers: where a cell centre appears on screen. */
  projectCell(c: Vec3i): { x: number; y: number } {
    const v = new THREE.Vector3(c[0] + 0.5, c[1] + 0.5, c[2] + 0.5).project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  /** Test aid: render now and count coarse distinct colours on a sample grid. */
  distinctColors(): number {
    this.renderer.render(this.scene, this.camera);
    const gl = this.renderer.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const px = new Uint8Array(4);
    const seen = new Set<number>();
    for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) {
      gl.readPixels(Math.floor((w * i) / 16), Math.floor((h * j) / 16), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      seen.add(((px[0]! >> 4) << 8) | ((px[1]! >> 4) << 4) | (px[2]! >> 4));
    }
    return seen.size;
  }

  dispose(): void {
    this.blocks.dispose();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    });
    this.renderer.dispose();
  }
}

const TRAIL_DOTS = 9;
/** where the sun sits relative to the point it lights (the shadow box follows the explorer) */
const SUN_OFFSET = [-14, 28, -12] as const;

/** Glowing stepping-stone dots for the guide trail (instanced; only a few are visible). */
function buildGuideTrail(): THREE.InstancedMesh {
  const geo = new THREE.CircleGeometry(0.13, 14);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.85, depthWrite: false });
  const mesh = new THREE.InstancedMesh(geo, mat, TRAIL_DOTS);
  mesh.name = 'guide-trail';
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

/** The inventor's stack of 12 deck planks on a little pallet beside the crossing. */
function buildPlankStack(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'plank-stack';
  const wood = new THREE.MeshStandardMaterial({ color: 0x9c6b3c, roughness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x6e4826, roughness: 0.9 });
  const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.1, 0.9), dark);
  pallet.position.y = 0.05;
  pallet.castShadow = pallet.receiveShadow = true;
  g.add(pallet);
  const plankGeo = new RoundedBoxGeometry(0.94, 0.07, 0.44, 1, 0.02);
  for (let i = 0; i < 12; i++) {
    const p = new THREE.Mesh(plankGeo, i % 3 === 1 ? dark : wood);
    const layer = Math.floor(i / 2);
    p.position.set(0, 0.14 + layer * 0.075, (i % 2 === 0 ? -0.22 : 0.22));
    p.rotation.y = layer % 2 ? 0.04 : -0.03;
    p.castShadow = true;
    p.name = 'stack-plank';
    p.userData.i = i;
    g.add(p);
  }
  // a rope tie and a tag, so it reads as "the planks the inventor stacked for you"
  const rope = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.02, 4, 16), new THREE.MeshStandardMaterial({ color: 0xcbb68b }));
  rope.rotation.y = Math.PI / 2;
  rope.position.y = 0.32;
  g.add(rope);
  g.position.set(PLANK_STACK.x + 0.5, BANK, PLANK_STACK.z + 0.5);
  g.visible = false;
  return g;
}

/** Up to six planks (one deck row) carried across the explorer's back. Children are shown one per carried plank. */
function buildCarriedPlanks(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'carried-planks';
  const geo = new RoundedBoxGeometry(0.86, 0.06, 0.26, 1, 0.02);
  const mats = [0x9c6b3c, 0xa8774a, 0x8c5f35, 0xb07f4f].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }));
  for (let i = 0; i < 6; i++) {
    const p = new THREE.Mesh(geo, mats[i % mats.length]!);
    p.position.set((i % 2 ? 0.03 : -0.03), i * 0.062, -0.26);
    p.rotation.y = (i % 2 ? 0.05 : -0.05);
    p.castShadow = true;
    g.add(p);
  }
  g.position.y = 0.86;
  g.visible = false;
  return g;
}

/**
 * A sagging rope with little pennants between the two far-bank posts: the
 * half-built crossing is closed until the deck is finished.
 */
function buildDeckRope(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'deck-rope';
  const far = Math.max(...BRIDGE_POSTS.map((p) => p[2]));
  const posts = BRIDGE_POSTS.filter((p) => p[2] === far).sort((a, b) => a[0] - b[0]);
  const a = posts[0]!, b = posts[posts.length - 1]!;
  const top = a[1] + 0.88;
  const start = new THREE.Vector3(a[0] + 0.5, top, a[2] + 0.5);
  const end = new THREE.Vector3(b[0] + 0.5, top, b[2] + 0.5);
  const mid = start.clone().lerp(end, 0.5);
  mid.y -= 0.32;
  const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
  const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.035, 6, false), new THREE.MeshStandardMaterial({ color: 0xd8c08e, roughness: 0.95 }));
  rope.castShadow = true;
  g.add(rope);
  const flagGeo = new THREE.BufferGeometry();
  flagGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.11, 0, 0, 0.11, 0, 0, 0, -0.24, 0], 3));
  flagGeo.computeVertexNormals();
  const colors = [0xe0603a, 0xf2c14e, 0xe0603a, 0xf2c14e, 0xe0603a];
  colors.forEach((c, i) => {
    const t = (i + 1) / (colors.length + 1);
    const flag = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.8 }));
    flag.position.copy(curve.getPoint(t));
    flag.position.y -= 0.02;
    g.add(flag);
  });
  g.visible = false;
  return g;
}

/** A flat golden chevron that lies on the ground; it points along +z before rotation. */
function buildGuideArrow(): THREE.Group {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.42);
  shape.lineTo(0.32, 0.02);
  shape.lineTo(0.16, 0.02);
  shape.lineTo(0.16, -0.3);
  shape.lineTo(-0.16, -0.3);
  shape.lineTo(-0.16, 0.02);
  shape.lineTo(-0.32, 0.02);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 });
  geo.rotateX(Math.PI / 2); // lie flat: the tip (shape +y) now points along +z, thickness hangs below y = 0
  geo.translate(0, 0.07, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffd34d, emissive: 0xffb300, emissiveIntensity: 0.55, roughness: 0.4 });
  const arrow = new THREE.Mesh(geo, mat);
  const g = new THREE.Group();
  g.name = 'guide-arrow';
  g.add(arrow);
  g.visible = false;
  return g;
}
