/**
 * The builder's kit: every piece, material and colour, chosen with big
 * buttons (or keys 1-9 for the open list). Fills the build panel's lists,
 * keeps their checked states in step with the build settings, and reports
 * choices back. Never changes the world itself.
 */
import type { BuildState, BuildTool } from '../app/game.ts';
import { describePiece } from '../app/game.ts';
import { PIECES, PIECE_BY_ID, SHELVES, type Shelf } from '../content/catalog.ts';
import { BASIC_MATERIALS, MATERIAL_BY_ID, type MaterialDef } from '../content/materials.ts';
import { cssHex, paintHex, paintName, PALETTE, PALETTE_IDS } from '../content/palette.ts';
import type { ShapeId } from '../domain/world/shapes.ts';

export type KitTab = 'pieces' | 'materials' | 'colours';

const FAMILIES: readonly { id: MaterialDef['family']; label: string }[] = [
  { id: 'wood', label: 'Wood' },
  { id: 'stone', label: 'Stone' },
  { id: 'earth', label: 'Earth' },
  { id: 'nature', label: 'Nature' },
  { id: 'crafted', label: 'Crafted' },
];

export interface BuildPanelHost {
  readonly build: BuildState;
  setTool(tool: BuildTool): void;
  /** something about the next piece changed (refresh the preview and labels) */
  changed(): void;
  turn(): void;
  /** a new piece was chosen: face it the way the explorer is looking */
  pieceChosen?(): void;
  /** the pieces now on show have no pictures yet: draw them (they arrive through setIcons) */
  wantIcons?(shapes: readonly ShapeId[]): void;
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  /** pieces the story has not unlocked yet (hidden from the kit) */
  lockedShapes?(): ReadonlySet<string>;
}

