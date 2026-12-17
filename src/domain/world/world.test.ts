import { describe, expect, it } from 'vitest';
import { BASIC_MATERIAL_IDS } from '../../content/materials.ts';
import { BANK, CORE, MILL_HUT, ORIGIN_X, PLANK_STACK, PLOT, RIM, STREAM_MAX_Z, TREES, WATERWORKS, WOODLAND, isBedColumn, isMeadowColumn, surfaceAt } from '../../content/woodland.ts';
import { STORY } from '../../content/story.ts';
import { BRIDGE_PROJECT } from '../../content/projects.ts';
import { blueprintCells, deckMeetsBanks } from './blueprint.ts';
import { cellKey, chunkOf, parseCellKey, rotateOffset, ROTATIONS, type Vec3i } from './grid.ts';
import { terrainFaces } from './mesher.ts';
import { avatarBox, initialAvatar, stepAvatar, type MoveWorld } from './movement.ts';
import { columnKey, forEachColumn, groundHeight, inBoundsXZ, zoneAt, type Region } from './region.ts';
import { applyEdit, blocksMovement, emptyWorld, isSolid, REJECT_TEXT, solidSpan, type EditCommand, type WorldState } from './state.ts';
import type { ShapeId } from './shapes.ts';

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
    expect(zoneAt(WOODLAND, [ORIGIN_X - 1, 2, 5]).permission).toBe('out_of_bounds');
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
    for (const y of [2, 3, 9, 23]) {
      const r = applyEdit(s, place(s, [4, y, 4]), ctx);
      expect(r.kind).toBe('applied');
      if (r.kind === 'applied') s = r.state;
    }
    // tall builds reach the top of the world, and no further
    expect(applyEdit(s, place(s, [4, 24, 4]), ctx)).toMatchObject({ kind: 'rejected', reason: 'out_of_bounds' });
    // the far corner of the builder's meadow is buildable too
    expect(applyEdit(s, place(s, [-15, 2, -15]), ctx).kind).toBe('applied');
  });
  it.each<[Vec3i, string]>([
    [[17, 1, 15], 'project_not_active'],
    [[5, 1, 15], 'protected'],
    [[22, 2, 7], 'protected'],
    [[14, 2, 5], 'not_buildable'],
    [[ORIGIN_X - 1, 2, 5], 'out_of_bounds'],
    [[12, 2, 2], 'not_buildable'], // the village, between the meadow and the crossing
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
    expect(applyEdit(s, place(s, [7, 2, 7], 'moon_cheese'), ctx)).toMatchObject({ reason: 'unknown_material' });
    expect(applyEdit(s, place(s, [7, 2, 7], 'timber_deck'), ctx)).toMatchObject({ reason: 'unknown_material' });
    expect(applyEdit(s, { ...place(s, [7, 2, 7]), rotation: 45 as 0 }, ctx)).toMatchObject({ reason: 'bad_rotation' });
    expect(applyEdit(s, place(s, [7.5, 2, 7] as unknown as Vec3i), ctx)).toMatchObject({ reason: 'invalid_cell' });
    expect(applyEdit(s, remove(s, [5, 1, 5]), ctx)).toMatchObject({ reason: 'not_buildable' });
    expect(applyEdit(s, remove(s, [7, 2, 7]), ctx)).toMatchObject({ reason: 'nothing_to_remove' });
  });
  it('places any piece in any palette colour, paints it later, and refuses unknown pieces and colours', () => {
    const pal = { ...ctx, palette: new Set(['cherry', 'navy']) };
    let s = emptyWorld();
    const stairs = applyEdit(s, { ...place(s, [6, 2, 6], 'brick'), shape: 'stairs', color: 'cherry', rotation: 90 }, pal);
    expect(stairs.kind).toBe('applied');
    if (stairs.kind !== 'applied') return;
    s = stairs.state;
    expect(s.edits.get('6,2,6')).toEqual({ material: 'brick', rotation: 90, shape: 'stairs', color: 'cherry' });
    const painted = applyEdit(s, { type: 'paint', commandId: `c${++n}`, expectedRevision: s.revision, cell: [6, 2, 6], material: 'marble', color: 'navy' }, pal);
    expect(painted.kind).toBe('applied');
    if (painted.kind !== 'applied') return;
    // painting keeps the piece and its turn
    expect(painted.state.edits.get('6,2,6')).toEqual({ material: 'marble', rotation: 90, shape: 'stairs', color: 'navy' });
    s = painted.state;
    expect(applyEdit(s, { ...place(s, [7, 2, 7]), shape: 'rocket' as 'cube' }, pal)).toMatchObject({ reason: 'unknown_shape' });
    expect(applyEdit(s, { ...place(s, [7, 2, 7]), color: 'neon' }, pal)).toMatchObject({ reason: 'unknown_color' });
    expect(applyEdit(s, { ...place(s, [7, 2, 7]), color: '#ABCDEF' }, pal)).toMatchObject({ reason: 'unknown_color' });
    // any colour the explorer mixes ('#rrggbb') is fine
    const mixed = applyEdit(s, { ...place(s, [7, 2, 7]), color: '#abcdef' }, pal);
    expect(mixed.kind === 'applied' && mixed.state.edits.get('7,2,7')?.color).toBe('#abcdef');
    expect(applyEdit(s, { type: 'paint', commandId: `c${++n}`, expectedRevision: s.revision, cell: [7, 2, 7], material: 'timber', color: null }, pal)).toMatchObject({ reason: 'nothing_to_paint' });
    // a flower can go right where the explorer stands; a block cannot
    const here = { ...pal, avatarBox: avatarBox([7.5, 2, 7.5]) };
    expect(applyEdit(s, { ...place(s, [7, 2, 7]), shape: 'flower' }, here).kind).toBe('applied');
    expect(applyEdit(s, place(s, [7, 2, 7]), here)).toMatchObject({ reason: 'overlaps_avatar' });
  });
  it('the deck repair takes only plain, unpainted planks', () => {
    const deck = { ...ctx, activeProjects: [BRIDGE_PROJECT], palette: new Set(['cherry']) };
    const s = emptyWorld();
    const cell = BRIDGE_PROJECT.ordered[0]!.cell;
    expect(applyEdit(s, { ...place(s, cell, 'timber_deck'), color: 'cherry' }, deck)).toMatchObject({ reason: 'wrong_material' });
    expect(applyEdit(s, { ...place(s, cell, 'timber_deck'), shape: 'slab' }, deck)).toMatchObject({ reason: 'wrong_material' });
    const laid = applyEdit(s, place(s, cell, 'timber_deck'), deck);
    expect(laid.kind).toBe('applied');
    if (laid.kind !== 'applied') return;
    expect(applyEdit(laid.state, { type: 'paint', commandId: `c${++n}`, expectedRevision: laid.state.revision, cell, material: 'timber', color: null }, deck)).toMatchObject({ reason: 'not_paintable' });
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
    ...WOODLAND, size: [2, 8, 1], origin: [0, 0], heights, waterColumns: new Set(), scenerySolids: new Set(), zones: [],
  });
  const rules = { top: () => 'grass' as const };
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
    const faces = terrainFaces(WOODLAND, { top: (x, z) => (isMeadowColumn(x, z) ? 'meadow' : 'grass') });
    const keys = new Set(faces.map((f) => `${cellKey(f.cell)}:${f.dir}`));
    expect(keys.size).toBe(faces.length);
    expect(faces.filter((f) => f.surface === 'meadow')).toHaveLength(26 * 25);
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
  const piecesWorld = (s: WorldState): MoveWorld => ({
    isSolid: (c) => blocksMovement(WOODLAND, s, c),
    span: (c) => solidSpan(s, c),
    isWaterColumn: (x, z) => WOODLAND.waterColumns.has(columnKey(x, z)),
    waterSurfaceY: WOODLAND.waterSurfaceY,
  });
  const build = (pieces: [Vec3i, ShapeId][]): WorldState => {
    let s = emptyWorld();
    for (const [cell, shape] of pieces) {
      const r = applyEdit(s, { ...place(s, cell), shape }, ctx);
      if (r.kind !== 'applied') throw new Error(`${shape} ${r.kind}`);
      s = r.state;
    }
    return s;
  };
  it('half slabs are walked onto half a step up, and stood on at their real height', () => {
    const s = build([[[8, 2, 5], 'slab'], [[9, 2, 5], 'cube'], [[10, 2, 5], 'slab']]);
    // up the half step, up again onto the full block: a gentle staircase
    const w = piecesWorld(s);
    const { a: up, maxY } = walk(w, [6.5, 2, 5.5], [1, 0], 1.0);
    expect(maxY).toBeCloseTo(3, 5);
    expect(up.pos[0]).toBeGreaterThan(10);
    const { a } = walk(w, up.pos, [0, 0], 0.6); // settle
    expect(a.pos[1]).toBeCloseTo(2.5, 5); // back down onto the far slab, half a cell up
    expect(a.onGround).toBe(true);
  });
  it('flowers, rugs and open doors can be walked through; a high half block one cell up is walked under', () => {
    const s = build([[[8, 2, 5], 'flower'], [[9, 2, 5], 'rug'], [[10, 2, 5], 'door']]);
    const { a } = walk(piecesWorld(s), [6.5, 2, 5.5], [1, 0], 1.2);
    expect(a.pos[0]).toBeGreaterThan(11.2);
    expect(a.pos[1]).toBe(2);
    const roof = build([[[8, 3, 7], 'slab_top'], [[9, 3, 7], 'slab_top']]);
    const under = walk(piecesWorld(roof), [6.5, 2, 7.5], [1, 0], 1.2);
    expect(under.a.pos[0]).toBeGreaterThan(10.5);
    expect(under.maxY).toBe(2);
  });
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

