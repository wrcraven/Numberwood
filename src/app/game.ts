/**
 * Simulation controller: the one place that applies commands to authoritative
 * state, then persists and notifies views. No Three.js or DOM here.
 */
import { BASIC_MATERIAL_IDS, MATERIAL_BY_ID } from '../content/materials.ts';
import { paintName, PALETTE_IDS } from '../content/palette.ts';
import { PIECE_BY_ID } from '../content/catalog.ts';
import { BANK, PLANK_STACK, PLOT } from '../content/woodland.ts';
import { BRIDGE_QUEST, STORY } from '../content/story.ts';
import { applyEvent, currentObjective, currentTarget, hasNews, initialStory, interact as storyInteract, type Line, type StoryState, type WalkerDef } from '../domain/narrative/story.ts';
import { completeQuest, questDone, type CompletionResult, type Missing } from '../domain/narrative/completion.ts';
import { initialProgress, type ProgressState, type Receipt } from '../domain/progress/progress.ts';
import { BRIDGE_PLAN, BRIDGE_SOURCE_ENERGY, CHALLENGE_CONTEXTS } from '../content/challenges.ts';
import { BRIDGE_PROJECT } from '../content/projects.ts';
import { crossingColumns, handrailCells, projectProgress, type ProjectProgress } from '../domain/world/project.ts';
import { explorerInTheWay, walkerPose } from '../domain/world/walker.ts';
import { bumpsStack, CARRY_CAPACITY, layTarget, nextSpot, pickUpCount, railCells, STACK_REACH, stackCount } from '../domain/world/carry.ts';
import { aimPoint, findPath, type Column, type GuideGrid } from '../domain/world/guide.ts';
import {
  canReveal, initialLearning, requestChallenge, resolveChallenge, revealSolution, markExplained, setGrade, setReadiness, showHint, submitAnswer, switchQuestion, variantFor,
  type ChallengeContext, type Feedback, type Grade, type LearningState, type Pending, type Readiness, type Token,
} from '../domain/learning/challenge.ts';
import type { VariantInstance } from '../domain/learning/sliceVariants.ts';
import { DEFAULT_APPEARANCE, type Appearance } from '../domain/avatar/appearance.ts';
import type { Clock } from '../domain/math/rng.ts';
import { cellKey, type Rotation, type Vec3i } from '../domain/world/grid.ts';
import { DEFAULT_SHAPE, type ShapeId } from '../domain/world/shapes.ts';
import { avatarBox, initialAvatar, stepAvatar, type AvatarState, type MoveEvent, type MoveInput, type MoveWorld } from '../domain/world/movement.ts';
import { columnKey, groundHeight, type Region } from '../domain/world/region.ts';
import { applyEdit, blocksMovement, emptyWorld, REJECT_TEXT, solidSpan, type BlockEdit, type CommandResult, type EditCommand, type RejectReason, type WorldState } from '../domain/world/state.ts';
import { editsForSave, worldFromSave, type SaveStore, type Save, type Settings } from '../persistence/save.ts';

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'conflict' | 'error';
/** place a piece, take one away, paint one (material and colour), or pick one up as the next thing to build */
export type BuildTool = 'place' | 'remove' | 'paint' | 'pick';

export interface BuildState {
  active: boolean;
  tool: BuildTool;
  material: string;
  /** the piece being built: cube, slab, stairs, flower... */
  shape: ShapeId;
  /** paint colour, or null for the material's own colour */
  color: string | null;
  /** which way the piece faces (0, 90, 180, 270) */
  rotation: Rotation;
  cursor: Vec3i | null;
}

/** how many build steps can be undone */
export const UNDO_LIMIT = 50;
type Undoable = { undo: BuildCommand; redo: BuildCommand };
type BuildCommand =
  | { type: 'place'; cell: Vec3i; material: string; rotation: Rotation; shape: ShapeId; color: string | null }
  | { type: 'remove'; cell: Vec3i }
  | { type: 'paint'; cell: Vec3i; material: string; color: string | null };

export interface GameEvents {
  worldChanged(world: WorldState): void;
  saveStatus(status: SaveStatus, detail?: string): void;
  message(text: string, tone: 'info' | 'warn'): void;
  moveEvents(events: readonly MoveEvent[]): void;
  /** planks picked up from the stack or laid over the gap (sounds and animation) */
  carry?(kind: 'picked_up' | 'laid' | 'full', cell?: Vec3i): void;
  /** a quest was finished and its reward paid (exactly once) */
  rewarded?(receipt: Receipt): void;
}

/** A resident out on an authored route, as the view draws it. */
export interface WalkerView {
  readonly id: string;
  readonly species: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
  readonly moving: boolean;
  /** stopped because the explorer is in the way (looks at them) */
  readonly waiting: boolean;
}

/** Child-facing reason a completion could not happen yet (practically unreachable: kept honest anyway). */
const NOT_READY_TEXT: Readonly<Record<Missing, string>> = {
  matched_components: 'Some of the deck is still missing.',
  learning_resolution: 'The repair needs its plan first.',
  energy_configuration: 'The stabilizer is not set up yet.',
  walkable_connection: 'Something is in the way on the crossing.',
  allocation_matched: 'Set the three gates first, so every unit goes to a trough.',
  wrong_stage: 'That is not ready yet.',
};

/** Where the guide arrow leads: a person, a place, the plank stack or the next deck spot. */
export interface Goal {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  /** close enough to count as arrived (cells) */
  readonly reach: number;
}

