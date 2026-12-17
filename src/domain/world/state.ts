/**
 * Authoritative world state and the edit command transaction.
 * Pure: no rendering, storage or clock. UI sends intents; this decides.
 */
import { boxOverlapsCell, cellKey, isCell, ROTATIONS, type Box, type Rotation, type Vec3i } from './grid.ts';
import { isAuthoredSolid, removableAt, zoneAt, type Region } from './region.ts';
import type { ProjectRules } from './project.ts';
import { DEFAULT_SHAPE, isShape, walkSpan, type ShapeId, type Span } from './shapes.ts';

/** A colour the explorer mixed themselves: lowercase '#rrggbb'. */
export const MIXED_COLOR = /^#[0-9a-f]{6}$/;
export const isMixedColor = (c: unknown): c is string => typeof c === 'string' && MIXED_COLOR.test(c);
/** No paint, a paint-box colour, or a mixed colour. */
export const paintAllowed = (palette: ReadonlySet<string> | undefined, c: unknown): c is string | null =>
  c === null || (typeof c === 'string' && (!!palette?.has(c) || isMixedColor(c)));

export interface BlockEdit {
  readonly material: string;
  readonly rotation: Rotation;
  /** the piece: cube, slab, stairs, flower, lantern... */
  readonly shape: ShapeId;
  /** a palette colour id or a mixed colour ('#rrggbb') painted over the material, or null for the material's own colour */
  readonly color: string | null;
}

export interface WorldState {
  readonly revision: number;
  /** sparse player edits keyed by cellKey */
  readonly edits: ReadonlyMap<string, BlockEdit>;
  /** recent command ids, for idempotent replays */
  readonly recentCommands: readonly string[];
  /** wild scenery in the open land that the explorer cleared away (scenery ids, D63); missing = none */
  readonly cleared?: ReadonlySet<string>;
}

export const RECENT_COMMAND_LIMIT = 64;
/** enough for a whole village of builds on the meadow (each block is one small record in the save) */
export const MAX_EDITS = 16384;

export const emptyWorld = (): WorldState => ({ revision: 0, edits: new Map(), recentCommands: [], cleared: new Set() });
/** at most this many wild things can be cleared (far more than the open land holds near any build) */
export const MAX_CLEARED = 20000;

export type EditCommand =
  | { type: 'place'; commandId: string; expectedRevision: number; cell: Vec3i; material: string; rotation: Rotation; shape?: ShapeId; color?: string | null }
  /** take away a placed piece, or clear the wild tree, rock or bush in that cell (open land only) */
  | { type: 'remove'; commandId: string; expectedRevision: number; cell: Vec3i }
  /** put back a wild tree, rock or bush that was cleared (undo of a clearing) */
  | { type: 'restore'; commandId: string; expectedRevision: number; cell: Vec3i }
  /** change a placed block's material and colour, keeping its shape and turn */
  | { type: 'paint'; commandId: string; expectedRevision: number; cell: Vec3i; material: string; color: string | null };

export type RejectReason =
  | 'stale_revision'
  | 'invalid_cell'
  | 'out_of_bounds'
  | 'protected'
  | 'project_not_active'
  | 'project_finished'
  | 'not_buildable'
  | 'occupied'
  | 'overlaps_avatar'
  | 'unknown_material'
  | 'bad_rotation'
  | 'nothing_to_remove'
  | 'not_in_blueprint'
  | 'wrong_material'
  | 'edit_limit'
  | 'unknown_shape'
  | 'shape_locked'
  | 'unknown_color'
  | 'nothing_to_paint'
  | 'not_paintable'
  | 'nothing_to_restore';

export type WorldEvent =
  | { type: 'block_placed'; cell: Vec3i; material: string }
  | { type: 'block_removed'; cell: Vec3i; material: string }
  | { type: 'block_painted'; cell: Vec3i; material: string }
  | { type: 'scenery_cleared'; cell: Vec3i; scenery: string }
  | { type: 'scenery_restored'; cell: Vec3i; scenery: string };

export type CommandResult =
  | { kind: 'applied'; state: WorldState; events: readonly WorldEvent[] }
  | { kind: 'duplicate'; state: WorldState }
  | { kind: 'rejected'; reason: RejectReason; state: WorldState };

