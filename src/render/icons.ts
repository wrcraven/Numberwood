/**
 * Little pictures of every building piece for the build panel, drawn once
 * from the same models the world uses (so the icon is exactly the piece).
 * Uses its own tiny WebGL canvas, drawn a shelf at a time and released when
 * building stops.
 * Returns an empty map when drawing is not possible (the panel then shows
 * emoji and names, which work everywhere).
 */
import * as THREE from 'three';
import type { ShapeId } from '../domain/world/shapes.ts';
import { glassMaterial, NATURAL_COLOR, pieceGeometry, trimMaterial, WARM_LIGHT } from './pieces.ts';

const ICON_WOOD = 0xd2a26c;

/**
 * Draws piece pictures on its own small WebGL canvas, kept between calls so a
 * shelf of 150 pieces can be drawn a few at a time without a new context for
 * each batch; release() frees it (when build mode closes). Each picture is
 * drawn once and remembered.
 */
export class IconPainter {
  private renderer: THREE.WebGLRenderer | null = null;
  private failed = false;
  private scene: THREE.Scene | null = null;
  private camera: THREE.OrthographicCamera | null = null;
  private mats: { body: THREE.MeshStandardMaterial; trim: THREE.MeshStandardMaterial; glow: THREE.MeshStandardMaterial; glass: THREE.MeshStandardMaterial } | null = null;
  private holder = new THREE.Group();
  private canvas: HTMLCanvasElement;
  private readonly size: number;
  readonly drawn = new Map<ShapeId, string>();

  constructor(size = 96) {
    this.size = size;
    this.canvas = this.freshCanvas();
  }

  private freshCanvas(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = c.height = this.size;
    return c;
  }

  private setup(): boolean {
    if (this.renderer) return true;
    if (this.failed) return false;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch {
      this.failed = true;
      return false;
    }
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.1;
    r.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xf4fbff, 0x7a6a4a, 1.7));
    const sun = new THREE.DirectionalLight(0xfff2da, 2.4);
    sun.position.set(-2, 4, -3);
    scene.add(sun);
    // a three-quarter view from the south-west, a little above: shows front, side and top
    const camera = new THREE.OrthographicCamera(-0.95, 0.95, 0.95, -0.95, 0.1, 20);
    camera.position.set(-2.2, 2.0, -3.0);
    camera.lookAt(0, -0.05, 0);
    scene.add(this.holder);
    this.scene = scene;
    this.camera = camera;
    this.mats = {
      body: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 }),
      trim: trimMaterial(),
      glow: new THREE.MeshStandardMaterial({ color: WARM_LIGHT, emissive: WARM_LIGHT, emissiveIntensity: 1.1 }),
      glass: glassMaterial(),
    };
    return true;
  }

  /** Draw these pieces (skipping any already drawn); returns every picture drawn so far. */
  paint(shapes: readonly ShapeId[]): ReadonlyMap<ShapeId, string> {
    const todo = shapes.filter((s) => !this.drawn.has(s));
    if (!todo.length || !this.setup()) return this.drawn;
    const { body, trim, glow, glass } = this.mats!;
    for (const shape of todo) {
      this.holder.clear();
      const g = pieceGeometry(shape);
      body.color.setHex(NATURAL_COLOR[shape] ?? ICON_WOOD);
      glow.color.setHex(NATURAL_COLOR[shape] ?? WARM_LIGHT);
      glow.emissive.setHex(NATURAL_COLOR[shape] ?? WARM_LIGHT);
      if (g.body) this.holder.add(new THREE.Mesh(g.body, body));
      if (g.trim) this.holder.add(new THREE.Mesh(g.trim, trim));
      if (g.glow) this.holder.add(new THREE.Mesh(g.glow, glow));
      if (g.glass) this.holder.add(new THREE.Mesh(g.glass, glass));
      this.renderer!.render(this.scene!, this.camera!);
      this.drawn.set(shape, this.canvas.toDataURL('image/png'));
    }
    this.holder.clear();
    return this.drawn;
  }

  /** Free the drawing canvas (the pictures already drawn are kept). */
  release(): void {
    if (!this.renderer) return;
    for (const m of Object.values(this.mats!)) m.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    // a canvas whose context was lost cannot draw again: the next shelf gets a new one
    this.canvas = this.freshCanvas();
    this.renderer = null;
    this.mats = null;
    this.scene = null;
  }
}
