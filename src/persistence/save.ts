/**
 * Versioned local save: schema, validation, migration and a store that keeps
 * the current snapshot plus the previous known-good one, written atomically
 * through a narrow backend. Single-tab revision check rejects stale writes.
 * No personal data: the profile id is a random local id, never an identity.
 */
import { cellKey, isCell, ROTATIONS, type Rotation, type Vec3i } from '../domain/world/grid.ts';
import { zoneAt, type Region } from '../domain/world/region.ts';
import type { ProjectRules } from '../domain/world/project.ts';
import { DEFAULT_APPEARANCE, validateAppearance, type Appearance } from '../domain/avatar/appearance.ts';
import { MAX_CLEARED, MAX_EDITS, paintAllowed, type BlockEdit, type WorldState } from '../domain/world/state.ts';
import { DEFAULT_SHAPE, isShape, type ShapeId } from '../domain/world/shapes.ts';
import { initialStory, validateStoryState, type StoryDefs, type StoryState } from '../domain/narrative/story.ts';

import { initialLearning, validateLearningState, type ChallengeContext, type LearningState } from '../domain/learning/challenge.ts';
import { initialProgress, validateProgress, type ProgressState } from '../domain/progress/progress.ts';
import { completionConsistent, encounterAllowed, knownReceipts } from '../domain/narrative/completion.ts';
import { validateSession, type EncounterDef, type EncounterSession } from '../domain/magic/encounter.ts';

/**
 * v1: M0 world edits + checkpoint + settings. v2: adds story. v3: adds learning (readiness, pending question, evidence, tokens).
 * v4: adds the explorer's appearance and sound settings (read aloud, music volume).
 * v5: the explorer gets a name chosen from a fixed list.
 * v6: more explorer colours (eyes, bag, markings).
 * v7: building pieces have a shape (slab, stairs, flower...) and an optional paint colour.
 * v8: earned rewards (XP and the receipt for each finished quest).
 * v9: an encounter in progress (the regulator: where each gauge stands, which try this is).
 *     D65 adds an optional `cleared` list to v9 (the open land's wild trees, rocks and bushes taken away);
 *     a save without it has cleared nothing, so no version step is needed.
 */
export const SAVE_SCHEMA_VERSION = 9;

export interface Settings {
  readonly reducedMotion: boolean;
  /** speak dialogue and questions with on-device voices */
  readonly readAloud: boolean;
  /** background music volume, 0–1 (0 = off) */
  readonly music: number;
  /** short sound cues (D71); missing = on */
  readonly sounds?: boolean;
}

export const DEFAULT_SOUND = { readAloud: true, music: 0.6 } as const;

export interface Save {
  readonly schemaVersion: 9;
  readonly contentVersion: string;
  readonly profileId: string;
  /** milliseconds since epoch from the injected clock */
  readonly savedAt: number;
  /** monotonically increasing write counter for conflict detection */
  readonly writeCount: number;
  readonly worldRevision: number;
  readonly edits: readonly { readonly cell: Vec3i; readonly material: string; readonly rotation: Rotation; readonly shape: ShapeId; readonly color: string | null }[];
  /** wild scenery ids cleared from the open land (D65); missing in saves from before it */
  readonly cleared?: readonly string[];
  readonly checkpoint: readonly [number, number, number];
  readonly heading: number;
  readonly settings: Settings;
  readonly story: StoryState;
  readonly learning: LearningState;
  readonly appearance: Appearance;
  readonly progress: ProgressState;
  /** the encounter being played, kept so a reload (or walking away) resumes it; null when none is under way */
  readonly encounter: EncounterSession | null;
}

export type LoadFailure = 'corrupt' | 'unsupported_newer_version' | 'wrong_region' | 'invalid_content';
export type Loaded = { ok: true; save: Save } | { ok: false; reason: LoadFailure; detail: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export interface ValidationContext {
  readonly region: Region;
  readonly placeableMaterials: ReadonlySet<string>;
  /** guided-project blueprints whose exact cells may hold their required material */
  readonly projects?: readonly ProjectRules[];
  readonly story: StoryDefs;
  readonly challenges: readonly ChallengeContext[];
  /** paint colours a block may carry */
  readonly palette: ReadonlySet<string>;
  /** encounters whose sessions a save may hold */
  readonly encounters: readonly EncounterDef[];
}

/** Parse and validate untrusted stored text. Never throws. */
export function parseSave(text: string, ctx: ValidationContext): Loaded {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'corrupt', detail: 'not JSON' };
  }
  if (!isObj(raw) || !Number.isSafeInteger(raw.schemaVersion)) return { ok: false, reason: 'corrupt', detail: 'no schemaVersion' };
  if ((raw.schemaVersion as number) > SAVE_SCHEMA_VERSION) {
    return { ok: false, reason: 'unsupported_newer_version', detail: `schema ${String(raw.schemaVersion)}` };
  }
  const migrated = migrate(raw, ctx);
  if (!migrated) return { ok: false, reason: 'corrupt', detail: 'unknown schema' };
  return validateCurrent(migrated, ctx);
}

