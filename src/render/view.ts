/**
 * Three.js view: consumes snapshots of authoritative state, never decides
 * game outcomes. Owns renderer, camera rig, instanced blocks, build ghost and
 * picking. Disposes GPU resources on teardown.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MATERIAL_BY_ID, type Surface } from '../content/materials.ts';
import { paintHex } from '../content/palette.ts';
import { BANK, BRIDGE_POSTS, PLANK_STACK, PLOT } from '../content/woodland.ts';
import { blueprintCells } from '../domain/world/blueprint.ts';
import type { StoryDefs } from '../domain/narrative/story.ts';
import { cellNoise } from '../domain/math/rng.ts';
import { parseCellKey, type Vec3i } from '../domain/world/grid.ts';
import { groundHeight, regionCentre, type Region } from '../domain/world/region.ts';
import type { BlockEdit, WorldState } from '../domain/world/state.ts';
import type { ShapeId } from '../domain/world/shapes.ts';
import { bodyMaterial, glassMaterial, glowMaterial, LAYERS, NATURAL_COLOR, pieceGeometry, pieceOutline, trimMaterial, WARM_LIGHT, type Layer } from './pieces.ts';
import { populateAvatar } from './avatar.ts';
import type { Appearance } from '../domain/avatar/appearance.ts';
import { buildAvatar, buildNpcs, buildPlanPreview, buildScenery, buildTerrain, buildWalker, buildWater, type AvatarModel, type NpcModel, type Scenery, type Terrain, type WalkerModel, type Water } from './models.ts';
import { WHEEL_DEVICE } from '../content/devices.ts';
import type { WheelFrame } from './waterworks.ts';
import type { RegulatorFrame } from './regulator.ts';
import type { StationFrame } from './station.ts';
import { ORCHARD_AT_START, type OrchardFrame } from './orchard.ts';
import { GRASS_AT_START, type GrassFrame } from './grassland.ts';
import { FIELDS_AT_START, type FieldsFrame } from './oldFields.ts';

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
  readonly build: {
    readonly active: boolean;
    readonly cursor: Vec3i | null;
    readonly tool: 'place' | 'remove' | 'paint' | 'pick';
    readonly valid: boolean;
    readonly material: string;
    readonly shape: ShapeId;
    readonly color: string | null;
    readonly rotation: number;
  };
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
  /** the repair was accepted: hand ropes, lit stabilizer, the gathering things across the stream */
  readonly crossingOpen?: boolean;
  /** residents out on their routes */
  readonly walkers?: readonly WalkerFrame[];
  /** a short look at something happening (the first crossing): the camera turns to it, then back */
  /** a conversation card is up along the bottom: frame the explorer higher, above it */
  readonly talking?: boolean;
  readonly focus?: readonly [number, number, number] | null;
  /** where the camera looks from during that look (default: east of the crossing, a little above) */
  readonly focusRig?: { readonly yaw: number; readonly pitch: number; readonly distance: number } | null;
  /** where each resident stands now (the story moves some of them on) */
  readonly npcs?: readonly { readonly id: string; readonly position: readonly [number, number, number]; readonly facing: number }[];
  /** the water wheel: backward until the tank's water is shared, then with the stream (and the levels it shows) */
  readonly wheel?: WheelFrame;
  /** the old regulator: its store, the thump's strength, and whether it is calm */
  readonly regulator?: RegulatorFrame;
  /** the listening station's cups, and whether it is listening */
  readonly station?: StationFrame;
  /** the old orchard: the lean, the water in each channel, saplings, surges and the mark */
  readonly orchard?: OrchardFrame;
  /** the grassland edge: the ridge, its creaks, outlines, the flag and the boundary stone */
  readonly grass?: GrassFrame;
  /** the old fields: the hatch, the props' outline, the flumes, the hum and the counting stone */
  readonly fields?: FieldsFrame;
}

/** before the game says otherwise: all the water in the tank, the wheel turning backward */
const WHEEL_AT_START: WheelFrame = { fixed: false, tank: WHEEL_DEVICE.source, troughs: WHEEL_DEVICE.shares.map(() => 0), shares: WHEEL_DEVICE.shares };
/** before the game says otherwise: packed full and thumping */
const STATION_AT_START: StationFrame = { cups: [], listening: false, chimes: [3, 6, 9, 12] };
const REGULATOR_AT_START: RegulatorFrame = { calm: false, store: 12, strength: 1, periodic: true, thumpAt: null };