export interface GuideRoute {
  /** columns from the explorer to the goal */
  readonly path: readonly Column[];
  /** the farthest route point the explorer can walk to in a straight line (the arrow aims here) */
  readonly aim: readonly [number, number] | null;
}

export interface ChallengeView {
  contextId: string;
  pending: Pending;
  variant: VariantInstance;
  /** hints already shown, in order */
  hints: readonly string[];
  canReveal: boolean;
  worked: string | null;
  /** the plan can be used (solved, or shown) */
  ready: boolean;
}

const CHECKPOINT_INTERVAL_MS = 5000;

/** guide grid markers: not worked out yet / no standing room */
const UNKNOWN = -32767;
const BLOCKED = -32768;
/** the route search gives up after this many columns (the story's places are close together) */
const GUIDE_SEARCH_LIMIT = 8000;

/** Every cell the deck rail could ever occupy (the empty-world rail), for a quick bounds check. */
const RAIL_BOUNDS = (() => {
  const cells = [...railCells(BRIDGE_PROJECT, emptyWorld())].map((k) => k.split(',').map(Number) as [number, number, number]);
  const min = [0, 1, 2].map((i) => Math.min(...cells.map((c) => c[i]!)));
  const max = [0, 1, 2].map((i) => Math.max(...cells.map((c) => c[i]!)));
  return { min, max } as { min: [number, number, number]; max: [number, number, number] };
})();

/** "cherry red brick stairs", "a lantern", "birch half block" */
export function describePiece(e: Pick<BlockEdit, 'material' | 'shape' | 'color'>): string {
  const piece = PIECE_BY_ID.get(e.shape)?.label.toLowerCase() ?? e.shape;
  const material = MATERIAL_BY_ID.get(e.material)?.label.toLowerCase() ?? e.material;
  if (e.color && !PALETTE_IDS.has(e.color)) return `${material} ${e.shape === DEFAULT_SHAPE ? 'block' : piece} in ${paintName(e.color)}`;
  const color = e.color ? `${paintName(e.color)} ` : '';
  return e.shape === DEFAULT_SHAPE ? `${color}${material} block` : `${color}${material} ${piece}`;
}

/** "cherry red" or the material's own name */
export function describePaint(e: Pick<BlockEdit, 'material' | 'color'>): string {
  return e.color ? paintName(e.color) : `plain ${MATERIAL_BY_ID.get(e.material)?.label.toLowerCase() ?? e.material}`;
}

export class Game {
  readonly region: Region;
  world: WorldState;
  avatar: AvatarState;
  prevAvatar: AvatarState;
  settings: Settings;
  readonly profileId: string;
  readonly build: BuildState = { active: false, tool: 'place', material: 'timber', shape: DEFAULT_SHAPE, color: null, rotation: 0, cursor: null };
  private readonly undoStack: Undoable[] = [];
  private readonly redoStack: Undoable[] = [];
  /** deck planks in the explorer's arms (not saved: on reload they are back on the stack) */
  carried = 0;
  private carryCooldown = 0;
  /** the stack blocks the way (and can be bumped) while it holds planks */
  private stackSolid = false;
  /** while the deck is being built, the open gap is railed off: the explorer stops at the edge instead of falling in */
  private railSolid = false;
  private railCache: { revision: number; cells: ReadonlySet<string> } | null = null;
  private emptyHandedAt = -Infinity;
  /** a bump on the stack counts again only after the explorer has stepped away from it (no nagging while pushing on) */
  private stackArmed = true;
  private guideCache: { key: string; route: GuideRoute } | null = null;
  private heightCache: { key: string; ys: Int16Array } | null = null;
  story: StoryState;
  learning: LearningState;
  appearance: Appearance;
  progress: ProgressState;
  /** seconds each resident has walked along its route (not saved: after a reload they set out again) */
  private readonly walkerClock = new Map<string, number>();
  private readonly walkerWaiting = new Set<string>();
  /** right after a completion the residents wait at the start until the conversation closes (then the first crossing is seen) */
  private walkersHeld = false;
  private readonly handrails: ReadonlySet<string> = handrailCells(BRIDGE_PROJECT);
  /** NPCs stand in a cell; the avatar walks around them, not through them */
  private readonly npcCells: ReadonlySet<string>;
  saveStatus: SaveStatus = 'saved';
  private readonly store: SaveStore;
  private readonly clock: Clock;
  private readonly events: GameEvents;
  private writing: Promise<void> = Promise.resolve();
  private dirty = false;
  private lastCheckpointAt = 0;
  private lastSavedPos: readonly [number, number, number];
  private commandCounter = 0;
  readonly moveWorld: MoveWorld;

