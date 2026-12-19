/**
 * Simulation controller: the one place that applies commands to authoritative
 * state, then persists and notifies views. No Three.js or DOM here.
 */
import { BASIC_MATERIAL_IDS, MATERIAL_BY_ID } from '../content/materials.ts';
import { paintName, PALETTE_IDS } from '../content/palette.ts';
import { PIECE_BY_ID } from '../content/catalog.ts';
import type { CompanionDef } from '../domain/narrative/story.ts';
import { BANK, GRASS_EDGE, NORTH_BANK_Z, PLANK_STACK, PLOT, orchardBedCells, secondPostCells } from '../content/woodland.ts';
import { BANNER_FLAGS, BRIDGE_QUEST, CHAPTER_COMPLETE_FLAG, LISTENING_STATION, REGULATOR_QUEST, STORY, WHEEL_QUEST } from '../content/story.ts';
import {
  applyEvent, currentObjective, currentTarget, hasNews, initialStory, interact as storyInteract, npcPlace, questOpen,
  type EncounterStoryDef, type Line, type StoryState, type WalkerDef,
} from '../domain/narrative/story.ts';
import { activeQuest, completeQuest, encounterAllowed, questDone, type CompletionFacts, type CompletionResult, type Missing } from '../domain/narrative/completion.ts';
import { initialProgress, type ProgressState, type Receipt } from '../domain/progress/progress.ts';
import { BRIDGE_PLAN, BRIDGE_SOURCE_ENERGY, CHALLENGE_CONTEXTS, LISTEN_PLAN, WHEEL_PLAN } from '../content/challenges.ts';
import { BARN_PROPS_PROJECT, CELLAR_FLUMES, BOARDS, BUILD_SITES, GATE_SETS, HUM_RHYTHM, type GateSetDef, CHIME_RHYTHM, END_MARKER_PROJECT, PATH_MARKERS_PROJECT, RIDGE_FLAG_PROJECT, ROOT_RHYTHM, ORCHARD_BEDS_PROJECT, ORCHARD_FAIR, SLUICE_RHYTHM, SECOND_POST_PROJECT, SHUTTER_RHYTHM, WHEEL_DEVICE, type BoardDef, type BuildSiteDef } from '../content/devices.ts';
import { boardFeedback, checkBoard, chimeBeats, cupSteps, emptyBoard, toggleBeat, type BoardCheck } from '../domain/magic/rhythm.ts';
import { ENCOUNTERS, REGULATOR } from '../content/encounters.ts';
import {
  actionOptions, canStillWin, retrySession, startSession, takeTurn, transferNow,
  type ActionType, type EncounterDef, type EncounterRules, type EncounterSession, type EncounterState, type Refusal, type TurnReport,
} from '../domain/magic/encounter.ts';
import { checkAllocation, dealSteps, initialFlow, sharedFlow, turnGate as turnGateRule, waterFeedback, type AllocationCheck } from '../domain/magic/flow.ts';
import { BRIDGE_PROJECT } from '../content/projects.ts';
import { crossingColumns, handrailCells, projectProgress, type ProjectProgress } from '../domain/world/project.ts';
import { explorerInTheWay, walkerPose } from '../domain/world/walker.ts';
import { bumpsStack, CARRY_CAPACITY, layTarget, nextSpot, pickUpCount, railCells, STACK_REACH, stackCount } from '../domain/world/carry.ts';
import { aimPoint, findPath, type Column, type GuideGrid } from '../domain/world/guide.ts';
import {
  canReveal, consumeToken, initialLearning, liveToken, requestChallenge, resolveChallenge, revealSolution, markExplained, setGrade, setReadiness, showHint, submitAnswer, switchQuestion, variantFor,
  type ChallengeContext, type Feedback, type Grade, type LearningState, type Pending, type Readiness, type Token,
} from '../domain/learning/challenge.ts';
import type { VariantInstance } from '../domain/learning/sliceVariants.ts';
import { toString as rationalText } from '../domain/math/rational.ts';
import { DEFAULT_APPEARANCE, type Appearance } from '../domain/avatar/appearance.ts';
import type { Clock } from '../domain/math/rng.ts';
import { cellKey, parseCellKey, type Rotation, type Vec3i } from '../domain/world/grid.ts';
import { startFollow, stepFollow, type FollowState } from '../domain/companions/follow.ts';
import { DEFAULT_SHAPE, type ShapeId } from '../domain/world/shapes.ts';
import { avatarBox, initialAvatar, stepAvatar, type AvatarState, type MoveEvent, type MoveInput, type MoveWorld } from '../domain/world/movement.ts';
import { columnKey, groundHeight, zoneAt, type Region } from '../domain/world/region.ts';
import { applyEdit, blocksMovement, emptyWorld, REJECT_TEXT, solidSpan, wildAt, type BlockEdit, type CommandResult, type EditCommand, type RejectReason, type WorldState } from '../domain/world/state.ts';
import { clearedForSave, editsForSave, worldFromSave, type SaveStore, type Save, type Settings } from '../persistence/save.ts';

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
  | { type: 'restore'; cell: Vec3i }
  | { type: 'paint'; cell: Vec3i; material: string; color: string | null };

/** What a cleared wild thing was, in words (scenery ids are "tree:x,z", "rock:x,z", "bush:x,z"). */
const WILD_NAME: Readonly<Record<string, string>> = { tree: 'the tree', rock: 'the rock', bush: 'the bush' };
export const wildName = (id: string): string => WILD_NAME[id.split(':')[0]!] ?? 'it';