export interface WalkerFrame {
  readonly id: string;
  readonly species: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
  readonly moving: boolean;
  readonly waiting: boolean;
}

/** where the camera looks from during a short look at the crossing: east of it, a little above */
const FOCUS_RIG = { yaw: 2.25, pitch: 0.42, distance: 9 } as const;
const lerpAngle = (a: number, b: number, k: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

export interface Pick {
  readonly placeCell: Vec3i;
  readonly hitCell: Vec3i;
  readonly hitIsBlock: boolean;
  /** set when the tap landed on a dashed outline spot (not solid, but selectable) */
  readonly planCell?: Vec3i;
}

export const CAMERA_LIMITS = { minPitch: 0.02, maxPitch: 1.25, minDistance: 2.6, maxDistance: 18 } as const;
/**
 * The exploring camera: a full-body follow from just behind and a little above
 * the explorer (an over-the-shoulder action view, not a high overhead one),
 * looking a little over their head so the way ahead fills the picture.
 */
export const FOLLOW = { pitch: 0.26, distance: 4.6, portraitDistance: 5.4, lookHeight: 1.05, talkLookHeight: 0.35, talkPitch: 0.62 } as const;
/** The building camera: higher and further back, so a whole build site shows. */
export const BUILD_RIG = { pitch: 0.6, distance: 8.5, portraitDistance: 11 } as const;

interface Slot {
  readonly mesh: THREE.InstancedMesh;
  readonly index: number;
}

const UP = new THREE.Vector3(0, 1, 0);

/** The resting transform of a piece: its cell centre, turned (same sense as the domain's rotateOffset). */
function pieceMatrix(cell: Vec3i, rotation: number, out = new THREE.Matrix4()): THREE.Matrix4 {
  return out.makeRotationAxis(UP, (-rotation * Math.PI) / 180).setPosition(cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5);
}

/**
 * Every placed piece, drawn as instanced meshes: one per piece shape, layer
 * and surface (so a hundred brick stairs are one draw call). Each copy gets
 * its own colour (paint, the piece's natural colour, or its material's colour
 * with a little natural variation) and its own turn.
 */
class BlockLayer {
  private readonly meshes = new Map<string, THREE.InstancedMesh>();
  private readonly looks = new Map<string, THREE.Material>();
  readonly group = new THREE.Group();
  /** instance index → cell, per mesh, for picking */
  private readonly cellsOf = new Map<THREE.Object3D, Vec3i[]>();
  /** newly placed or repainted pieces drop in with a little bounce: cell key → start time */
  private readonly pops = new Map<string, number>();
  private known: Map<string, BlockEdit> | null = null;
  private clock = 0;
  private readonly where = new Map<string, { slots: Slot[]; rest: THREE.Matrix4 }>();

  constructor() {
    this.group.name = 'blocks';
  }

  private look(layer: Layer, surface: Surface): { key: string; material: THREE.Material } {
    const key = layer === 'body' ? `body-${surface}` : layer;
    let material = this.looks.get(key);
    if (!material) {
      material = layer === 'body' ? bodyMaterial(surface) : layer === 'trim' ? trimMaterial() : layer === 'glow' ? glowMaterial() : glassMaterial();
      this.looks.set(key, material);
    }
    return { key, material };
  }

  sync(world: WorldState): void {
    const before = this.known;
    if (before) for (const [k, e] of world.edits) { const was = before.get(k); if (!was || was.shape !== e.shape || was.material !== e.material || was.color !== e.color || was.rotation !== e.rotation) this.pops.set(k, this.clock); }
    this.known = new Map(world.edits);
    this.where.clear();
    type Batch = { geo: THREE.BufferGeometry; material: THREE.Material; layer: Layer; cells: Vec3i[]; keys: string[]; matrices: THREE.Matrix4[]; colors: THREE.Color[] };
    const batches = new Map<string, Batch>();
    const tmp = new THREE.Color();
    for (const [k, e] of world.edits) {
      const cell = parseCellKey(k);
      const def = MATERIAL_BY_ID.get(e.material);
      const surface = def?.surface ?? 'matte';
      const geo = pieceGeometry(e.shape);
      const rest = pieceMatrix(cell, e.rotation);
      this.where.set(k, { slots: [], rest });
      for (const layer of LAYERS) {
        const g = geo[layer];
        if (!g) continue;
        const look = this.look(layer, surface);
        const key = `${e.shape}|${look.key}`;
        let b = batches.get(key);
        if (!b) batches.set(key, (b = { geo: g, material: look.material, layer, cells: [], keys: [], matrices: [], colors: [] }));
        b.cells.push(cell);
        b.keys.push(k);
        b.matrices.push(rest);
        b.colors.push(layer === 'body' ? bodyColor(e, cell, tmp).clone() : layer === 'glow' ? new THREE.Color(paintHex(e.color) ?? WARM_LIGHT) : new THREE.Color(0xffffff));
      }
    }
    for (const [key, mesh] of this.meshes) if (!batches.has(key)) { mesh.count = 0; this.cellsOf.set(mesh, []); }
    for (const [key, b] of batches) {
      let mesh = this.meshes.get(key);
      if (!mesh || mesh.instanceMatrix.count < b.cells.length) {
        if (mesh) {
          this.group.remove(mesh);
          this.cellsOf.delete(mesh);
          mesh.dispose();
        }
        const cap = Math.max(32, 2 ** Math.ceil(Math.log2(Math.max(1, b.cells.length))));
        mesh = new THREE.InstancedMesh(b.geo, b.material, cap);
        mesh.castShadow = b.layer === 'body' || b.layer === 'trim';
        mesh.receiveShadow = b.layer !== 'glow';
        mesh.name = `blocks-${key}`;
        this.meshes.set(key, mesh);
        this.group.add(mesh);
      }
      for (let i = 0; i < b.cells.length; i++) {
        mesh.setMatrixAt(i, b.matrices[i]!);
        mesh.setColorAt(i, b.colors[i]!);
        this.where.get(b.keys[i]!)!.slots.push({ mesh, index: i });
      }
      mesh.count = b.cells.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.cellsOf.set(mesh, b.cells);
    }
  }

  /** The cell of a picked copy, if the ray hit a placed piece. */
  cellOf(object: THREE.Object3D, instanceId: number | undefined): Vec3i | null {
    const cells = this.cellsOf.get(object);
    return cells && instanceId !== undefined ? (cells[instanceId] ?? null) : null;
  }

  /** Visible meshes for picking (empty ones are skipped). */
  pickables(): THREE.Object3D[] {
    return [...this.meshes.values()].filter((m) => m.count > 0);
  }

  /** How many pieces are drawn, and in how many batches (test aid). */
  stats(): { pieces: number; batches: number } {
    return { pieces: this.where.size, batches: [...this.meshes.values()].filter((m) => m.count > 0).length };
  }

  /** Animate fresh pieces: they drop in from above and settle with a small squash. */
  animate(dt: number, reducedMotion: boolean): void {
    this.clock += dt;
    if (this.pops.size === 0) return;
    const m = new THREE.Matrix4();
    const lift = new THREE.Matrix4();
    for (const [k, t0] of this.pops) {
      const w = this.where.get(k);
      const t = (this.clock - t0) / 0.32;
      if (!w || t >= 1 || reducedMotion) {
        if (w) for (const s of w.slots) { s.mesh.setMatrixAt(s.index, w.rest); s.mesh.instanceMatrix.needsUpdate = true; }
        this.pops.delete(k);
        continue;
      }
      const fall = (1 - t) * (1 - t) * 0.9;
      const squash = t > 0.7 ? 1 - Math.sin(((t - 0.7) / 0.3) * Math.PI) * 0.12 : 1;
      // squash about the piece's base, then lift: applied in world space around the cell's bottom centre
      const [x, y, z] = k.split(',').map(Number) as [number, number, number];
      lift.makeTranslation(x + 0.5, y + fall, z + 0.5)
        .multiply(m.makeScale(1 + (1 - squash) * 0.5, squash, 1 + (1 - squash) * 0.5))
        .multiply(m.makeTranslation(-(x + 0.5), -y, -(z + 0.5)))
        .multiply(w.rest);
      for (const s of w.slots) { s.mesh.setMatrixAt(s.index, lift); s.mesh.instanceMatrix.needsUpdate = true; }
    }
  }

  dispose(): void {
    for (const mesh of this.meshes.values()) mesh.dispose();
    for (const mat of this.looks.values()) mat.dispose();
  }
}

/** A piece's own colour: paint first, then a garden piece's natural colour, then its material's colour with a little grain. */
function bodyColor(e: BlockEdit, cell: Vec3i, out: THREE.Color): THREE.Color {
  const n = cellNoise(cell[0], cell[1], cell[2], 5);
  const paint = paintHex(e.color);
  if (paint !== null) return out.setHex(paint).offsetHSL(0, 0, (n - 0.5) * 0.035);
  const natural = NATURAL_COLOR[e.shape];
  if (natural !== undefined) return out.setHex(natural).offsetHSL(0, 0, (n - 0.5) * 0.05);
  const def = MATERIAL_BY_ID.get(e.material);
  return out.setHex(def?.color ?? 0xb07a45).lerp(ACCENT.setHex(def?.accent ?? 0x7a4f2a), n * 0.35);
}
const ACCENT = new THREE.Color();

/** The colour a piece would have, for the build preview (same rules as placed pieces, without the grain). */
function previewColor(shape: ShapeId, material: string, color: string | null): number {
  return paintHex(color) ?? NATURAL_COLOR[shape] ?? MATERIAL_BY_ID.get(material)?.color ?? 0xffffff;
}

export class WorldView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly rig: CameraRig = { yaw: Math.PI + 0.35, pitch: FOLLOW.pitch, distance: FOLLOW.distance };
  /** solid cells the camera must not pass through (ground, banks, built pieces); set by the game */
  collider: ((x: number, y: number, z: number) => boolean) | null = null;
  /** how far the camera is pulled in right now, so a wall behind the explorer never hides them */
  private camReach = Infinity;
  private talkBlend = 0;
  private camLift = 0;
  private readonly terrain: Terrain;
  private readonly water: Water;
  private readonly scenery: Scenery;
  private readonly avatar: AvatarModel;
  private readonly npcs: NpcModel[];
  private readonly plan: THREE.Group;
  private readonly blocks = new BlockLayer();
  private readonly ghost: THREE.Group;
  private readonly guideArrow: THREE.Group;
  private readonly guideTrail: THREE.InstancedMesh;
  private readonly plankStack: THREE.Group;
  private readonly carriedPlanks: THREE.Group;
  private readonly deckRope: THREE.Group;
  private readonly walkerModels = new Map<string, WalkerModel & { phase: number }>();
  /** 0 = following the explorer, 1 = looking at the focus point */
  private focusBlend = 0;
  /** where the camera looks from during the current (or last) look */
  private focusRig: { readonly yaw: number; readonly pitch: number; readonly distance: number } = FOCUS_RIG;
  private readonly focusPoint = new THREE.Vector3();
  private carryBounce = 0;
  private viewChecks = 0;
  private readonly sun: THREE.DirectionalLight;
  private readonly dome: THREE.Mesh;
  private readonly ghostFill: THREE.Mesh;
  private readonly ghostPiece: THREE.Mesh;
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

    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 120); // the fog is complete at 96 and the sky dome sits at 110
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
    this.scene.add(this.terrain.group, this.water.mesh, this.scenery.group, this.avatar.root, this.avatar.shadow, this.blocks.group, this.plan);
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
    // the piece itself, see-through, turned the way it will be placed
    this.ghostPiece = new THREE.Mesh(pieceOutline('cube'), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x222222, transparent: true, opacity: 0.62, depthWrite: false }));
    this.ghostPiece.scale.setScalar(1.015);
    this.ghostEdges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.04, 1.04, 1.04)), new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.12, gapSize: 0.08 }));
    this.ghost.add(this.ghostFill, this.ghostPiece, this.ghostEdges);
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

  /** Draw a simpler picture on slow devices: 1 = no extra pixels for sharp screens, 2 = also no shadows. */
  setQualityLevel(level: 0 | 1 | 2): void {
    if (level >= 1) {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(this.size.w, this.size.h, false);
    }
    if (level >= 2) {
      this.sun.castShadow = false;
      this.renderer.shadowMap.enabled = false;
    }
  }

  /** Test aid: triangles each visible thing would draw (instances counted), largest first. */
  census(): [string, number][] {
    const out = new Map<string, number>();
    this.scene.traverseVisible((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const g = mesh.geometry;
      const tris = (g.index ? g.index.count : g.getAttribute('position')!.count) / 3;
      const n = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh).count : 1;
      const name = (mesh.name || mesh.parent?.name || 'unnamed').replace(/-[-0-9,]+$/, '');
      out.set(name, (out.get(name) ?? 0) + tris * n);
    });
    return [...out].sort((a, b) => b[1] - a[1]).slice(0, 25);
  }

  /** Test aid: how many placed pieces are drawn, in how many instanced batches. */
  blockStats(): { pieces: number; batches: number } {
    return this.blocks.stats();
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
    this.scenery.wild.setCleared(world.cleared ?? new Set());
    // the outline shows only the spots still waiting for a plank
    for (const o of this.plan.children) o.visible = !world.edits.has(String(o.userData.cell));
  }

  /** How far the camera can sit from `from` along `dir` before a solid cell (less a little room), at most `max`. */
  private clearReach(from: THREE.Vector3, dir: THREE.Vector3, max: number): number {
    const solid = this.collider;
    if (!solid) return max;
    const STEP = 0.2, ROOM = 0.35;
    for (let d = 0.6; d <= max + ROOM; d += STEP) {
      const px = from.x + dir.x * d, py = from.y + dir.y * d, pz = from.z + dir.z * d;
      if (solid(Math.floor(px), Math.floor(py), Math.floor(pz))) return Math.max(1.2, Math.min(max, d - ROOM));
    }
    return max;
  }

  /** The exploring camera back behind the explorer, at its usual height and distance. */
  resetFollow(heading: number): void {
    this.rig.yaw = heading + Math.PI;
    this.rig.pitch = FOLLOW.pitch;
    this.rig.distance = this.size.w < this.size.h ? FOLLOW.portraitDistance : FOLLOW.distance;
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
    const target = cur ? new THREE.Vector3(cur[0] + 0.5, cur[1] + 0.5, cur[2] + 0.5) : f.portrait ? new THREE.Vector3(x, y + (this.size.w < this.size.h ? -0.15 : 0.6), z) : new THREE.Vector3(x, y + (f.talking ? FOLLOW.talkLookHeight : FOLLOW.lookHeight), z);
    if (f.portrait) {
      // close-up from the usual (clear) camera side; the explorer turns to face the camera below.
      // Tall screens: the card covers the lower half, so aim below the explorer to frame it high.
      this.rig.pitch = 0.32;
      this.rig.distance = this.size.w < this.size.h ? 3.6 : 2.6;
    }
    // a short look at something (the first crossing): ease over to it and back; the player's own camera angle is kept
    const wantFocus = f.focus && !cur && !f.portrait ? 1 : 0;
    if (f.focus) this.focusPoint.set(f.focus[0], f.focus[1] + 0.6, f.focus[2]);
    this.focusBlend += (wantFocus - this.focusBlend) * Math.min(1, dt * (wantFocus ? 1.7 : 2.6));
    if (Math.abs(wantFocus - this.focusBlend) < 0.003) this.focusBlend = wantFocus;
    const k = this.focusBlend * this.focusBlend * (3 - 2 * this.focusBlend);
    if (k > 0) target.lerp(this.focusPoint, k);
    this.camTarget.lerp(target, f.reducedMotion ? 1 : Math.min(1, dt * 8));
    if (this.camTarget.distanceTo(target) > 12) this.camTarget.copy(target);
    if (f.focus) this.focusRig = f.focusRig ?? FOCUS_RIG;
    const fr = this.focusRig;
    const r = k > 0
      ? { yaw: lerpAngle(this.rig.yaw, fr.yaw, k), pitch: this.rig.pitch + (fr.pitch - this.rig.pitch) * k, distance: this.rig.distance + (fr.distance - this.rig.distance) * k }
      : this.rig;
    // in a conversation the camera rises and looks down a little, so the explorer shows above the card along the bottom
    this.talkBlend += ((f.talking && !cur && !f.portrait ? 1 : 0) - this.talkBlend) * (f.reducedMotion ? 1 : Math.min(1, dt * 3));
    const pitch = r.pitch + (Math.max(r.pitch, FOLLOW.talkPitch) - r.pitch) * this.talkBlend;
    const along = (p: number) => { const c = Math.cos(p); return new THREE.Vector3(Math.sin(r.yaw) * c, Math.sin(p), Math.cos(r.yaw) * c); };
    // the follow camera never goes through the ground or a wall. A bank or a step behind the explorer lifts it
    // (it looks from a little higher up, rising quickly and settling slowly); only if that does not clear does it
    // come in closer, at once, easing back out
    const following = !cur && !f.portrait;
    let lift = 0;
    if (following && this.clearReach(this.camTarget, along(pitch), r.distance) < r.distance - 0.01) {
      lift = 0.9;
      for (let l = 0.15; l < 0.9; l += 0.15) if (this.clearReach(this.camTarget, along(Math.min(1.35, pitch + l)), r.distance) >= r.distance - 0.01) { lift = l; break; }
    }
    this.camLift += (lift - this.camLift) * (f.reducedMotion ? 1 : Math.min(1, dt * (lift > this.camLift ? 6 : 1.5)));
    const dir = along(Math.min(1.35, pitch + this.camLift));
    const reach = following ? this.clearReach(this.camTarget, dir, r.distance) : r.distance;
    this.camReach = reach < this.camReach || f.reducedMotion ? reach : Math.min(reach, this.camReach + dt * 4);
    const dist = Math.min(r.distance, this.camReach);
    const camPos = this.camTarget.clone().addScaledVector(dir, dist);
    this.camera.position.copy(camPos);
    this.camera.lookAt(this.camTarget);
    this.dome.position.set(camPos.x, 0, camPos.z); // the sky is always all round, however far the explorer goes
    this.followSun(this.camTarget);
    // trees between the camera and the explorer step out of the way (the explorer is never lost in the woods)
    if (++this.viewChecks % 3 === 0 || f.portrait) {
      this.scenery.forest.clearView(this.camTarget, camPos);
      this.scenery.details.near(this.camTarget);
      this.scenery.forest.near(this.camTarget);
      this.terrain.near(this.camTarget);
      this.scenery.wild.near(this.camTarget);
    }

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
    // the regulator thumps until it is calm; the wheel turns backward until the tank's water is shared out (then with
    // the stream) and shudders with each thump either way
    const pulseAge = this.scenery.regulator.update(f.regulator ?? REGULATOR_AT_START, t, dt, f.reducedMotion);
    this.scenery.waterworks.update(f.wheel ?? WHEEL_AT_START, t, dt, f.reducedMotion, pulseAge);
    this.scenery.station.update(f.station ?? STATION_AT_START, t, f.reducedMotion);
    this.scenery.orchard.update(f.orchard ?? ORCHARD_AT_START, t, f.reducedMotion);
    this.scenery.grassland.update(f.grass ?? GRASS_AT_START, t, f.reducedMotion);
    this.scenery.oldFields.update(f.fields ?? FIELDS_AT_START, t, f.reducedMotion);
    if (this.scenery.gear && !f.reducedMotion) this.scenery.gear.rotation.z = t * 0.8;
    // residents stand where the story has them now (their news marker goes with them)
    for (const n of this.npcs) {
      const at = f.npcs?.find((p) => p.id === n.def.id);
      if (!at) continue;
      if (n.root.position.x !== at.position[0] || n.root.position.z !== at.position[2]) {
        n.root.position.set(at.position[0], at.position[1], at.position[2]);
        n.root.rotation.y = at.facing;
      }
      n.place = at;
      const marker = this.scenery.poiMarkers.get(n.def.id);
      if (marker) {
        marker.position.x = at.position[0];
        marker.position.z = at.position[2];
        marker.userData.baseY = at.position[1] + 1.55;
      }
    }
    for (const [id, m] of this.scenery.poiMarkers) {
      m.visible = f.news.has(id) && !f.build.active;
      m.position.y = (m.userData.baseY as number) + (f.reducedMotion ? 0 : Math.sin(t * 2 + m.position.x) * 0.12);
      m.rotation.y = f.reducedMotion ? 0 : t;
    }
    // residents: idle breathing, and turn to face the player when close
    for (const n of this.npcs) {
      const home = n.place ?? n.def;
      const dx = x - home.position[0], dz = z - home.position[2];
      const near = Math.hypot(dx, dz) < n.def.talkRadius + 1;
      const want = near ? Math.atan2(dx, dz) : home.facing;
      let d = want - n.root.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      n.root.rotation.y += d * Math.min(1, dt * 5);
      if (!f.reducedMotion) {
        const phase = t * 2.1 + home.position[0];
        n.body.scale.y = 1 + Math.sin(phase) * 0.02;
        const arm = n.body.getObjectByName('arm-r');
        if (arm) arm.rotation.x = Math.sin(t * 3) * 0.35; // the inventor tinkers
        const book = n.body.getObjectByName('notebook');
        if (book) book.rotation.z = 0.1 + Math.sin(t * 1.3) * 0.08;
      }
    }
    this.plan.visible = f.showPlan;
    // the finished crossing: hand ropes, the stabilizer's lights (4 on channel A's side, 8 on B's) and the gathering things
    const open = !!f.crossingOpen;
    this.scenery.crossing.broken.visible = !open;
    this.scenery.crossing.finished.visible = open;
    this.scenery.gathering.visible = open;
    if (open && !f.reducedMotion) {
      const lights = this.scenery.crossing.finished.getObjectByName('stabilizer-lights') as THREE.InstancedMesh | undefined;
      if (lights) (lights.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.15 + Math.sin(t * 1.8) * 0.25;
    }
    this.updateWalkers(f, x, z, dt);

    // build mode visuals
    this.plotGrid.visible = f.build.active;
    this.ghost.visible = cur !== null;
    if (cur) {
      const b = f.build;
      this.ghost.position.set(cur[0] + 0.5, cur[1] + 0.5, cur[2] + 0.5);
      const fill = this.ghostFill.material as THREE.MeshBasicMaterial;
      const edge = this.ghostEdges.material as THREE.LineDashedMaterial;
      // placing shows the piece itself; the other tools tint the whole cell
      const placing = b.tool === 'place' && b.valid;
      this.ghostPiece.visible = placing;
      this.ghostFill.visible = !placing;
      if (placing) {
        const geo = pieceOutline(b.shape);
        if (this.ghostPiece.geometry !== geo) this.ghostPiece.geometry = geo;
        this.ghostPiece.rotation.y = (-b.rotation * Math.PI) / 180;
        (this.ghostPiece.material as THREE.MeshLambertMaterial).color.setHex(previewColor(b.shape, b.material, b.color));
      }
      const toolTint = b.tool === 'remove' ? 0xf0a35e : b.tool === 'pick' ? 0x8fd3ff : b.tool === 'paint' ? previewColor('cube', b.material, b.color) : 0xffffff;
      fill.color.setHex(!b.valid ? 0xd9534f : toolTint);
      fill.opacity = b.valid ? 0.45 : 0.25;
      edge.color.setHex(b.valid ? 0xffffff : 0x5a1f1d);
      // dashed outline when invalid, solid when valid: validity is never colour-only
      edge.dashSize = b.valid ? 10 : 0.1;
      edge.gapSize = b.valid ? 0 : 0.08;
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

  /** Residents on their routes: placed every frame, turning smoothly, with quick steps and a swinging tail. */
  private updateWalkers(f: FrameInput, ax: number, az: number, dt: number): void {
    const seen = new Set<string>();
    for (const w of f.walkers ?? []) {
      seen.add(w.id);
      let m = this.walkerModels.get(w.id);
      if (!m) {
        m = { ...buildWalker(w.species), phase: 0 };
        m.root.name = w.id;
        m.root.rotation.y = w.heading;
        this.scene.add(m.root);
        this.walkerModels.set(w.id, m);
      }
      m.root.visible = true;
      m.root.position.set(w.x, w.y, w.z);
      const want = w.waiting ? Math.atan2(ax - w.x, az - w.z) : w.heading;
      m.root.rotation.y = lerpAngle(m.root.rotation.y, want, Math.min(1, dt * 8));
      const stepping = w.moving && !w.waiting && !f.reducedMotion;
      if (stepping) m.phase += dt * 13;
      const step = stepping ? Math.sin(m.phase) : 0;
      const legL = m.body.getObjectByName('leg-l'), legR = m.body.getObjectByName('leg-r');
      if (legL) legL.rotation.x = step * 0.65;
      if (legR) legR.rotation.x = -step * 0.65;
      m.body.position.y = Math.abs(step) * 0.05;
      m.body.rotation.z = step * 0.05;
      const tail = m.body.getObjectByName('tail');
      if (tail) tail.rotation.y = f.reducedMotion ? 0 : Math.sin(f.time * 2.2 + m.phase * 0.5) * 0.28;
      const basket = m.body.getObjectByName('basket');
      if (basket) basket.rotation.z = step * 0.1;
    }
    for (const [id, m] of this.walkerModels) if (!seen.has(id)) m.root.visible = false;
  }

  /** Screen point (CSS px relative to canvas) → build target. */
  pick(clientX: number, clientY: number): Pick | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const outline = this.plan.visible ? this.plan.children.filter((o) => o.visible && o instanceof THREE.Mesh) : [];
    const ground = this.terrain.pickables();
    const wild = this.scenery.wild.pickables();
    const hits = this.raycaster.intersectObjects([...ground, ...wild, ...this.blocks.pickables(), ...outline], false);
    // trees stepped aside for the camera (or cleared away) are not there to tap
    const zeroScale = (h: THREE.Intersection) => {
      const im = h.object as THREE.InstancedMesh;
      if (!im.isInstancedMesh || h.instanceId === undefined) return false;
      const e = im.instanceMatrix.array as Float32Array;
      const o = h.instanceId * 16;
      return e[o] === 0 && e[o + 5] === 0 && e[o + 10] === 0;
    };
    const hit = hits.find((h) => !zeroScale(h) && (!wild.includes(h.object) || this.scenery.wild.cellAt(h.object, h.instanceId) !== null));
    if (!hit || !hit.face) return null;
    if (wild.includes(hit.object)) {
      // a wild tree, rock or bush: its ground cell is the one tapped; a new piece goes beside it on the tapped side
      const at = this.scenery.wild.cellAt(hit.object, hit.instanceId)!;
      const toHit = hit.point.clone().sub(new THREE.Vector3(at[0] + 0.5, hit.point.y, at[2] + 0.5));
      const side: Vec3i = Math.abs(toHit.x) > Math.abs(toHit.z) ? [Math.sign(toHit.x), 0, 0] : [0, 0, Math.sign(toHit.z) || -1];
      return { placeCell: [at[0] + side[0], at[1], at[2] + side[2]], hitCell: at, hitIsBlock: true };
    }
    if (outline.includes(hit.object)) {
      const c = String(hit.object.userData.cell).split(',').map(Number) as unknown as Vec3i;
      return { placeCell: c, hitCell: c, hitIsBlock: false, planCell: c };
    }
    const piece = this.blocks.cellOf(hit.object, hit.instanceId);
    if (piece) {
      // a placed piece: it is the hit cell whatever its shape; the new piece goes on the face that was tapped
      const turned = new THREE.Matrix4();
      (hit.object as THREE.InstancedMesh).getMatrixAt(hit.instanceId!, turned);
      const d = hit.face.normal.clone().transformDirection(turned);
      const ax = Math.abs(d.x), ay = Math.abs(d.y), az = Math.abs(d.z);
      const step: Vec3i = ax > ay && ax > az ? [Math.sign(d.x), 0, 0] : ay >= az ? [0, Math.sign(d.y) || 1, 0] : [0, 0, Math.sign(d.z)];
      return { placeCell: [piece[0] + step[0], piece[1] + step[1], piece[2] + step[2]], hitCell: piece, hitIsBlock: true };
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
      hitIsBlock: !ground.includes(hit.object as THREE.Mesh),
    };
  }

  /** Test hook: what the waterworks show right now (wheel speed, levels, lit unit markers, spill, pulses). */
  wheelState(): ReturnType<Scenery['waterworks']['state']> {
    return this.scenery.waterworks.state();
  }

  /** Test hook: what the regulator shows right now (lit marks, thumps so far, calm, pointer in marks). */
  regulatorState(): ReturnType<Scenery['regulator']['state']> {
    return this.scenery.regulator.state();
  }

  /** Test hook: what the listening station shows right now (cups, listening, the beat, bells glowing). */
  stationState(): ReturnType<Scenery['station']['state']> {
    return this.scenery.station.state();
  }

  /** Test hook: what the orchard shows right now (lean, wet channels, saplings, surges, the mark, the outline). */
  orchardState(): ReturnType<Scenery['orchard']['state']> {
    return this.scenery.orchard.state();
  }

  /** Test hook: what the grassland edge shows right now. */
  grassState(): ReturnType<Scenery['grassland']['state']> {
    return this.scenery.grassland.state();
  }

  /** Test hook: what the old fields show right now. */
  fieldsState(): ReturnType<Scenery['oldFields']['state']> {
    return this.scenery.oldFields.state();
  }

  /** The regulator's dial, for the camera's look during its conversations and the encounter. */
  get regulatorDial(): THREE.Vector3 {
    return this.scenery.regulator.dial;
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