  constructor(opts: { region: Region; store: SaveStore; clock: Clock; events: GameEvents; save: Save | null; profileId: string; settings: Settings }) {
    this.region = opts.region;
    this.store = opts.store;
    this.clock = opts.clock;
    this.events = opts.events;
    this.profileId = opts.save?.profileId ?? opts.profileId;
    this.settings = opts.save?.settings ?? opts.settings;
    this.world = opts.save ? worldFromSave(opts.save) : emptyWorld();
    this.story = opts.save?.story ?? initialStory(STORY);
    this.learning = opts.save?.learning ?? initialLearning('unsure');
    this.appearance = opts.save?.appearance ?? DEFAULT_APPEARANCE;
    this.progress = opts.save?.progress ?? initialProgress();
    this.npcCells = new Set(STORY.npcs.map((n) => cellKey([Math.floor(n.position[0]), Math.floor(n.position[1]), Math.floor(n.position[2])])));
    this.avatar = initialAvatar(opts.save?.checkpoint ?? opts.region.spawn, opts.save?.heading ?? opts.region.spawnHeading);
    this.prevAvatar = this.avatar;
    this.lastSavedPos = this.avatar.pos;
    this.moveWorld = {
      isSolid: (c) =>
        blocksMovement(this.region, this.world, c) || this.npcCells.has(cellKey(c)) || (this.stackSolid && this.isStackCell(c)) || (this.railSolid && this.isRailCell(c)) ||
        (this.crossingOpen() && this.handrails.has(cellKey(c))),
      span: (c) => solidSpan(this.world, c),
      isWaterColumn: (x, z) => this.region.waterColumns.has(columnKey(x, z)),
      waterSurfaceY: this.region.waterSurfaceY,
    };
    // If a loaded checkpoint is now blocked (e.g. content changed), rescue to spawn; never touch player builds.
    if (!this.fits(this.avatar.pos)) this.avatar = this.prevAvatar = initialAvatar(opts.region.spawn, opts.region.spawnHeading);
    // a deck finished before "tell the inventor" existed (or just before a reload) still moves the story on
    this.noteDeckLaid();
  }

  /** Once every plank is in, the quest waits for the inventor (idempotent). */
  private noteDeckLaid(): boolean {
    if (!this.projectActive() || !this.projectProgress().complete) return false;
    const next = applyEvent(STORY, this.story, 'ev_bridge_deck_laid');
    if (next === this.story) return false;
    this.story = next;
    return true;
  }

  private fits(pos: readonly [number, number, number]): boolean {
    const b = avatarBox(pos);
    for (let x = Math.floor(b.min[0]); x <= Math.floor(b.max[0] - 1e-4); x++)
      for (let y = Math.floor(b.min[1]); y <= Math.floor(b.max[1] - 1e-4); y++)
        for (let z = Math.floor(b.min[2]); z <= Math.floor(b.max[2] - 1e-4); z++) if (this.moveWorld.isSolid([x, y, z])) return false;
    return true;
  }

  tick(input: MoveInput, dt: number): void {
    this.prevAvatar = this.avatar;
    this.refreshObstacles();
    this.handleCarry(input, dt);
    this.stepWalkers(dt);
    const r = stepAvatar(this.moveWorld, this.avatar, input, dt);
    this.avatar = r.state;
    if (r.events.length) this.events.moveEvents(r.events);
    if (r.events.includes('rescued')) this.events.message('Splash! The water is too deep here. You scramble back to the bank.', 'info');
    const now = this.clock.now();
    if (now - this.lastCheckpointAt > CHECKPOINT_INTERVAL_MS && this.avatar.onGround) {
      const moved = Math.hypot(this.avatar.pos[0] - this.lastSavedPos[0], this.avatar.pos[2] - this.lastSavedPos[2]) > 0.5;
      this.lastCheckpointAt = now;
      if (moved) this.persist();
    }
  }

  /** Test builds only (called from the test hook). Places the avatar on the ground at (x, z). */
  placeAvatarForTest(x: number, z: number): void {
    // stand on the highest solid cell in this column (terrain or anything built, e.g. the deck)
    let y = this.region.size[1];
    while (y > 0 && !this.moveWorld.isSolid([Math.floor(x), y - 1, Math.floor(z)])) y--;
    this.avatar = this.prevAvatar = { ...initialAvatar([x, y, z], this.avatar.heading) };
  }

  // ----------------------------------------------------------------- building

  setBuildActive(active: boolean): void {
    this.build.active = active;
    if (!active) return;
    if (!BASIC_MATERIAL_IDS.has(this.build.material)) this.build.material = 'timber';
    if (!this.build.cursor) this.build.cursor = this.defaultCursor();
  }

  // ---------------------------------------------------------- guided project

  /** The deck repair is open once the plan is done (quest stage build). */
  projectActive(): boolean {
    return this.bridgeStage() === 'build' && !!this.tokenFor(BRIDGE_PLAN.id);
  }

  projectProgress(): ProjectProgress {
    return projectProgress(BRIDGE_PROJECT, this.world);
  }

  // ------------------------------------------------------- carrying the planks

  /** Planks still on the stack by the crossing. */
  stackCount(): number {
    return this.projectActive() ? stackCount(BRIDGE_PROJECT, this.world, this.carried) : 0;
  }

  /** The stack is there once the plan is done, until every plank has been taken. */
  stackShown(): boolean {
    return this.stackCount() > 0;
  }

  private isStackCell(c: Vec3i): boolean {
    return c[0] === PLANK_STACK.x && c[2] === PLANK_STACK.z && (c[1] === BANK || c[1] === BANK + 1);
  }

  private isRailCell(c: Vec3i): boolean {
    // cheap reject first: the rail can only ever be just above the outline or at its far end
    const b = RAIL_BOUNDS;
    if (c[0] < b.min[0] || c[0] > b.max[0] || c[1] < b.min[1] || c[1] > b.max[1] || c[2] < b.min[2] || c[2] > b.max[2]) return false;
    if (this.railCache?.revision !== this.world.revision) this.railCache = { revision: this.world.revision, cells: railCells(BRIDGE_PROJECT, this.world) };
    return this.railCache.cells.has(cellKey(c));
  }