export interface GameEvents {
  worldChanged(world: WorldState): void;
  saveStatus(status: SaveStatus, detail?: string): void;
  message(text: string, tone: 'info' | 'warn'): void;
  moveEvents(events: readonly MoveEvent[]): void;
  /** planks picked up from the stack or laid over the gap (sounds and animation) */
  carry?(kind: 'picked_up' | 'laid' | 'full', cell?: Vec3i): void;
  /** a quest was finished and its reward paid (exactly once) */
  rewarded?(receipt: Receipt): void;
  /** the chapter's last conversation has just been had (once) */
  /** a chapter ending with a banner was reached (chapter1_complete, or chapter5_complete: the end of the first story) */
  chapterComplete?(flag: string): void;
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

/** Where a resident stands right now (the story moves some of them on, e.g. the field mouse follows you across). */
export interface NpcPlaceView {
  readonly id: string;
  readonly position: readonly [number, number, number];
  readonly facing: number;
}

/** The water wheel and its tank, as the view draws them (derived from the story: nothing extra is saved). */
export interface WheelView {
  /** the tank's water is shared out: no more spill, the wheel turns with the stream */
  readonly fixed: boolean;
  /** units still in the tank, and in each garden trough */
  readonly tank: number;
  readonly troughs: readonly number[];
  /** each trough's share (how full "full" is) */
  readonly shares: readonly number[];
  /** while the gates are being set: how many units each gate would let through */
  readonly planned: readonly number[] | null;
}

/** What opening the tank's gates did. */
export type OpenGatesResult =
  /** not shared: why, in a sentence, and whether to offer the "deal them out" help */
  | { readonly kind: 'refused'; readonly check: AllocationCheck; readonly text: string; readonly offerDeal: boolean }
  /** shared: the tank's lines, and the reward (null if it had been paid already) */
  | { readonly kind: 'shared'; readonly lines: readonly Line[]; readonly receipt: Receipt | null };

/** What listening with the station's beat board did. */
export type ListenResult =
  /** not right yet: nothing is paid; the station plays the board back and says what happened at one beat */
  | { readonly kind: 'refused'; readonly check: BoardCheck; readonly text: string; readonly offerHelp: boolean }
  /** the cups ring with the chime-wings: the station's lines, and the reward (null if it had been paid already) */
  | { readonly kind: 'listening'; readonly lines: readonly Line[]; readonly receipt: Receipt | null };

/** The listening station, as the view draws it (derived from the story and the board being set: nothing extra is saved). */
export interface StationView {
  /** the hedgehog has shown it (the frame stands from the start; this only changes what it says) */
  readonly listening: boolean;
  /** the cups on the board, one per beat (all the chiming beats once it is listening) */
  readonly cups: readonly boolean[];
  /** the shutter's row (chapter 2, quest 2): its cups while being set, all its knocking beats once it is done */
  readonly knocks: readonly boolean[];
  /** beats (1-based) the shutter knocks on */
  readonly knockBeats: readonly number[];
  /** the shutter's row is set (its quest is paid) */
  readonly knocksSet: boolean;
  /** beats (1-based) that chime with the chime-wings */
  readonly chimes: readonly number[];
  /** the mill hut's shutter: still (before the crow asks), knocking (every few beats) or latched */
  readonly shutter: 'still' | 'knocking' | 'latched';
  /** the second listening post (chapter 2, quest 3) */
  readonly post: PostView;
}

/** The old orchard as the view draws it (chapter 3). */
export interface OrchardView {
  /** 1 = the apple rows lean right over (before the water is shared), then nearly upright */
  readonly lean: number;
  /** water down each row's channel (units) */
  readonly rows: readonly number[];
  /** water along each sapling bed (units) */
  readonly beds: readonly number[];
  /** the inventor's boards are on the sluice */
  readonly booster: boolean;
  readonly saplings: boolean;
  /** surging every few beats once the pulse has been seen */
  readonly surgeEvery: number | null;
  readonly mark: boolean;
  /** while the beds are being built: for each bed cell, whether it still needs a block */
  readonly outline: readonly boolean[];
}

/** The grassland edge as the view draws it (chapter 4). */
export interface GrassView {
  readonly ridgeStep: number;
  readonly creakEvery: number | null;
  /** end marker, path markers, flag: for each cell, whether it still needs a block (all false when no outline) */
  readonly outline: readonly boolean[];
  readonly pennant: boolean;
  readonly boundary: boolean;
}

/** The old fields as the view draws them (chapter 5). */
export interface FieldsView {
  /** the cellar hatch: shut under the sagging beam, open over dark water once propped, open over dry steps once drained */
  readonly hatch: 'shut' | 'flooded' | 'drained';
  /** the two props: for each cell, whether it still needs a block (all false when no outline) */
  readonly outline: readonly boolean[];
  /** units in each flume (short, middle, long): empty until the cellar is let out */
  readonly flumes: readonly number[];
  /** the fields are green */
  readonly green: boolean;
  /** the hum comes every this many beats (once felt), or never */
  readonly humEvery: number | null;
  /** the counting stone: in the cellar, on its plinth (dry), or running with water in every cup */
  readonly stone: 'cellar' | 'plinth' | 'running';
}

/** The second listening post as the view draws it (chapter 2, quest 3). */
export interface PostView {
  /** the hedgehog's stakes and string stand on the plot */
  readonly stakes: boolean;
  /** while it is being built: for each of its cells (secondPostCells order), whether it still needs a block; empty when no outline is shown */
  readonly outline: readonly boolean[];
  /** its bells hang on it and ring with the chimes (quest paid and the post still standing) */
  readonly bells: boolean;
}

/** What talking to or looking at something did. */
export interface InteractResult {
  readonly target: string;
  readonly lines: readonly Line[];
  /** a maths question to open once the lines are read */
  readonly challenge: string | null;
  readonly completed: Receipt | null;
  /** open the tank's gates panel instead of talking */
  readonly water: boolean;
  /** open the listening station's beat board instead of talking */
  readonly board?: boolean;
  /** an encounter to open (or resume) once the lines are read */
  readonly encounter: string | null;
}

/** An encounter under way, as its panel shows it. */
export interface EncounterView {
  readonly id: string;
  /** 1 for the first try, one more for each start-again */
  readonly attempt: number;
  readonly state: EncounterState;
  readonly rules: EncounterRules;
  /** where it started (the store's full size, the thump's first strength) */
  readonly start: EncounterState;
  /** for each move: null when it can be picked now, otherwise why not */
  readonly options: Readonly<Record<ActionType, Refusal | null>>;
  /** how much a draw would move into the lantern right now */
  readonly drawNow: number;
  /** still going, but there is no longer enough energy to finish: offer to start again */
  readonly stuck: boolean;
  /** a dial question for a draw is open (closing it keeps it for next time) */
  readonly drawAsked: boolean;
}

/** What a move did: refused (nothing spent, no turn), or one turn taken (and the reward, when it was the winning move). */
export type EncounterMoveResult =
  | { readonly kind: 'refused'; readonly reason: Refusal | 'challenge_unresolved' | 'no_transfer_possible' }
  | { readonly kind: 'turn'; readonly report: TurnReport; readonly completed: Receipt | null };

/** Child-facing reason a completion could not happen yet (practically unreachable: kept honest anyway). */
const NOT_READY_TEXT: Readonly<Record<Missing, string>> = {
  matched_components: 'Some of the deck is still missing.',
  learning_resolution: 'The repair needs its plan first.',
  energy_configuration: 'The stabilizer is not set up yet.',
  walkable_connection: 'Something is in the way on the crossing.',
  allocation_matched: 'Set the gates first, so every unit goes where it is needed.',
  encounter_won: 'The regulator is still thumping.',
  habitat_placed: 'Make a moss nook on your meadow first.',
  pattern_matched: 'Hang the cups on the right beats first, then listen.',
  site_built: 'Fill every outlined spot with a block first.',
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
  /** the question's heading ("The deck plan", "Sharing the water") */
  title: string;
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
const REGULATOR_DRAW_ID = 'regulator_draw';
const REGULATOR_POI_ID = 'poi_regulator';
/** how close to a companion's habitat its button shows (cells) */
const HABITAT_REACH = 1.8;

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
  /** "ahead" on the ground grid as the player sees it (the camera's forward, snapped to x or z); the view keeps it current */
  buildForward: readonly [number, number] = [0, 1];
  /** the last cell a piece was placed in, so a run of placements keeps going the same way */
  private lastPlaced: Vec3i | null = null;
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
  /** NPCs stand in a cell; the avatar walks around them, not through them (worked out again when one moves on) */
  private npcCells: ReadonlySet<string> = new Set();
  /** which station each NPC stands at (see refreshNpcs) */
  private npcKey = '';
  /** each set of gates while the child sets them, by quest (not saved: after a reload they start shut) */
  private readonly gateAlloc = new Map<string, readonly number[]>();
  /** tries at opening the gates with a share that does not work (after two, the panel offers to deal them out) */
  private gateTries = 0;
  /** each board's cups while the child hangs them, by quest (not saved: after a reload a board starts empty) */
  private readonly boardCups = new Map<string, readonly boolean[]>();
  /** tries at listening with a board that is not right (after two, the panel offers to listen along slowly) */
  private listenTries = 0;
  /** where a companion that follows the explorer is walking (not saved: after a reload it starts right behind them) */
  private follow: FollowState | null = null;
  /** the encounter under way (saved: a reload or walking away resumes it) */
  encounter: EncounterSession | null;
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
    this.encounter = opts.save?.encounter ?? null;
    this.refreshNpcs();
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
    this.stepCompanion(dt);
    this.noteCrossed();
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
    // always start where the explorer is (a quest's outline first): never back at a spot left long ago, far away
    this.build.cursor = this.siteCursor() ?? this.defaultCursor();
  }

  /** How far from a spot the explorer may build that the Build button still shows (in cells). */
  static readonly BUILD_REACH = 4;

  /**
   * Is the explorer in a building area: on or beside the meadow or the open
   * land (within BUILD_REACH cells), or near a quest's outline waiting to be built?
   * The Build button shows only then.
   */
  canBuildHere(): boolean {
    const [ax, ay, az] = this.avatar.pos;
    const key = `${Math.floor(ax)},${Math.floor(az)},${this.world.revision}`;
    const c = this.buildHereCache;
    if (c && c.key === key && c.story === this.story) return c.ok;
    const ok = this.siteCursor() !== null || this.nearestBuildable([Math.floor(ax), Math.floor(ay), Math.floor(az)], Game.BUILD_REACH) !== null;
    this.buildHereCache = { key, story: this.story, ok };
    return ok;
  }

  private buildHereCache: { key: string; story: unknown; ok: boolean } | null = null;

  private buildable(c: Vec3i): boolean {
    const p = zoneAt(this.region, c).permission;
    return p === 'open_land' || p === 'personal_plot';
  }

  /** The nearest column the explorer may build on within `radius` (not their own cell), ring by ring; null if none. */
  private nearestBuildable(from: Vec3i, radius: number): Vec3i | null {
    let best: Vec3i | null = null, bestD = Infinity;
    for (let dx = -radius; dx <= radius; dx++) for (let dz = -radius; dz <= radius; dz++) {
      if (dx === 0 && dz === 0) continue;
      const d = dx * dx + dz * dz;
      if (d > radius * radius || d >= bestD) continue;
      const c: Vec3i = [from[0] + dx, from[1], from[2] + dz];
      if (this.buildable(c)) { best = c; bestD = d; }
    }
    return best;
  }