describe('the bigger woodland: open to look at, linear to play', () => {
  /** the first prototype's ground, as it was (the core must not change) */
  const oldHeight = (x: number, z: number): number => {
    if (z >= 13 && z <= 18) return 0;
    if (x >= 27 && x <= 30 && z >= 3 && z <= 6) return x >= 28 && x <= 29 && z >= 4 && z <= 5 ? 4 : 3;
    if (z >= 29) return 4;
    if (z >= 26) return 3;
    return 2;
  };

  /** where the explorer can stand in each column (null: no standing room or deep water) */
  const standY = (s: WorldState, x: number, z: number): number | null => {
    if (!inBoundsXZ(WOODLAND, x, z)) return null;
    let y = WOODLAND.size[1] + 1;
    while (y > -1 && !isSolid(WOODLAND, s, [x, y - 1, z])) y--;
    if (isSolid(WOODLAND, s, [x, y, z])) return null;
    if (WOODLAND.waterColumns.has(columnKey(x, z)) && y <= WOODLAND.waterSurfaceY) return null;
    return y;
  };
  /** every column reachable on foot from spawn (steps up of at most one cell, any drop) */
  const reachable = (s: WorldState): Set<string> => {
    const start: [number, number] = [Math.floor(WOODLAND.spawn[0]), Math.floor(WOODLAND.spawn[2])];
    const seen = new Set([columnKey(...start)]);
    const queue = [start];
    while (queue.length) {
      const [x, z] = queue.pop()!;
      const y = standY(s, x, z)!;
      for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]] as const) {
        const k = columnKey(nx, nz);
        if (seen.has(k)) continue;
        const ny = standY(s, nx, nz);
        if (ny === null || ny - y > 1) continue;
        seen.add(k);
        queue.push([nx, nz]);
      }
    }
    return seen;
  };
  const withDeck = (): WorldState => {
    let s = emptyWorld();
    for (const c of blueprintCells(WOODLAND.bridge)) {
      const r = applyEdit(s, { type: 'place', commandId: `deck${c.join()}`, expectedRevision: s.revision, cell: c, material: 'timber_deck', rotation: 0 }, { ...ctx, activeProjects: [BRIDGE_PROJECT] });
      if (r.kind !== 'applied') throw new Error(`deck ${r.kind}`);
      s = r.state;
    }
    return s;
  };

  it('is about ten times the first map', () => {
    const area = WOODLAND.size[0] * WOODLAND.size[2];
    expect(area / (36 * 32)).toBeGreaterThanOrEqual(10);
  });

  it('keeps the first map exactly: same ground everywhere in the core', () => {
    for (let z = CORE.min[1]; z <= CORE.max[1]; z++) for (let x = CORE.min[0]; x <= CORE.max[0]; x++) expect(groundHeight(WOODLAND, x, z)).toBe(oldHeight(x, z));
  });

  it('the stream crosses the whole region: before the deck is built, nothing north of it can be reached', () => {
    // (it runs into the rock at the very edge of the world)
    for (let x = WOODLAND.origin[0] + 2; x < WOODLAND.origin[0] + WOODLAND.size[0] - 2; x++) {
      for (let z = 13; z <= 18; z++) expect(WOODLAND.waterColumns.has(columnKey(x, z))).toBe(true);
    }
    const before = reachable(emptyWorld());
    expect([...before].some((k) => Number(k.split(',')[1]) > 18)).toBe(false);
    // with the deck in, the far bank opens up (the crossing is the one way over)
    const after = reachable(withDeck());
    expect(after.has(columnKey(17, 20))).toBe(true);
    expect([...after].filter((k) => Number(k.split(',')[1]) > 18).length).toBeGreaterThan(1500);
  });

  it('every story place and the plank stack can be walked to from spawn (across the stream once the deck is laid)', () => {
    const before = reachable(emptyWorld());
    const after = reachable(withDeck());
    const near = (r: ReadonlySet<string>, x: number, z: number, radius: number) => [...r].some((k) => {
      const [cx, cz] = k.split(',').map(Number) as [number, number];
      return Math.hypot(cx + 0.5 - x, cz + 0.5 - z) <= radius;
    });
    // the wheel, its gardens and tank are across the stream: the second quest waits for the crossing
    const across = (z: number) => z > STREAM_MAX_Z;
    const check = (id: string, at: readonly number[], radius: number) => expect(near(across(at[2]!) ? after : before, at[0]!, at[2]!, radius), id).toBe(true);
    for (const n of STORY.npcs) {
      check(n.id, n.position, n.talkRadius);
      for (const st of n.stations) check(`${n.id} from ${st.flag}`, st.position, n.talkRadius);
    }
    for (const p of STORY.inspectables) check(p.id, p.position, p.radius);
    expect(near(before, PLANK_STACK.x + 0.5, PLANK_STACK.z + 0.5, 1.3)).toBe(true);
  });

  it('by the wheel: the mill hut, the tank, the raised channel and the troughs are solid; the garden beds are open ground', () => {
    const solid = (x: number, y: number, z: number) => isSolid(WOODLAND, emptyWorld(), [x, y, z]);
    for (let x = MILL_HUT.min[0]; x <= MILL_HUT.max[0]; x++) for (let z = MILL_HUT.min[1]; z <= MILL_HUT.max[1]; z++) expect(solid(x, BANK, z) && solid(x, BANK + 1, z), `hut ${x},${z}`).toBe(true);
    const { tank, flume, troughs, troughZ } = WATERWORKS;
    for (let x = tank.min[0]; x <= tank.max[0]; x++) for (let z = tank.min[1]; z <= tank.max[1]; z++) expect(solid(x, BANK + 2, z), `tank ${x},${z}`).toBe(true);
    // the channel runs overhead: there is room to walk under it, not to jump into it
    for (let x = flume.x0; x <= flume.x1; x++) expect([solid(x, BANK, flume.z), solid(x, BANK + 1, flume.z)]).toEqual([false, true]);
    // troughs are two cells high: the explorer walks round them, never steps up into one
    for (const t of troughs) for (const x of [t.x, t.x + 1]) expect([solid(x, BANK, troughZ), solid(x, BANK + 1, troughZ)]).toEqual([true, true]);
    let beds = 0;
    for (let x = 30; x <= 42; x++) {
      for (let z = 20; z <= 24; z++) {
        if (!isBedColumn(x, z)) continue;
        beds += 1;
        expect(surfaceAt(x, z)).toBe('soil');
        expect(solid(x, BANK, z) || solid(x, BANK + 1, z), `bed ${x},${z}`).toBe(false);
      }
    }
    expect(beds).toBe(12); // three beds of 2 × 2
    // nothing wild grows in the compound
    for (const [x, z] of TREES) expect(x >= WATERWORKS.clear.min[0] && x <= WATERWORKS.clear.max[0] && z >= WATERWORKS.clear.min[1] && z <= WATERWORKS.clear.max[1] && !(x === 27 && z === 21) && !(x === 31 && z === 25) && !(x === 38 && z === 25), `tree ${x},${z}`).toBe(false);
  });

  it('the rim of cliffs closes the world: it can be seen but never climbed', () => {
    const r = reachable(withDeck());
    const edge = (x: number, z: number) => Math.min(x - WOODLAND.origin[0], WOODLAND.origin[0] + WOODLAND.size[0] - 1 - x, z - WOODLAND.origin[1], WOODLAND.origin[1] + WOODLAND.size[2] - 1 - z);
    expect([...r].some((k) => edge(...(k.split(',').map(Number) as [number, number])) < RIM)).toBe(false);
    // and there is a lot to walk around in: several times the first map
    expect(r.size).toBeGreaterThan(5 * 36 * 32);
  });

  it('new ground never steps more than one cell, so every hill can be climbed', () => {
    forEachColumn(WOODLAND, (x, z) => {
      const e = Math.min(x - WOODLAND.origin[0], WOODLAND.origin[0] + WOODLAND.size[0] - 1 - x, z - WOODLAND.origin[1], WOODLAND.origin[1] + WOODLAND.size[2] - 1 - z);
      if (e < RIM || WOODLAND.waterColumns.has(columnKey(x, z))) return;
      for (const [nx, nz] of [[x + 1, z], [x, z + 1]] as const) {
        const ne = Math.min(nx - WOODLAND.origin[0], WOODLAND.origin[0] + WOODLAND.size[0] - 1 - nx, nz - WOODLAND.origin[1], WOODLAND.origin[1] + WOODLAND.size[2] - 1 - nz);
        if (ne < RIM || WOODLAND.waterColumns.has(columnKey(nx, nz))) continue;
        expect(Math.abs(groundHeight(WOODLAND, x, z) - groundHeight(WOODLAND, nx, nz)), `${x},${z} → ${nx},${nz}`).toBeLessThanOrEqual(1);
      }
    });
  });

  it("the builder's meadow is ten times the old plot, flat, open, and holds the old plot", () => {
    const cols = (PLOT.max[0] - PLOT.min[0] + 1) * (PLOT.max[2] - PLOT.min[2] + 1);
    expect(cols).toBeGreaterThanOrEqual(640);
    for (let x = 3; x <= 10; x++) for (let z = 2; z <= 9; z++) expect(isMeadowColumn(x, z)).toBe(true);
    for (let x = PLOT.min[0]; x <= PLOT.max[0]; x++) {
      for (let z = PLOT.min[2]; z <= PLOT.max[2]; z++) {
        expect(groundHeight(WOODLAND, x, z)).toBe(BANK);
        for (let y = BANK; y < BANK + 4; y++) expect(isSolid(WOODLAND, emptyWorld(), [x, y, z])).toBe(false);
      }
    }
  });

  it('trees stand on dry land, off the paths and the meadow, and the core keeps only its own', () => {
    const cols = new Set<string>();
    for (const [x, z] of TREES) {
      const k = columnKey(x, z);
      expect(cols.has(k)).toBe(false);
      cols.add(k);
      expect(WOODLAND.waterColumns.has(k)).toBe(false);
      expect(isMeadowColumn(x, z)).toBe(false);
    }
    expect(TREES.length).toBeGreaterThan(250);
    // 22 first authored; one moved out of the core to make room for the gardens by the wheel
    expect(TREES.filter(([x, z]) => x >= CORE.min[0] && x <= CORE.max[0] && z >= CORE.min[1] && z <= CORE.max[1])).toHaveLength(20);
  });
});