  /** Is the gap railed off right now (deck repair under way)? The view hangs the rope while it is. */
  railActive(): boolean {
    return this.railSolid;
  }

  /** The stack and the rail come and go with the deck repair; both are settled before each move. */
  private refreshObstacles(): void {
    this.stackSolid = this.stackShown();
    this.railSolid = this.projectActive() && !this.projectProgress().complete;
  }

  /**
   * Bump the stack: pick planks up. Push out over the gap while carrying: lay
   * one in the next open spot. Runs before the move, so a plank is under the
   * explorer's next step before they would fall in.
   */
  private handleCarry(input: MoveInput, dt: number): void {
    if (!this.projectActive()) {
      this.carried = 0;
      return;
    }
    this.carryCooldown = Math.max(0, this.carryCooldown - dt);
    if (this.carryCooldown > 0 || !this.avatar.onGround) return;
    const dir = { x: input.x, z: input.z };
    const feet = this.avatar.pos;
    if (this.carried > 0) {
      const spot = layTarget(BRIDGE_PROJECT, this.world, feet, dir);
      if (spot) {
        const cmd = { type: 'place' as const, commandId: `${this.profileId}:${this.clock.now()}:${++this.commandCounter}`, expectedRevision: this.world.revision, cell: spot.cell, material: spot.materialId, rotation: spot.rotation };
        const r = applyEdit(this.world, cmd, this.context());
        if (r.kind === 'applied') {
          this.world = r.state;
          this.carried -= 1;
          this.carryCooldown = 0.3;
          this.noteDeckLaid();
          this.events.worldChanged(this.world);
          this.events.carry?.('laid', spot.cell);
          const p = this.projectProgress();
          this.events.message(
            p.complete ? `All ${p.total} planks are in! Go and tell the inventor.`
              : this.carried === 0 ? `Plank ${p.placed} of ${p.total} laid. Out of planks: fetch more from the stack.`
                : `Plank ${p.placed} of ${p.total} laid.`,
            'info',
          );
          this.persist();
          this.refreshObstacles();
          return;
        }
      }
    }
    const stack = { x: PLANK_STACK.x + 0.5, z: PLANK_STACK.z + 0.5 };
    if (Math.hypot(feet[0] - stack.x, feet[2] - stack.z) > STACK_REACH + 0.25) this.stackArmed = true;
    if (this.stackSolid && bumpsStack(feet, dir, stack)) {
      const n = pickUpCount(this.carried, this.stackCount());
      if (n > 0) {
        this.carried += n;
        this.carryCooldown = 0.5;
        this.stackArmed = false;
        this.events.carry?.('picked_up');
        this.events.message(`You picked up ${n} plank${n === 1 ? '' : 's'}. Walk out into the gap to lay ${n === 1 ? 'it' : 'them'}.`, 'info');
        this.refreshObstacles();
      } else if (this.carried >= CARRY_CAPACITY && this.stackArmed) {
        this.stackArmed = false;
        this.events.carry?.('full');
        this.events.message(`Your arms are full: ${CARRY_CAPACITY} planks is all you can carry. Lay these first.`, 'info');
      }
      return;
    }
    // empty-handed at the edge of the gap: say where the planks are (not too often)
    if (this.carried === 0 && this.railSolid && layTarget(BRIDGE_PROJECT, this.world, feet, dir)) {
      const now = this.clock.now();
      if (now - this.emptyHandedAt > 4000) {
        this.emptyHandedAt = now;
        this.events.message('You need a plank to go further. The stack is right by the crossing.', 'info');
      }
    }
  }

  /** a cell on the plot surface nearest to the avatar */
  defaultCursor(): Vec3i {
    const [ax, , az] = this.avatar.pos;
    const x = Math.min(PLOT.max[0], Math.max(PLOT.min[0], Math.floor(ax)));
    const z = Math.min(PLOT.max[2], Math.max(PLOT.min[2], Math.floor(az)));
    return [x, this.surfaceY(x, z), z];
  }

  surfaceY(x: number, z: number): number {
    let y = Math.max(0, groundHeight(this.region, x, z));
    while (y < this.region.size[1] - 1 && this.world.edits.has(cellKey([x, y, z]))) y++;
    return y;
  }

  setCursor(c: Vec3i | null): void {
    this.build.cursor = c;
  }

  moveCursor(dx: number, dy: number, dz: number): void {
    const c = this.build.cursor ?? this.defaultCursor();
    this.build.cursor = [c[0] + dx, Math.max(0, c[1] + dy), c[2] + dz];
  }

  /** The command a build tool would send for a cell (pick sends none). */
  private commandFor(cell: Vec3i, tool: BuildTool): BuildCommand | null {
    const b = this.build;
    if (tool === 'place') return { type: 'place', cell, material: b.material, rotation: b.rotation, shape: b.shape, color: b.color };
    if (tool === 'remove') return { type: 'remove', cell };
    if (tool === 'paint') return { type: 'paint', cell, material: b.material, color: b.color };
    return null;
  }

  private withId(c: BuildCommand, commandId: string): EditCommand {
    return { ...c, commandId, expectedRevision: this.world.revision };
  }

