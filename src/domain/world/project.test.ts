import { describe, expect, it } from 'vitest';
import { BASIC_MATERIAL_IDS } from '../../content/materials.ts';
import { BRIDGE_PROJECT } from '../../content/projects.ts';
import { WOODLAND } from '../../content/woodland.ts';
import { cellKey, type Rotation, type Vec3i } from './grid.ts';
import { avatarBox, initialAvatar, stepAvatar } from './movement.ts';
import { columnKey } from './region.ts';
import { nextProjectCell, projectCellInColumn, projectProgress } from './project.ts';
import { applyEdit, emptyWorld, isSolid, type EditCommand, type WorldState } from './state.ts';

const off = { region: WOODLAND, placeableMaterials: BASIC_MATERIAL_IDS, avatarBox: avatarBox([30.5, 2, 28.5]) };
const on = { ...off, activeProjects: [BRIDGE_PROJECT] };
let n = 0;
const place = (s: WorldState, cell: Vec3i, material = 'timber_deck', rotation: Rotation = 0): EditCommand => ({ type: 'place', commandId: `p${++n}`, expectedRevision: s.revision, cell, material, rotation });
const remove = (s: WorldState, cell: Vec3i): EditCommand => ({ type: 'remove', commandId: `p${++n}`, expectedRevision: s.revision, cell });
const cells = BRIDGE_PROJECT.ordered.map((p) => p.cell);

function buildAll(order: readonly Vec3i[] = cells): WorldState {
  let s = emptyWorld();
  for (const c of order) {
    const r = applyEdit(s, place(s, c), on);
    if (r.kind !== 'applied') throw new Error(`could not place ${cellKey(c)}: ${r.kind === 'rejected' ? r.reason : r.kind}`);
    s = r.state;
  }
  return s;
}

describe('bridge project (exact template)', () => {
  it('has 12 cells, 2 wide and 6 long, flush with the banks, all over water', () => {
    expect(cells).toHaveLength(12);
    expect(new Set(cells.map((c) => c[0])).size).toBe(2);
    expect(new Set(cells.map((c) => c[2])).size).toBe(6);
    for (const c of cells) expect(WOODLAND.waterColumns.has(columnKey(c[0], c[2]))).toBe(true);
  });

  it('refuses every project edit until the project is active', () => {
    const s = emptyWorld();
    const r = applyEdit(s, place(s, cells[0]!), off);
    expect(r).toMatchObject({ kind: 'rejected', reason: 'project_not_active' });
  });

  it('accepts only the required material, rotation and cells', () => {
    const s = emptyWorld();
    expect(applyEdit(s, place(s, cells[0]!, 'timber'), on)).toMatchObject({ kind: 'rejected', reason: 'wrong_material' });
    expect(applyEdit(s, place(s, cells[0]!, 'timber_deck', 90), on)).toMatchObject({ kind: 'rejected', reason: 'bad_rotation' });
    // in the project zone but not in the outline (one layer above the deck)
    const above: Vec3i = [cells[0]![0], cells[0]![1] + 1, cells[0]![2]];
    expect(applyEdit(s, place(s, above), on)).toMatchObject({ kind: 'rejected', reason: 'not_in_blueprint' });
    // deck planks never work on the personal plot
    expect(applyEdit(s, place(s, [5, 2, 5]), on)).toMatchObject({ kind: 'rejected', reason: 'unknown_material' });
  });

  it('progress is derived from real cells, in any order, and survives removal', () => {
    const reversed = [...cells].reverse();
    let s = buildAll(reversed);
    expect(projectProgress(BRIDGE_PROJECT, s)).toMatchObject({ placed: 12, total: 12, complete: true });
    expect(nextProjectCell(BRIDGE_PROJECT, s)).toBeNull();
    const r = applyEdit(s, remove(s, cells[4]!), on);
    expect(r.kind).toBe('applied');
    s = r.state;
    const p = projectProgress(BRIDGE_PROJECT, s);
    expect(p).toMatchObject({ placed: 11, complete: false });
    expect(p.matched).not.toContain(BRIDGE_PROJECT.ordered[4]!.componentId);
    expect(nextProjectCell(BRIDGE_PROJECT, s)?.componentId).toBe(BRIDGE_PROJECT.ordered[4]!.componentId);
  });

  it('suggests cells starting from the south bank', () => {
    const first = nextProjectCell(BRIDGE_PROJECT, emptyWorld())!;
    expect(first.cell[2]).toBe(Math.min(...cells.map((c) => c[2])));
    expect(projectCellInColumn(BRIDGE_PROJECT, first.cell[0], first.cell[2])?.componentId).toBe(first.componentId);
    expect(projectCellInColumn(BRIDGE_PROJECT, 5, 5)).toBeNull();
  });

  it('a placement is idempotent by command id and never double counts', () => {
    const s = emptyWorld();
    const cmd = place(s, cells[0]!);
    const a = applyEdit(s, cmd, on);
    expect(a.kind).toBe('applied');
    const b = applyEdit(a.state, cmd, on);
    expect(b.kind).toBe('duplicate');
    expect(projectProgress(BRIDGE_PROJECT, b.state).placed).toBe(1);
  });

  it('the finished deck is solid and walkable from bank to bank', () => {
    const s = buildAll();
    for (const c of cells) expect(isSolid(WOODLAND, s, c)).toBe(true);
    const world = { isSolid: (c: Vec3i) => isSolid(WOODLAND, s, c), isWaterColumn: (x: number, z: number) => WOODLAND.waterColumns.has(columnKey(x, z)), waterSurfaceY: WOODLAND.waterSurfaceY };
    const x = cells[0]![0] + 0.9;
    let a = initialAvatar([x, 2, 11.5], 0);
    const events = new Set<string>();
    const farBank = Math.max(...cells.map((c) => c[2])) + 1.5;
    let lowest = Infinity;
    for (let i = 0; i < 30 * 6 && a.pos[2] < farBank; i++) {
      const r = stepAvatar(world, a, { x: 0, z: 1, jump: false }, 1 / 30);
      a = r.state;
      lowest = Math.min(lowest, a.pos[1]);
      r.events.forEach((e) => events.add(e));
    }
    expect(events.has('rescued')).toBe(false);
    expect(a.pos[2]).toBeGreaterThanOrEqual(farBank);
    expect(lowest).toBeCloseTo(2, 5); // never dipped: the deck is flush with both banks
  });
});
