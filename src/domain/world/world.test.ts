import { describe, expect, it } from 'vitest';
import { BASIC_MATERIAL_IDS } from '../../content/materials.ts';
import { PLOT, WOODLAND } from '../../content/woodland.ts';
import { blueprintCells, deckMeetsBanks } from './blueprint.ts';
import { cellKey, chunkOf, parseCellKey, rotateOffset, ROTATIONS, type Vec3i } from './grid.ts';
import { terrainFaces } from './mesher.ts';
import { avatarBox, initialAvatar, stepAvatar, type MoveWorld } from './movement.ts';
import { columnKey, zoneAt, type Region } from './region.ts';
import { applyEdit, emptyWorld, isSolid, REJECT_TEXT, type EditCommand, type WorldState } from './state.ts';

const farAway = avatarBox([30.5, 2, 28.5]);
const ctx = { region: WOODLAND, placeableMaterials: BASIC_MATERIAL_IDS, avatarBox: farAway };
let n = 0;
const place = (s: WorldState, cell: Vec3i, material = 'timber'): Extract<EditCommand, { type: 'place' }> => ({ type: 'place', commandId: `c${++n}`, expectedRevision: s.revision, cell, material, rotation: 0 });
const remove = (s: WorldState, cell: Vec3i): EditCommand => ({ type: 'remove', commandId: `c${++n}`, expectedRevision: s.revision, cell });

describe('grid', () => {
  it('maps negative coordinates to chunks with floor division', () => {
    expect(chunkOf([-1, 0, 16])).toEqual({ chunk: [-1, 0, 1], local: [15, 0, 0] });
    expect(chunkOf([-16, -17, 15])).toEqual({ chunk: [-1, -2, 0], local: [0, 15, 15] });
  });
  it('rotations are integer, invertible and cycle after four', () => {
    const o: Vec3i = [1, 2, 3];
    let r = o;
    for (let i = 0; i < 4; i++) r = rotateOffset(r, 90);
    expect(r).toEqual(o);
    expect(rotateOffset(rotateOffset(o, 90), 270)).toEqual(o);
    for (const rot of ROTATIONS) expect(rotateOffset(o, rot).every(Number.isInteger)).toBe(true);
  });
  it('cell keys round trip', () => {
    expect(parseCellKey(cellKey([-3, 0, 12]))).toEqual([-3, 0, 12]);
    expect(() => parseCellKey('1,2')).toThrow();
  });
});

describe('woodland region and permissions', () => {
  it('resolves zones with protection winning and unzoned land as wilderness', () => {
    expect(zoneAt(WOODLAND, [5, 2, 5]).permission).toBe('personal_plot');
    expect(zoneAt(WOODLAND, [17, 1, 15]).permission).toBe('community_project');
    expect(zoneAt(WOODLAND, [5, 1, 15]).permission).toBe('protected');
    expect(zoneAt(WOODLAND, [14, 2, 5]).permission).toBe('wilderness');
    expect(zoneAt(WOODLAND, [-1, 2, 5]).permission).toBe('out_of_bounds');
    expect(zoneAt(WOODLAND, [5, 99, 5]).permission).toBe('out_of_bounds');
    const overlap: Region = { ...WOODLAND, zones: [...WOODLAND.zones, { id: 'x', kind: 'protected', min: [3, 2, 2], max: [3, 2, 2] }] };
    expect(zoneAt(overlap, [3, 2, 2]).permission).toBe('protected');
  });
  it('bridge gap is exactly 12 empty cells flush with both banks', () => {
    const cells = blueprintCells(WOODLAND.bridge);
    expect(new Set(cells.map(cellKey)).size).toBe(12);
    for (const c of cells) expect(isSolid(WOODLAND, emptyWorld(), c)).toBe(false);
    expect(deckMeetsBanks(WOODLAND, WOODLAND.bridge)).toBe(true);
  });
});