  private context() {
    return {
      region: this.region, placeableMaterials: BASIC_MATERIAL_IDS, avatarBox: avatarBox(this.avatar.pos), activeProjects: this.projectActive() ? [BRIDGE_PROJECT] : [],
      finishedProjects: this.finishedProjects(), palette: PALETTE_IDS,
    };
  }

  /** Build mode edits only the meadow: the deck is laid by carrying planks, never with the build tools. */
  private buildContext() {
    return { region: this.region, placeableMaterials: BASIC_MATERIAL_IDS, avatarBox: avatarBox(this.avatar.pos), activeProjects: [], finishedProjects: this.finishedProjects(), palette: PALETTE_IDS };
  }

  /** Finished village repairs are locked for good (their zone refuses every edit). */
  private finishedProjects(): string[] {
    return this.crossingOpen() ? [BRIDGE_PROJECT.zoneId] : [];
  }

  /** Test builds only: try an edit on any cell with the game's own rules (e.g. to show the finished deck is locked). */
  tryEditForTest(cmd: { type: 'remove'; cell: Vec3i } | { type: 'place'; cell: Vec3i; material: string }): CommandResult {
    const full: EditCommand = cmd.type === 'remove'
      ? { type: 'remove', cell: cmd.cell, commandId: `test:${++this.commandCounter}`, expectedRevision: this.world.revision }
      : { type: 'place', cell: cmd.cell, material: cmd.material, rotation: 0, commandId: `test:${++this.commandCounter}`, expectedRevision: this.world.revision };
    const r = applyEdit(this.world, full, this.context());
    if (r.kind === 'applied') {
      this.world = r.state;
      this.events.worldChanged(this.world);
      this.persist();
    }
    return r;
  }

  /** Dry run for the preview; never mutates or persists. */
  previewCursor(): { valid: boolean; reason: RejectReason | null } {
    const c = this.build.cursor;
    if (!c) return { valid: false, reason: null };
    if (this.build.tool === 'pick') {
      const ok = this.world.edits.has(cellKey(c));
      return { valid: ok, reason: ok ? null : 'nothing_to_paint' };
    }
    const cmd = this.commandFor(c, this.build.tool)!;
    const r = applyEdit(this.world, this.withId(cmd, 'preview'), this.buildContext());
    return r.kind === 'applied' ? { valid: true, reason: null } : { valid: false, reason: r.kind === 'rejected' ? r.reason : null };
  }

  /** What is built at a cell (for the eyedropper and the panel's description). */
  pieceAt(cell: Vec3i): BlockEdit | null {
    return this.world.edits.get(cellKey(cell)) ?? null;
  }

  /** Turn the next piece a quarter turn. */
  turnPiece(): void {
    this.build.rotation = ((this.build.rotation + 90) % 360) as Rotation;
  }

  private apply(cmd: BuildCommand): CommandResult {
    const result = applyEdit(this.world, this.withId(cmd, `${this.profileId}:${this.clock.now()}:${++this.commandCounter}`), this.buildContext());
    if (result.kind === 'applied') {
      this.world = result.state;
      this.events.worldChanged(this.world);
      this.persist(); // important operations are saved immediately
    } else if (result.kind === 'rejected') {
      this.events.message(REJECT_TEXT[result.reason], 'warn');
    }
    return result;
  }

  /** The step that puts things back as they were before `cmd`. */
  private inverseOf(cmd: BuildCommand): BuildCommand | null {
    const before = this.world.edits.get(cellKey(cmd.cell));
    if (cmd.type === 'place') return { type: 'remove', cell: cmd.cell };
    if (!before) return null;
    if (cmd.type === 'remove') return { type: 'place', cell: cmd.cell, material: before.material, rotation: before.rotation, shape: before.shape, color: before.color };
    return { type: 'paint', cell: cmd.cell, material: before.material, color: before.color };
  }

