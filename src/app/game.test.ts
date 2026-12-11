import { describe, expect, it } from 'vitest';
import { BASIC_MATERIAL_IDS } from '../content/materials.ts';
import { PALETTE_IDS } from '../content/palette.ts';
import { STORY } from '../content/story.ts';
import { CHALLENGE_CONTEXTS } from '../content/challenges.ts';
import { PROJECTS } from '../content/projects.ts';
import { WOODLAND } from '../content/woodland.ts';
import type { Vec3i } from '../domain/world/grid.ts';
import { MemoryBackend, SaveStore, type Save, type Settings } from '../persistence/save.ts';
import { BRIDGE_PLAN } from '../content/challenges.ts';
import { BRIDGE_PROJECT } from '../content/projects.ts';
import { BRIDGE_QUEST } from '../content/story.ts';
import { DEFAULT_APPEARANCE } from '../domain/avatar/appearance.ts';
import { initialLearning, requestChallenge, resolveChallenge, submitAnswer } from '../domain/learning/challenge.ts';
import { toString } from '../domain/math/rational.ts';
import { applyEvent, initialStory, interact } from '../domain/narrative/story.ts';
import { initialProgress } from '../domain/progress/progress.ts';
import type { Receipt } from '../domain/progress/progress.ts';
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

/** A save where all 12 planks were laid (the plan solved first), stopped before talking to the inventor. */
function deckLaidSave(): Save {
  let story = initialStory(STORY);
  for (const t of ['npc_inventor', 'poi_crossing', 'npc_inventor']) story = interact(STORY, story, t).state;
  story = applyEvent(STORY, story, 'ev_bridge_plan_resolved');
  const req = requestChallenge(initialLearning('adding'), BRIDGE_PLAN, 'local-1a2b3c4d');
  if (req.kind === 'already_resolved') throw new Error('unexpected');
  const v = [...BRIDGE_PLAN.tiers, ...BRIDGE_PLAN.alternates].find((x) => x.skillId === req.state.pending!.skillId)!;
  const e = submitAnswer(req.state, BRIDGE_PLAN, v.answer.map(toString), 's1', 10);
  if (e.kind !== 'evaluated') throw new Error(e.kind);
  const learning = resolveChallenge(e.state, BRIDGE_PLAN, 20).state;
  return {
    schemaVersion: 8, contentVersion: WOODLAND.contentVersion, profileId: 'local-1a2b3c4d', savedAt: 1, writeCount: 1, worldRevision: 12,
    edits: BRIDGE_PROJECT.ordered.map((p) => ({ cell: p.cell, material: p.materialId, rotation: p.rotation, shape: 'cube' as const, color: null })),
    checkpoint: [18.5, 2, 7.5], heading: 0, settings, story, learning, appearance: DEFAULT_APPEARANCE, progress: initialProgress(),
  };
}

function finishingGame(save: Save, backend = new MemoryBackend()) {
  const store = new SaveStore(backend, ctx);
  const rewards: Receipt[] = [];
  const messages: string[] = [];
  let t = 50_000;
  const game = new Game({
    region: WOODLAND, store, clock: { now: () => (t += 10) }, save, profileId: 'local-1a2b3c4d', settings,
    events: { worldChanged: () => {}, saveStatus: () => {}, message: (m) => messages.push(m), moveEvents: () => {}, rewarded: (r) => rewards.push(r) },
  });
  return { game, store, backend, rewards, messages };
}
const still = { x: 0, z: 0, jump: false };