describe('edit commands', () => {
  it('places a block on the plot, makes it solid, and removes it', () => {
    const s0 = emptyWorld();
    const r1 = applyEdit(s0, place(s0, [5, 2, 5]), ctx);
    expect(r1.kind).toBe('applied');
    if (r1.kind !== 'applied') return;
    expect(r1.state.revision).toBe(1);
    expect(isSolid(WOODLAND, r1.state, [5, 2, 5])).toBe(true);
    expect(r1.events).toEqual([{ type: 'block_placed', cell: [5, 2, 5], material: 'timber' }]);
    const r2 = applyEdit(r1.state, remove(r1.state, [5, 2, 5]), ctx);
    expect(r2.kind === 'applied' && isSolid(WOODLAND, r2.state, [5, 2, 5])).toBe(false);
  });
  it('allows stacking and floating fantasy blocks within the plot height', () => {
    let s = emptyWorld();
    for (const y of [2, 3, 9]) {
      const r = applyEdit(s, place(s, [4, y, 4]), ctx);
      expect(r.kind).toBe('applied');
      if (r.kind === 'applied') s = r.state;
    }
    expect(applyEdit(s, place(s, [4, 10, 4]), ctx)).toMatchObject({ kind: 'rejected', reason: 'not_buildable' });
  });
  it.each<[Vec3i, string]>([
    [[17, 1, 15], 'project_not_active'],
    [[5, 1, 15], 'protected'],
    [[22, 2, 7], 'protected'],
    [[14, 2, 5], 'not_buildable'],
    [[-1, 2, 5], 'out_of_bounds'],
    [[5, 1, 5], 'not_buildable'],
  ])('rejects %j as %s without changing state', (cell, reason) => {
    const s = emptyWorld();
    const r = applyEdit(s, place(s, cell), ctx);
    expect(r).toMatchObject({ kind: 'rejected', reason });
    expect(r.state).toBe(s);
    expect(REJECT_TEXT[reason as keyof typeof REJECT_TEXT]).toBeTruthy();
  });
  it('rejects occupied cells, the avatar cell, unknown/quest materials, fractional cells, and removing terrain', () => {
    let s = emptyWorld();
    const r = applyEdit(s, place(s, [6, 2, 6]), ctx);
    if (r.kind === 'applied') s = r.state;
    expect(applyEdit(s, place(s, [6, 2, 6]), ctx)).toMatchObject({ reason: 'occupied' });
    expect(applyEdit(s, place(s, [7, 2, 7]), { ...ctx, avatarBox: avatarBox([7.5, 2, 7.5]) })).toMatchObject({ reason: 'overlaps_avatar' });
    expect(applyEdit(s, place(s, [7, 2, 7], 'gold'), ctx)).toMatchObject({ reason: 'unknown_material' });
    expect(applyEdit(s, place(s, [7, 2, 7], 'timber_deck'), ctx)).toMatchObject({ reason: 'unknown_material' });
    expect(applyEdit(s, { ...place(s, [7, 2, 7]), rotation: 45 as 0 }, ctx)).toMatchObject({ reason: 'bad_rotation' });
    expect(applyEdit(s, place(s, [7.5, 2, 7] as unknown as Vec3i), ctx)).toMatchObject({ reason: 'invalid_cell' });
    expect(applyEdit(s, remove(s, [5, 1, 5]), ctx)).toMatchObject({ reason: 'not_buildable' });
    expect(applyEdit(s, remove(s, [7, 2, 7]), ctx)).toMatchObject({ reason: 'nothing_to_remove' });
  });
  it('is idempotent on replayed command ids and rejects stale revisions', () => {
    const s0 = emptyWorld();
    const cmd = place(s0, [8, 2, 8]);
    const r1 = applyEdit(s0, cmd, ctx);
    if (r1.kind !== 'applied') throw new Error('expected applied');
    expect(applyEdit(r1.state, cmd, ctx)).toMatchObject({ kind: 'duplicate', state: r1.state });
    expect(applyEdit(r1.state, place(s0, [9, 2, 8]), ctx)).toMatchObject({ kind: 'rejected', reason: 'stale_revision' });
  });
});

describe('terrain visible faces', () => {
  const tiny = (heights: number[]): Region => ({
    ...WOODLAND, size: [2, 8, 1], heights, waterColumns: new Set(), scenerySolids: new Set(), zones: [],
  });
  const rules = { isPlot: () => false, isPath: () => false };
  it('a single column of height 1 shows top + 4 sides per layer (bedrock + 1), no bottoms', () => {
    const r: Region = { ...tiny([1]), size: [1, 8, 1] };
    const faces = terrainFaces(r, rules);
    // layers y=-1 and y=0: 4 sides each, plus one top
    expect(faces.length).toBe(9);
    expect(faces.filter((f) => f.dir === 'py')).toHaveLength(1);
  });
  it('shared faces between adjacent columns are culled', () => {
    const faces = terrainFaces(tiny([1, 1]), rules);
    // two columns, 2 layers: tops 2, outer sides per layer 6 → 12 + 2 = 14
    expect(faces.length).toBe(14);
  });
  it('a step exposes the taller column side', () => {
    const faces = terrainFaces(tiny([1, 2]), rules);
    expect(faces.some((f) => f.cell[0] === 1 && f.cell[1] === 1 && f.dir === 'nx')).toBe(true);
  });
  it('woodland meshes without hidden interior faces', () => {
    const faces = terrainFaces(WOODLAND, { isPlot: (x, z) => x >= PLOT.min[0] && x <= PLOT.max[0] && z >= PLOT.min[2] && z <= PLOT.max[2], isPath: () => false });
    const keys = new Set(faces.map((f) => `${cellKey(f.cell)}:${f.dir}`));
    expect(keys.size).toBe(faces.length);
    expect(faces.filter((f) => f.surface === 'plot')).toHaveLength(64);
  });
});

