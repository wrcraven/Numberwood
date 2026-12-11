import { describe, expect, it } from 'vitest';
import { BASIC_MATERIAL_IDS } from '../../content/materials.ts';
import { BRIDGE_PROJECT } from '../../content/projects.ts';
import { WOODLAND } from '../../content/woodland.ts';
import { bumpsStack, CARRY_CAPACITY, farEndCells, layTarget, nextSpot, pickUpCount, railCells, readySpots, stackCount } from './carry.ts';
import { cellKey, type Vec3i } from './grid.ts';
import { avatarBox } from './movement.ts';
import { applyEdit, emptyWorld, type WorldState } from './state.ts';

const ctx = { region: WOODLAND, placeableMaterials: BASIC_MATERIAL_IDS, avatarBox: avatarBox([30.5, 2, 28.5]), activeProjects: [BRIDGE_PROJECT] };
let n = 0;
function lay(s: WorldState, cell: Vec3i): WorldState {
  const r = applyEdit(s, { type: 'place', commandId: `c${++n}`, expectedRevision: s.revision, cell, material: 'timber_deck', rotation: 0 }, ctx);
  if (r.kind !== 'applied') throw new Error('not applied');
  return r.state;
}
const keys = (cells: { cell: Vec3i }[]) => cells.map((p) => p.cell.join(',')).sort();