describe('finishing the crossing in the game', () => {
  it('laying the 12th plank (even before a reload) leads to the inventor, not back to the stack', () => {
    const { game } = finishingGame(deckLaidSave());
    expect(game.bridgeStage()).toBe('finish');
    expect(game.objective()).toBe('All 12 planks are in! Go and tell the inventor.');
    expect(game.goal()?.id).toBe('npc_inventor');
    expect(game.hasNews('npc_inventor')).toBe(true);
    expect(game.crossingOpen()).toBe(false);
  });

  it('talking to the inventor checks the real deck, pays 40 XP once, locks the deck and sends the otter across', async () => {
    const { game, backend, rewards } = finishingGame(deckLaidSave());
    game.placeAvatarForTest(18.5, 7.5);
    expect(game.crossingWalkable()).toBe(true);
    expect(game.walkers()).toEqual([]); // nobody crosses before the repair is accepted
    expect(game.moveWorld.isSolid([16, 2, 15])).toBe(false);

    const talk = game.interact()!;
    expect(talk.target).toBe('npc_inventor');
    expect(talk.completed).toMatchObject({ id: 'rcpt_q_bridge_01_v1', xp: 40 });
    expect(talk.lines.map((l) => l.text).join(' ')).toMatch(/You did it!/);
    expect(rewards).toHaveLength(1);
    expect(game.progress.xp).toBe(40);
    expect(game.bridgeStage()).toBe('done');
    expect(game.goal()).toBeNull(); // the story rests here: no arrow until the next chapter beat
    expect(game.learning.tokens[0]!.consumed).toBe(true);
    expect(game.story.journal.at(-1)).toBe('j_crossing_open');

    // again: a thank-you, no second reward
    const again = game.interact()!;
    expect(again.completed).toBeNull();
    expect(again.lines[0]!.text).toMatch(/otter tested it/);
    expect(game.finishQuest(BRIDGE_QUEST).kind).toBe('already_completed');
    expect(rewards).toHaveLength(1);
    expect(game.progress.xp).toBe(40);

    // the finished deck is the village's now: no plank can be lifted or covered
    const deck = BRIDGE_PROJECT.ordered[5]!.cell;
    expect(game.tryEditForTest({ type: 'remove', cell: deck })).toMatchObject({ kind: 'rejected', reason: 'project_finished' });
    expect(game.tryEditForTest({ type: 'place', cell: [deck[0], deck[1] + 1, deck[2]], material: 'timber' })).toMatchObject({ kind: 'rejected', reason: 'project_finished' });
    expect(game.projectProgress().complete).toBe(true);
    // hand ropes along both sides: nobody steps off into the stream
    expect(game.moveWorld.isSolid([16, 2, 15])).toBe(true);
    expect(game.moveWorld.isSolid([19, 3, 13])).toBe(true);
    expect(game.crossingWalkable()).toBe(true);

    // the otter waits beside the workshop while the inventor talks, then sets out and is on the deck a couple of seconds later
    const start = game.walkers()[0]!;
    expect(start).toMatchObject({ id: 'walker_otter', species: 'otter', x: 21.5, z: 10.5, y: 2, moving: true });
    for (let i = 0; i < 20; i++) game.tick(still, 0.05);
    expect(game.walkers()[0]).toMatchObject({ x: 21.5, z: 10.5 });
    game.releaseWalkers();
    for (let i = 0; i < 60; i++) game.tick(still, 0.05);
    const onDeck = game.walkers()[0]!;
    expect(onDeck.x).toBeCloseTo(18, 5);
    expect(onDeck.z).toBeGreaterThan(13);
    expect(onDeck.z).toBeLessThan(19);
    expect(onDeck.y).toBe(2); // walking on the planks the child laid

    // reload: the same reward, still finished, nothing paid twice
    await game.flush();
    const reopened = await new SaveStore(backend, ctx).open();
    if (reopened.kind !== 'loaded') throw new Error(reopened.kind);
    expect(reopened.save.progress).toEqual({ xp: 40, receipts: [expect.objectContaining({ id: 'rcpt_q_bridge_01_v1' })] });
    const later = finishingGame(reopened.save, backend);
    expect(later.game.bridgeStage()).toBe('done');
    expect(later.game.finishQuest(BRIDGE_QUEST).kind).toBe('already_completed');
    expect(later.game.walkers()).toHaveLength(1); // the otter still uses the crossing after a reload
    expect(later.rewards).toEqual([]);
  });

  it('a resident waits for the explorer standing in its way instead of walking through', () => {
    const { game } = finishingGame(deckLaidSave());
    game.placeAvatarForTest(18.5, 7.5);
    game.interact();
    game.releaseWalkers();
    game.placeAvatarForTest(18.5, 15.5); // out on the deck, in the otter's path
    for (let i = 0; i < 100; i++) game.tick(still, 0.05);
    const w = game.walkers()[0]!;
    expect(w.waiting).toBe(true);
    expect(w.z).toBeLessThan(15.5);
    expect(Math.hypot(w.x - 18.5, w.z - 15.5)).toBeGreaterThan(0.45);
    game.placeAvatarForTest(23.5, 8.5); // step aside
    game.tick(still, 0.05);
    game.tick(still, 0.05);
    expect(game.walkers()[0]!.waiting).toBe(false);
  });

  it('a save with the story finished but no reward (a half-written completion) is refused on load', () => {
    const { game } = finishingGame(deckLaidSave());
    game.placeAvatarForTest(18.5, 7.5);
    game.interact();
    const snap = { ...game.snapshot(), schemaVersion: 8, writeCount: 1 };
    const backend = new MemoryBackend();
    backend.slot = { current: JSON.stringify({ ...snap, progress: initialProgress() }), previous: null };
    return new SaveStore(backend, ctx).open().then((r) => expect(r).toMatchObject({ kind: 'blocked', reason: 'invalid_content', detail: 'completion' }));
  });
});