const TOOL_TEXT: Readonly<Record<BuildTool, string>> = { place: 'Place here', paint: 'Paint this', pick: 'Copy this', remove: 'Remove this' };
export const TOOLS: readonly BuildTool[] = ['place', 'paint', 'pick', 'remove'];

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export class BuildPanel {
  private tab: KitTab = 'pieces';
  /** set once the lists exist; until then nothing is reported to the host */
  private ready = false;
  private shelf: Shelf = 'blocks';
  private family: MaterialDef['family'] = 'wood';
  private icons: ReadonlyMap<ShapeId, string> = new Map();
  private readonly host: BuildPanelHost;
  private readonly root: HTMLElement;
  private readonly tabs: Record<KitTab, HTMLButtonElement>;
  private readonly panes: Record<KitTab, HTMLElement>;
  private readonly piecesGrid: HTMLElement;
  private readonly shelvesRow: HTMLElement;
  private readonly materialsGrid: HTMLElement;
  private readonly familiesRow: HTMLElement;
  private readonly coloursGrid: HTMLElement;
  private readonly mix: HTMLInputElement;
  private readonly mixSwatch: HTMLElement;
  private readonly summary: HTMLElement;
  private readonly confirm: HTMLButtonElement;
  private readonly toolButtons: Record<BuildTool, HTMLButtonElement>;
  private readonly turnBtn: HTMLButtonElement;
  private readonly undoBtn: HTMLButtonElement;
  private readonly redoBtn: HTMLButtonElement;

  constructor(root: HTMLElement, host: BuildPanelHost) {
    this.root = root;
    this.host = host;
    const q = <T extends HTMLElement>(sel: string): T => {
      const found = root.querySelector<T>(sel);
      if (!found) throw new Error(`build panel: missing ${sel}`);
      return found;
    };
    this.tabs = { pieces: q('#tab-pieces'), materials: q('#tab-materials'), colours: q('#tab-colours') };
    this.panes = { pieces: q('#kit-pieces'), materials: q('#kit-materials'), colours: q('#kit-colours') };
    this.piecesGrid = q('#piece-grid');
    this.shelvesRow = q('#piece-shelves');
    this.materialsGrid = q('#materials');
    this.familiesRow = q('#material-families');
    this.coloursGrid = q('#colour-grid');
    this.mix = q('#mix-colour');
    this.mixSwatch = q('#mix-swatch');
    this.summary = q('#build-summary');
    this.confirm = q('#btn-confirm');
    this.toolButtons = { place: q('#tool-place'), paint: q('#tool-paint'), pick: q('#tool-pick'), remove: q('#tool-remove') };
    this.turnBtn = q('#btn-turn');
    this.undoBtn = q('#btn-undo');
    this.redoBtn = q('#btn-redo');

    for (const t of TOOLS) this.toolButtons[t].addEventListener('click', () => host.setTool(t));
    for (const t of Object.keys(this.tabs) as KitTab[]) {
      this.tabs[t].addEventListener('click', () => this.openTab(t));
      this.tabs[t].addEventListener('keydown', (e) => this.tabKeys(e, t));
    }
    this.turnBtn.addEventListener('click', () => host.turn());
    this.undoBtn.addEventListener('click', () => host.undo());
    this.redoBtn.addEventListener('click', () => host.redo());
    this.buildShelves();
    this.buildFamilies();
    this.buildColours();
    const mixed = () => this.chooseColour(this.mix.value.toLowerCase());
    this.mix.addEventListener('input', mixed);
    this.mix.addEventListener('change', mixed);
    this.family = MATERIAL_BY_ID.get(host.build.material)?.family ?? 'wood';
    this.shelf = PIECE_BY_ID.get(host.build.shape)?.shelf ?? 'blocks';
    this.fillPieces();
    this.fillMaterials();
    this.openTab('pieces', false);
    this.ready = true;
  }

  /** Pictures of the pieces, once they are drawn. */
  setIcons(icons: ReadonlyMap<ShapeId, string>): void {
    this.icons = icons;
    // put the new pictures into the buttons on show (no rebuild, so focus and scroll stay put)
    for (const b of this.piecesGrid.querySelectorAll<HTMLButtonElement>('button[data-shape]')) {
      const icon = icons.get(b.dataset.shape as ShapeId);
      const pic = b.querySelector<HTMLElement>('.pic');
      if (!icon || !pic || pic.querySelector('img')) continue;
      const img = el('img');
      img.src = icon;
      img.alt = '';
      img.width = img.height = 40;
      pic.replaceChildren(img);
    }
  }

  get openList(): KitTab {
    return this.tab;
  }

  openTab(t: KitTab, focus = false): void {
    this.tab = t;
    for (const k of Object.keys(this.tabs) as KitTab[]) {
      const on = k === t;
      this.tabs[k].setAttribute('aria-selected', String(on));
      this.tabs[k].tabIndex = on ? 0 : -1;
      this.panes[k].hidden = !on;
    }
    if (focus) this.tabs[t].focus();
    if (this.ready) this.host.changed();
  }

  private tabKeys(e: KeyboardEvent, t: KitTab): void {
    const order: KitTab[] = ['pieces', 'materials', 'colours'];
    const i = order.indexOf(t);
    const next = e.key === 'ArrowRight' ? order[(i + 1) % 3] : e.key === 'ArrowLeft' ? order[(i + 2) % 3] : e.key === 'Home' ? order[0] : e.key === 'End' ? order[2] : null;
    if (!next) return;
    e.preventDefault();
    e.stopPropagation();
    this.openTab(next, true);
  }

  /** Keys 1-9: choose that item in the open list (as shown, on the open shelf). */
  choose(n: number): void {
    const grid = this.tab === 'pieces' ? this.piecesGrid : this.tab === 'materials' ? this.materialsGrid : this.coloursGrid;
    const b = grid.querySelectorAll<HTMLButtonElement>('button[role="radio"]')[n - 1];
    b?.click();
  }

  // -------------------------------------------------------------- pieces

  private buildShelves(): void {
    for (const s of SHELVES) {
      const b = el('button', 'shelf');
      b.type = 'button';
      b.textContent = s.label;
      b.dataset.shelf = s.id;
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => {
        this.shelf = s.id;
        this.fillPieces();
        this.piecesGrid.scrollTop = 0;
        this.refresh();
      });
      this.shelvesRow.append(b);
    }
  }

  /** The open shelf's pieces the explorer has (a companion's habitat appears once it joins). */
  private shelfPieces() {
    const locked = this.host.lockedShapes?.();
    return PIECES.filter((x) => x.shelf === this.shelf && !locked?.has(x.id));
  }

  private fillPieces(): void {
    this.piecesGrid.replaceChildren();
    for (const p of this.shelfPieces()) {
      const b = el('button', 'kit-item piece');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.dataset.shape = p.id;
      const icon = this.icons.get(p.id);
      const pic = el('span', 'pic');
      pic.setAttribute('aria-hidden', 'true');
      if (icon) {
        const img = el('img');
        img.src = icon;
        img.alt = '';
        img.width = img.height = 40;
        pic.append(img);
      } else pic.textContent = p.emoji ?? '⬜';
      b.append(pic, el('span', 'name', p.label));
      b.addEventListener('click', () => this.choosePiece(p.id));
      this.piecesGrid.append(b);
    }
    const missing = this.shelfPieces().filter((x) => !this.icons.has(x.id)).map((x) => x.id);
    if (missing.length && this.ready) this.host.wantIcons?.(missing);
  }

  /** Ask for the pictures of the open shelf (when building starts). */
  requestIcons(): void {
    const missing = this.shelfPieces().filter((x) => !this.icons.has(x.id)).map((x) => x.id);
    if (missing.length) this.host.wantIcons?.(missing);
  }

  choosePiece(id: ShapeId): void {
    const fresh = this.host.build.shape !== id;
    this.host.build.shape = id;
    if (fresh) this.host.pieceChosen?.();
    if (this.host.build.tool !== 'place') this.host.setTool('place');
    this.shelf = PIECE_BY_ID.get(id)?.shelf ?? this.shelf;
    this.host.changed();
  }

  // ----------------------------------------------------------- materials

  private buildFamilies(): void {
    for (const f of FAMILIES) {
      const b = el('button', 'shelf');
      b.type = 'button';
      b.textContent = f.label;
      b.dataset.family = f.id;
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => {
        this.family = f.id;
        this.fillMaterials();
        this.refresh();
      });
      this.familiesRow.append(b);
    }
  }

  private fillMaterials(): void {
    this.materialsGrid.replaceChildren();
    for (const m of BASIC_MATERIALS.filter((x) => x.family === this.family)) {
      const b = el('button', 'kit-item material');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.dataset.material = m.id;
      const sw = el('span', `pic swatch-3d surface-${m.surface}`);
      sw.setAttribute('aria-hidden', 'true');
      sw.style.setProperty('--c', cssHex(m.color));
      sw.style.setProperty('--a', cssHex(m.accent));
      sw.textContent = m.icon;
      b.append(sw, el('span', 'name', m.label));
      b.addEventListener('click', () => this.chooseMaterial(m.id));
      this.materialsGrid.append(b);
    }
  }

  chooseMaterial(id: string): void {
    this.host.build.material = id;
    this.family = MATERIAL_BY_ID.get(id)?.family ?? this.family;
    if (this.host.build.tool === 'remove' || this.host.build.tool === 'pick') this.host.setTool('place');
    this.host.changed();
  }

  // ------------------------------------------------------------- colours

  private buildColours(): void {
    const none = el('button', 'paint none');
    none.type = 'button';
    none.setAttribute('role', 'radio');
    none.dataset.colour = '';
    none.title = "No paint: the material's own colour";
    none.innerHTML = '<span class="dot" aria-hidden="true"></span><span class="sr-only">No paint</span>';
    none.addEventListener('click', () => this.chooseColour(null));
    // "no paint" sits beside "mix your own", so each row of the paint box is one family of colours
    this.mix.closest('.paint-extras')?.prepend(none);
    for (const c of PALETTE) {
      const b = el('button', 'paint');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.dataset.colour = c.id;
      b.title = c.label;
      b.style.setProperty('--c', cssHex(c.hex));
      b.innerHTML = `<span class="dot" aria-hidden="true"></span><span class="sr-only">${c.label}</span>`;
      b.addEventListener('click', () => this.chooseColour(c.id));
      this.coloursGrid.append(b);
    }
  }

  chooseColour(id: string | null): void {
    this.host.build.color = id;
    if (this.host.build.tool === 'remove' || this.host.build.tool === 'pick') this.host.setTool('place');
    this.host.changed();
  }

  // ------------------------------------------------------------- refresh

  /** Show the pieces again (one may have been unlocked since the kit was last open). */
  refreshPieces(): void {
    this.fillPieces();
    this.refresh();
  }

  /** Open the shelf and material kind of what is chosen now (after copying a piece, which may be on another shelf). */
  showChosen(): void {
    const b = this.host.build;
    this.shelf = PIECE_BY_ID.get(b.shape)?.shelf ?? this.shelf;
    this.family = MATERIAL_BY_ID.get(b.material)?.family ?? this.family;
    this.fillPieces();
    this.fillMaterials();
    this.refresh();
  }

  /** Bring every checked state, label and button in line with the build settings. */
  refresh(): void {
    const b = this.host.build;
    for (const t of TOOLS) this.toolButtons[t].setAttribute('aria-checked', String(b.tool === t));
    this.root.dataset.tool = b.tool;
    for (const x of this.shelvesRow.querySelectorAll<HTMLButtonElement>('button')) x.setAttribute('aria-pressed', String(x.dataset.shelf === this.shelf));
    for (const x of this.familiesRow.querySelectorAll<HTMLButtonElement>('button')) x.setAttribute('aria-pressed', String(x.dataset.family === this.family));
    for (const x of this.piecesGrid.querySelectorAll<HTMLButtonElement>('button')) x.setAttribute('aria-checked', String(x.dataset.shape === b.shape));
    for (const x of this.materialsGrid.querySelectorAll<HTMLButtonElement>('button')) x.setAttribute('aria-checked', String(x.dataset.material === b.material));
    const mixed = b.color !== null && !PALETTE_IDS.has(b.color);
    for (const x of this.panes.colours.querySelectorAll<HTMLButtonElement>('button.paint')) x.setAttribute('aria-checked', String((x.dataset.colour || null) === b.color));
    this.mixSwatch.parentElement?.setAttribute('data-checked', String(mixed));
    const hex = paintHex(b.color);
    if (mixed && hex !== null) {
      this.mixSwatch.style.setProperty('--c', cssHex(hex));
      if (this.mix.value !== cssHex(hex)) this.mix.value = cssHex(hex);
    }
    this.mixSwatch.classList.toggle('mixed', mixed);
    // what the next piece will be, in words, with its colour
    const piece = PIECE_BY_ID.get(b.shape);
    const mat = MATERIAL_BY_ID.get(b.material);
    const swatch = hex ?? mat?.color ?? 0xffffff;
    const turned = piece?.turns ? ` · turned ${b.rotation}°` : '';
    const words = b.tool === 'remove' ? 'Taking pieces away'
      : b.tool === 'pick' ? 'Copy: tap a piece to build more like it'
        : b.tool === 'paint' ? `Paint: ${b.color ? paintName(b.color) : `plain ${mat?.label.toLowerCase() ?? b.material}`}`
          : `${describePiece(b)}${turned}`;
    this.summary.replaceChildren();
    if (b.tool === 'place' || b.tool === 'paint') {
      const dot = el('span', 'summary-dot');
      dot.setAttribute('aria-hidden', 'true');
      dot.style.background = cssHex(swatch);
      this.summary.append(dot);
    }
    this.summary.append(document.createTextNode(words.charAt(0).toUpperCase() + words.slice(1)));
    this.confirm.textContent = TOOL_TEXT[b.tool];
    const canTurn = b.tool === 'place' && !!piece?.turns;
    this.turnBtn.setAttribute('aria-disabled', String(!canTurn));
    this.undoBtn.setAttribute('aria-disabled', String(!this.host.canUndo()));
    this.redoBtn.setAttribute('aria-disabled', String(!this.host.canRedo()));
  }
}