export interface EditContext {
  readonly region: Region;
  readonly placeableMaterials: ReadonlySet<string>;
  /** current avatar collision box, so a block is never placed inside the player */
  readonly avatarBox: Box;
  /** guided projects whose tools are active right now (e.g. the bridge after its plan is done) */
  readonly activeProjects?: readonly ProjectRules[];
  /** zone ids of guided projects that are finished: their cells are locked for good */
  readonly finishedProjects?: readonly string[];
  /** colour ids a block may be painted (none given: only natural colours) */
  readonly palette?: ReadonlySet<string>;
  /** pieces the story has not unlocked yet (a companion's habitat before it joins) */
  readonly lockedShapes?: ReadonlySet<string>;
}

/** Authored terrain or scenery that is still there (a cleared wild tree is gone). */
function authoredThere(region: Region, state: WorldState, c: Vec3i): boolean {
  if (!isAuthoredSolid(region, c)) return false;
  if (!state.cleared?.size) return true;
  const id = removableAt(region, c);
  return !(id && state.cleared.has(id));
}

/** The wild thing (scenery id) standing in a cell right now, if the explorer could clear it. */
export function wildAt(region: Region, state: WorldState, c: Vec3i): string | null {
  const id = removableAt(region, c);
  return id && !state.cleared?.has(id) ? id : null;
}

/** Every cell a piece of wild scenery fills (a tree's trunk is three cells tall). */
export function sceneryCells(region: Region, id: string, near: Vec3i): Vec3i[] {
  const out: Vec3i[] = [];
  for (let y = Math.max(0, near[1] - 4); y <= near[1] + 4; y++) if (removableAt(region, [near[0], y, near[2]]) === id) out.push([near[0], y, near[2]]);
  return out;
}

/** Is the cell taken (terrain, scenery or any player piece)? Nothing else can go there. */
export function isSolid(region: Region, state: WorldState, c: Vec3i): boolean {
  return authoredThere(region, state, c) || state.edits.has(cellKey(c));
}

/**
 * Does the cell stop the explorer? Like isSolid, except that pieces such as
 * flowers, rugs and open doors can be walked through.
 */
export function blocksMovement(region: Region, state: WorldState, c: Vec3i): boolean {
  if (authoredThere(region, state, c)) return true;
  const e = state.edits.get(cellKey(c));
  return !!e && walkSpan(e.shape) !== null;
}

/** The solid part of a cell for movement: a slab fills half of it; everything solid else the whole cell. */
export function solidSpan(state: WorldState, c: Vec3i): Span {
  const e = state.edits.get(cellKey(c));
  return (e && walkSpan(e.shape)) ?? [0, 1];
}

type Permit = { ok: true; project: ProjectRules | null } | { ok: false; reason: RejectReason };

/** Permission check shared by place and remove. */
function editPermission(ctx: EditContext, cell: Vec3i): Permit {
  const z = zoneAt(ctx.region, cell);
  switch (z.permission) {
    case 'personal_plot':
    case 'open_land':
      return { ok: true, project: null };
    case 'out_of_bounds':
      return { ok: false, reason: 'out_of_bounds' };
    case 'protected':
      return { ok: false, reason: 'protected' };
    case 'community_project': {
      if (z.zone && ctx.finishedProjects?.includes(z.zone.id)) return { ok: false, reason: 'project_finished' };
      const project = ctx.activeProjects?.find((p) => p.zoneId === z.zone?.id);
      return project ? { ok: true, project } : { ok: false, reason: 'project_not_active' };
    }
    case 'wilderness':
      return { ok: false, reason: 'not_buildable' };
  }
}