  confirmBuild(): CommandResult | null {
    const c = this.build.cursor;
    if (!c || !this.build.active) return null;
    if (this.build.tool === 'pick') {
      const e = this.pieceAt(c);
      if (!e) {
        this.events.message('Point at one of your pieces to copy it.', 'warn');
        return null;
      }
      Object.assign(this.build, { material: e.material, shape: e.shape, color: e.color, rotation: e.rotation, tool: 'place' as const });
      this.events.message(`Copied: ${describePiece(e)}. Now place it anywhere.`, 'info');
      return null;
    }
    const cmd = this.commandFor(c, this.build.tool)!;
    const undo = this.inverseOf(cmd);
    const result = this.apply(cmd);
    if (result.kind === 'applied') {
      const ev = result.events[0]!;
      const piece = this.world.edits.get(cellKey(c));
      this.events.message(
        ev.type === 'block_placed' ? `Placed ${describePiece(piece!)}.` : ev.type === 'block_painted' ? `Painted it ${describePaint(piece!)}.` : 'Taken away.',
        'info',
      );
      if (undo) {
        this.undoStack.push({ undo, redo: cmd });
        if (this.undoStack.length > UNDO_LIMIT) this.undoStack.shift();
        this.redoStack.length = 0;
      }
      if (this.build.tool === 'place') this.build.cursor = [c[0], c[1] + 1, c[2]]; // stack upward next
    }
    return result;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** Take back the last build step (place, remove or paint). */
  undo(): CommandResult | null {
    const step = this.undoStack.pop();
    if (!step) return null;
    const r = this.apply(step.undo);
    if (r.kind === 'applied') {
      this.redoStack.push(step);
      this.events.message('Undone.', 'info');
    } else this.undoStack.push(step); // could not (someone is standing there): keep it for later
    return r;
  }

  /** Do again what was just undone. */
  redo(): CommandResult | null {
    const step = this.redoStack.pop();
    if (!step) return null;
    const r = this.apply(step.redo);
    if (r.kind === 'applied') {
      this.undoStack.push(step);
      this.events.message('Done again.', 'info');
    } else this.redoStack.push(step);
    return r;
  }

  // -------------------------------------------------------------- interaction

  /** The nearest NPC or inspectable within reach, with its button label. */
  nearbyTarget(): { id: string; label: string } | null {
    const [x, , z] = this.avatar.pos;
    let best: { id: string; label: string } | null = null;
    let bestD = Infinity;
    const consider = (id: string, at: readonly number[], radius: number, label: string) => {
      const d = Math.hypot(at[0]! - x, at[2]! - z);
      if (d <= radius && d < bestD) {
        best = { id, label };
        bestD = d;
      }
    };
    for (const n of STORY.npcs) consider(n.id, n.position, n.talkRadius, `Talk to the ${n.roleLabel.toLowerCase()}`);
    for (const p of STORY.inspectables) consider(p.id, p.position, p.radius, p.actionLabel);
    return best;
  }

  /**
   * Talk to or inspect the nearest target. Story changes are saved immediately.
   * A conversation that finishes a quest runs the completion transaction
   * first; its lines are only spoken if the quest really was finished.
   */
  interact(): { target: string; lines: readonly Line[]; challenge: string | null; completed: Receipt | null } | null {
    const t = this.nearbyTarget();
    if (!t) return null;
    const c = storyInteract(STORY, this.story, t.id);
    const trig = c.triggerId ? STORY.triggers.find((x) => x.id === c.triggerId) : undefined;
    const finishing = trig?.effects.completeQuest;
    if (finishing) {
      const r = this.finishQuest(finishing);
      if (r.kind === 'not_ready') {
        this.events.message(`Not quite yet. ${NOT_READY_TEXT[r.missing[0] ?? 'wrong_stage']}`, 'warn');
        return { target: t.id, lines: [], challenge: null, completed: null };
      }
      return { target: t.id, lines: c.lines, challenge: null, completed: r.kind === 'completed' ? r.receipt : null };
    }
    if (c.changed) {
      this.story = c.state;
      this.persist();
    }
    const challenge = trig?.effects.requestChallenge ?? null;
    return { target: t.id, lines: c.lines, challenge: challenge && this.challengeOpenable(challenge) ? challenge : null, completed: null };
  }

  /**
   * Finish a quest: every requirement is checked against the real world (the
   * cells that are built, a walk from bank to bank over them) and the plan's
   * token; then the token is consumed, the story moves on and the reward is
   * paid in one step, saved in one write. Calling it again pays nothing.
   */
  finishQuest(questId: string): CompletionResult {
    const r = completeQuest(STORY, questId, { story: this.story, learning: this.learning, progress: this.progress }, {
      matched: this.projectProgress().complete,
      walkable: this.crossingWalkable(),
      energy: { expected: BRIDGE_PLAN.energyConfiguration, source: BRIDGE_SOURCE_ENERGY },
      allocation: false,
    }, this.clock.now());
    if (r.kind !== 'completed') return r;
    this.story = r.state.story;
    this.learning = r.state.learning;
    this.progress = r.state.progress;
    this.walkerClock.clear(); // residents set out from the start of their route: the first crossing
    this.walkersHeld = true;
    this.persist();
    this.events.rewarded?.(r.receipt);
    return r;
  }

  /** Is the deck walkable from bank to bank, over the deck itself (the same walk rules as the explorer and guide)? */
  crossingWalkable(): boolean {
    const { columns, from, to } = crossingColumns(BRIDGE_PROJECT);
    const g = this.guideGrid();
    const onCrossing: GuideGrid = { ...g, standY: (x, z) => (columns.has(`${x},${z}`) ? g.standY(x, z) : null) };
    return findPath(onCrossing, from, { x: to[0] + 0.5, z: to[1] + 0.5 }, 0.5, 200) !== null;
  }

  /** The bridge quest is finished and paid: the crossing belongs to the village. */
  crossingOpen(): boolean {
    return questDone(STORY, this, BRIDGE_QUEST);
  }

  // ---------------------------------------------------------------- residents

  private walkerOut(w: WalkerDef): boolean {
    return this.story.flags.includes(w.appearsWithFlag);
  }

  /** Let residents set out (called when the finishing conversation closes). */
  releaseWalkers(): void {
    this.walkersHeld = false;
  }

  /** Residents walk their routes, and wait while the explorer stands in their way. */
  private stepWalkers(dt: number): void {
    if (this.walkersHeld) return;
    for (const w of STORY.walkers) {
      if (!this.walkerOut(w)) continue;
      const t = this.walkerClock.get(w.id) ?? 0;
      const pose = walkerPose(w.route, w.speed, w.pause, t);
      const waiting = pose.moving && explorerInTheWay(pose, { x: this.avatar.pos[0], z: this.avatar.pos[2] });
      if (waiting) this.walkerWaiting.add(w.id);
      else {
        this.walkerWaiting.delete(w.id);
        this.walkerClock.set(w.id, t + dt);
      }
    }
  }

  /** Residents out on their routes right now, where they stand (height from the walk grid). */
  walkers(): WalkerView[] {
    const out: WalkerView[] = [];
    const g = this.guideGrid();
    for (const w of STORY.walkers) {
      if (!this.walkerOut(w)) continue;
      const pose = walkerPose(w.route, w.speed, w.pause, this.walkerClock.get(w.id) ?? 0);
      const y = g.standY(Math.floor(pose.x), Math.floor(pose.z)) ?? g.standY(Math.floor(pose.x - 0.01), Math.floor(pose.z)) ?? BANK;
      out.push({ id: w.id, species: w.species, x: pose.x, y, z: pose.z, heading: pose.heading, moving: pose.moving, waiting: this.walkerWaiting.has(w.id) });
    }
    return out;
  }

  // ---------------------------------------------------------------- challenges

  private ctx(id: string): ChallengeContext | null {
    return CHALLENGE_CONTEXTS.find((c) => c.id === id) ?? null;
  }

  /** The bridge plan is only asked while the quest is waiting for it. */
  challengeOpenable(contextId: string): boolean {
    return contextId === BRIDGE_PLAN.id && this.bridgeStage() === 'plan' && !this.tokenFor(contextId);
  }

  tokenFor(contextId: string): Token | null {
    return this.learning.tokens.find((t) => t.contextId === contextId) ?? null;
  }

  /** Open (or resume) the question for a context. Returns null when nothing is asked. */
  openChallenge(contextId: string): ChallengeView | null {
    const ctx = this.ctx(contextId);
    if (!ctx || !this.challengeOpenable(contextId)) return null;
    const r = requestChallenge(this.learning, ctx, this.profileId);
    if (r.kind === 'already_resolved') return null;
    if (r.state !== this.learning) {
      this.learning = r.state;
      this.persist();
    }
    return this.challengeView(ctx);
  }

  challengeView(ctx: ChallengeContext = BRIDGE_PLAN): ChallengeView | null {
    const p = this.learning.pending;
    if (!p || p.contextId !== ctx.id) return null;
    const v = variantFor(ctx, p);
    return { contextId: ctx.id, pending: p, variant: v, hints: v.hints.slice(0, p.hintsShown), canReveal: canReveal(p, v) || p.revealed, worked: p.revealed || p.solved ? v.worked : null, ready: p.solved || p.revealed };
  }

  submitChallenge(contextId: string, inputs: readonly string[]): Feedback | null {
    const ctx = this.ctx(contextId);
    if (!ctx) return null;
    const id = `${this.profileId}:${this.clock.now()}:${++this.commandCounter}`;
    const r = submitAnswer(this.learning, ctx, inputs, id, this.clock.now());
    if (r.kind !== 'evaluated') return null;
    this.learning = r.state;
    this.persist();
    return r.feedback;
  }

  challengeHint(contextId: string): string | null {
    const ctx = this.ctx(contextId);
    if (!ctx) return null;
    const r = showHint(this.learning, ctx);
    if (r.hint) {
      this.learning = r.state;
      this.persist();
    }
    return r.hint;
  }

  revealChallenge(contextId: string): string | null {
    const ctx = this.ctx(contextId);
    if (!ctx) return null;
    const r = revealSolution(this.learning, ctx);
    if (r.worked && r.state !== this.learning) {
      this.learning = r.state;
      this.persist();
    }
    return r.worked;
  }

  switchChallenge(contextId: string): ChallengeView | null {
    const ctx = this.ctx(contextId);
    if (!ctx || !this.challengeOpenable(contextId)) return null;
    const r = switchQuestion(this.learning, ctx, this.profileId, this.clock.now());
    if (r.kind === 'already_resolved') return null;
    this.learning = r.state;
    this.persist();
    return this.challengeView(ctx);
  }

  /** Use the solved (or shown) plan: one token, and the story moves on. Idempotent. */
  applyChallenge(contextId: string): Token | null {
    const ctx = this.ctx(contextId);
    if (!ctx) return null;
    const r = resolveChallenge(this.learning, ctx, this.clock.now());
    if (!r.token) return null;
    this.learning = r.state;
    if (contextId === BRIDGE_PLAN.id) this.story = applyEvent(STORY, this.story, 'ev_bridge_plan_resolved');
    this.persist();
    return r.token;
  }

  explained(contextId: string): void {
    const ctx = this.ctx(contextId);
    if (!ctx) return;
    const next = markExplained(this.learning, ctx);
    if (next !== this.learning) {
      this.learning = next;
      this.persist();
    }
  }

  /**
   * The next thing to walk to (the guide arrow leads here). While the deck is
   * being built this is step by step: the plank stack when your arms are
   * empty, the next open spot over the gap when you carry planks, then the
   * inventor once every plank is in.
   */
  goal(): Goal | null {
    if (this.projectActive()) {
      const p = this.projectProgress();
      if (!p.complete) {
        const [x, , z] = this.avatar.pos;
        if (this.carried === 0 && this.stackShown()) return { id: 'plank_stack', x: PLANK_STACK.x + 0.5, z: PLANK_STACK.z + 0.5, reach: 1.3 };
        const spot = nextSpot(BRIDGE_PROJECT, this.world, { x, z });
        if (spot) return { id: 'deck_spot', x: spot.cell[0] + 0.5, z: spot.cell[2] + 0.5, reach: 1.4 };
      }
      return this.goalFor('npc_inventor');
    }
    const id = currentTarget(STORY, this.story, BRIDGE_QUEST);
    return id ? this.goalFor(id) : null;
  }

  private goalFor(id: string): Goal | null {
    const npc = STORY.npcs.find((n) => n.id === id);
    if (npc) return { id, x: npc.position[0], z: npc.position[2], reach: Math.max(1, npc.talkRadius - 0.5) };
    const poi = STORY.inspectables.find((p) => p.id === id);
    if (poi) return { id, x: poi.position[0], z: poi.position[2], reach: Math.max(1, poi.radius - 0.6) };
    return null;
  }

  /**
   * Columns the explorer can stand in, for the guide. Worked out lazily, one
   * column at a time as the route search asks, and forgotten when the world
   * changes (so a big region costs only what the search actually visits).
   */
  private guideGrid(): GuideGrid {
    const r = this.region;
    const [ox, oz] = r.origin;
    const [w, , h] = r.size;
    const key = `${this.world.revision}|${this.stackSolid}|${this.railSolid}|${this.crossingOpen()}`;
    if (this.heightCache?.key !== key) this.heightCache = { key, ys: new Int16Array(w * h).fill(UNKNOWN) };
    const ys = this.heightCache.ys;
    const standAt = (cx: number, cz: number): number => {
      // feet height: one above the highest solid cell in the column
      let y = r.size[1] + 1;
      while (y > -1 && !this.moveWorld.isSolid([cx, y - 1, cz])) y--;
      const water = r.waterColumns.has(columnKey(cx, cz));
      return this.moveWorld.isSolid([cx, y, cz]) || (water && y <= r.waterSurfaceY) ? BLOCKED : y;
    };
    return {
      minX: ox, minZ: oz, maxX: ox + w - 1, maxZ: oz + h - 1,
      standY: (x, z) => {
        if (x < ox || z < oz || x >= ox + w || z >= oz + h) return null;
        const i = x - ox + (z - oz) * w;
        let v = ys[i]!;
        if (v === UNKNOWN) v = ys[i] = standAt(x, z);
        return v === BLOCKED ? null : v;
      },
    };
  }

  /** The guide route to the current goal (recomputed only when something relevant changes). */
  guideRoute(): GuideRoute | null {
    const goal = this.goal();
    if (!goal) return null;
    const cx = Math.floor(this.avatar.pos[0]), cz = Math.floor(this.avatar.pos[2]);
    const key = `${cx},${cz}|${goal.id}|${goal.x},${goal.z}|${this.world.revision}|${this.stackSolid}|${this.railSolid}|${this.crossingOpen()}`;
    if (this.guideCache?.key === key) return this.guideCache.route;
    const g = this.guideGrid();
    const path = findPath(g, [cx, cz], goal, goal.reach, GUIDE_SEARCH_LIMIT) ?? [];
    const route: GuideRoute = { path, aim: path.length > 1 ? aimPoint(g, path) : null };
    this.guideCache = { key, route };
    return route;
  }

  setGrade(g: Grade | null): void {
    this.learning = setGrade(this.learning, g);
    this.persist();
  }

  setReadiness(r: Readiness): void {
    this.learning = setReadiness(this.learning, r);
    this.persist();
  }

  objective(): string {
    return currentObjective(STORY, this.story, BRIDGE_QUEST);
  }

  hasNews(target: string): boolean {
    return hasNews(STORY, this.story, target);
  }

  bridgeStage(): string {
    return this.story.quests[BRIDGE_QUEST]?.stage ?? '';
  }

  setAppearance(a: Appearance): void {
    this.appearance = a;
    this.persist();
  }

  setSound(s: { readAloud?: boolean; music?: number }): void {
    this.settings = { ...this.settings, ...s };
    this.persist();
  }

  setReducedMotion(on: boolean): void {
    this.settings = { ...this.settings, reducedMotion: on };
    this.persist();
  }

  // -------------------------------------------------------------- persistence

  snapshot(): Omit<Save, 'writeCount' | 'schemaVersion'> {
    const a = this.avatar.onGround ? this.avatar.pos : this.avatar.safe;
    return {
      contentVersion: this.region.contentVersion,
      profileId: this.profileId,
      savedAt: this.clock.now(),
      worldRevision: this.world.revision,
      edits: editsForSave(this.world),
      checkpoint: [a[0], a[1], a[2]],
      heading: this.avatar.heading,
      settings: this.settings,
      story: this.story,
      learning: this.learning,
      appearance: this.appearance,
      progress: this.progress,
    };
  }

  /** Serialize writes; coalesce bursts into one follow-up write. */
  persist(): Promise<void> {
    if (this.saveStatus === 'conflict') return this.writing;
    this.dirty = true;
    this.setStatus('saving');
    this.writing = this.writing.then(async () => {
      if (!this.dirty) return;
      this.dirty = false;
      const snap = this.snapshot();
      const r = await this.store.write(snap);
      if (r.ok) {
        this.lastSavedPos = snap.checkpoint;
        if (!this.dirty) this.setStatus('saved');
      } else if (r.reason === 'conflict') {
        this.setStatus('conflict', 'This game is open in another tab. Reload to continue here.');
      } else {
        this.setStatus('error', 'Your browser could not save just now. Your last save is safe.');
      }
    });
    return this.writing;
  }

  flush(): Promise<void> {
    return this.writing;
  }

  private setStatus(s: SaveStatus, detail?: string): void {
    this.saveStatus = s;
    this.events.saveStatus(s, detail);
  }
}