  /** The nearest outlined spot still waiting for a block, when a quest's build site is close by (within 12 cells). */
  private siteCursor(): Vec3i | null {
    const [ax, , az] = this.avatar.pos;
    const fx = Math.floor(ax), fz = Math.floor(az);
    let best: Vec3i | null = null, bestD = 12 * 12;
    for (const site of BUILD_SITES) {
      const outline = this.siteOutline(site);
      if (!outline.length) continue;
      const cells = site.cells();
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i]!;
        if (!outline[i] || (c[0] === fx && c[2] === fz)) continue; // never the spot under the explorer's feet
        const d = (c[0] + 0.5 - ax) ** 2 + (c[2] + 0.5 - az) ** 2;
        if (d < bestD) { best = [c[0], c[1], c[2]]; bestD = d; }
      }
    }
    if (!best) return null;
    // the lowest empty spot in that column, so a tall outline fills bottom up
    const b = best;
    return [b[0], Math.min(b[1], this.surfaceY(b[0], b[2])), b[2]];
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

  /** The stack and the rail come and go with the deck repair; both are settled before each move (and the residents' places). */
  private refreshObstacles(): void {
    this.stackSolid = this.stackShown();
    this.railSolid = this.projectActive() && !this.projectProgress().complete;
    this.refreshNpcs();
  }

  /** Where each resident stands now: the story moves some of them on (the field mouse follows you across). */
  npcPlaces(): NpcPlaceView[] {
    return STORY.npcs.map((n) => ({ id: n.id, ...npcPlace(n, this.story) }));
  }

  /** The cells residents stand in, worked out again only when one of them has moved on. */
  private refreshNpcs(): void {
    const key = STORY.npcs.map((n) => n.stations.reduce((at, st, i) => (this.story.flags.includes(st.flag) ? i + 1 : at), 0)).join(',');
    if (key === this.npcKey) return;
    this.npcKey = key;
    this.npcCells = new Set(this.npcPlaces().map(({ position: [x, y, z] }) => cellKey([Math.floor(x), Math.floor(y), Math.floor(z)])));
  }

  /** The first time the explorer stands on the far bank once the crossing is open, the story notices (the field mouse follows). */
  private noteCrossed(): void {
    if (!this.avatar.onGround || this.avatar.pos[2] < NORTH_BANK_Z || this.story.flags.includes('crossed') || !this.crossingOpen()) return;
    const next = applyEvent(STORY, this.story, 'ev_reached_north_bank');
    if (next === this.story) return;
    this.story = next;
    this.refreshNpcs();
    this.persist();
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

  /** a buildable spot near the avatar: just ahead of it in the open land, or the nearest meadow column */
  defaultCursor(): Vec3i {
    const [ax, ay, az] = this.avatar.pos;
    const [fx, fz] = this.buildForward;
    const ahead: Vec3i = [Math.floor(ax) + fx * 2, Math.floor(ay), Math.floor(az) + fz * 2];
    // two steps ahead, wherever the explorer may build (not under their own feet, which would be refused)
    if (this.buildable(ahead)) return [ahead[0], this.surfaceY(ahead[0], ahead[2]), ahead[2]];
    // otherwise the nearest spot the explorer may build on, close by (e.g. just over the village's edge)
    const near = this.nearestBuildable([Math.floor(ax), Math.floor(ay), Math.floor(az)], 8);
    if (near) return [near[0], this.surfaceY(near[0], near[2]), near[2]];
    const x = Math.min(PLOT.max[0], Math.max(PLOT.min[0], Math.floor(ax)));
    const z = Math.min(PLOT.max[2], Math.max(PLOT.min[2], Math.floor(az)));
    return [x, this.surfaceY(x, z), z];
  }

  /**
   * Where the next piece goes after one is placed: the cell straight ahead,
   * so a line takes one tap per piece. "Ahead" keeps the direction of a run
   * already going (the last two pieces side by side), otherwise it is the
   * camera's forward. A piece standing on the ground is followed along the
   * ground (over a step up or down); one placed higher up keeps its height.
   */
  nextAfterPlace(c: Vec3i): Vec3i {
    const last = this.lastPlaced;
    const run = last && last[1] === c[1] && Math.abs(c[0] - last[0]) + Math.abs(c[2] - last[2]) === 1;
    const [dx, dz] = run ? [c[0] - last[0], c[2] - last[2]] : this.buildForward;
    const x = c[0] + dx, z = c[2] + dz;
    const onGround = c[1] === Math.max(0, groundHeight(this.region, c[0], c[2]));
    if (onGround) {
      const g = Math.max(0, groundHeight(this.region, x, z));
      if (Number.isFinite(g) && Math.abs(g - c[1]) <= 1) return [x, g, z];
    }
    return [x, c[1], z];
  }

  /** The piece placed last, while it is still there (switching to Paint, Copy or Remove right after a Place works on it). */
  get justPlaced(): Vec3i | null {
    const c = this.lastPlaced;
    return c && this.world.edits.has(cellKey(c)) ? c : null;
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
      finishedProjects: this.finishedProjects(), palette: PALETTE_IDS, lockedShapes: this.lockedShapes(),
    };
  }

  /** Build mode edits only the meadow: the deck is laid by carrying planks, never with the build tools. */
  private buildContext() {
    return { region: this.region, placeableMaterials: BASIC_MATERIAL_IDS, avatarBox: avatarBox(this.avatar.pos), activeProjects: [], finishedProjects: this.finishedProjects(), palette: PALETTE_IDS, lockedShapes: this.lockedShapes() };
  }

  /** Finished village repairs are locked for good (their zone refuses every edit). */
  private finishedProjects(): string[] {
    return this.crossingOpen() ? [BRIDGE_PROJECT.zoneId] : [];
  }

  /**
   * Test builds only: play the bridge quest through with the game's own rules
   * (the conversations, the plan answered, the 12 planks laid in the deck's
   * order, the inventor's completion transaction), so a later quest can be
   * tested without replaying the bridge by hand. True when it was finished.
   */
  finishBridgeForTest(): boolean {
    for (const t of ['npc_inventor', 'poi_crossing', 'npc_inventor']) this.story = storyInteract(STORY, this.story, t).state;
    const view = this.openChallenge(BRIDGE_PLAN.id);
    if (view) this.submitChallenge(BRIDGE_PLAN.id, view.variant.answer.map(rationalText));
    this.applyChallenge(BRIDGE_PLAN.id);
    for (const p of BRIDGE_PROJECT.ordered) {
      if (this.world.edits.has(cellKey(p.cell))) continue;
      const r = applyEdit(this.world, { type: 'place', commandId: `test:${++this.commandCounter}`, expectedRevision: this.world.revision, cell: p.cell, material: p.materialId, rotation: p.rotation }, this.context());
      if (r.kind !== 'applied') return false;
      this.world = r.state;
    }
    this.noteDeckLaid();
    this.events.worldChanged(this.world);
    const done = this.finishQuest(BRIDGE_QUEST).kind !== 'not_ready';
    this.releaseWalkers();
    this.persist();
    return done;
  }

  /**
   * Test builds only: play the water wheel quest through with the game's own
   * rules (after finishBridgeForTest): cross, look at the wheel, the troughs
   * and the tank, answer the sharing question, deal the gates and open them.
   * True when the wheel was fixed.
   */
  finishWheelForTest(): boolean {
    this.placeAvatarForTest(18.5, 20.5);
    this.tick({ x: 0, z: 0, jump: false }, 0.05);
    for (const [x, z] of [[25.5, 19.5], [37.5, 22.5], [32.5, 21.5]] as const) {
      this.placeAvatarForTest(x, z);
      this.interact();
    }
    const view = this.openChallenge(WHEEL_PLAN.id);
    if (view) this.submitChallenge(WHEEL_PLAN.id, view.variant.answer.map(rationalText));
    this.applyChallenge(WHEEL_PLAN.id);
    this.dealGates();
    return this.openGates()?.kind === 'shared';
  }

  /** Test builds only: try an edit on any cell with the game's own rules (e.g. to show the finished deck is locked). */
  /** Test builds only: the regulator calmed with the game's own rules, and its calm heard (after finishWheel). */
  finishRegulatorForTest(): boolean {
    this.placeAvatarForTest(42.5, 19.9);
    this.interact();
    if (!this.openEncounter()) return false;
    this.encounterMove('stabilize');
    const view = this.openChallenge(REGULATOR_DRAW_ID);
    if (view) this.submitChallenge(REGULATOR_DRAW_ID, view.variant.answer.map(rationalText));
    this.applyDraw();
    this.encounterMove('stabilize');
    this.encounterMove('stabilize');
    if (!this.questFinished(REGULATOR_QUEST)) return false;
    this.interact(REGULATOR_POI_ID);
    return this.story.flags.includes('regulator_thanked');
  }

  /** Test builds only: the moss carrier freed and moved into a nook on the meadow (after finishRegulator). */
  finishMossForTest(): boolean {
    this.placeAvatarForTest(43.6, 19.8);
    this.interact('poi_regulator_flap');
    const cell: Vec3i = [0, BANK, 2];
    const r = applyEdit(this.world, { type: 'place', commandId: 'test-nook', expectedRevision: this.world.revision, cell, material: 'timber', shape: 'moss_nook', rotation: 0, color: null }, this.buildContext());
    if (r.kind !== 'applied') return false;
    this.world = r.state;
    this.events.worldChanged(this.world);
    this.placeAvatarForTest(0.5, 4.2);
    return this.interact()?.completed !== null && this.questFinished('q_moss_01');
  }

  /** Test builds only: the chapter 1 ending played through (after finishMoss): the inventor, the hedgehog, the marked stone. */
  finishChapterOneForTest(): boolean {
    for (const [x, z, id] of [[18.6, 7.4, 'npc_inventor'], [23.9, 24.0, 'npc_hedgehog'], [25.4, 22.6, 'poi_mark_stone']] as const) {
      this.placeAvatarForTest(x, z);
      this.interact(id);
    }
    return this.story.flags.includes(CHAPTER_COMPLETE_FLAG);
  }

  /**
   * Test builds only: chapter 2's first quest played through with the game's
   * own rules (after finishChapterOne): the hedgehog, the hollow, the crow,
   * the station's question, the cups and listening. True when it is listening.
   */
  finishNotesForTest(): boolean {
    for (const [x, z, id] of [[23.9, 24.0, 'npc_hedgehog'], [19.6, 28.4, 'poi_chime_hollow'], [17.6, 28.8, 'npc_crow'], [22.6, 28.4, LISTENING_STATION]] as const) {
      this.placeAvatarForTest(x, z);
      this.interact(id);
    }
    const view = this.openChallenge(LISTEN_PLAN.id);
    if (view) this.submitChallenge(LISTEN_PLAN.id, view.variant.answer.map(rationalText));
    this.applyChallenge(LISTEN_PLAN.id);
    this.helpCups();
    return this.listen()?.kind === 'listening';
  }

  /** Test builds only: chapter 2's second quest played through (after finishNotes): crow, shutter, question, knock row, latch. */
  finishOrchestraForTest(): boolean {
    for (const [x, z, id] of [[17.6, 28.8, 'npc_crow'], [29.5, 24.6, 'poi_mill_shutter'], [22.6, 28.4, LISTENING_STATION]] as const) {
      this.placeAvatarForTest(x, z);
      this.interact(id);
    }
    const view = this.openChallenge('knock_plan');
    if (view) this.submitChallenge('knock_plan', view.variant.answer.map(rationalText));
    this.applyChallenge('knock_plan');
    this.helpCups();
    if (this.listen()?.kind !== 'listening') return false;
    this.placeAvatarForTest(29.5, 24.6);
    this.interact('poi_mill_shutter');
    return this.story.flags.includes('shutter_latched');
  }

  /** Test builds only: chapter 2's third quest played through (after finishOrchestra): hedgehog, plot, question, the 12 blocks placed with the build rules, the bells. */
  finishPostForTest(): boolean {
    for (const [x, z, id] of [[23.9, 24.0, 'npc_hedgehog'], [48.5, 24.4, 'poi_post_plot'], [48.5, 24.4, 'poi_post_plot']] as const) {
      this.placeAvatarForTest(x, z);
      this.interact(id);
    }
    const view = this.openChallenge(SECOND_POST_PROJECT.challenge);
    if (view) this.submitChallenge(SECOND_POST_PROJECT.challenge, view.variant.answer.map(rationalText));
    this.applyChallenge(SECOND_POST_PROJECT.challenge);
    this.placeAvatarForTest(48.5, 24.4);
    for (const cell of secondPostCells()) {
      const r = applyEdit(this.world, { type: 'place', commandId: `test-post-${cellKey(cell)}`, expectedRevision: this.world.revision, cell, material: 'timber', rotation: 0 }, this.buildContext());
      if (r.kind !== 'applied') return false;
      this.world = r.state;
    }
    this.events.worldChanged(this.world);
    return this.interact('poi_post_plot')?.completed != null && questDone(STORY, this, SECOND_POST_PROJECT.quest);
  }

  /** Test builds only: chapter 2's last quest played through (after finishPost): hedgehog, records question, the record row, the third mark. */
  finishRecordForTest(): boolean {
    for (const [x, z, id] of [[23.9, 24.0, 'npc_hedgehog'], [22.6, 28.4, LISTENING_STATION]] as const) {
      this.placeAvatarForTest(x, z);
      this.interact(id);
    }
    const view = this.openChallenge('record_plan');
    if (view) this.submitChallenge('record_plan', view.variant.answer.map(rationalText));
    this.applyChallenge('record_plan');
    this.helpCups();
    if (this.listen()?.kind !== 'listening') return false;
    this.interact(LISTENING_STATION);
    return this.story.flags.includes('chapter2_complete');
  }

  /** Test builds only: walk to each spot and talk or look there, in order. */
  private visitForTest(steps: readonly (readonly [number, number, string])[]): void {
    for (const [x, z, id] of steps) {
      this.placeAvatarForTest(x, z);
      this.interact(id);
    }
  }

  /** Test builds only: answer a challenge with its own answer and use it. */
  private answerForTest(id: string): void {
    const view = this.openChallenge(id);
    if (view) this.submitChallenge(id, view.variant.answer.map(rationalText));
    this.applyChallenge(id);
  }

  /** Test builds only: chapter 3's first quest played through (after chapter 2): mouse, trees, inventor, sluice, question, the four gates shared. */
  finishOrchardForTest(): boolean {
    this.visitForTest([[51.6, 23.4, 'npc_field_mouse'], [54.5, 23.4, 'poi_orchard'], [59.4, 23.4, 'npc_inventor'], [51.9, 23.4, 'poi_sluice'], [51.9, 23.4, 'poi_sluice']]);
    this.answerForTest('orchard_plan');
    this.dealGates();
    return this.openGates()?.kind === 'shared' && this.story.flags.includes('orchard_watered');
  }

  /** Test builds only: chapter 3's second quest played through (after finishOrchard): mouse, plot, question, the 8 bed blocks, the beds. */
  finishBedsForTest(): boolean {
    this.visitForTest([[51.6, 23.4, 'npc_field_mouse'], [53.9, 27.5, 'poi_bed_plot'], [53.9, 27.5, 'poi_bed_plot']]);
    this.answerForTest(ORCHARD_BEDS_PROJECT.challenge);
    this.placeAvatarForTest(51.0, 27.0);
    for (const cell of orchardBedCells()) {
      const r = applyEdit(this.world, { type: 'place', commandId: `test-bed-${cellKey(cell)}`, expectedRevision: this.world.revision, cell, material: 'timber', rotation: 0 }, this.buildContext());
      if (r.kind !== 'applied') return false;
      this.world = r.state;
    }
    this.events.worldChanged(this.world);
    this.placeAvatarForTest(53.9, 27.5);
    return this.interact('poi_bed_plot')?.completed != null && questDone(STORY, this, ORCHARD_BEDS_PROJECT.quest);
  }

  /** Test builds only: chapter 3's third quest played through (after finishBeds): hedgehog, sluice, question, the surge row. */
  finishSurgeForTest(): boolean {
    this.visitForTest([[51.8, 21.6, 'npc_hedgehog'], [51.9, 23.4, 'poi_sluice'], [51.9, 23.4, 'poi_sluice']]);
    this.answerForTest('surge_plan');
    this.helpCups();
    return this.listen()?.kind === 'listening' && this.story.flags.includes('surges_heard');
  }

  /** Test builds only: chapter 3's last quest played through (after finishSurge): the neighbours, question, the six gates, the mark. */
  finishFairForTest(): boolean {
    this.visitForTest([[51.6, 23.4, 'npc_field_mouse'], [59.4, 23.4, 'npc_inventor'], [51.9, 23.4, 'poi_sluice']]);
    this.answerForTest('fair_plan');
    this.dealGates();
    if (this.openGates()?.kind !== 'shared') return false;
    this.visitForTest([[51.9, 23.4, 'poi_sluice']]);
    return this.story.flags.includes('chapter3_complete');
  }

  /** Test builds only: fill a build site's cells with timber, with the game's own build rules (standing at x, z). */
  private buildSiteForTest(site: BuildSiteDef, x: number, z: number): boolean {
    this.placeAvatarForTest(x, z);
    for (const cell of site.cells()) {
      if (this.world.edits.has(cellKey(cell as Vec3i))) continue;
      const r = applyEdit(this.world, { type: 'place', commandId: `test-${site.id}-${cellKey(cell as Vec3i)}`, expectedRevision: this.world.revision, cell: cell as Vec3i, material: 'timber', rotation: 0 }, this.buildContext());
      if (r.kind !== 'applied') return false;
      this.world = r.state;
    }
    this.events.worldChanged(this.world);
    return true;
  }

  /** Test builds only: chapter 4's first quest (after chapter 3): mouse, stump, ridge, hedgehog, question, the end waymarker. */
  finishPathForTest(): boolean {
    this.visitForTest([[60.4, 22.2, 'npc_field_mouse'], [62.5, 19.9, 'poi_old_stump'], [68.5, 19.9, 'poi_root_ridge'], [66.5, 23.2, 'npc_hedgehog'], [74.5, 19.9, 'poi_flower_patch']]);
    this.answerForTest(END_MARKER_PROJECT.challenge);
    if (!this.buildSiteForTest(END_MARKER_PROJECT, 72.5, 21.5)) return false;
    this.placeAvatarForTest(74.5, 19.9);
    return this.interact('poi_flower_patch')?.completed != null && questDone(STORY, this, END_MARKER_PROJECT.quest);
  }

  /** Test builds only: chapter 4's second quest (after finishPath): hedgehog, ridge, question, the creak row. */
  finishRootsForTest(): boolean {
    this.visitForTest([[66.5, 23.2, 'npc_hedgehog'], [68.5, 19.9, 'poi_root_ridge'], [68.5, 19.9, 'poi_root_ridge']]);
    this.answerForTest('roots_plan');
    this.helpCups();
    return this.listen()?.kind === 'listening' && this.story.flags.includes('roots_heard');
  }

  /** Test builds only: chapter 4's third quest (after finishRoots): inventor, stump, question, the three waymarkers. */
  finishMarkersForTest(): boolean {
    this.visitForTest([[65.5, 20.2, 'npc_inventor'], [62.5, 19.9, 'poi_old_stump'], [62.5, 19.9, 'poi_old_stump']]);
    this.answerForTest(PATH_MARKERS_PROJECT.challenge);
    if (!this.buildSiteForTest(PATH_MARKERS_PROJECT, 64.5, 22.5)) return false;
    this.placeAvatarForTest(62.5, 19.9);
    return this.interact('poi_old_stump')?.completed != null && questDone(STORY, this, PATH_MARKERS_PROJECT.quest);
  }

  /** Test builds only: chapter 4's last quest (after finishMarkers): the three records, question, the flag, the morning and the mark. */
  finishRidgeForTest(): boolean {
    this.visitForTest([[60.4, 22.2, 'npc_field_mouse'], [72.5, 23.4, 'npc_crow'], [66.5, 23.2, 'npc_hedgehog'], [68.5, 19.9, 'poi_root_ridge']]);
    this.answerForTest(RIDGE_FLAG_PROJECT.challenge);
    if (!this.buildSiteForTest(RIDGE_FLAG_PROJECT, 67.5, 22.5)) return false;
    this.placeAvatarForTest(68.5, 19.9);
    if (this.interact('poi_root_ridge')?.completed == null) return false;
    this.visitForTest([[68.5, 19.9, 'poi_root_ridge']]);
    return this.story.flags.includes('chapter4_complete');
  }

  /** Test builds only: chapter 5's first quest (after chapter 4): the hedgehog's map, the turtle, the hatch, question, the two props. */
  finishBarnForTest(): boolean {
    this.visitForTest([[66.5, 23.2, 'npc_hedgehog'], [77.4, 23.0, 'npc_turtle'], [81.5, 21.8, 'poi_cellar_hatch'], [81.5, 21.8, 'poi_cellar_hatch']]);
    this.answerForTest(BARN_PROPS_PROJECT.challenge);
    if (!this.buildSiteForTest(BARN_PROPS_PROJECT, 81.5, 22.4)) return false;
    this.placeAvatarForTest(81.5, 21.8);
    return this.interact('poi_cellar_hatch')?.completed != null && questDone(STORY, this, BARN_PROPS_PROJECT.quest);
  }

  /** Test builds only: chapter 5's second quest (after finishBarn): the inventor, the fields, question, the three flumes' gates. */
  finishFlumesForTest(): boolean {
    this.visitForTest([[86.2, 24.2, 'npc_inventor'], [84.5, 24.6, 'poi_old_fields'], [81.5, 21.8, 'poi_cellar_hatch']]);
    this.answerForTest('flume_plan');
    this.dealGates();
    return this.openGates()?.kind === 'shared' && this.story.flags.includes('cellar_drained');
  }

  /** Test builds only: chapter 5's third quest (after finishFlumes): the hedgehog, the hatch, question, the hum row. */
  finishHumForTest(): boolean {
    this.visitForTest([[76.3, 20.4, 'npc_hedgehog'], [81.5, 21.8, 'poi_cellar_hatch'], [81.5, 21.8, 'poi_cellar_hatch']]);
    this.answerForTest('hum_plan');
    this.helpCups();
    return this.listen()?.kind === 'listening' && this.story.flags.includes('hum_heard');
  }

  /** Test builds only: chapter 5's last quest (after finishHum): the lift, the stone, the turtle, question, the rings' gates, the ending. */
  finishStoneForTest(): boolean {
    this.visitForTest([[86.2, 24.2, 'npc_inventor'], [84.5, 21.6, 'poi_counting_stone'], [77.4, 23.0, 'npc_turtle'], [84.5, 21.6, 'poi_counting_stone']]);
    this.answerForTest('stone_plan');
    this.dealGates();
    if (this.openGates()?.kind !== 'shared') return false;
    this.visitForTest([[77.4, 23.0, 'npc_turtle']]);
    return this.story.flags.includes('chapter5_complete');
  }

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
    if (cmd.type === 'place' || cmd.type === 'restore') return { type: 'remove', cell: cmd.cell };
    // clearing a wild tree, rock or bush is undone by putting it back
    if (!before && cmd.type === 'remove' && wildAt(this.region, this.world, cmd.cell)) return { type: 'restore', cell: cmd.cell };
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
        ev.type === 'block_placed' ? `Placed ${describePiece(piece!)}.` : ev.type === 'block_painted' ? `Painted it ${describePaint(piece!)}.`
          : ev.type === 'scenery_cleared' ? `Cleared away ${wildName(ev.scenery)}. Undo puts it back.` : 'Taken away.',
        'info',
      );
      if (undo) {
        this.undoStack.push({ undo, redo: cmd });
        if (this.undoStack.length > UNDO_LIMIT) this.undoStack.shift();
        this.redoStack.length = 0;
      }
      // the next spot is straight ahead, so a line of pieces is one tap each (D65)
      if (this.build.tool === 'place') {
        this.build.cursor = this.nextAfterPlace(c);
        this.lastPlaced = c;
      }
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
    for (const n of STORY.npcs) consider(n.id, npcPlace(n, this.story).position, n.talkRadius, `Talk to the ${n.roleLabel.toLowerCase()}`);
    const playing = this.playableEncounter();
    for (const p of STORY.inspectables) {
      const label = this.activeGates()?.target === p.id ? 'Share the water' : this.activeBoard()?.target === p.id ? 'Hang the cups' : playing?.story.target === p.id ? playing.story.actionLabel : p.actionLabel;
      consider(p.id, p.position, p.radius, label);
    }
    for (const h of this.habitatPlaces()) consider(h.id, [h.x, 0, h.z], HABITAT_REACH, h.label);
    return best;
  }

  /**
   * Talk to or inspect the nearest target. Story changes are saved immediately.
   * A conversation that finishes a quest runs the completion transaction
   * first; its lines are only spoken if the quest really was finished.
   */
  interact(at?: string): InteractResult | null {
    // (at: a target the explorer is already at, such as the regulator right after its encounter)
    const t = at ? { id: at } : this.nearbyTarget();
    if (!t) return null;
    // the plan for the water is ready: the tank's gates are set in their own panel (opening them finishes the quest)
    if (this.activeGates()?.target === t.id) return { target: t.id, lines: [], challenge: null, completed: null, water: true, encounter: null };
    // the beat plan is done: the cups are hung in the station's own panel (listening with them finishes the quest)
    if (this.activeBoard()?.target === t.id) return { target: t.id, lines: [], challenge: null, completed: null, water: false, board: true, encounter: null };
    const finished = this.finishAt(t.id);
    if (finished) return { target: t.id, ...finished, challenge: null, water: false, encounter: null };
    const c = storyInteract(STORY, this.story, t.id);
    const trig = c.triggerId ? STORY.triggers.find((x) => x.id === c.triggerId) : undefined;
    if (c.changed) {
      const joined = STORY.companions.filter((m) => !this.story.flags.includes(m.joinsWithFlag) && c.state.flags.includes(m.joinsWithFlag));
      const chapterDone = BANNER_FLAGS.find((f) => !this.story.flags.includes(f) && c.state.flags.includes(f));
      this.story = c.state;
      this.refreshNpcs();
      this.persist();
      if (chapterDone) this.events.chapterComplete?.(chapterDone);
      for (const m of joined) this.events.message(`New in your builder's kit: the ${PIECE_BY_ID.get(m.habitat.piece as ShapeId)?.label ?? m.habitat.piece}, on the Home shelf.`, 'info');
    }
    const challenge = trig?.effects.requestChallenge ?? null;
    const encounter = trig?.effects.startEncounter ?? null;
    return {
      target: t.id, lines: c.lines, challenge: challenge && this.challengeOpenable(challenge) ? challenge : null, completed: null, water: false,
      encounter: encounter && this.playableEncounter()?.def.id === encounter ? encounter : null,
    };
  }

  /**
   * The conversation at a target, if it is the one that finishes a quest: the
   * completion transaction runs first, and its lines are only spoken if the
   * quest really was finished. Null when the conversation finishes nothing.
   */
  private finishAt(target: string): { lines: readonly Line[]; completed: Receipt | null } | null {
    const c = storyInteract(STORY, this.story, target);
    const trig = c.triggerId ? STORY.triggers.find((x) => x.id === c.triggerId) : undefined;
    const finishing = trig?.effects.completeQuest;
    if (!finishing) return null;
    const r = this.finishQuest(finishing);
    if (r.kind === 'not_ready') {
      this.events.message(`Not quite yet. ${NOT_READY_TEXT[r.missing[0] ?? 'wrong_stage']}`, 'warn');
      return { lines: [], completed: null };
    }
    return { lines: c.lines, completed: r.kind === 'completed' ? r.receipt : null };
  }

  /**
   * Finish a quest: every requirement is checked against the real world (the
   * cells that are built, a walk from bank to bank over them) and the plan's
   * token; then the token is consumed, the story moves on and the reward is
   * paid in one step, saved in one write. Calling it again pays nothing.
   */
  finishQuest(questId: string): CompletionResult {
    const r = completeQuest(STORY, questId, { story: this.story, learning: this.learning, progress: this.progress }, this.completionFacts(questId), this.clock.now());
    if (r.kind !== 'completed') return r;
    const before = this.story.flags;
    this.story = r.state.story;
    this.learning = r.state.learning;
    this.progress = r.state.progress;
    // a resident who appears with this completion sets out from the start of their route once the conversation closes (the first crossing)
    const setOut = STORY.walkers.filter((w) => !before.includes(w.appearsWithFlag) && this.walkerOut(w));
    for (const w of setOut) this.walkerClock.delete(w.id);
    if (setOut.length) this.walkersHeld = true;
    this.refreshNpcs();
    this.persist();
    this.events.rewarded?.(r.receipt);
    return r;
  }

  /** What the world says right now about a quest's project, worked out from the real state (never a counter). */
  private completionFacts(questId: string): CompletionFacts {
    const project = STORY.quests.get(questId)?.completion?.project;
    const home = STORY.companions.find((m) => m.habitat.id === project);
    if (home) {
      // a habitat: the piece stands somewhere the explorer built it (looked up in the world, not a counter)
      return { matched: false, walkable: false, energy: { expected: [], source: 0 }, allocation: false, encounterWon: false, habitatPlaced: this.habitats(home).length > 0 };
    }
    const won = [...STORY.encounters.values()].some((e) => e.quest === questId && this.encounter?.id === e.id && this.encounter.state.outcome === 'won');
    const site = BUILD_SITES.find((b) => b.id === project);
    if (site) {
      return { matched: false, walkable: false, energy: { expected: [], source: 0 }, allocation: false, encounterWon: false, siteBuilt: this.siteBuilt(site) };
    }
    const board = BOARDS.find((b) => b.quest === questId);
    if (board) {
      return { matched: false, walkable: false, energy: { expected: [], source: 0 }, allocation: false, encounterWon: false, patternMatched: checkBoard(board.rhythm, this.cupsOf(board)).ok };
    }
    const gateSet = GATE_SETS.find((g) => g.quest === questId);
    if (gateSet && questId !== WHEEL_QUEST) {
      return { matched: false, walkable: false, energy: { expected: [], source: 0 }, allocation: checkAllocation(gateSet.device, this.gatesOf(gateSet)).ok, encounterWon: false };
    }
    if (questId === WHEEL_QUEST) {
      return {
        matched: false, walkable: false, // the wheel builds nothing (not among its checks)
        energy: { expected: WHEEL_PLAN.energyConfiguration, source: WHEEL_DEVICE.source },
        allocation: checkAllocation(WHEEL_DEVICE, this.gatesOf(GATE_SETS[0]!)).ok,
        encounterWon: won,
      };
    }
    if (questId !== BRIDGE_QUEST) {
      // an encounter's quest: only the win (and a draw's question) are checked
      return { matched: false, walkable: false, energy: { expected: [], source: 0 }, allocation: false, encounterWon: won };
    }
    return {
      matched: this.projectProgress().complete,
      walkable: this.crossingWalkable(),
      energy: { expected: BRIDGE_PLAN.energyConfiguration, source: BRIDGE_SOURCE_ENERGY },
      allocation: false,
      encounterWon: won,
    };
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

  // -------------------------------------------------------------- water wheel

  /** Has this quest been finished (and paid)? */
  questFinished(questId: string): boolean {
    return questDone(STORY, this, questId);
  }

  wheelStage(): string {
    return this.story.quests[WHEEL_QUEST]?.stage ?? '';
  }

  /** The water is shared out and paid for: the wheel turns with the stream. */
  wheelFixed(): boolean {
    return questDone(STORY, this, WHEEL_QUEST);
  }

  /** The set of gates being set now: its plan is done (its token is held, not yet used), its quest is in the sharing stage and not paid. */
  activeGates(): GateSetDef | null {
    return GATE_SETS.find((g) => {
      const t = this.tokenFor(g.challenge);
      return this.story.quests[g.quest]?.stage === g.stage && !!t && !t.consumed && !questDone(STORY, this, g.quest);
    }) ?? null;
  }

  /** The gates can be set: some set's sharing plan is done and its quest is not paid. */
  waterReady(): boolean {
    return this.activeGates() !== null;
  }

  private gatesOf(g: GateSetDef): readonly number[] {
    return this.gateAlloc.get(g.quest) ?? g.device.shares.map(() => 0);
  }

  /** How many units each gate of the set being set would let through (all shut when none is). */
  get gates(): readonly number[] {
    const g = this.activeGates() ?? GATE_SETS[0]!;
    return this.gatesOf(g);
  }

  /** Turn one gate a step while planning (+1 or -1 unit). Null when the gates cannot be set right now. */
  turnGate(branch: number, delta: 1 | -1): { gates: readonly number[]; refused: 'shut' | 'source_empty' | null } | null {
    const g = this.activeGates();
    if (!g) return null;
    const r = turnGateRule(g.device, this.gatesOf(g), branch, delta);
    this.gateAlloc.set(g.quest, r.alloc);
    return { gates: r.alloc, refused: r.refused };
  }

  /** Share the units out like cards, one to each gate in turn: every step, for the panel to show one unit at a time. */
  dealGates(): (readonly number[])[] {
    const g = this.activeGates();
    if (!g) return [];
    const steps = dealSteps(g.device);
    this.gateAlloc.set(g.quest, steps.at(-1) ?? this.gatesOf(g));
    return steps;
  }

  /**
   * Open the gates. A share that does not work is refused with the reason and
   * nothing moves. The right one runs the tank's finishing conversation
   * through the completion transaction (the share and the plan are checked,
   * the plan's token is used once, the reward is paid once).
   */
  openGates(): OpenGatesResult | null {
    const g = this.activeGates();
    if (!g) return null;
    const check = checkAllocation(g.device, this.gatesOf(g));
    if (!check.ok) {
      this.gateTries += 1;
      return { kind: 'refused', check, text: waterFeedback(check, g.text), offerDeal: this.gateTries >= 2 };
    }
    const r = this.finishAt(g.target);
    if (!r || r.lines.length === 0) return null;
    this.gateTries = 0;
    return { kind: 'shared', lines: r.lines, receipt: r.completed };
  }

  // ------------------------------------------------------ listening station

  /** The board being set now: its plan is done (its token is held, not yet used) and its quest is not paid. */
  activeBoard(): BoardDef | null {
    return BOARDS.find((b) => {
      const t = this.tokenFor(b.challenge);
      return this.story.quests[b.quest]?.stage === 'cups' && !!t && !t.consumed && !questDone(STORY, this, b.quest);
    }) ?? null;
  }

  boardReady(): boolean {
    return this.activeBoard() !== null;
  }

  private cupsOf(b: BoardDef): readonly boolean[] {
    return this.boardCups.get(b.quest) ?? emptyBoard(b.rhythm);
  }

  /** The cups on the board being set (an empty board when none is). */
  get cups(): readonly boolean[] {
    const b = this.activeBoard();
    return b ? this.cupsOf(b) : emptyBoard(CHIME_RHYTHM);
  }

  /** What the board being set listens for (the chime-wings, or the shutter). */
  boardRhythm(): BoardDef['rhythm'] | null {
    return this.activeBoard()?.rhythm ?? null;
  }

  /** Hang or take down the cup on one beat (1-based). Null when no board can be set right now. */
  toggleCup(beat: number): readonly boolean[] | null {
    const b = this.activeBoard();
    if (!b) return null;
    const next = toggleBeat(b.rhythm, this.cupsOf(b), beat);
    this.boardCups.set(b.quest, next);
    return next;
  }

  /** Listen along slowly: the cups go on one at a time on the beats that sound (every step, for the panel to show). */
  helpCups(): (readonly boolean[])[] {
    const b = this.activeBoard();
    if (!b) return [];
    const steps = cupSteps(b.rhythm);
    this.boardCups.set(b.quest, steps.at(-1) ?? this.cupsOf(b));
    return steps;
  }

  /**
   * Listen with the board as it is. A board that is not right is played back
   * with what happened at one beat, and nothing is paid. The right one runs
   * the station's finishing conversation through the completion transaction
   * (the board and the plan are checked, the plan's token used once, the
   * reward paid once).
   */
  listen(): ListenResult | null {
    const b = this.activeBoard();
    if (!b) return null;
    const check = checkBoard(b.rhythm, this.cupsOf(b));
    if (!check.ok) {
      this.listenTries += 1;
      return { kind: 'refused', check, text: boardFeedback(b.rhythm, check), offerHelp: this.listenTries >= 2 };
    }
    const r = this.finishAt(b.target);
    if (!r || r.lines.length === 0) return null;
    this.listenTries = 0;
    this.boardCups.delete(b.quest);
    return { kind: 'listening', lines: r.lines, receipt: r.completed };
  }

  /** The station as the view draws it: each row as it is being set, or all its beats once its quest is paid. */
  stationView(): StationView {
    const [chime, shutter] = BOARDS as [BoardDef, BoardDef];
    const listening = questDone(STORY, this, chime.quest);
    const knocksSet = questDone(STORY, this, shutter.quest);
    return {
      listening,
      cups: listening ? cupSteps(CHIME_RHYTHM).at(-1)! : this.cupsOf(chime),
      chimes: chimeBeats(CHIME_RHYTHM),
      knocks: knocksSet ? cupSteps(SHUTTER_RHYTHM).at(-1)! : this.cupsOf(shutter),
      knockBeats: chimeBeats(SHUTTER_RHYTHM),
      knocksSet,
      shutter: this.story.flags.includes('shutter_latched') ? 'latched' : this.story.flags.includes('orchestra_started') ? 'knocking' : 'still',
      post: this.postView(),
    };
  }

  /** Every cell of the second listening post holds something the explorer placed (looked up in the world, never a counter). */
  postBuilt(): boolean {
    return this.siteBuilt(SECOND_POST_PROJECT);
  }

  /** Every outlined cell of a build site holds something the explorer placed. */
  siteBuilt(site: BuildSiteDef): boolean {
    return site.cells().every((c) => this.world.edits.has(cellKey(c as Vec3i)));
  }

  /** While a build site's quest wants it built (after its question): for each cell, whether it still needs a block; otherwise empty. */
  siteOutline(site: BuildSiteDef): boolean[] {
    const q = this.story.quests[site.quest];
    const building = !questDone(STORY, this, site.quest) && !!q && (q.stage === 'plan' || q.stage === 'build');
    return building ? site.cells().map((c) => !this.world.edits.has(cellKey(c as Vec3i))) : [];
  }

  private postView(): PostView {
    const paid = questDone(STORY, this, SECOND_POST_PROJECT.quest);
    return {
      stakes: this.story.flags.includes('post_started'),
      outline: this.siteOutline(SECOND_POST_PROJECT),
      bells: paid && this.postBuilt(),
    };
  }

  /** The old orchard as the view draws it: everything follows the story's flags and the world's blocks. */
  orchardView(): OrchardView {
    const f = this.story.flags;
    const watered = f.includes('orchard_watered');
    const fair = f.includes('fair_shared');
    const fairFlow = sharedFlow(ORCHARD_FAIR).branches;
    return {
      lean: watered ? 0.12 : 1,
      rows: watered ? [3, 3, 3, 3] : [0, 0, 6, 6],
      beds: fair ? fairFlow.slice(4) : [0, 0],
      booster: !watered,
      saplings: f.includes('beds_planted'),
      surgeEvery: f.includes('surges_seen') ? SLUICE_RHYTHM.every : null,
      mark: f.includes('mark_on_sluice'),
      outline: this.siteOutline(ORCHARD_BEDS_PROJECT),
    };
  }

  /** The old fields as the view draws them: the hatch, the props still to build, the flumes, the hum and the counting stone. */
  fieldsView(): FieldsView {
    const f = this.story.flags;
    const outline = this.siteOutline(BARN_PROPS_PROJECT);
    const drained = f.includes('cellar_drained');
    return {
      hatch: drained ? 'drained' : f.includes('barn_propped') ? 'flooded' : 'shut',
      outline: outline.length ? outline : BARN_PROPS_PROJECT.cells().map(() => false),
      flumes: drained ? sharedFlow(CELLAR_FLUMES).branches : CELLAR_FLUMES.shares.map(() => 0),
      green: drained,
      humEvery: f.includes('hum_felt') ? HUM_RHYTHM.every : null,
      stone: f.includes('stone_woken') ? 'running' : f.includes('stone_lifted') ? 'plinth' : 'cellar',
    };
  }

  /** The grassland edge as the view draws it: the ridge's place, its creaks, the outlines still to build, the flag and the boundary stone. */
  grassView(): GrassView {
    const f = this.story.flags;
    const sites = [END_MARKER_PROJECT, PATH_MARKERS_PROJECT, RIDGE_FLAG_PROJECT];
    const outline = sites.flatMap((site) => {
      const o = this.siteOutline(site);
      return o.length ? o : site.cells().map(() => false);
    });
    const moved = f.includes('mark_on_boundary');
    return {
      ridgeStep: GRASS_EDGE.ridgeStep + (moved ? 1 : 0),
      creakEvery: f.includes('roots_felt') ? ROOT_RHYTHM.every : null,
      outline,
      pennant: f.includes('flag_set'),
      boundary: moved,
    };
  }

  /** The wheel, the tank and the troughs as the view draws them: all the water in the tank until the gates are opened. */
  wheelView(): WheelView {
    const fixed = this.wheelFixed();
    const flow = fixed ? sharedFlow(WHEEL_DEVICE) : initialFlow(WHEEL_DEVICE);
    return { fixed, tank: flow.source, troughs: flow.branches, shares: WHEEL_DEVICE.shares, planned: this.activeGates()?.quest === WHEEL_QUEST ? this.gates : null };
  }

  // ---------------------------------------------------------------- encounter

  /** The encounter that can be played right now: its quest has appeared, stands in the encounter's stage and is not finished. */
  playableEncounter(): { story: EncounterStoryDef; def: EncounterDef } | null {
    for (const e of STORY.encounters.values()) {
      const def = ENCOUNTERS.find((d) => d.id === e.id);
      if (def && questOpen(STORY, this.story, e.quest) && encounterAllowed(STORY, this, e.id)) return { story: e, def };
    }
    return null;
  }

  /** Open (or resume) the encounter: a fresh start the first time, otherwise just as it was left. Null when none can be played. */
  openEncounter(): EncounterView | null {
    const p = this.playableEncounter();
    if (!p) return null;
    if (this.encounter?.id !== p.def.id) {
      this.encounter = startSession(p.def);
      this.persist();
    }
    return this.encounterView();
  }

  /** The encounter under way, as its panel shows it (null when none). */
  encounterView(): EncounterView | null {
    const p = this.playableEncounter();
    const s = this.encounter;
    if (!p || !s || s.id !== p.def.id) return null;
    const { rules, start } = p.def;
    const pending = this.learning.pending;
    return {
      id: s.id, attempt: s.attempt, state: s.state, rules, start, options: actionOptions(rules, s.state), drawNow: transferNow(rules, s.state),
      stuck: s.state.outcome === 'active' && !canStillWin(rules, s.state),
      drawAsked: pending?.contextId === p.story.drawChallenge && !pending.solved && !pending.revealed,
    };
  }

  /**
   * Commit one move (Calm it, Shield, Warm glow). A refused move spends
   * nothing and takes no turn. A draw is not committed here: its question
   * comes first (openChallenge, then applyDraw).
   */
  encounterMove(action: Exclude<ActionType, 'calibrate'>): EncounterMoveResult | null {
    const p = this.playableEncounter();
    const s = this.encounter;
    if (!p || !s || s.id !== p.def.id) return null;
    const r = takeTurn(p.def, s, { type: action });
    if (!r.ok) return { kind: 'refused', reason: r.reason };
    return this.commitTurn(p.story, r.session, r.report);
  }

  /** A draw can be picked now: an encounter is under way and the lantern has room and the store has energy. */
  drawOpenable(): boolean {
    const v = this.encounterView();
    return !!v && v.options.calibrate === null;
  }

  /**
   * Use the solved (or shown) dial question for a draw: the question is
   * resolved (its evidence recorded), its token issued and used, and the
   * draw taken as one turn, all in one step and one save. If the draw cannot
   * be taken after all, the solved question is kept for the next draw.
   */
  applyDraw(): EncounterMoveResult | null {
    const p = this.playableEncounter();
    const s = this.encounter;
    const ctx = p ? this.ctx(p.story.drawChallenge) : null;
    if (!p || !s || s.id !== p.def.id || !ctx) return null;
    const resolved = resolveChallenge(this.learning, ctx, this.clock.now());
    const token = resolved.token ?? liveToken(this.learning, ctx) ?? null;
    if (!token) return null;
    const turn = takeTurn(p.def, s, { type: 'calibrate', challengeResolved: true });
    if (!turn.ok) {
      if (resolved.state !== this.learning) {
        this.learning = resolved.state;
        this.persist();
      }
      return { kind: 'refused', reason: turn.reason };
    }
    const used = consumeToken(resolved.state, token.id, ctx.id);
    if (!used.ok) return null;
    this.learning = used.state;
    return this.commitTurn(p.story, turn.session, turn.report);
  }

  /**
   * What the old regulator shows: packed full and thumping until its
   * encounter is won (then calm for good), or an unfinished encounter's store
   * and thump, just as the explorer left it.
   */
  regulatorView(): { calm: boolean; store: number; strength: number; flapOpen: boolean } {
    const calm = questDone(STORY, this, REGULATOR_QUEST);
    const s = this.encounter?.id === REGULATOR.id ? this.encounter.state : REGULATOR.start;
    const flapOpen = STORY.companions.some((m) => this.story.flags.includes(m.joinsWithFlag));
    return { calm, store: calm ? 0 : s.reservoir, strength: calm ? 0 : s.disturbance / REGULATOR.start.disturbance, flapOpen };
  }

  /** Start the encounter again from its beginning (the checkpoint): the gauges go back, every answer given so far still counts. */
  retryEncounter(): EncounterView | null {
    const p = this.playableEncounter();
    const s = this.encounter;
    if (!p || !s || s.id !== p.def.id || s.state.outcome === 'won') return null;
    this.encounter = retrySession(p.def, s);
    this.persist();
    return this.encounterView();
  }

  /**
   * One turn taken: saved at once. The winning move finishes the quest in the
   * same step (the quest moves on, the reward is paid once, the session ends),
   * so a reload can never land between the win and its reward.
   */
  private commitTurn(e: EncounterStoryDef, session: EncounterSession, report: TurnReport): EncounterMoveResult {
    this.encounter = session;
    let completed: Receipt | null = null;
    if (session.state.outcome === 'won') {
      const r = this.finishQuest(e.quest);
      if (r.kind === 'completed') completed = r.receipt;
      if (r.kind !== 'not_ready') this.encounter = null;
    }
    this.persist();
    return { kind: 'turn', report, completed };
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

  // ---------------------------------------------------------------- companions (D68)

  /** The companion that has joined the explorer (its flag is set), if any. */
  companion(): CompanionDef | null {
    return STORY.companions.find((m) => this.story.flags.includes(m.joinsWithFlag)) ?? null;
  }

  /** Pieces the story has not unlocked yet: a companion's habitat, until it joins. */
  lockedShapes(): ReadonlySet<string> {
    return new Set(STORY.companions.filter((m) => !this.story.flags.includes(m.joinsWithFlag)).map((m) => m.habitat.piece));
  }

  /** Every placed piece of a companion's habitat, in a fixed order (by cell), so its home never jumps about. */
  habitats(m: CompanionDef): { cell: Vec3i; rotation: number }[] {
    const out: { cell: Vec3i; rotation: number }[] = [];
    for (const [k, e] of this.world.edits) if (e.shape === m.habitat.piece) out.push({ cell: parseCellKey(k), rotation: e.rotation });
    return out.sort((a, b) => a.cell[0] - b.cell[0] || a.cell[2] - b.cell[2] || a.cell[1] - b.cell[1]);
  }

  /** The quest whose completion is moving into this companion's habitat. */
  private habitatQuest(m: CompanionDef): string | null {
    return [...STORY.quests.values()].find((q) => q.completion?.project === m.habitat.id)?.id ?? null;
  }

  /**
   * Where the joined companion lives: its first habitat once its quest is
   * done. Taking that habitat away makes it follow the explorer again, and
   * it moves into the next one placed.
   */
  companionHome(): { cell: Vec3i; rotation: number } | null {
    const m = this.companion();
    const q = m && this.habitatQuest(m);
    if (!m || !q || !this.questFinished(q)) return null;
    return this.habitats(m)[0] ?? null;
  }

  /** The places a companion can be shown or visited: any habitat while it is looking for a home, then its home. */
  private habitatPlaces(): { id: string; x: number; z: number; label: string }[] {
    const m = this.companion();
    if (!m) return [];
    const home = this.companionHome();
    const at = (h: { cell: Vec3i }) => ({ id: m.habitat.id, x: h.cell[0] + 0.5, z: h.cell[2] + 0.5 });
    if (home) return [{ ...at(home), label: m.habitat.visitLabel }];
    const q = this.habitatQuest(m);
    if (q && this.questFinished(q)) return []; // its home was taken away: it follows again until a new one is placed
    return this.habitats(m).map((h) => ({ ...at(h), label: m.habitat.showLabel }));
  }

  private stepCompanion(dt: number): void {
    if (!this.companion() || this.companionHome()) {
      this.follow = null;
      return;
    }
    const [x, , z] = this.avatar.pos;
    this.follow = this.follow ? stepFollow(this.follow, { x, z }, dt) : startFollow(x, z, this.avatar.heading);
  }

  /** The companion where it is right now: trotting behind the explorer, or sitting at its home's door. */
  companionViews(): WalkerView[] {
    const m = this.companion();
    if (!m) return [];
    const home = this.companionHome();
    if (home) {
      // the nook opens toward its front (+z turned by the piece's rotation): sit just outside, looking out
      const r = (home.rotation * Math.PI) / 180;
      const x = home.cell[0] + 0.5 - Math.sin(r) * 0.62, z = home.cell[2] + 0.5 + Math.cos(r) * 0.62;
      return [{ id: m.id, species: m.species, x, y: home.cell[1], z, heading: -r, moving: false, waiting: false }];
    }
    const [ax, ay, az] = this.avatar.pos;
    const f = this.follow ?? startFollow(ax, az, this.avatar.heading);
    const g = this.guideGrid();
    const y = g.standY(Math.floor(f.x), Math.floor(f.z)) ?? ay;
    return [{ id: m.id, species: m.species, x: f.x, y: Math.abs(y - ay) > 2 ? ay : y, z: f.z, heading: f.heading, moving: f.moving, waiting: false }];
  }

  // ---------------------------------------------------------------- challenges

  private ctx(id: string): ChallengeContext | null {
    return CHALLENGE_CONTEXTS.find((c) => c.id === id) ?? null;
  }

  /** Is this question asked for an encounter's draw (asked again on every draw, and used by applyDraw)? */
  challengeIsDraw(contextId: string): boolean {
    return STORY.challenges.get(contextId)?.repeatable === true;
  }

  /**
   * A question is only asked while its quest is waiting for it (its own
   * stage), until its plan is used. A draw's question is asked while a draw
   * can be picked in the encounter under way.
   */
  challengeOpenable(contextId: string): boolean {
    const def = STORY.challenges.get(contextId);
    if (!def || !this.ctx(contextId)) return false;
    if (def.repeatable) return this.drawOpenable() && this.playableEncounter()?.story.drawChallenge === contextId;
    return this.story.quests[def.quest]?.stage === def.stage && !this.tokenFor(contextId);
  }

  tokenFor(contextId: string): Token | null {
    return this.learning.tokens.find((t) => t.contextId === contextId) ?? null;
  }

  /** Open (or resume) the question for a context. Returns null when nothing is asked (for a draw: a solved one is waiting, see applyDraw). */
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

  /** The question being worked on (the pending one, unless another context is named). */
  challengeView(ctx: ChallengeContext | null = this.learning.pending ? this.ctx(this.learning.pending.contextId) : null): ChallengeView | null {
    const p = this.learning.pending;
    if (!ctx || !p || p.contextId !== ctx.id) return null;
    const v = variantFor(ctx, p);
    return {
      contextId: ctx.id, title: ctx.title, pending: p, variant: v, hints: v.hints.slice(0, p.hintsShown), canReveal: canReveal(p, v) || p.revealed,
      worked: p.revealed || p.solved ? v.worked : null, ready: p.solved || p.revealed,
    };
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

  /** Use the solved (or shown) plan: one token, and the story moves on. Idempotent. (A draw's question is used by applyDraw.) */
  applyChallenge(contextId: string): Token | null {
    const ctx = this.ctx(contextId);
    if (!ctx || ctx.repeatable) return null;
    const r = resolveChallenge(this.learning, ctx, this.clock.now());
    if (!r.token) return null;
    this.learning = r.state;
    const def = STORY.challenges.get(contextId);
    if (def?.resolvedEvent) this.story = applyEvent(STORY, this.story, def.resolvedEvent);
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
    const id = currentTarget(STORY, this.story, this.activeQuestId());
    return id ? this.goalFor(id) : null;
  }

  private goalFor(id: string): Goal | null {
    const npc = STORY.npcs.find((n) => n.id === id);
    if (npc) {
      const at = npcPlace(npc, this.story).position;
      return { id, x: at[0], z: at[2], reach: Math.max(1, npc.talkRadius - 0.5) };
    }
    const poi = STORY.inspectables.find((p) => p.id === id);
    if (poi) return { id, x: poi.position[0], z: poi.position[2], reach: Math.max(1, poi.radius - 0.6) };
    const home = STORY.companions.find((m) => m.habitat.id === id);
    if (home) {
      // the nearest habitat placed so far, else the meadow where one can be built
      const [ax, , az] = this.avatar.pos;
      const near = this.habitatPlaces().sort((a, b) => Math.hypot(a.x - ax, a.z - az) - Math.hypot(b.x - ax, b.z - az))[0];
      return near ? { id, x: near.x, z: near.z, reach: HABITAT_REACH - 0.4 } : this.goalFor(home.habitat.fallbackTarget);
    }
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
    const key = `${this.world.revision}|${this.stackSolid}|${this.railSolid}|${this.crossingOpen()}|${this.npcKey}`;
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
    const key = `${cx},${cz}|${goal.id}|${goal.x},${goal.z}|${this.world.revision}|${this.stackSolid}|${this.railSolid}|${this.crossingOpen()}|${this.npcKey}`;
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

  /** The quest the goal card is about: the first one that has appeared and is not finished (the bridge, then the wheel). */
  activeQuestId(): string {
    return activeQuest(STORY, this) ?? BRIDGE_QUEST;
  }

  objective(): string {
    return currentObjective(STORY, this.story, this.activeQuestId());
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

  setSound(s: { readAloud?: boolean; music?: number; sounds?: boolean }): void {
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
      ...(this.world.cleared?.size ? { cleared: clearedForSave(this.world) } : {}),
      checkpoint: [a[0], a[1], a[2]],
      heading: this.avatar.heading,
      settings: this.settings,
      story: this.story,
      learning: this.learning,
      appearance: this.appearance,
      progress: this.progress,
      // a won session is paid and cleared in the same step; one that could not be (never expected) is not kept
      encounter: this.encounter && this.encounter.state.outcome !== 'won' ? this.encounter : null,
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
        // a failed write is retried quietly (after 2, 5, 15, then every 30 seconds); the save label says "Not saved"
        // and one gentle note shows only if saving keeps failing, once per visit, never again and again
        this.saveFailures++;
        const note = this.saveFailures >= 3 && !this.saveNoteShown;
        if (note) this.saveNoteShown = true;
        this.setStatus('error', note ? 'Saving is not working in this browser right now. The game keeps trying by itself.' : undefined);
        this.retrySave();
      }
      if (r.ok) this.saveFailures = 0;
    });
    return this.writing;
  }

  private saveFailures = 0;
  private saveNoteShown = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  private retrySave(): void {
    if (this.retryTimer !== null) return;
    const wait = [2000, 5000, 15000][this.saveFailures - 1] ?? 30000;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.saveStatus === 'error') void this.persist();
    }, wait);
  }

  flush(): Promise<void> {
    return this.writing;
  }

  private setStatus(s: SaveStatus, detail?: string): void {
    this.saveStatus = s;
    this.events.saveStatus(s, detail);
  }
}