/** Explicit, ordered migrations. Each step upgrades exactly one version. */
export function migrate(raw: Record<string, unknown>, ctx: ValidationContext): Record<string, unknown> | null {
  let r = raw;
  if (r.schemaVersion === 1) {
    // v1 → v2: M0 saves had no story yet; the player starts the chapter fresh, keeping every block they built.
    r = { ...r, schemaVersion: 2, story: initialStory(ctx.story) };
  }
  if (r.schemaVersion === 2) {
    // v2 → v3: no maths had been attempted yet; readiness starts as "not sure" and can be changed in Settings.
    r = { ...r, schemaVersion: 3, learning: initialLearning('unsure') };
  }
  if (r.schemaVersion === 3) {
    // v3 → v4: the default explorer and sound on; everything else is kept.
    const settings = isObj(r.settings) ? { ...r.settings, ...DEFAULT_SOUND } : r.settings;
    r = { ...r, schemaVersion: 4, settings, appearance: DEFAULT_APPEARANCE };
  }
  if (r.schemaVersion === 4) {
    // v4 → v5: the explorer gets the default name; the look is kept.
    const appearance = isObj(r.appearance) ? { name: DEFAULT_APPEARANCE.name, ...r.appearance } : r.appearance;
    r = { ...r, schemaVersion: 5, appearance };
  }
  if (r.schemaVersion === 5) {
    // v5 → v6: new colour choices start at the look the explorer already had (socks stay light).
    const a = r.appearance;
    const appearance = isObj(a) ? { eyes: 'dark', packColor: 'leather', markColor: a.marking === 'socks' ? 'snow' : 'shade', ...a } : a;
    r = { ...r, schemaVersion: 6, appearance };
  }
  if (r.schemaVersion === 6) {
    // v6 → v7: every block built so far was a plain cube in its material's own colour.
    const edits = Array.isArray(r.edits) ? r.edits.map((e: unknown) => (isObj(e) ? { shape: DEFAULT_SHAPE, color: null, ...e } : e)) : r.edits;
    r = { ...r, schemaVersion: 7, edits };
  }
  if (r.schemaVersion === 7) {
    // v7 → v8: no quest could be finished before v8, so nothing has been earned yet.
    r = { ...r, schemaVersion: 8, progress: initialProgress() };
  }
  if (r.schemaVersion === 8) {
    // v8 → v9: there was no encounter before v9, so none is under way.
    r = { ...r, schemaVersion: 9, encounter: null };
  }
  return r.schemaVersion === SAVE_SCHEMA_VERSION ? r : null;
}