describe('avatar movement and collision', () => {
  const worldFor = (s: WorldState): MoveWorld => ({
    isSolid: (c) => isSolid(WOODLAND, s, c),
    isWaterColumn: (x, z) => WOODLAND.waterColumns.has(columnKey(x, z)),
    waterSurfaceY: WOODLAND.waterSurfaceY,
  });
  const walk = (w: MoveWorld, from: readonly [number, number, number], dir: [number, number], seconds: number, jump: false | 'once' | 'repeat' = false) => {
    let a = initialAvatar(from);
    const events: string[] = [];
    let maxZ = a.pos[2];
    let maxY = a.pos[1];
    for (let t = 0; t < seconds * 30; t++) {
      const r = stepAvatar(w, a, { x: dir[0], z: dir[1], jump: jump === 'repeat' ? t % 15 === 0 : jump === 'once' && t === 0 }, 1 / 30);
      a = r.state;
      events.push(...r.events);
      maxZ = Math.max(maxZ, a.pos[2]);
      maxY = Math.max(maxY, a.pos[1]);
      if (r.events.includes('rescued')) break;
    }
    return { a, events, maxZ, maxY };
  };
  it('walks on flat ground and stays on the surface', () => {
    const { a } = walk(worldFor(emptyWorld()), [6.5, 2, 5.5], [1, 0], 0.5);
    expect(a.pos[0]).toBeCloseTo(6.5 + 4.2 * 0.5, 1);
    expect(a.pos[1]).toBe(2);
    expect(a.onGround).toBe(true);
  });
  it('a placed block blocks movement only once a 2-high wall, and is stepped onto when 1 high', () => {
    let s = emptyWorld();
    for (const cell of [[8, 2, 5], [8, 2, 6]] as Vec3i[]) {
      const r = applyEdit(s, place(s, cell), ctx);
      if (r.kind === 'applied') s = r.state;
    }
    const stepUp = walk(worldFor(s), [6.5, 2, 5.5], [1, 0], 0.5);
    expect(stepUp.a.pos[1]).toBe(3); // climbed onto the block
    const r = applyEdit(s, place(s, [8, 3, 6]), ctx);
    if (r.kind === 'applied') s = r.state;
    const wall = walk(worldFor(s), [6.5, 2, 6.5], [1, 0], 1);
    expect(wall.a.pos[0]).toBeLessThanOrEqual(8 - 0.3 + 1e-3);
    expect(wall.a.pos[1]).toBe(2);
  });
  it('removing the block clears its collision', () => {
    let s = emptyWorld();
    const r1 = applyEdit(s, place(s, [8, 2, 5]), ctx);
    if (r1.kind === 'applied') s = r1.state;
    const r2 = applyEdit(s, place(s, [8, 3, 5]), ctx);
    if (r2.kind === 'applied') s = r2.state;
    expect(walk(worldFor(s), [6.5, 2, 5.5], [1, 0], 1).a.pos[0]).toBeLessThan(8);
    for (const c of [[8, 2, 5], [8, 3, 5]] as Vec3i[]) {
      const r = applyEdit(s, remove(s, c), ctx);
      if (r.kind === 'applied') s = r.state;
    }
    expect(walk(worldFor(s), [6.5, 2, 5.5], [1, 0], 1).a.pos[0]).toBeGreaterThan(9);
  });
  it('jumps and lands back on the ground', () => {
    const { a, events } = walk(worldFor(emptyWorld()), [6.5, 2, 5.5], [0, 0], 1.5, 'once');
    expect(events).toContain('jumped');
    expect(events).toContain('landed');
    expect(a.pos[1]).toBe(2);
  });
  it('does not tunnel through a block even with a huge frame time', () => {
    let s = emptyWorld();
    for (const y of [2, 3]) {
      const r = applyEdit(s, place(s, [8, y, 5]), ctx);
      if (r.kind === 'applied') s = r.state;
    }
    const r = stepAvatar(worldFor(s), initialAvatar([6.5, 2, 5.5]), { x: 1, z: 0, jump: false }, 2);
    expect(r.state.pos[0]).toBeLessThan(8);
  });
  it('walking into the stream rescues the avatar to the last safe ground', () => {
    const { a, events } = walk(worldFor(emptyWorld()), [10.5, 2, 11.5], [0, 1], 1.5);
    expect(events).toContain('rescued');
    expect(a.pos[2]).toBeLessThan(13);
    expect(a.pos[1]).toBe(2);
  });
  it('cannot cross the stream: north bank is unreachable before the bridge exists', () => {
    // keep jumping toward the far bank: the 6-cell stream is wider than a jump
    const { events, maxZ } = walk(worldFor(emptyWorld()), [17.5, 2, 11.5], [0, 1], 4, 'repeat');
    expect(events).toContain('rescued');
    expect(maxZ).toBeLessThan(19);
  });
});