describe('carrying deck planks', () => {
  it('one trip carries one row of the plan; the stack holds what is neither laid nor carried', () => {
    expect(CARRY_CAPACITY).toBe(6); // 2 rows of 6: two trips
    let s = emptyWorld();
    expect(stackCount(BRIDGE_PROJECT, s, 0)).toBe(12);
    expect(pickUpCount(0, 12)).toBe(6);
    expect(pickUpCount(4, 12)).toBe(2);
    expect(pickUpCount(6, 12)).toBe(0);
    expect(pickUpCount(0, 2)).toBe(2);
    s = lay(s, BRIDGE_PROJECT.ordered[0]!.cell);
    expect(stackCount(BRIDGE_PROJECT, s, 3)).toBe(8);
    // carrying more than exists can never make the stack negative
    expect(stackCount(BRIDGE_PROJECT, s, 20)).toBe(0);
  });

  it('the deck grows from the bank: only bank-row spots and spots beside a laid plank are ready', () => {
    let s = emptyWorld();
    expect(keys(readySpots(BRIDGE_PROJECT, s))).toEqual(['17,1,13', '18,1,13']);
    s = lay(s, [17, 1, 13]);
    expect(keys(readySpots(BRIDGE_PROJECT, s))).toEqual(['17,1,14', '18,1,13']);
    s = lay(s, [17, 1, 14]);
    expect(keys(readySpots(BRIDGE_PROJECT, s))).toEqual(['17,1,15', '18,1,13', '18,1,14']);
  });

  it('walking from the bank into the gap lays the plank straight ahead; walking on keeps laying the same row', () => {
    let s = emptyWorld();
    const t1 = layTarget(BRIDGE_PROJECT, s, [17.5, 2, 12.7], { x: 0, z: 1 });
    expect(t1?.cell).toEqual([17, 1, 13]);
    s = lay(s, t1!.cell);
    // standing on the new plank, the next one in the row is ahead (the guide leads there too)
    expect(layTarget(BRIDGE_PROJECT, s, [17.5, 2, 13.7], { x: 0, z: 1 })?.cell).toEqual([17, 1, 14]);
    expect(nextSpot(BRIDGE_PROJECT, s, { x: 17.5, z: 13.7 })?.cell).toEqual([17, 1, 14]);
    // turning toward the other row lays there instead: the plank goes where the explorer walks
    expect(layTarget(BRIDGE_PROJECT, s, [17.5, 2, 13.5], { x: 1, z: 0 })?.cell).toEqual([18, 1, 13]);
    // heading diagonally from the bank picks the spot most squarely ahead
    expect(layTarget(BRIDGE_PROJECT, emptyWorld(), [17.5, 2, 12.7], { x: 0.7, z: 0.7 })?.cell).toEqual([18, 1, 13]);
  });

  it('nothing is laid when standing still, facing away, too far, at the wrong height, or out past the deck', () => {
    const s = emptyWorld();
    expect(layTarget(BRIDGE_PROJECT, s, [17.5, 2, 12.7], { x: 0, z: 0 })).toBeNull();
    expect(layTarget(BRIDGE_PROJECT, s, [17.5, 2, 12.7], { x: 0, z: -1 })).toBeNull();
    expect(layTarget(BRIDGE_PROJECT, s, [17.5, 2, 9.5], { x: 0, z: 1 })).toBeNull();
    expect(layTarget(BRIDGE_PROJECT, s, [17.5, 4, 12.7], { x: 0, z: 1 })).toBeNull();
    // a spot in the middle of the gap is not ready until a plank beside it is laid
    expect(layTarget(BRIDGE_PROJECT, s, [17.5, 2, 15.7], { x: 0, z: 1 })).toBeNull();
  });

  it('every plank ends up in an outline spot touching the deck, whichever way the explorer goes', () => {
    // a wandering pattern: zig-zag between the rows, pushing ahead each time
    let s = emptyWorld();
    for (let i = 0; i < 12; i++) {
      const ready = readySpots(BRIDGE_PROJECT, s);
      const p = ready[i % ready.length]!;
      const feet: [number, number, number] = [p.cell[0] + 0.5, 2, p.cell[2] - 0.3];
      const t = layTarget(BRIDGE_PROJECT, s, feet, { x: 0, z: 1 });
      expect(t).not.toBeNull();
      expect(BRIDGE_PROJECT.byKey.has(cellKey(t!.cell))).toBe(true);
      s = lay(s, t!.cell);
    }
    expect(readySpots(BRIDGE_PROJECT, s)).toEqual([]);
    expect(nextSpot(BRIDGE_PROJECT, s, { x: 17, z: 12 })).toBeNull();
  });

  it('the guide finishes the row the explorer is in before the other one', () => {
    let s = emptyWorld();
    for (const z of [13, 14, 15]) s = lay(s, [17, 1, z]);
    expect(nextSpot(BRIDGE_PROJECT, s, { x: 17.5, z: 15.5 })?.cell).toEqual([17, 1, 16]);
    for (const z of [16, 17, 18]) s = lay(s, [17, 1, z]);
    // row one is done: from its far end the nearest open spot of the other row is right beside
    expect(nextSpot(BRIDGE_PROJECT, s, { x: 17.5, z: 18.5 })?.cell).toEqual([18, 1, 18]);
    // back at the bank with new planks, the other row starts at the bank
    expect(nextSpot(BRIDGE_PROJECT, s, { x: 18.5, z: 12.5 })?.cell).toEqual([18, 1, 13]);
  });

  it('the rail fences off exactly the open spots and the far end, two cells high, and opens as planks go in', () => {
    // the far end is the north bank just past the last row, between the old posts
    expect(farEndCells(BRIDGE_PROJECT)).toEqual([[17, 1, 19], [18, 1, 19]]);
    let s = emptyWorld();
    let rail = railCells(BRIDGE_PROJECT, s);
    expect(rail.size).toBe(12 * 2 + 2 * 2);
    expect(rail.has(cellKey([17, 2, 13]))).toBe(true);
    expect(rail.has(cellKey([17, 3, 13]))).toBe(true);
    expect(rail.has(cellKey([17, 1, 13]))).toBe(false); // the spot itself stays open for the plank
    expect(rail.has(cellKey([18, 2, 19]))).toBe(true); // roped off at the far bank
    s = lay(s, [17, 1, 13]);
    rail = railCells(BRIDGE_PROJECT, s);
    expect(rail.size).toBe(11 * 2 + 2 * 2);
    expect(rail.has(cellKey([17, 2, 13]))).toBe(false);
  });

  it('bumping the stack means walking into it', () => {
    const stack = { x: 20.5, z: 11.5 };
    expect(bumpsStack([19.7, 2, 11.5], { x: 1, z: 0 }, stack)).toBe(true);
    expect(bumpsStack([19.7, 2, 11.5], { x: -1, z: 0 }, stack)).toBe(false);
    expect(bumpsStack([19.7, 2, 11.5], { x: 0, z: 0 }, stack)).toBe(false);
    expect(bumpsStack([17.5, 2, 11.5], { x: 1, z: 0 }, stack)).toBe(false);
  });
});
