/**
 * Simulation controller: the one place that applies commands to authoritative
 * state, then persists and notifies views. No Three.js or DOM here.
 */
import { BASIC_MATERIAL_IDS, MATERIALS } from '../content/materials.ts';
import { PLOT } from '../content/woodland.ts';
import { BRIDGE_QUEST, STORY } from '../content/story.ts';
import { applyEvent, currentObjective, currentTarget, hasNews, initialStory, interact as storyInteract, type Line, type StoryState } from '../domain/narrative/story.ts';
import { BRIDGE_PLAN, CHALLENGE_CONTEXTS } from '../content/challenges.ts';
import { BRIDGE_PROJECT } from '../content/projects.ts';
import { nextProjectCell, projectProgress, type ProjectCell, type ProjectProgress } from '../domain/world/project.ts';
import {
  canReveal, initialLearning, requestChallenge, resolveChallenge, revealSolution, markExplained, setGrade, setReadiness, showHint, submitAnswer, switchQuestion, variantFor,
  type ChallengeContext, type Feedback, type Grade, type LearningState, type Pending, type Readiness, type Token,
} from '../domain/learning/challenge.ts';
import type { VariantInstance } from '../domain/learning/sliceVariants.ts';
import { DEFAULT_APPEARANCE, type Appearance } from '../domain/avatar/appearance.ts';
import type { Clock } from '../domain/math/rng.ts';
import { cellKey, type Vec3i } from '../domain/world/grid.ts';
import { avatarBox, initialAvatar, stepAvatar, type AvatarState, type MoveEvent, type MoveInput, type MoveWorld } from '../domain/world/movement.ts';
import { columnKey, groundHeight, type Region } from '../domain/world/region.ts';
import { applyEdit, emptyWorld, isSolid, REJECT_TEXT, type CommandResult, type RejectReason, type WorldState } from '../domain/world/state.ts';
import { editsForSave, worldFromSave, type SaveStore, type Save, type Settings } from '../persistence/save.ts';

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'conflict' | 'error';
export type BuildTool = 'place' | 'remove';
/** plot: free building on the personal plot; project: the village deck repair (exact outline) */
export type BuildMode = 'plot' | 'project';

export interface BuildState {
  active: boolean;
  mode: BuildMode;
  tool: BuildTool;
  material: string;
  cursor: Vec3i | null;
}

export interface GameEvents {
  worldChanged(world: WorldState): void;
  saveStatus(status: SaveStatus, detail?: string): void;
  message(text: string, tone: 'info' | 'warn'): void;
  moveEvents(events: readonly MoveEvent[]): void;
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

export class Game {
  readonly region: Region;
  world: WorldState;
  avatar: AvatarState;
  prevAvatar: AvatarState;
  settings: Settings;
  readonly profileId: string;
  readonly build: BuildState = { active: false, mode: 'plot', tool: 'place', material: 'timber', cursor: null };
  story: StoryState;
  learning: LearningState;
  appearance: Appearance;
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
    this.npcCells = new Set(STORY.npcs.map((n) => cellKey([Math.floor(n.position[0]), Math.floor(n.position[1]), Math.floor(n.position[2])])));
    this.avatar = initialAvatar(opts.save?.checkpoint ?? opts.region.spawn, opts.save?.heading ?? opts.region.spawnHeading);
    this.prevAvatar = this.avatar;
    this.lastSavedPos = this.avatar.pos;
    this.moveWorld = {
      isSolid: (c) => isSolid(this.region, this.world, c) || this.npcCells.has(cellKey(c)),
      isWaterColumn: (x, z) => this.region.waterColumns.has(columnKey(x, z)),
      waterSurfaceY: this.region.waterSurfaceY,
    };
    // If a loaded checkpoint is now blocked (e.g. content changed), rescue to spawn; never touch player builds.
    if (!this.fits(this.avatar.pos)) this.avatar = this.prevAvatar = initialAvatar(opts.region.spawn, opts.region.spawnHeading);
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

  setBuildActive(active: boolean, mode: BuildMode = this.suggestedBuildMode()): void {
    this.build.active = active;
    if (!active) return;
    if (mode !== this.build.mode) this.build.cursor = null;
    this.build.mode = mode;
    if (mode === 'project') {
      this.build.material = BRIDGE_PROJECT.ordered[0]!.materialId;
      this.build.tool = 'place';
      this.build.cursor = (nextProjectCell(BRIDGE_PROJECT, this.world) ?? BRIDGE_PROJECT.ordered[0]!).cell;
    } else {
      if (!BASIC_MATERIAL_IDS.has(this.build.material)) this.build.material = 'timber';
      if (!this.build.cursor) this.build.cursor = this.defaultCursor();
    }
  }

  // ---------------------------------------------------------- guided project

  /** The deck repair is open once the plan is done (quest stage build). */
  projectActive(): boolean {
    return this.bridgeStage() === 'build' && !!this.tokenFor(BRIDGE_PLAN.id);
  }