function validateCurrent(r: Record<string, unknown>, ctx: ValidationContext): Loaded {
  const bad = (detail: string): Loaded => ({ ok: false, reason: 'corrupt', detail });
  // a save from an earlier version of this region still loads when the region only grew around it
  const contentOk = r.contentVersion === ctx.region.contentVersion || ctx.region.olderContent?.includes(String(r.contentVersion));
  if (!contentOk) {
    return { ok: false, reason: 'wrong_region', detail: `content ${String(r.contentVersion)}` };
  }
  if (typeof r.profileId !== 'string' || !/^[a-z0-9-]{8,64}$/.test(r.profileId)) return bad('profileId');
  if (!finite(r.savedAt) || !Number.isSafeInteger(r.writeCount) || !Number.isSafeInteger(r.worldRevision)) return bad('counters');
  if (!Array.isArray(r.edits) || r.edits.length > MAX_EDITS) return bad('edits');
  const seen = new Set<string>();
  const edits: Save['edits'][number][] = [];
  for (const e of r.edits as unknown[]) {
    if (!isObj(e) || !isCell(e.cell) || typeof e.material !== 'string' || !ROTATIONS.includes(e.rotation as Rotation)) return bad('edit shape');
    if (!isShape(e.shape)) return { ok: false, reason: 'invalid_content', detail: `piece ${String(e.shape)}` };
    const color = e.color;
    if (!paintAllowed(ctx.palette, color)) return { ok: false, reason: 'invalid_content', detail: `colour ${String(color)}` };
    const k = cellKey(e.cell);
    // A tampered or stale save must not put blocks into protected land, or anything but the exact blueprint into project land.
    const slot = ctx.projects?.find((p) => p.byKey.has(k))?.byKey.get(k);
    if (slot) {
      if (e.material !== slot.materialId || e.rotation !== slot.rotation || e.shape !== DEFAULT_SHAPE || color !== null) return { ok: false, reason: 'invalid_content', detail: `project cell ${k}` };
    } else {
      if (!ctx.placeableMaterials.has(e.material)) return { ok: false, reason: 'invalid_content', detail: `material ${e.material}` };
      const perm = zoneAt(ctx.region, e.cell).permission;
      if (perm !== 'personal_plot' && perm !== 'open_land') return { ok: false, reason: 'invalid_content', detail: `cell ${k}` };
    }
    if (seen.has(k)) return bad(`duplicate ${k}`);
    seen.add(k);
    edits.push({ cell: [e.cell[0], e.cell[1], e.cell[2]], material: e.material, rotation: e.rotation as Rotation, shape: e.shape, color });
  }
  let cleared: string[] | undefined;
  if (r.cleared !== undefined) {
    if (!Array.isArray(r.cleared) || r.cleared.length > MAX_CLEARED) return bad('cleared');
    const known = clearableIds(ctx.region);
    for (const id of r.cleared as unknown[]) if (typeof id !== 'string' || !known.has(id)) return { ok: false, reason: 'invalid_content', detail: `cleared ${String(id)}` };
    cleared = [...new Set(r.cleared as string[])];
  }
  const cp = r.checkpoint;
  if (!Array.isArray(cp) || cp.length !== 3 || !cp.every(finite)) return bad('checkpoint');
  if (!finite(r.heading)) return bad('heading');
  const s = r.settings;
  if (!isObj(s) || typeof s.reducedMotion !== 'boolean' || typeof s.readAloud !== 'boolean' || !finite(s.music) || s.music < 0 || s.music > 1 || (s.sounds !== undefined && typeof s.sounds !== 'boolean')) return bad('settings');
  const appearance = validateAppearance(r.appearance);
  if (!appearance) return { ok: false, reason: 'invalid_content', detail: 'appearance' };
  const story = validateStoryState(ctx.story, r.story);
  if (!story) return { ok: false, reason: 'invalid_content', detail: 'story' };
  const learning = validateLearningState(r.learning, ctx.challenges);
  if (!learning) return { ok: false, reason: 'invalid_content', detail: 'learning' };
  const progress = validateProgress(r.progress, knownReceipts(ctx.story));
  if (!progress) return { ok: false, reason: 'invalid_content', detail: 'progress' };
  // a finished quest, its consumed plan and its reward are written together or not at all
  if (!completionConsistent(ctx.story, { story, learning, progress })) return { ok: false, reason: 'invalid_content', detail: 'completion' };
  // an encounter under way: whole, possible under its rules, still being played (a win is paid and cleared in the same write)
  let encounter: EncounterSession | null = null;
  if (r.encounter !== null) {
    const raw = r.encounter;
    const def = isObj(raw) ? ctx.encounters.find((d) => d.id === raw.id) : undefined;
    encounter = def ? validateSession(raw, def) : null;
    if (!encounter || encounter.state.outcome === 'won' || !encounterAllowed(ctx.story, { story, progress }, encounter.id)) return { ok: false, reason: 'invalid_content', detail: 'encounter' };
  }
  return {
    ok: true,
    save: {
      schemaVersion: 9,
      contentVersion: ctx.region.contentVersion,
      profileId: r.profileId,
      savedAt: r.savedAt,
      writeCount: r.writeCount as number,
      worldRevision: r.worldRevision as number,
      edits,
      ...(cleared?.length ? { cleared } : {}),
      checkpoint: [cp[0] as number, cp[1] as number, cp[2] as number],
      heading: r.heading,
      settings: { reducedMotion: s.reducedMotion, readAloud: s.readAloud, music: s.music, ...(typeof s.sounds === 'boolean' ? { sounds: s.sounds } : {}) },
      story,
      learning,
      appearance,
      progress,
      encounter,
    },
  };
}

export function worldFromSave(save: Save): WorldState {
  const edits = new Map<string, BlockEdit>();
  for (const e of save.edits) edits.set(cellKey(e.cell), { material: e.material, rotation: e.rotation, shape: e.shape, color: e.color });
  return { revision: save.worldRevision, edits, recentCommands: [], cleared: new Set(save.cleared ?? []) };
}

const clearableCache = new WeakMap<Region, ReadonlySet<string>>();
/** every scenery id the explorer could clear in a region */
function clearableIds(region: Region): ReadonlySet<string> {
  let ids = clearableCache.get(region);
  if (!ids) clearableCache.set(region, (ids = new Set(region.removableScenery?.values() ?? [])));
  return ids;
}

