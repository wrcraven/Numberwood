/**
 * Authoritative world state and the edit command transaction.
 * Pure: no rendering, storage or clock. UI sends intents; this decides.
 */
import { boxOverlapsCell, cellKey, isCell, ROTATIONS, type Box, type Rotation, type Vec3i } from './grid.ts';
import { isAuthoredSolid, zoneAt, type Region } from './region.ts';

export interface BlockEdit {
  readonly material: string;
  readonly rotation: Rotation;
}

export interface WorldState {
  readonly revision: number;
  /** sparse player edits keyed by cellKey */
  readonly edits: ReadonlyMap<string, BlockEdit>;
  /** recent command ids, for idempotent replays */
  readonly recentCommands: readonly string[];
}

export const RECENT_COMMAND_LIMIT = 64;
export const MAX_EDITS = 4096;

export const emptyWorld = (): WorldState => ({ revision: 0, edits: new Map(), recentCommands: [] });

export type EditCommand =
  | { type: 'place'; commandId: string; expectedRevision: number; cell: Vec3i; material: string; rotation: Rotation }
  | { type: 'remove'; commandId: string; expectedRevision: number; cell: Vec3i };

export type RejectReason =
  | 'stale_revision'
  | 'invalid_cell'
  | 'out_of_bounds'
  | 'protected'
  | 'project_not_active'
  | 'not_buildable'
  | 'occupied'
  | 'overlaps_avatar'
  | 'unknown_material'
  | 'bad_rotation'
  | 'nothing_to_remove'
  | 'edit_limit';

export type WorldEvent =
  | { type: 'block_placed'; cell: Vec3i; material: string }
  | { type: 'block_removed'; cell: Vec3i; material: string };

export type CommandResult =
  | { kind: 'applied'; state: WorldState; events: readonly WorldEvent[] }
  | { kind: 'duplicate'; state: WorldState }
  | { kind: 'rejected'; reason: RejectReason; state: WorldState };

export interface EditContext {
  readonly region: Region;
  readonly placeableMaterials: ReadonlySet<string>;
  /** current avatar collision box, so a block is never placed inside the player */
  readonly avatarBox: Box;
}

export function isSolid(region: Region, state: WorldState, c: Vec3i): boolean {
  return isAuthoredSolid(region, c) || state.edits.has(cellKey(c));
}

/** Permission check shared by place and remove. */
function editPermission(region: Region, cell: Vec3i): RejectReason | null {
  const z = zoneAt(region, cell);
  switch (z.permission) {
    case 'personal_plot':
      return null;
    case 'out_of_bounds':
      return 'out_of_bounds';
    case 'protected':
      return 'protected';
    case 'community_project':
      return 'project_not_active'; // project tools arrive with the bridge quest (M1)
    case 'wilderness':
      return 'not_buildable';
  }
}

export function applyEdit(state: WorldState, cmd: EditCommand, ctx: EditContext): CommandResult {
  if (state.recentCommands.includes(cmd.commandId)) return { kind: 'duplicate', state };
  const reject = (reason: RejectReason): CommandResult => ({ kind: 'rejected', reason, state });
  if (cmd.expectedRevision !== state.revision) return reject('stale_revision');
  if (!isCell(cmd.cell)) return reject('invalid_cell');
  const perm = editPermission(ctx.region, cmd.cell);
  if (perm) return reject(perm);
  const key = cellKey(cmd.cell);

  const edits = new Map(state.edits);
  let event: WorldEvent;
  if (cmd.type === 'place') {
    if (!ctx.placeableMaterials.has(cmd.material)) return reject('unknown_material');
    if (!ROTATIONS.includes(cmd.rotation)) return reject('bad_rotation');
    if (isSolid(ctx.region, state, cmd.cell)) return reject('occupied');
    if (boxOverlapsCell(ctx.avatarBox, cmd.cell)) return reject('overlaps_avatar');
    if (edits.size >= MAX_EDITS) return reject('edit_limit');
    edits.set(key, { material: cmd.material, rotation: cmd.rotation });
    event = { type: 'block_placed', cell: cmd.cell, material: cmd.material };
  } else {
    const existing = edits.get(key);
    if (!existing) return reject('nothing_to_remove'); // authored terrain is never removed in M0
    edits.delete(key);
    event = { type: 'block_removed', cell: cmd.cell, material: existing.material };
  }
  const recentCommands = [...state.recentCommands, cmd.commandId].slice(-RECENT_COMMAND_LIMIT);
  return { kind: 'applied', state: { revision: state.revision + 1, edits, recentCommands }, events: [event] };
}

/** Child-facing explanation for each rejection (locale-ready strings). */
export const REJECT_TEXT: Readonly<Record<RejectReason, string>> = {
  stale_revision: 'The world changed a moment ago. Try that again.',
  invalid_cell: 'That spot is not on the building grid.',
  out_of_bounds: 'That is beyond the edge of the woods.',
  protected: 'That place belongs to the village. You can build on your own plot.',
  project_not_active: 'The crossing is a village repair. It needs a plan before anyone builds there.',
  not_buildable: 'You can only build on your own plot for now.',
  occupied: 'Something is already there.',
  overlaps_avatar: 'You are standing there! Step aside first.',
  unknown_material: 'That material cannot be used here.',
  bad_rotation: 'That rotation is not allowed.',
  nothing_to_remove: 'There is no block of yours there to remove.',
  edit_limit: 'Your plot is full. Remove some blocks first.',
};