  /** Close enough to the crossing to work on it (the build camera then centres on the gap). */
  nearProject(): boolean {
    const cells = BRIDGE_PROJECT.ordered.map((p) => p.cell);
    const cx = cells.reduce((a, c) => a + c[0], 0) / cells.length + 0.5;
    const cz = cells.reduce((a, c) => a + c[2], 0) / cells.length + 0.5;
    return Math.hypot(this.avatar.pos[0] - cx, this.avatar.pos[2] - cz) <= 7;
  }

  suggestedBuildMode(): BuildMode {
    return this.projectActive() && this.nearProject() ? 'project' : 'plot';
  }

  projectProgress(): ProjectProgress {
    return projectProgress(BRIDGE_PROJECT, this.world);
  }

  /** The outline cell under the cursor, if any. */
  projectCellAt(c: Vec3i | null): ProjectCell | null {
    return c ? (BRIDGE_PROJECT.byKey.get(cellKey(c)) ?? null) : null;
  }

  /** Move the cursor to the next empty outline cell. */
  jumpToNextProjectCell(): void {
    const next = nextProjectCell(BRIDGE_PROJECT, this.world);
    if (next) this.build.cursor = next.cell;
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

  private makeCommand(cell: Vec3i, tool: BuildTool) {
    const commandId = `${this.profileId}:${this.clock.now()}:${++this.commandCounter}`;
    return tool === 'place'
      ? { type: 'place' as const, commandId, expectedRevision: this.world.revision, cell, material: this.build.material, rotation: 0 as const }
      : { type: 'remove' as const, commandId, expectedRevision: this.world.revision, cell };
  }

  private context() {
    return { region: this.region, placeableMaterials: BASIC_MATERIAL_IDS, avatarBox: avatarBox(this.avatar.pos), activeProjects: this.projectActive() ? [BRIDGE_PROJECT] : [] };
  }

  /** Dry run for the preview; never mutates or persists. */
  previewCursor(): { valid: boolean; reason: RejectReason | null } {
    const c = this.build.cursor;
    if (!c) return { valid: false, reason: null };
    const r = applyEdit(this.world, this.makeCommandDry(c), this.context());
    return r.kind === 'applied' ? { valid: true, reason: null } : { valid: false, reason: r.kind === 'rejected' ? r.reason : null };
  }

  private makeCommandDry(cell: Vec3i) {
    const commandId = 'preview';
    return this.build.tool === 'place'
      ? { type: 'place' as const, commandId, expectedRevision: this.world.revision, cell, material: this.build.material, rotation: 0 as const }
      : { type: 'remove' as const, commandId, expectedRevision: this.world.revision, cell };
  }

  confirmBuild(): CommandResult | null {
    const c = this.build.cursor;
    if (!c || !this.build.active) return null;
    const result = applyEdit(this.world, this.makeCommand(c, this.build.tool), this.context());
    if (result.kind === 'applied') {
      this.world = result.state;
      this.events.worldChanged(this.world);
      const ev = result.events[0]!;
      if (this.build.mode === 'project') {
        const p = this.projectProgress();
        if (ev.type === 'block_placed') {
          this.events.message(p.complete ? `All ${p.total} planks are in! Go and tell the inventor.` : `Plank placed: ${p.placed} of ${p.total}.`, 'info');
          this.jumpToNextProjectCell();
        } else {
          this.events.message(`Plank lifted out: ${p.placed} of ${p.total}.`, 'info');
        }
      } else {
        const label = MATERIALS.find((m) => m.id === ev.material)?.label ?? ev.material;
        this.events.message(ev.type === 'block_placed' ? `Placed ${label.toLowerCase()}.` : `Removed ${label.toLowerCase()}.`, 'info');
        if (this.build.tool === 'place') this.build.cursor = [c[0], c[1] + 1, c[2]]; // stack upward next
      }
      this.persist(); // important operations are saved immediately
    } else if (result.kind === 'rejected') {
      this.events.message(REJECT_TEXT[result.reason], 'warn');
    }
    return result;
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

  /** Talk to or inspect the nearest target. Story changes are saved immediately. */
  interact(): { target: string; lines: readonly Line[]; challenge: string | null } | null {
    const t = this.nearbyTarget();
    if (!t) return null;
    const c = storyInteract(STORY, this.story, t.id);
    if (c.changed) {
      this.story = c.state;
      this.persist();
    }
    const trig = c.triggerId ? STORY.triggers.find((x) => x.id === c.triggerId) : undefined;
    const challenge = trig?.effects.requestChallenge ?? null;
    return { target: t.id, lines: c.lines, challenge: challenge && this.challengeOpenable(challenge) ? challenge : null };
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

  /** The current goal's id and ground position (the guide arrow points here). */
  goal(): { id: string; x: number; z: number } | null {
    const id = currentTarget(STORY, this.story, BRIDGE_QUEST);
    if (!id) return null;
    const npc = STORY.npcs.find((n) => n.id === id);
    const poi = STORY.inspectables.find((p) => p.id === id);
    const at = npc?.position ?? poi?.position;
    return at ? { id, x: at[0], z: at[2] } : null;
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