export function applyEdit(state: WorldState, cmd: EditCommand, ctx: EditContext): CommandResult {
  if (state.recentCommands.includes(cmd.commandId)) return { kind: 'duplicate', state };
  const reject = (reason: RejectReason): CommandResult => ({ kind: 'rejected', reason, state });
  if (cmd.expectedRevision !== state.revision) return reject('stale_revision');
  if (!isCell(cmd.cell)) return reject('invalid_cell');
  const perm = editPermission(ctx, cmd.cell);
  if (!perm.ok) return reject(perm.reason);
  const key = cellKey(cmd.cell);
  // exact-template mode: inside a project zone only the blueprint's cells and materials are allowed
  const slot = perm.project ? perm.project.byKey.get(key) : undefined;
  if (perm.project && !slot) return reject('not_in_blueprint');

  const edits = new Map(state.edits);
  let cleared: ReadonlySet<string> = state.cleared ?? new Set<string>();
  let event: WorldEvent;
  const colorOk = (c: string | null) => paintAllowed(ctx.palette, c);
  if (cmd.type === 'place') {
    const shape = cmd.shape ?? DEFAULT_SHAPE;
    const color = cmd.color ?? null;
    if (!isShape(shape)) return reject('unknown_shape');
    if (ctx.lockedShapes?.has(shape)) return reject('shape_locked');
    if (!colorOk(color)) return reject('unknown_color');
    if (slot) {
      // the village repair is exact: plain deck planks, laid flat
      if (cmd.material !== slot.materialId || shape !== DEFAULT_SHAPE || color !== null) return reject('wrong_material');
      if (cmd.rotation !== slot.rotation) return reject('bad_rotation');
    } else if (!ctx.placeableMaterials.has(cmd.material)) return reject('unknown_material');
    if (!ROTATIONS.includes(cmd.rotation)) return reject('bad_rotation');
    if (isSolid(ctx.region, state, cmd.cell)) return reject('occupied');
    // a walk-through piece (a flower, a rug) may go where the explorer stands
    if (walkSpan(shape) !== null && boxOverlapsCell(ctx.avatarBox, cmd.cell)) return reject('overlaps_avatar');
    if (edits.size >= MAX_EDITS) return reject('edit_limit');
    edits.set(key, { material: cmd.material, rotation: cmd.rotation, shape, color });
    event = { type: 'block_placed', cell: cmd.cell, material: cmd.material };
  } else if (cmd.type === 'paint') {
    const existing = edits.get(key);
    if (!existing) return reject('nothing_to_paint');
    if (slot) return reject('not_paintable');
    if (!ctx.placeableMaterials.has(cmd.material)) return reject('unknown_material');
    if (!colorOk(cmd.color)) return reject('unknown_color');
    edits.set(key, { ...existing, material: cmd.material, color: cmd.color });
    event = { type: 'block_painted', cell: cmd.cell, material: cmd.material };
  } else if (cmd.type === 'restore') {
    const id = removableAt(ctx.region, cmd.cell);
    if (!id || !cleared.has(id) || slot) return reject('nothing_to_restore');
    for (const c of sceneryCells(ctx.region, id, cmd.cell)) {
      if (edits.has(cellKey(c))) return reject('occupied');
      if (boxOverlapsCell(ctx.avatarBox, c)) return reject('overlaps_avatar');
    }
    const left = new Set(cleared);
    left.delete(id);
    cleared = left;
    event = { type: 'scenery_restored', cell: cmd.cell, scenery: id };
  } else {
    const existing = edits.get(key);
    if (existing) {
      edits.delete(key);
      event = { type: 'block_removed', cell: cmd.cell, material: existing.material };
    } else {
      // the open land's wild trees, rocks and bushes can be cleared; the rest of the land never is
      const id = slot ? null : wildAt(ctx.region, state, cmd.cell);
      if (!id) return reject('nothing_to_remove');
      if (cleared.size >= MAX_CLEARED) return reject('edit_limit');
      cleared = new Set(cleared).add(id);
      event = { type: 'scenery_cleared', cell: cmd.cell, scenery: id };
    }
  }
  const recentCommands = [...state.recentCommands, cmd.commandId].slice(-RECENT_COMMAND_LIMIT);
  return { kind: 'applied', state: { revision: state.revision + 1, edits, recentCommands, cleared }, events: [event] };
}

/** Child-facing explanation for each rejection (locale-ready strings). */
export const REJECT_TEXT: Readonly<Record<RejectReason, string>> = {
  stale_revision: 'The world changed a moment ago. Try that again.',
  invalid_cell: 'That spot is not on the building grid.',
  out_of_bounds: 'That is beyond the edge of the woods.',
  protected: 'That place belongs to the village. You can build on your meadow or out in the open land.',
  project_not_active: 'The crossing is a village repair. It needs a plan before anyone builds there.',
  project_finished: 'The crossing is finished and belongs to the village now, so it stays just as you built it.',
  not_buildable: 'The village stays as it is. Build on your meadow, or anywhere out in the open land past the village.',
  occupied: 'Something is already there.',
  overlaps_avatar: 'You are standing there! Step aside first.',
  unknown_material: 'That material cannot be used here.',
  bad_rotation: 'That rotation is not allowed.',
  nothing_to_remove: 'There is nothing there you can take away.',
  not_in_blueprint: 'Deck planks go on the dashed outline over the gap.',
  wrong_material: 'This repair needs deck planks.',
  edit_limit: 'Your meadow is full. Remove some blocks first.',
  unknown_shape: 'That piece is not in the builder\'s kit.',
  shape_locked: 'That piece is not in your kit yet.',
  unknown_color: 'That colour is not in the paint box.',
  nothing_to_paint: 'There is no block of yours there to paint.',
  not_paintable: 'The village crossing stays as it was built.',
  nothing_to_restore: 'There is nothing to put back there.',
};
