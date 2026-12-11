import { describe, expect, it } from 'vitest';
import { BASIC_MATERIAL_IDS } from '../content/materials.ts';
import { PALETTE_IDS } from '../content/palette.ts';
import { STORY } from '../content/story.ts';
import { CHALLENGE_CONTEXTS } from '../content/challenges.ts';
import { PROJECTS } from '../content/projects.ts';
import { WOODLAND } from '../content/woodland.ts';
import type { Vec3i } from '../domain/world/grid.ts';
import { MemoryBackend, SaveStore, type Settings } from '../persistence/save.ts';
import { describePiece, Game, UNDO_LIMIT } from './game.ts';

const ctx = { region: WOODLAND, placeableMaterials: BASIC_MATERIAL_IDS, palette: PALETTE_IDS, story: STORY, challenges: CHALLENGE_CONTEXTS, projects: PROJECTS };
const settings: Settings = { reducedMotion: false, readAloud: true, music: 0.6 };

function setup() {
  const backend = new MemoryBackend();
  const store = new SaveStore(backend, ctx);
  const messages: string[] = [];
  let t = 1_000;
  const game = new Game({
    region: WOODLAND, store, clock: { now: () => (t += 10) }, save: null, profileId: 'local-1a2b3c4d', settings,
    events: { worldChanged: () => {}, saveStatus: () => {}, message: (m) => messages.push(m), moveEvents: () => {} },
  });
  game.placeAvatarForTest(-10.5, -12.5); // stand at the meadow's far corner, out of the way
  game.setBuildActive(true);
  return { game, backend, store, messages };
}
const at = (g: Game, c: Vec3i) => { g.setCursor(c); return g.confirmBuild(); };

describe('build tools: pieces, paint, copy, undo and redo', () => {
  it('places the chosen piece, material, colour and turn; paints it; copies it; takes it away', () => {
    const { game, messages } = setup();
    Object.assign(game.build, { shape: 'stairs', material: 'brick', color: 'sky', rotation: 90 });
    expect(at(game, [0, 2, 0])?.kind).toBe('applied');
    expect(game.pieceAt([0, 2, 0])).toEqual({ shape: 'stairs', material: 'brick', color: 'sky', rotation: 90 });
    expect(messages.at(-1)).toBe('Placed sky blue brick stairs.');
    expect(game.build.cursor).toEqual([0, 3, 0]); // ready to stack the next one on top

    Object.assign(game.build, { tool: 'paint', material: 'marble', color: '#3fa2c9' });
    expect(at(game, [0, 2, 0])?.kind).toBe('applied');
    expect(game.pieceAt([0, 2, 0])).toEqual({ shape: 'stairs', material: 'marble', color: '#3fa2c9', rotation: 90 });
    expect(messages.at(-1)).toMatch(/^Painted it your own mix, close to /);

    Object.assign(game.build, { tool: 'pick', shape: 'cube', material: 'timber', color: null, rotation: 0 });
    expect(at(game, [0, 2, 0])).toBeNull(); // copying changes nothing in the world
    expect(game.build).toMatchObject({ tool: 'place', shape: 'stairs', material: 'marble', color: '#3fa2c9', rotation: 90 });

    game.build.tool = 'remove';
    expect(at(game, [0, 2, 0])?.kind).toBe('applied');
    expect(game.pieceAt([0, 2, 0])).toBeNull();
  });

  it('undo walks back every step in order and redo replays them; a new step clears redo', () => {
    const { game } = setup();
    Object.assign(game.build, { shape: 'pillar', material: 'marble', color: null });
    at(game, [1, 2, 1]);
    Object.assign(game.build, { tool: 'paint', material: 'gold', color: 'cherry' });
    at(game, [1, 2, 1]);
    game.build.tool = 'remove';
    at(game, [1, 2, 1]);
    expect(game.pieceAt([1, 2, 1])).toBeNull();

    expect(game.undo()?.kind).toBe('applied'); // the piece comes back, painted
    expect(game.pieceAt([1, 2, 1])).toEqual({ shape: 'pillar', material: 'gold', color: 'cherry', rotation: 0 });
    game.undo(); // the paint comes off
    expect(game.pieceAt([1, 2, 1])).toEqual({ shape: 'pillar', material: 'marble', color: null, rotation: 0 });
    game.undo(); // the piece was never placed
    expect(game.pieceAt([1, 2, 1])).toBeNull();
    expect(game.canUndo()).toBe(false);
    expect(game.undo()).toBeNull();

    game.redo();
    game.redo();
    expect(game.pieceAt([1, 2, 1])).toEqual({ shape: 'pillar', material: 'gold', color: 'cherry', rotation: 0 });
    expect(game.canRedo()).toBe(true);
    Object.assign(game.build, { tool: 'place', shape: 'flower', material: 'moss', color: null });
    at(game, [2, 2, 1]);
    expect(game.canRedo()).toBe(false);
  });

  it(`keeps the last ${UNDO_LIMIT} steps`, () => {
    const { game } = setup();
    for (let i = 0; i < UNDO_LIMIT + 5; i++) at(game, [(i % 20) - 14, 2 + Math.floor(i / 20), -14]);
    let undone = 0;
    while (game.undo()?.kind === 'applied') undone++;
    expect(undone).toBe(UNDO_LIMIT);
    expect(game.world.edits.size).toBe(5);
  });

  it('build tools never touch the deck outline, and refused steps are not undoable', () => {
    const { game } = setup();
    expect(at(game, [17, 1, 14])?.kind).toBe('rejected'); // over the stream
    expect(game.canUndo()).toBe(false);
  });

  it('painted and mixed-colour pieces are saved and come back after a reload', async () => {
    const { game, backend } = setup();
    Object.assign(game.build, { shape: 'lantern', material: 'iron', color: 'sunflower' });
    at(game, [3, 2, 3]);
    Object.assign(game.build, { shape: 'dome', material: 'glass', color: '#a1b2c3', rotation: 180 });
    at(game, [4, 2, 3]);
    await game.flush();
    expect(game.saveStatus).toBe('saved'); // and no false "open in another tab"
    at(game, [5, 2, 3]);
    await game.flush();
    expect(game.saveStatus).toBe('saved');
    const reopened = await new SaveStore(backend, ctx).open();
    expect(reopened.kind).toBe('loaded');
    if (reopened.kind !== 'loaded') return;
    expect(reopened.save.edits.map((e) => [e.shape, e.color])).toEqual([['lantern', 'sunflower'], ['dome', '#a1b2c3'], ['dome', '#a1b2c3']]);
  });

  it('describes pieces the way a child would say them', () => {
    expect(describePiece({ shape: 'cube', material: 'timber', color: null })).toBe('timber block');
    expect(describePiece({ shape: 'stairs', material: 'brick', color: 'cherry' })).toBe('cherry red brick stairs');
    expect(describePiece({ shape: 'window', material: 'birch', color: '#ff0000' })).toMatch(/^birch window in your own mix, close to /);
  });
});