/** The cleared scenery list for a save (sorted, so the same world always writes the same text). */
export const clearedForSave = (world: WorldState): string[] => [...(world.cleared ?? [])].sort();

export function editsForSave(world: WorldState): Save['edits'] {
  return [...world.edits].map(([k, v]) => {
    const [x, y, z] = k.split(',').map(Number) as [number, number, number];
    return { cell: [x, y, z] as Vec3i, material: v.material, rotation: v.rotation, shape: v.shape, color: v.color };
  });
}

// ---------------------------------------------------------------------------
// Store

export interface StoredSlot {
  readonly current: string | null;
  readonly previous: string | null;
}

export interface SaveBackend {
  read(): Promise<StoredSlot>;
  /**
   * Atomically read the slot, let `decide` inspect it, and write the result
   * (or abort when it returns null) in one transaction.
   */
  update(decide: (slot: StoredSlot) => StoredSlot | null): Promise<boolean>;
}

export type WriteResult = { ok: true; save: Save } | { ok: false; reason: 'conflict' | 'storage_error'; detail: string };

export type OpenResult =
  | { kind: 'fresh' }
  | { kind: 'loaded'; save: Save; usedBackup: boolean }
  | { kind: 'blocked'; reason: LoadFailure; detail: string };

export class SaveStore {
  private readonly backend: SaveBackend;
  private readonly ctx: ValidationContext;
  private lastWriteCount = 0;

  constructor(backend: SaveBackend, ctx: ValidationContext) {
    this.backend = backend;
    this.ctx = ctx;
  }

  /** Load current, falling back to the previous known-good snapshot. Never discards data. */
  async open(): Promise<OpenResult> {
    const slot = await this.backend.read();
    if (slot.current === null && slot.previous === null) return { kind: 'fresh' };
    const cur = slot.current === null ? null : parseSave(slot.current, this.ctx);
    if (cur?.ok) {
      this.lastWriteCount = cur.save.writeCount;
      return { kind: 'loaded', save: cur.save, usedBackup: false };
    }
    // A newer schema must not be "repaired" by falling back; keep it intact.
    if (cur && !cur.ok && cur.reason === 'unsupported_newer_version') return { kind: 'blocked', reason: cur.reason, detail: cur.detail };
    const prev = slot.previous === null ? null : parseSave(slot.previous, this.ctx);
    if (prev?.ok) {
      this.lastWriteCount = prev.save.writeCount;
      return { kind: 'loaded', save: prev.save, usedBackup: true };
    }
    const failure = cur && !cur.ok ? cur : prev && !prev.ok ? prev : null;
    return { kind: 'blocked', reason: failure?.reason ?? 'corrupt', detail: failure?.detail ?? 'unreadable' };
  }

  /** Write a new snapshot; the old current becomes previous. Rejects if another tab wrote since. */
  async write(save: Omit<Save, 'writeCount' | 'schemaVersion'>): Promise<WriteResult> {
    const next: Save = { ...save, schemaVersion: SAVE_SCHEMA_VERSION, writeCount: this.lastWriteCount + 1 };
    const text = JSON.stringify(next);
    let conflict = '';
    try {
      const written = await this.backend.update((slot) => {
        const stored = slot.current === null ? null : parseSave(slot.current, this.ctx);
        const storedCount = stored?.ok ? stored.save.writeCount : 0;
        if (storedCount !== this.lastWriteCount) {
          conflict = `stored write ${storedCount}, expected ${this.lastWriteCount}`;
          return null;
        }
        return { current: text, previous: stored?.ok ? slot.current : slot.previous };
      });
      if (!written) return { ok: false, reason: 'conflict', detail: conflict || 'aborted' };
    } catch (e) {
      return { ok: false, reason: 'storage_error', detail: e instanceof Error ? e.name : 'unknown' };
    }
    this.lastWriteCount = next.writeCount;
    return { ok: true, save: next };
  }
}

/** In-memory backend for tests, with failure injection. */
export class MemoryBackend implements SaveBackend {
  slot: StoredSlot = { current: null, previous: null };
  failNextWrite: string | null = null;

  async read(): Promise<StoredSlot> {
    return this.slot;
  }

  async update(decide: (slot: StoredSlot) => StoredSlot | null): Promise<boolean> {
    if (this.failNextWrite) {
      const name = this.failNextWrite;
      this.failNextWrite = null;
      const err = new Error('injected');
      err.name = name;
      throw err;
    }
    const next = decide(this.slot);
    if (!next) return false;
    this.slot = next;
    return true;
  }
}
