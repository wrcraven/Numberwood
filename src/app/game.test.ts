import { describe, expect, it, vi } from 'vitest';
import { BASIC_MATERIAL_IDS } from '../content/materials.ts';
import { PALETTE_IDS } from '../content/palette.ts';
import { STORY } from '../content/story.ts';
import { CHALLENGE_CONTEXTS } from '../content/challenges.ts';
import { ENCOUNTERS } from '../content/encounters.ts';
import { PROJECTS } from '../content/projects.ts';
import { barnPropCells, endMarkerCells, orchardBedCells, pathMarkerCells, ridgeFlagCells, secondPostCells, WOODLAND } from '../content/woodland.ts';
import type { Vec3i } from '../domain/world/grid.ts';
import { MemoryBackend, SaveStore, worldFromSave, type Save, type Settings } from '../persistence/save.ts';
import { isSolid } from '../domain/world/state.ts';
import { groundHeight } from '../domain/world/region.ts';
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
import { REGULATOR } from '../content/encounters.ts';
import type { Readiness } from '../domain/learning/challenge.ts';

const ctx = { region: WOODLAND, placeableMaterials: BASIC_MATERIAL_IDS, palette: PALETTE_IDS, story: STORY, challenges: CHALLENGE_CONTEXTS, projects: PROJECTS, encounters: ENCOUNTERS };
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

describe('saving when the browser refuses a write', () => {
  it('says nothing on a single failed write, retries by itself, and shows one gentle note only if saving keeps failing', async () => {
    vi.useFakeTimers();
    try {
      const backend = new MemoryBackend();
      const store = new SaveStore(backend, ctx);
      await store.open();
      const statuses: [string, string | undefined][] = [];
      const game = new Game({
        region: WOODLAND, store, clock: { now: () => 1000 }, save: null, profileId: 'local-1a2b3c4d', settings,
        events: { worldChanged: () => {}, saveStatus: (st, d) => statuses.push([st, d]), message: () => {}, moveEvents: () => {} },
      });
      backend.failNextWrite = 'UnknownError';
      await game.persist();
      expect(statuses.at(-1)).toEqual(['error', undefined]);
      await vi.advanceTimersByTimeAsync(2100); // the quiet retry
      await game.flush();
      expect(statuses.at(-1)![0]).toBe('saved');
      expect(backend.slot.current).not.toBeNull();
      // a browser that never saves: one note, once
      const fail = backend.update.bind(backend);
      backend.update = () => Promise.reject(Object.assign(new Error('x'), { name: 'UnknownError' }));
      for (let i = 0; i < 6; i++) { await game.persist(); await vi.advanceTimersByTimeAsync(31000); }
      expect(statuses.filter(([, d]) => d).length).toBe(1);
      backend.update = fail;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('build tools: pieces, paint, copy, undo and redo', () => {
  it('on the meadow the first spot is two steps ahead, never under the explorer (it would be refused)', () => {
    const { game } = setup();
    game.buildForward = [0, 1];
    expect(game.defaultCursor()).toEqual([-11, 2, -11]);
    game.buildForward = [-1, 0];
    expect(game.defaultCursor()).toEqual([-13, 2, -13]);
  });

  it('the Build button shows only near land the explorer may build on; the first spot is close by, never back on the meadow', () => {
    const { game } = setup();
    expect(game.canBuildHere()).toBe(true); // the meadow
    game.placeAvatarForTest(25.5, 2.5); // the middle of the village
    expect(game.canBuildHere()).toBe(false);
    game.placeAvatarForTest(45.5, 24.5); // just inside the village's east edge, facing back into it
    expect(game.canBuildHere()).toBe(true);
    game.buildForward = [-1, 0];
    const c = game.defaultCursor();
    expect(c[0]).toBeGreaterThanOrEqual(47);
    expect(Math.hypot(c[0] + 0.5 - 45.5, c[2] + 0.5 - 24.5)).toBeLessThan(3);
  });

  it('places the chosen piece, material, colour and turn; paints it; copies it; takes it away', () => {
    const { game, messages } = setup();
    Object.assign(game.build, { shape: 'stairs', material: 'brick', color: 'sky', rotation: 90 });
    expect(at(game, [0, 2, 0])?.kind).toBe('applied');
    expect(game.pieceAt([0, 2, 0])).toEqual({ shape: 'stairs', material: 'brick', color: 'sky', rotation: 90 });
    expect(messages.at(-1)).toBe('Placed sky blue brick stairs.');
    expect(game.build.cursor).toEqual([0, 2, 1]); // ready for the next one straight ahead (D65)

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
    schemaVersion: 9, contentVersion: WOODLAND.contentVersion, profileId: 'local-1a2b3c4d', savedAt: 1, writeCount: 1, worldRevision: 12,
    edits: BRIDGE_PROJECT.ordered.map((p) => ({ cell: p.cell, material: p.materialId, rotation: p.rotation, shape: 'cube' as const, color: null })),
    checkpoint: [18.5, 2, 7.5], heading: 0, settings, story, learning, appearance: DEFAULT_APPEARANCE, progress: initialProgress(), encounter: null,
  };
}

function finishingGame(save: Save, backend = new MemoryBackend()) {
  const store = new SaveStore(backend, ctx);
  const rewards: Receipt[] = [];
  const messages: string[] = [];
  const chapters: number[] = [];
  let t = 50_000;
  const game = new Game({
    region: WOODLAND, store, clock: { now: () => (t += 10) }, save, profileId: 'local-1a2b3c4d', settings,
    events: { worldChanged: () => {}, saveStatus: () => {}, message: (m) => messages.push(m), moveEvents: () => {}, rewarded: (r) => rewards.push(r), chapterComplete: () => chapters.push(1) },
  });
  return { game, store, backend, rewards, messages, chapters };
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
    expect(game.goal()?.id).toBe('poi_wheel'); // the wheel quest opens with the crossing: the arrow leads across to it
    expect(game.activeQuestId()).toBe('q_wheel_01');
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
    const snap = { ...game.snapshot(), schemaVersion: 9, writeCount: 1 };
    const backend = new MemoryBackend();
    backend.slot = { current: JSON.stringify({ ...snap, progress: initialProgress() }), previous: null };
    return new SaveStore(backend, ctx).open().then((r) => expect(r).toMatchObject({ kind: 'blocked', reason: 'invalid_content', detail: 'completion' }));
  });
});

/** A save just after the crossing was accepted: the real completion, run through the game. */
async function bridgeDoneSave(readiness?: 'counting' | 'fractions_ratios'): Promise<Save> {
  const { game } = finishingGame(deckLaidSave());
  game.placeAvatarForTest(18.5, 7.5);
  if (!game.interact()?.completed) throw new Error('the bridge was not finished');
  game.releaseWalkers();
  if (readiness) game.setReadiness(readiness);
  await game.flush();
  return { ...game.snapshot(), schemaVersion: 9, writeCount: 2 };
}

/** Answer the open question with its own answer (the question panel does the same with what the child types). */
function answerWheelPlan(game: Game): void {
  const view = game.openChallenge('wheel_plan');
  if (!view) throw new Error('no sharing question');
  expect(view.title).toBe('Sharing the water');
  const fb = game.submitChallenge('wheel_plan', view.variant.answer.map(toString));
  expect(fb?.tone).toBe('correct');
  expect(game.applyChallenge('wheel_plan')).not.toBeNull();
}

const mouseAt = (g: Game) => g.npcPlaces().find((n) => n.id === 'npc_field_mouse')!.position;

describe('the water wheel in the game', () => {
  it('after the crossing the goal moves on to the wheel; the field mouse follows the explorer across', async () => {
    const { game } = finishingGame(await bridgeDoneSave());
    expect(game.activeQuestId()).toBe('q_wheel_01');
    expect(game.objective()).toMatch(/water wheel/);
    expect(game.goal()?.id).toBe('poi_wheel');
    expect(mouseAt(game)).toEqual([14.6, 2, 11.3]);
    expect(game.moveWorld.isSolid([14, 2, 11])).toBe(true);
    // still on the deck: not across yet
    game.placeAvatarForTest(18.5, 18.5);
    game.tick(still, 0.05);
    expect(game.story.flags).not.toContain('crossed');
    // on the far bank: the mouse has followed, and stands by the gardens now (and blocks that cell instead)
    game.placeAvatarForTest(18.5, 20.5);
    game.tick(still, 0.05);
    expect(game.story.flags).toContain('crossed');
    expect(mouseAt(game)).toEqual([35.4, 2, 23.6]);
    expect(game.moveWorld.isSolid([14, 2, 11])).toBe(false);
    expect(game.moveWorld.isSolid([35, 2, 23])).toBe(true);
    // the guide's route to the wheel exists (and later to the tank, round the mill hut)
    expect(game.guideRoute()!.path.length).toBeGreaterThan(3);
    game.placeAvatarForTest(25.5, 19.5);
    expect(game.interact()!.target).toBe('poi_wheel');
    expect(game.goal()?.id).toBe('poi_troughs');
    expect(game.guideRoute()!.path.length).toBeGreaterThan(3);
  });

  it('wheel, troughs, tank: the sharing question; then the gates refuse a wrong share and pay 40 XP once for 4 + 4 + 4', async () => {
    const { game, backend, rewards } = finishingGame(await bridgeDoneSave());
    game.placeAvatarForTest(18.5, 20.5);
    game.tick(still, 0.05);
    game.placeAvatarForTest(25.5, 19.5);
    game.interact();
    game.placeAvatarForTest(37.5, 22.5);
    expect(game.interact()!.target).toBe('poi_troughs');
    expect(game.wheelStage()).toBe('plan');
    expect(game.goal()?.id).toBe('poi_tank');
    game.placeAvatarForTest(32.5, 21.5);
    const ask = game.interact()!;
    expect(ask).toMatchObject({ target: 'poi_tank', challenge: 'wheel_plan', water: false });
    expect(game.story.journal).toEqual(expect.arrayContaining(['j_tank_note', 'j_spill_theory']));
    // talking to the tank before the plan is done never opens the gates
    expect(game.turnGate(0, 1)).toBeNull();
    expect(game.openGates()).toBeNull();
    answerWheelPlan(game);
    expect(game.wheelStage()).toBe('share');
    expect(game.waterReady()).toBe(true);
    expect(game.nearbyTarget()).toMatchObject({ id: 'poi_tank', label: 'Share the water' });
    expect(game.interact()).toMatchObject({ target: 'poi_tank', water: true, lines: [], completed: null });
    expect(game.wheelView()).toEqual({ fixed: false, tank: 12, troughs: [0, 0, 0], shares: [4, 4, 4], planned: [0, 0, 0] });

    // all shut: refused, and nothing moves
    let r = game.openGates()!;
    expect(r).toMatchObject({ kind: 'refused', text: expect.stringMatching(/still shut/), offerDeal: false });
    // 6 + 6 + 0: one trough would overflow (the second wrong try offers to deal them out)
    for (let i = 0; i < 6; i++) { game.turnGate(0, 1); game.turnGate(1, 1); }
    expect(game.turnGate(2, 1)!.refused).toBe('source_empty'); // the tank holds 12, no more
    expect(game.turnGate(2, -1)!.refused).toBe('shut');
    r = game.openGates()!;
    expect(r).toMatchObject({ kind: 'refused', text: expect.stringMatching(/overflow/), offerDeal: true });
    // 4 + 4 + 3: one unit would stay in the tank and keep spilling
    game.turnGate(0, -1); game.turnGate(0, -1); game.turnGate(1, -1); game.turnGate(1, -1);
    for (let i = 0; i < 3; i++) game.turnGate(2, 1);
    expect(game.gates).toEqual([4, 4, 3]);
    r = game.openGates()!;
    expect(r).toMatchObject({ kind: 'refused', text: expect.stringMatching(/stay in the tank/) });
    expect(game.wheelFixed()).toBe(false);
    expect(game.progress.xp).toBe(40);
    // dealing them out like cards, one to each trough in turn
    const steps = game.dealGates();
    expect(steps).toHaveLength(12);
    expect(steps.slice(0, 3)).toEqual([[1, 0, 0], [1, 1, 0], [1, 1, 1]]);
    expect(game.gates).toEqual([4, 4, 4]);
    r = game.openGates()!;
    expect(r.kind).toBe('shared');
    if (r.kind !== 'shared') return;
    expect(r.receipt).toMatchObject({ id: 'rcpt_q_wheel_01_v1', source: 'q_wheel_01', xp: 40 });
    expect(r.lines.map((l) => l.text).join(' ')).toMatch(/four units drop into every trough/);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_wheel_01_v1']);
    expect(game.progress.xp).toBe(80);
    expect(game.wheelFixed()).toBe(true);
    expect(game.wheelStage()).toBe('done');
    expect(game.tokenFor('wheel_plan')!.consumed).toBe(true);
    expect(game.wheelView()).toEqual({ fixed: true, tank: 0, troughs: [4, 4, 4], shares: [4, 4, 4], planned: null });
    expect(game.story.journal.slice(-2)).toEqual(['j_wheel_fixed', 'j_pulse_still']);
    // the thump is still there: the next quest leads to the old regulator
    expect(game.activeQuestId()).toBe('q_regulator_01');
    expect(game.goal()?.id).toBe('poi_regulator');
    // the gates are shut for good: nothing more to set, and the tank says so
    expect(game.openGates()).toBeNull();
    const again = game.interact()!;
    expect(again).toMatchObject({ water: false, completed: null });
    expect(again.lines[0]!.text).toMatch(/shares its water fairly/);
    expect(game.finishQuest('q_wheel_01').kind).toBe('already_completed');
    expect(game.progress.xp).toBe(80);

    // reload: the wheel stays fixed (worked out from the saved reward), nothing is paid twice
    await game.flush();
    const reopened = await new SaveStore(backend, ctx).open();
    if (reopened.kind !== 'loaded') throw new Error(reopened.kind);
    const later = finishingGame(reopened.save, backend);
    expect(later.game.wheelView()).toMatchObject({ fixed: true, tank: 0, troughs: [4, 4, 4] });
    expect(later.game.finishQuest('q_wheel_01').kind).toBe('already_completed');
    expect(mouseAt(later.game)).toEqual([35.4, 2, 23.6]);
    expect(later.rewards).toEqual([]);
    expect(later.game.progress.xp).toBe(80);
  });

  it('counting at kindergarten or fractions of the tank at grade 5: the same gates, the same wheel, the same 40 XP', async () => {
    for (const readiness of ['counting', 'fractions_ratios'] as const) {
      const { game } = finishingGame(await bridgeDoneSave(readiness));
      game.placeAvatarForTest(18.5, 20.5);
      game.tick(still, 0.05);
      for (const [x, z] of [[25.5, 19.5], [37.5, 22.5], [32.5, 21.5]] as const) {
        game.placeAvatarForTest(x, z);
        game.interact();
      }
      const view = game.openChallenge('wheel_plan')!;
      expect(view.variant.skillId).toBe(readiness === 'counting' ? 'count_objects' : 'fraction_add_sub');
      answerWheelPlan(game);
      // a counted total is not a share: the gates still have to be set to 4, 4 and 4
      for (let i = 0; i < 12; i++) game.turnGate(i % 3, 1);
      const r = game.openGates()!;
      expect(r.kind === 'shared' && r.receipt?.xp).toBe(40);
      expect(game.wheelView().fixed).toBe(true);
      expect(game.progress.xp).toBe(80);
    }
  });

  it('the gates are not saved: a reload in the middle of setting them starts with them shut', async () => {
    const { game, backend } = finishingGame(await bridgeDoneSave());
    game.placeAvatarForTest(18.5, 20.5);
    game.tick(still, 0.05);
    for (const [x, z] of [[25.5, 19.5], [37.5, 22.5], [32.5, 21.5]] as const) {
      game.placeAvatarForTest(x, z);
      game.interact();
    }
    answerWheelPlan(game);
    game.turnGate(0, 1);
    game.turnGate(1, 1);
    await game.flush();
    const reopened = await new SaveStore(backend, ctx).open();
    if (reopened.kind !== 'loaded') throw new Error(reopened.kind);
    const later = finishingGame(reopened.save, backend).game;
    expect(later.waterReady()).toBe(true);
    expect(later.gates).toEqual([0, 0, 0]);
    // and finishing straight away is refused: the share has to be made
    expect(later.finishQuest('q_wheel_01')).toMatchObject({ kind: 'not_ready', missing: ['allocation_matched'] });
  });
});

/** A save just after the wheel was fixed: the bridge and the wheel finished through the game with the real rules. */
async function wheelDoneSave(readiness?: Readiness): Promise<Save> {
  const { game } = finishingGame(await bridgeDoneSave());
  if (readiness) game.setReadiness(readiness);
  game.placeAvatarForTest(18.5, 20.5);
  game.tick(still, 0.05);
  for (const [x, z] of [[25.5, 19.5], [37.5, 22.5], [32.5, 21.5]] as const) {
    game.placeAvatarForTest(x, z);
    game.interact();
  }
  answerWheelPlan(game);
  game.dealGates();
  if (game.openGates()?.kind !== 'shared') throw new Error('the wheel was not fixed');
  await game.flush();
  return { ...game.snapshot(), schemaVersion: 9, writeCount: 3 };
}

/** Open the game where the explorer has just found the regulator (its encounter open). */
async function atRegulator(readiness?: Readiness) {
  const g = finishingGame(await wheelDoneSave(readiness));
  g.game.placeAvatarForTest(42.5, 19.9);
  return g;
}

/** Draw energy: open the dial question, answer it with its own answer, and use it (the panel does the same with what the child types). */
function draw(game: Game) {
  const view = game.openChallenge('regulator_draw');
  if (!view) throw new Error('no dial question');
  expect(view.title).toBe("The regulator's dial");
  expect(game.submitChallenge('regulator_draw', view.variant.answer.map(toString))?.tone).toBe('correct');
  const r = game.applyDraw();
  if (r?.kind !== 'turn') throw new Error(`draw refused: ${JSON.stringify(r)}`);
  return { view, report: r.report, completed: r.completed };
}

function move(game: Game, action: 'stabilize' | 'protect' | 'restore') {
  const r = game.encounterMove(action);
  if (r?.kind !== 'turn') throw new Error(`${action} refused: ${JSON.stringify(r)}`);
  return r;
}

async function reloadGame(backend: MemoryBackend) {
  const store = new SaveStore(backend, ctx);
  const opened = await store.open();
  if (opened.kind !== 'loaded') throw new Error(opened.kind);
  const rewards: Receipt[] = [];
  let t = 90_000;
  const game = new Game({
    region: WOODLAND, store, clock: { now: () => (t += 10) }, save: opened.save, profileId: 'local-1a2b3c4d', settings,
    events: { worldChanged: () => {}, saveStatus: () => {}, message: () => {}, moveEvents: () => {}, rewarded: (r) => rewards.push(r) },
  });
  return { game, rewards, save: opened.save };
}

describe('the old regulator in the game (slice beat 6)', () => {
  it('after the wheel the thump leads to the old regulator; finding it moves the field mouse and opens the encounter from the start', async () => {
    const { game } = await atRegulator();
    expect(game.activeQuestId()).toBe('q_regulator_01');
    expect(game.objective()).toMatch(/Follow the thump/);
    expect(game.goal()?.id).toBe('poi_regulator');
    expect(game.nearbyTarget()).toEqual({ id: 'poi_regulator', label: 'Look at the old stone box' });
    expect(game.openEncounter()).toBeNull(); // not before it is found
    const found = game.interact()!;
    expect(found).toMatchObject({ target: 'poi_regulator', encounter: 'regulator_01', challenge: null, completed: null });
    expect(found.lines.map((l) => l.text).join(' ')).toMatch(/old regulator/);
    expect(game.story.quests['q_regulator_01']!.stage).toBe('steady');
    expect(game.story.journal).toEqual(expect.arrayContaining(['j_regulator_found', 'j_regulator_full']));
    expect(mouseAt(game)).toEqual([41.4, 2, 21.6]);
    expect(game.nearbyTarget()).toEqual({ id: 'poi_regulator', label: 'Calm the regulator' });
    const v = game.openEncounter()!;
    expect(v).toMatchObject({ id: 'regulator_01', attempt: 1, state: REGULATOR.start, drawNow: 3, stuck: false, drawAsked: false });
    expect(v.options).toEqual({ stabilize: null, protect: null, restore: null, calibrate: null });
    expect(game.snapshot().encounter).toEqual({ id: 'regulator_01', attempt: 1, state: REGULATOR.start });
    // talking to it again resumes it (and says it is still thumping)
    expect(game.interact()).toMatchObject({ encounter: 'regulator_01' });
  });

  it('the golden path (calm, draw, calm, calm) wins: the reward is paid once in the same step, the session ends, and a reload keeps it', async () => {
    const { game, backend, rewards } = await atRegulator();
    expect(game.regulatorView()).toEqual({ calm: false, store: 12, strength: 1, flapOpen: false }); // packed full and thumping before it is found
    game.interact();
    game.openEncounter();
    expect(game.challengeIsDraw('regulator_draw')).toBe(true);
    expect(game.challengeIsDraw('wheel_plan')).toBe(false);
    const first = move(game, 'stabilize');
    expect(game.regulatorView()).toEqual({ calm: false, store: 12, strength: 4 / 6, flapOpen: false }); // the thump the encounter left
    expect(first).toMatchObject({ completed: null, report: { action: 'stabilize', pulse: 'hit', after: { vitality: 54, energy: 1, disturbance: 4, turn: 1 } } });
    // a wrong dial answer takes no turn, no energy and no steadiness
    const q = game.openChallenge('regulator_draw')!;
    expect(game.encounterView()!.drawAsked).toBe(true);
    expect(game.submitChallenge('regulator_draw', ['5'])?.tone).toBe('try_again');
    expect(game.encounter!.state).toEqual(first.report.after);
    expect(game.applyDraw()).toBeNull(); // not solved yet: nothing to use
    expect(game.submitChallenge('regulator_draw', q.variant.answer.map(toString))?.tone).toBe('correct');
    const d = game.applyDraw()!;
    expect(d).toMatchObject({ kind: 'turn', completed: null, report: { action: 'calibrate', transferred: 3, pulse: 'hit', after: { vitality: 48, energy: 4, reservoir: 9 } } });
    expect(game.learning.tokens.filter((t) => t.contextId === 'regulator_draw')).toEqual([expect.objectContaining({ consumed: true, energy: [3] })]);
    expect(game.learning.resolutions.at(-1)).toMatchObject({ contextId: 'regulator_draw', result: 'assisted' }); // a wrong first answer: assisted, never "failed"
    expect(game.regulatorView().store).toBe(9); // its dial shows one section drawn
    move(game, 'stabilize');
    const win = move(game, 'stabilize');
    expect(win.report).toMatchObject({ pulse: 'none', after: { outcome: 'won', vitality: 42, energy: 0, reservoir: 9, disturbance: 0 } });
    expect(win.completed).toMatchObject({ id: 'rcpt_q_regulator_01_v1', source: 'q_regulator_01', xp: 60 });
    expect(rewards.map((r) => r.id)).toEqual(['rcpt_q_regulator_01_v1']);
    expect(game.progress.xp).toBe(140);
    expect(game.story.quests['q_regulator_01']!.stage).toBe('done');
    expect(game.story.flags).toContain('regulator_steady');
    expect(game.story.journal.at(-1)).toBe('j_regulator_steady');
    expect(game.encounter).toBeNull();
    expect(game.encounterView()).toBeNull();
    expect(game.openEncounter()).toBeNull();
    expect(game.encounterMove('stabilize')).toBeNull();
    expect(game.regulatorView()).toEqual({ calm: true, store: 0, strength: 0, flapOpen: false }); // calm for good: no more thumps
    expect(game.goal()).toBeNull(); // the story rests
    expect(game.nearbyTarget()?.label).toBe('Look at the old stone box');
    // the panel plays the calm at the regulator itself, even where the field mouse stands nearer
    game.placeAvatarForTest(41.6, 21.2);
    expect(game.nearbyTarget()?.id).toBe('npc_field_mouse');
    expect(game.interact('poi_regulator')!.lines.map((l) => l.text).join(' ')).toMatch(/fade away/);
    game.placeAvatarForTest(42.5, 19.9);
    expect(game.interact()!.lines.map((l) => l.text).join(' ')).toMatch(/Not a single thump/);

    await game.flush();
    const later = await reloadGame(backend);
    expect(later.save.encounter).toBeNull();
    expect(later.game.progress.xp).toBe(140);
    expect(later.game.finishQuest('q_regulator_01').kind).toBe('already_completed');
    expect(later.game.openEncounter()).toBeNull();
    expect(later.rewards).toEqual([]);
  });

  it('every readiness draws with its own dial question; the draw, the win and the 60 XP are the same', async () => {
    // the bridge plan in these saves was answered at grade 1 (not sure); only 'adding' then has two first-time answers without help at its starting grade, so only its dial asks the next grade's question (workingGrade)
    const expected: Record<string, [string, number]> = {
      counting: ['count_objects', 12], adding: ['equal_groups', 12], multiplying: ['divide_equal', 3], fractions_ratios: ['decimal_operations', 3],
    };
    for (const [readiness, [skill, answer]] of Object.entries(expected)) {
      const { game } = await atRegulator(readiness as Readiness);
      game.interact();
      game.openEncounter();
      move(game, 'stabilize');
      const d = draw(game);
      expect([d.view.variant.skillId, Number(toString(d.view.variant.answer[0]!))]).toEqual([skill, answer]);
      expect(d.report.transferred).toBe(3);
      move(game, 'stabilize');
      const win = move(game, 'stabilize');
      expect(win.report.after).toMatchObject({ outcome: 'won', vitality: 42, energy: 0, reservoir: 9 });
      expect(win.completed?.xp).toBe(60);
      expect(game.progress.xp).toBe(140);
    }
  });

  it('a reload in the middle brings the encounter back as it was, and an open dial question comes back the same', async () => {
    const { game, backend } = await atRegulator();
    game.interact();
    game.openEncounter();
    move(game, 'stabilize');
    const asked = game.openChallenge('regulator_draw')!;
    await game.flush();
    const later = (await reloadGame(backend)).game;
    expect(later.encounterView()).toMatchObject({ attempt: 1, state: { vitality: 54, energy: 1, reservoir: 12, disturbance: 4, turn: 1 }, drawAsked: true });
    const again = later.openChallenge('regulator_draw')!;
    expect([again.pending.instanceId, again.pending.seed, again.variant.prompt]).toEqual([asked.pending.instanceId, asked.pending.seed, asked.variant.prompt]);
    later.placeAvatarForTest(42.5, 19.9);
    expect(later.interact()).toMatchObject({ encounter: 'regulator_01' });
    expect(draw(later).report.after).toMatchObject({ energy: 4, reservoir: 9 });
  });

  it('too dizzy to go on: lost, no reward; starting again goes back to the checkpoint and keeps every answer given', async () => {
    const { game, rewards } = await atRegulator();
    game.interact();
    game.openEncounter();
    draw(game);
    const evidence = game.learning.resolutions.length;
    game.encounter = { ...game.encounter!, state: { ...game.encounter!.state, vitality: 6 } };
    const r = move(game, 'stabilize');
    expect(r.report.after).toMatchObject({ outcome: 'lost', vitality: 0 });
    expect(r.completed).toBeNull();
    expect(game.encounterView()!.options).toEqual({ stabilize: 'not_active', protect: 'not_active', restore: 'not_active', calibrate: 'not_active' });
    expect(game.encounterMove('protect')).toEqual({ kind: 'refused', reason: 'not_active' });
    const v = game.retryEncounter()!;
    expect(v).toMatchObject({ attempt: 2, state: REGULATOR.start });
    expect(game.learning.resolutions).toHaveLength(evidence);
    expect(game.progress.xp).toBe(80);
    expect(rewards).toEqual([]);
  });

  it('out of energy with the thump still going: offered a fresh start; a refused move spends nothing; a full lantern draws nothing', async () => {
    const { game } = await atRegulator();
    game.interact();
    game.openEncounter();
    // the first draw fills the lantern: no room for another
    draw(game);
    expect(game.encounterView()).toMatchObject({ drawNow: 0, options: { calibrate: 'lantern_full' } });
    expect(game.challengeOpenable('regulator_draw')).toBe(false);
    expect(game.openChallenge('regulator_draw')).toBeNull();
    // spend it all on shields and glows, then the thump can no longer be brought down with what is left
    game.encounter = { ...game.encounter!, state: { ...game.encounter!.state, energy: 1, reservoir: 0 } };
    const v = game.encounterView()!;
    expect(v).toMatchObject({ stuck: true, options: { stabilize: 'not_enough_energy', restore: 'not_enough_energy', calibrate: 'store_empty', protect: null } });
    const before = game.encounter;
    expect(game.encounterMove('stabilize')).toEqual({ kind: 'refused', reason: 'not_enough_energy' });
    expect(game.encounter).toBe(before);
    expect(game.retryEncounter()).toMatchObject({ attempt: 2, stuck: false, state: REGULATOR.start });
  });
});

/** A save where the regulator has just been calmed and its calm read at the regulator (the moss carrier's quest opens). */
async function regulatorDoneSave(): Promise<Save> {
  const { game } = await atRegulator();
  game.interact();
  game.openEncounter();
  move(game, 'stabilize');
  draw(game);
  move(game, 'stabilize');
  if (!move(game, 'stabilize').completed) throw new Error('the regulator was not calmed');
  game.interact('poi_regulator');
  await game.flush();
  return { ...game.snapshot(), schemaVersion: 9, writeCount: 4 };
}

/** Walk the explorer in a straight line, a frame at a time, as the game would move them. */
function walkTo(game: Game, x: number, z: number, seconds = 1.5) {
  const [x0, , z0] = game.avatar.pos;
  const frames = Math.round(seconds * 30);
  for (let i = 1; i <= frames; i++) {
    game.placeAvatarForTest(x0 + ((x - x0) * i) / frames, z0 + ((z - z0) * i) / frames);
    game.tick(still, 1 / 30);
  }
}

const NOOK: Vec3i = [0, 2, 2];

describe('the moss carrier and its nook (slice beat 7, D68)', () => {
  it('opens once the calm is heard: the flap is the goal, and the moss nook is not in the kit yet', async () => {
    const { game, messages } = finishingGame(await regulatorDoneSave());
    expect(game.activeQuestId()).toBe('q_moss_01');
    expect(game.objective()).toMatch(/scratching inside the old regulator/);
    expect(game.goal()?.id).toBe('poi_regulator_flap');
    expect(game.companion()).toBeNull();
    expect(game.companionViews()).toEqual([]);
    expect(game.lockedShapes()).toEqual(new Set(['moss_nook']));
    expect(game.regulatorView().flapOpen).toBe(false);
    game.placeAvatarForTest(-10.5, -12.5);
    game.setBuildActive(true);
    Object.assign(game.build, { shape: 'moss_nook', material: 'timber', color: null, rotation: 0 });
    expect(at(game, NOOK)).toMatchObject({ kind: 'rejected', reason: 'shape_locked' });
    expect(messages.at(-1)).toBe('That piece is not in your kit yet.');
    expect(game.finishQuest('q_moss_01')).toMatchObject({ kind: 'not_ready', missing: ['wrong_stage'] });
  });

  it('before the regulator is calm the flap stays shut', async () => {
    const { game } = await atRegulator();
    game.placeAvatarForTest(43.6, 19.8);
    expect(game.nearbyTarget()).toEqual({ id: 'poi_regulator_flap', label: 'Look at the little flap' });
    const c = game.interact()!;
    expect(c.lines.map((l) => l.text).join(' ')).toMatch(/latched shut/);
    expect(game.story.flags).not.toContain('moss_freed');
    expect(game.story.quests['q_moss_01']!.stage).toBe('free');
  });

  it('opening the flap frees the moss carrier: it joins, follows a gap behind, and the nook is unlocked', async () => {
    const { game, messages } = finishingGame(await regulatorDoneSave());
    game.placeAvatarForTest(43.6, 19.8);
    expect(game.nearbyTarget()?.id).toBe('poi_regulator_flap');
    const c = game.interact()!;
    expect(c.lines.map((l) => l.text).join(' ')).toMatch(/A moss carrier!/);
    expect(c.lines).toHaveLength(4);
    expect(game.story.flags).toContain('moss_freed');
    expect(game.story.journal).toEqual(expect.arrayContaining(['j_moss_freed', 'j_moss_theory']));
    expect(game.story.quests['q_moss_01']!.stage).toBe('home');
    expect(messages.at(-1)).toBe("New in your builder's kit: the Moss nook, on the Home shelf.");
    expect(game.companion()?.id).toBe('moss_carrier_01');
    expect(game.lockedShapes().size).toBe(0);
    expect(game.regulatorView().flapOpen).toBe(true);
    // no nook yet: the arrow leads to the meadow, whose sign says what to do
    expect(game.goal()?.id).toBe('poi_plot');
    // it trots along behind the explorer, about a step and a bit back, never on top of them
    walkTo(game, 43.6, 23.8, 2);
    const m = game.companionViews()[0]!;
    expect(m).toMatchObject({ id: 'moss_carrier_01', species: 'moss_carrier', waiting: false });
    const gap = Math.hypot(m.x - 43.6, m.z - 23.8);
    expect(gap).toBeGreaterThan(1);
    expect(gap).toBeLessThan(2);
    expect(m.z).toBeLessThan(23.8);
    // looking at the flap again: it is empty, nothing changes
    game.placeAvatarForTest(43.6, 19.8);
    expect(game.interact()!.lines.map((l) => l.text).join(' ')).toMatch(/empty now/);
    // far away in one go (a reload or a jump): it is right behind again
    game.placeAvatarForTest(-5.5, -5.5);
    game.tick(still, 1 / 30);
    const after = game.companionViews()[0]!;
    expect(Math.hypot(after.x + 5.5, after.z + 5.5)).toBeLessThan(2);
  });

  it('a nook on the meadow becomes its home: 20 XP once (160 in all), it stays there, and a reload keeps it', async () => {
    const { game, backend, rewards } = finishingGame(await regulatorDoneSave());
    game.placeAvatarForTest(43.6, 19.8);
    game.interact();
    // the sign on the meadow tells how
    game.placeAvatarForTest(6.9, 5.9);
    expect(game.interact()!.lines.map((l) => l.text).join(' ')).toMatch(/choose the Moss nook on the Home shelf/);
    game.placeAvatarForTest(-10.5, -12.5);
    game.setBuildActive(true);
    Object.assign(game.build, { tool: 'place', shape: 'moss_nook', material: 'timber', color: null, rotation: 0 });
    expect(at(game, NOOK)?.kind).toBe('applied');
    game.setBuildActive(false);
    expect(game.goal()).toMatchObject({ id: 'moss_habitat_01', x: 0.5, z: 2.5 });
    game.placeAvatarForTest(0.5, 4.2);
    expect(game.nearbyTarget()).toEqual({ id: 'moss_habitat_01', label: 'Show the moss carrier its nook' });
    const done = game.interact()!;
    expect(done.completed).toMatchObject({ id: 'rcpt_q_moss_01_v1', source: 'q_moss_01', xp: 20 });
    expect(done.lines.map((l) => l.text).join(' ')).toMatch(/It has a home!/);
    expect(rewards.map((r) => r.id)).toEqual(['rcpt_q_moss_01_v1']);
    expect(game.progress.xp).toBe(160);
    expect(game.story.quests['q_moss_01']!.stage).toBe('done');
    expect(game.story.journal.at(-1)).toBe('j_moss_home');
    expect(game.goal()?.id).toBe('npc_inventor'); // the chapter's last steps begin
    expect(game.objective()).toMatch(/tell the inventor how things went/);
    expect(game.companionHome()).toEqual({ cell: NOOK, rotation: 0 });
    // it sits at the nook's open end, looking out, and stays there while the explorer walks off
    walkTo(game, 6.5, 6.5, 1);
    expect(game.companionViews()[0]).toMatchObject({ x: 0.5, z: 2.5 + 0.62, y: 2, moving: false });
    game.placeAvatarForTest(0.5, 4.2);
    expect(game.nearbyTarget()).toEqual({ id: 'moss_habitat_01', label: 'Visit the moss carrier' });
    const visit = game.interact()!;
    expect(visit.completed).toBeNull();
    expect(visit.lines.map((l) => l.text).join(' ')).toMatch(/peeks out of its nook/);
    expect(game.progress.xp).toBe(160);
    await game.flush();
    const later = await reloadGame(backend);
    expect(later.game.companionHome()).toEqual({ cell: NOOK, rotation: 0 });
    expect(later.game.progress.xp).toBe(160);
    expect(later.game.finishQuest('q_moss_01').kind).toBe('already_completed');
    expect(later.rewards).toEqual([]);
  });

  it('a nook turned another way: it sits at that open end; taking its home away makes it follow again, and a new nook is its next home', async () => {
    const { game } = finishingGame(await regulatorDoneSave());
    game.placeAvatarForTest(43.6, 19.8);
    game.interact();
    game.placeAvatarForTest(-10.5, -12.5);
    game.setBuildActive(true);
    Object.assign(game.build, { tool: 'place', shape: 'moss_nook', material: 'timber', color: null, rotation: 90 });
    expect(at(game, NOOK)?.kind).toBe('applied');
    game.setBuildActive(false);
    game.placeAvatarForTest(-0.8, 2.5);
    expect(game.interact()?.completed?.xp).toBe(20);
    expect(game.companionViews()[0]).toMatchObject({ x: 0.5 - 0.62, z: 2.5 });
    game.setBuildActive(true);
    Object.assign(game.build, { tool: 'remove' });
    expect(at(game, NOOK)?.kind).toBe('applied');
    expect(game.companionHome()).toBeNull();
    game.tick(still, 1 / 30);
    expect(game.companionViews()[0]?.moving).toBe(false);
    expect(game.nearbyTarget()?.id).not.toBe('moss_habitat_01');
    Object.assign(game.build, { tool: 'place', shape: 'moss_nook', rotation: 0 });
    expect(at(game, [3, 2, 3])?.kind).toBe('applied');
    expect(game.companionHome()).toEqual({ cell: [3, 2, 3], rotation: 0 });
    expect(game.progress.xp).toBe(160); // moving house pays nothing more
  });

  it('the completion checks the world: no nook placed, no reward', async () => {
    const { game } = finishingGame(await regulatorDoneSave());
    game.placeAvatarForTest(43.6, 19.8);
    game.interact();
    expect(game.finishQuest('q_moss_01')).toMatchObject({ kind: 'not_ready', missing: ['habitat_placed'] });
    expect(game.progress.xp).toBe(140);
  });
});

/** A save where the moss carrier has just moved into its nook (quest 4 paid). */
async function mossHomeSave(): Promise<Save> {
  const { game } = finishingGame(await regulatorDoneSave());
  game.placeAvatarForTest(43.6, 19.8);
  game.interact();
  game.placeAvatarForTest(-10.5, -12.5);
  game.setBuildActive(true);
  Object.assign(game.build, { tool: 'place', shape: 'moss_nook', material: 'timber', color: null, rotation: 0 });
  at(game, NOOK);
  game.setBuildActive(false);
  game.placeAvatarForTest(0.5, 4.2);
  if (!game.interact()?.completed) throw new Error('the moss carrier did not move in');
  await game.flush();
  return { ...game.snapshot(), schemaVersion: 9, writeCount: 5 };
}

const said = (r: { lines: readonly { text: string }[] } | null) => (r?.lines ?? []).map((l) => l.text).join(' ');

describe('the chapter ending (slice beat 8, D69)', () => {
  it('before its time the hedgehog only wonders about chimes, and the stone is just a stone', async () => {
    const { game } = finishingGame(await regulatorDoneSave());
    game.placeAvatarForTest(23.9, 24.0);
    expect(game.nearbyTarget()).toEqual({ id: 'npc_hedgehog', label: 'Talk to the hedgehog' });
    expect(said(game.interact())).toMatch(/Can you hear a little chime/);
    expect(game.story.flags).not.toContain('hedgehog_met');
  });

  it('the inventor owns up, the hedgehog shows the mark, and the chapter is complete once; free play goes on', async () => {
    const { game, backend, chapters, rewards } = finishingGame(await mossHomeSave());
    expect(game.activeQuestId()).toBe('q_return_01');
    expect(game.goal()?.id).toBe('npc_inventor');
    game.placeAvatarForTest(18.6, 7.4);
    const sorry = game.interact()!;
    expect(said(sorry)).toMatch(/Good at the wrong thing is not really good/);
    expect(game.story.journal).toContain('j_inventor_sorry');
    expect(game.goal()?.id).toBe('npc_hedgehog');
    expect(game.objective()).toMatch(/hedgehog by the picnic meadow/);
    game.placeAvatarForTest(23.9, 24.0);
    expect(said(game.interact())).toMatch(/same mark/);
    expect(game.goal()?.id).toBe('poi_mark_stone');
    expect(said(game.interact('npc_hedgehog'))).toMatch(/Look closely/);
    expect(chapters).toEqual([]);
    game.placeAvatarForTest(25.4, 22.6);
    expect(game.nearbyTarget()).toEqual({ id: 'poi_mark_stone', label: 'Look at the flat stone' });
    const end = game.interact()!;
    expect(said(end)).toMatch(/somewhere else, too\?.*Chapter 1 is complete!/);
    expect(chapters).toEqual([1]);
    expect(game.story.flags).toContain('chapter1_complete');
    expect(game.story.journal).toEqual(expect.arrayContaining(['j_mark_seen', 'j_mark_theory']));
    expect(game.story.quests['q_return_01']!.stage).toBe('done');
    // chapter 2 begins at once: the hedgehog has been listening (free play goes on meanwhile)
    expect(game.activeQuestId()).toBe('q_notes_01');
    expect(game.goal()?.id).toBe('npc_hedgehog');
    expect(game.objective()).toMatch(/hedgehog by the picnic meadow has been listening/);
    expect(game.progress.xp).toBe(160); // the slice's total: the ending pays no XP of its own
    expect(rewards).toEqual([]);
    // again: no second ending
    expect(said(game.interact())).toMatch(/like the mark on the regulator's flap/);
    expect(chapters).toEqual([1]);
    // building still works after the end
    game.placeAvatarForTest(-10.5, -12.5);
    game.setBuildActive(true);
    Object.assign(game.build, { tool: 'place', shape: 'cube', material: 'timber', color: null, rotation: 0 });
    expect(at(game, [4, 2, 4])?.kind).toBe('applied');
    await game.flush();
    const later = await reloadGame(backend);
    expect(later.game.story.quests['q_return_01']!.stage).toBe('done');
    expect(later.game.goal()?.id).toBe('npc_hedgehog');
    expect(later.game.progress.xp).toBe(160);
    expect(later.game.companionHome()).toEqual({ cell: NOOK, rotation: 0 });
  });
});

/** A save where chapter 1 has just ended (the marked stone seen). */
async function chapterOneDoneSave(): Promise<Save> {
  const { game } = finishingGame(await mossHomeSave());
  if (!game.finishChapterOneForTest()) throw new Error('chapter 1 did not end');
  await game.flush();
  return { ...game.snapshot(), schemaVersion: 9, writeCount: 6 };
}

function answerListenPlan(game: Game): void {
  const view = game.openChallenge('listen_plan');
  if (!view) throw new Error('no beat question');
  expect(view.title).toBe('The beat board');
  const fb = game.submitChallenge('listen_plan', view.variant.answer.map(toString));
  expect(fb?.tone).toBe('correct');
  expect(game.applyChallenge('listen_plan')).not.toBeNull();
}

describe('chapter 2, quest 1: chimes after dark (listening station)', () => {
  it('the hedgehog leads to the hollow and the crow; the beat board needs the plan, then the right cups; paid once', async () => {
    const { game, backend, rewards } = finishingGame(await chapterOneDoneSave());
    expect(game.story.quests['q_notes_01']!.stage).toBe('hedgehog');
    game.placeAvatarForTest(23.9, 24.0);
    expect(said(game.interact())).toMatch(/listening every evening.*north meadow/);
    expect(game.goal()?.id).toBe('poi_chime_hollow');
    // the station before its time is only a frame, and the crow only shushes
    game.placeAvatarForTest(22.6, 28.4);
    expect(game.nearbyTarget()).toEqual({ id: 'poi_listening_station', label: 'Look at the listening station' });
    game.placeAvatarForTest(19.6, 28.4);
    expect(game.nearbyTarget()?.id).toBe('poi_chime_hollow');
    expect(said(game.interact())).toMatch(/bell-shaped wings/);
    expect(game.story.journal).toContain('j_chimewings_seen');
    expect(game.goal()?.id).toBe('npc_crow');
    game.placeAvatarForTest(17.6, 28.8);
    expect(said(game.interact('npc_crow'))).toMatch(/secret orchestra/);
    expect(game.story.journal).toContain('j_orchestra_rumor');
    expect(STORY.journal.get('j_orchestra_rumor')!.kind).toBe('report'); // a rumour, kept apart from evidence
    expect(game.goal()?.id).toBe('poi_listening_station');
    game.placeAvatarForTest(22.6, 28.4);
    const ask = game.interact()!;
    expect(ask).toMatchObject({ target: 'poi_listening_station', challenge: 'listen_plan' });
    expect(game.toggleCup(3)).toBeNull(); // no board before the plan
    expect(game.listen()).toBeNull();
    answerListenPlan(game);
    expect(game.boardReady()).toBe(true);
    expect(game.nearbyTarget()).toMatchObject({ id: 'poi_listening_station', label: 'Hang the cups' });
    expect(game.interact()).toMatchObject({ board: true, lines: [], completed: null });
    // no cups, then counting by twos: refused with what happened at one beat; the second try offers help
    let r = game.listen()!;
    expect(r).toMatchObject({ kind: 'refused', text: expect.stringMatching(/No cups yet/), offerHelp: false });
    for (const b of [2, 4, 6, 8, 10, 12]) game.toggleCup(b);
    r = game.listen()!;
    expect(r).toMatchObject({ kind: 'refused', text: expect.stringMatching(/^Beat 2 rang/), offerHelp: true });
    expect(game.progress.xp).toBe(160);
    // fix it by hand: take down the wrong cups, hang 3 and 9
    for (const b of [2, 4, 8, 10, 3, 9]) game.toggleCup(b);
    expect(game.stationView()).toMatchObject({ listening: false, cups: [false, false, true, false, false, true, false, false, true, false, false, true], chimes: [3, 6, 9, 12], knocksSet: false });
    r = game.listen()!;
    expect(r.kind).toBe('listening');
    if (r.kind !== 'listening') return;
    expect(r.receipt).toMatchObject({ id: 'rcpt_q_notes_01_v1', source: 'q_notes_01', xp: 40 });
    expect(said(r)).toMatch(/beat 3, beat 6, beat 9, beat 12/);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_notes_01_v1']);
    expect(game.progress.xp).toBe(200);
    expect(game.story.quests['q_notes_01']!.stage).toBe('done');
    expect(game.story.journal).toEqual(expect.arrayContaining(['j_chime_rhythm', 'j_rhythm_theory']));
    expect(game.tokenFor('listen_plan')!.consumed).toBe(true);
    // again: no second reward, the station just rings along
    expect(game.listen()).toBeNull();
    expect(said(game.interact())).toMatch(/wait 3 beats, ring/);
    expect(game.progress.xp).toBe(200);
    await game.flush();
    const later = await reloadGame(backend);
    expect(later.game.stationView().listening).toBe(true);
    expect(later.game.stationView().cups.filter(Boolean)).toHaveLength(4);
    expect(later.game.progress.xp).toBe(200);
  });

  it('a child who listens along slowly finishes the same way, for the same reward', async () => {
    const { game } = finishingGame(await chapterOneDoneSave());
    expect(game.finishNotesForTest()).toBe(true);
    expect(game.progress.xp).toBe(200);
  });

  it('every grade asks about the same board and needs the same cups', () => {
    const ctx = CHALLENGE_CONTEXTS.find((c) => c.id === 'listen_plan')!;
    expect(ctx.tiers).toHaveLength(7);
    expect(ctx.tiers.map((v) => v.standard)).toEqual(['K.CC.B.5', '1.OA.C.6', '2.OA.C.4', '3.OA.A.2', '4.OA.B.4', '5.OA.B.3', '6.RP.A.2']);
    expect(ctx.tiers.map((v) => v.answer.map(toString).join(', '))).toEqual(['12', '6', '12', '4', '12', '3, 12', '3']);
    expect(ctx.energyConfiguration).toEqual([3, 6, 9, 12]);
  });
});

describe('chapter 2, quest 2: the crow\'s orchestra (the shutter\'s row)', () => {
  it('the crow sends you to the shutter; its own row of cups, wrong then right; then the latch; paid once', async () => {
    const first = finishingGame(await chapterOneDoneSave());
    expect(first.game.finishNotesForTest()).toBe(true);
    await first.game.flush();
    const { game, backend, rewards } = finishingGame({ ...first.game.snapshot(), schemaVersion: 9, writeCount: 7 });
    expect(game.activeQuestId()).toBe('q_notes_02');
    expect(game.goal()?.id).toBe('npc_crow');
    game.placeAvatarForTest(17.6, 28.8);
    expect(said(game.interact('npc_crow'))).toMatch(/drummer/);
    expect(game.goal()?.id).toBe('poi_mill_shutter');
    game.placeAvatarForTest(29.5, 24.6);
    expect(game.nearbyTarget()?.id).toBe('poi_mill_shutter');
    expect(said(game.interact())).toMatch(/shutter on the mill hut swings loose/);
    expect(game.story.journal).toContain('j_shutter_seen');
    game.placeAvatarForTest(22.6, 28.4);
    expect(game.interact()).toMatchObject({ challenge: 'knock_plan' });
    expect(game.toggleCup(4)).toBeNull();
    const view = game.openChallenge('knock_plan')!;
    expect(view.title).toBe("The shutter's row");
    expect(game.submitChallenge('knock_plan', view.variant.answer.map(toString))?.tone).toBe('correct');
    game.applyChallenge('knock_plan');
    expect(game.boardRhythm()?.every).toBe(4);
    expect(game.interact()).toMatchObject({ board: true });
    // the chime-wings' beats are the wrong row here
    for (const b of [3, 6, 9, 12]) game.toggleCup(b);
    let r = game.listen()!;
    expect(r).toMatchObject({ kind: 'refused', text: 'Beat 3 rang, but the shutter was quiet then. Its first knock comes after 4 beats.' });
    for (const b of [3, 6, 9, 4]) game.toggleCup(b);
    r = game.listen()!;
    expect(r).toMatchObject({ kind: 'refused', text: 'The shutter knocked on beat 8, but there was no cup there to catch it.', offerHelp: true });
    game.toggleCup(8);
    expect(game.stationView()).toMatchObject({ listening: true, knocks: [false, false, false, true, false, false, false, true, false, false, false, true], knockBeats: [4, 8, 12], knocksSet: false, shutter: 'knocking' });
    r = game.listen()!;
    expect(r.kind).toBe('listening');
    if (r.kind !== 'listening') return;
    expect(said(r)).toMatch(/on beat 12, both at once/);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_notes_02_v1']);
    expect(game.progress.xp).toBe(240);
    expect(game.story.quests['q_notes_02']!.stage).toBe('latch');
    expect(game.stationView().knocksSet).toBe(true);
    expect(game.goal()?.id).toBe('poi_mill_shutter');
    game.placeAvatarForTest(29.5, 24.6);
    expect(said(game.interact())).toMatch(/latch the shutter.*what are they keeping time with/);
    expect(game.story.quests['q_notes_02']!.stage).toBe('done');
    expect(game.stationView().shutter).toBe('latched');
    expect(game.story.journal).toEqual(expect.arrayContaining(['j_two_patterns', 'j_crow_rethinks']));
    expect(said(game.interact())).toMatch(/Not a knock/);
    expect(game.progress.xp).toBe(240);
    await game.flush();
    const later = await reloadGame(backend);
    expect(later.game.stationView()).toMatchObject({ listening: true, knocksSet: true });
    expect(later.game.story.flags).toContain('shutter_latched');
  });

  it('a child who listens along slowly finishes the same way', async () => {
    const { game } = finishingGame(await chapterOneDoneSave());
    expect(game.finishNotesForTest()).toBe(true);
    expect(game.finishOrchestraForTest()).toBe(true);
    expect(game.progress.xp).toBe(240);
  });

  it('every grade asks about the same two patterns and needs the same knock cups', () => {
    const ctx = CHALLENGE_CONTEXTS.find((c) => c.id === 'knock_plan')!;
    expect(ctx.tiers.map((v) => v.standard)).toEqual(['K.CC.A.2', '1.OA.A.2', '2.OA.C.4', '3.OA.A.2', '4.OA.C.5', '5.OA.B.3', '6.RP.A.1']);
    expect(ctx.tiers.map((v) => v.answer.map(toString).join(', '))).toEqual(['8', '12', '12', '3', '16, 20', '4, 3', '4, 3']);
    expect(ctx.energyConfiguration).toEqual([4, 8, 12]);
  });
});

describe('chapter 2, quest 3: a second listening post', () => {
  it('the hedgehog sends you to the plot; the post must really be built; the bells ring; paid once', async () => {
    const first = finishingGame(await chapterOneDoneSave());
    expect(first.game.finishNotesForTest()).toBe(true);
    expect(first.game.finishOrchestraForTest()).toBe(true);
    await first.game.flush();
    const { game, backend, rewards } = finishingGame({ ...first.game.snapshot(), schemaVersion: 9, writeCount: 7 });
    expect(game.activeQuestId()).toBe('q_notes_03');
    expect(game.goal()?.id).toBe('npc_hedgehog');
    expect(game.stationView().post).toEqual({ stakes: false, outline: [], bells: false });
    game.placeAvatarForTest(23.9, 24.0);
    expect(said(game.interact('npc_hedgehog'))).toMatch(/second listening post/);
    expect(game.goal()?.id).toBe('poi_post_plot');
    expect(game.stationView().post.stakes).toBe(true);
    game.placeAvatarForTest(48.5, 24.4);
    expect(game.nearbyTarget()?.id).toBe('poi_post_plot');
    expect(said(game.interact())).toMatch(/3 blocks long and 2 blocks wide/);
    expect(game.interact()).toMatchObject({ challenge: 'post_plan' });
    expect(game.stationView().post.outline).toEqual(Array(12).fill(true));
    const view = game.openChallenge('post_plan')!;
    expect(view.title).toBe('The second post');
    expect(game.submitChallenge('post_plan', view.variant.answer.map(toString))?.tone).toBe('correct');
    game.applyChallenge('post_plan');
    const cells = secondPostCells();
    // Build here starts at the post's outline, even after building on the meadow and facing back towards the village
    game.placeAvatarForTest(-10.5, -12.5);
    game.setBuildActive(true);
    game.setBuildActive(false);
    game.placeAvatarForTest(48.5, 24.4);
    game.buildForward = [-1, 0];
    expect(game.canBuildHere()).toBe(true);
    game.setBuildActive(true);
    expect(cells.slice(0, 6).map((c) => c.join(','))).toContain(game.build.cursor!.join(','));
    game.setBuildActive(false);
    for (const c of cells.slice(0, 11)) expect(game.tryEditForTest({ type: 'place', cell: c, material: 'timber' }).kind).toBe('applied');
    expect(game.stationView().post.outline.filter(Boolean)).toHaveLength(1);
    // one spot still empty: nothing is paid
    game.interact('poi_post_plot');
    expect(rewards).toEqual([]);
    expect(game.tryEditForTest({ type: 'place', cell: cells[11]!, material: 'timber' }).kind).toBe('applied');
    expect(said(game.interact('poi_post_plot'))).toMatch(/They are following it/);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_notes_03_v1']);
    expect(game.progress.xp).toBe(280);
    expect(game.story.quests['q_notes_03']!.stage).toBe('done');
    expect(game.stationView().post).toEqual({ stakes: true, outline: [], bells: true });
    expect(said(game.interact('poi_post_plot'))).toMatch(/ring every 3 beats/);
    expect(game.progress.xp).toBe(280);
    await game.flush();
    const later = await reloadGame(backend);
    expect(later.game.stationView().post.bells).toBe(true);
    expect(later.game.activeQuestId()).toBe('q_notes_04');
  });

  it('every grade asks about the same 3 × 2 × 2 post', () => {
    const ctx = CHALLENGE_CONTEXTS.find((c) => c.id === 'post_plan')!;
    expect(ctx.tiers.map((v) => v.standard)).toEqual(['K.CC.B.5', '1.OA.C.6', '2.OA.C.4', '3.MD.C.7', '4.MD.A.3', '5.MD.C.5', '6.EE.B.7']);
    expect(ctx.tiers.map((v) => v.answer.map(toString).join(', '))).toEqual(['6', '12', '12', '6', '10', '12', '2']);
  });
});

describe('chapter 2, quest 4: the midnight record', () => {
  it('the records, the second post\'s row on the board, the third mark; chapter 2 complete; paid once', async () => {
    const first = finishingGame(await chapterOneDoneSave());
    expect(first.game.finishNotesForTest()).toBe(true);
    expect(first.game.finishOrchestraForTest()).toBe(true);
    expect(first.game.finishPostForTest()).toBe(true);
    await first.game.flush();
    const { game, backend, rewards } = finishingGame({ ...first.game.snapshot(), schemaVersion: 9, writeCount: 9 });
    expect(game.activeQuestId()).toBe('q_notes_04');
    game.placeAvatarForTest(23.9, 24.0);
    expect(said(game.interact('npc_hedgehog'))).toMatch(/side by side/);
    game.placeAvatarForTest(22.6, 28.4);
    expect(game.interact()).toMatchObject({ challenge: 'record_plan' });
    const view = game.openChallenge('record_plan')!;
    expect(view.title).toBe('The midnight record');
    expect(game.submitChallenge('record_plan', view.variant.answer.map(toString))?.tone).toBe('correct');
    game.applyChallenge('record_plan');
    expect(game.boardRhythm()?.id).toBe('record_board_01');
    for (const b of [4, 8, 12]) game.toggleCup(b);
    let r = game.listen()!;
    expect(r).toMatchObject({ kind: 'refused', text: 'Beat 4 rang, but the second post was quiet then. After beat 3, it waits 3 beats.' });
    for (const b of [4, 8, 12, 3, 6, 9, 12]) game.toggleCup(b);
    r = game.listen()!;
    expect(r.kind).toBe('listening');
    if (r.kind !== 'listening') return;
    expect(said(r)).toMatch(/They match, beat for beat/);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_notes_04_v1']);
    expect(game.progress.xp).toBe(320);
    expect(game.story.quests['q_notes_04']!.stage).toBe('mark');
    expect(said(game.interact())).toMatch(/ring with three dots/);
    expect(game.story.flags).toContain('chapter2_complete');
    expect(game.story.quests['q_notes_04']!.stage).toBe('done');
    // chapter 3 opens: the field mouse is waiting at the old orchard
    expect(game.activeQuestId()).toBe('q_orchard_01');
    expect(game.goal()?.id).toBe('npc_field_mouse');
    expect(said(game.interact())).toMatch(/stays quiet/);
    expect(game.progress.xp).toBe(320);
    await game.flush();
    const later = await reloadGame(backend);
    expect(later.game.story.flags).toContain('chapter2_complete');
    expect(later.game.progress.xp).toBe(320);
  });

  it('every grade reads the same records', () => {
    const ctx = CHALLENGE_CONTEXTS.find((c) => c.id === 'record_plan')!;
    expect(ctx.tiers.map((v) => v.standard)).toEqual(['K.CC.B.5', '1.OA.A.2', '2.NBT.B.5', '3.MD.B.3', '4.OA.A.2', '5.OA.A.1', '6.SP.B.5c']);
    expect(ctx.tiers.map((v) => v.answer.map(toString).join(', '))).toEqual(['12', '12', '24', '12', '9', '24', '5']);
    expect(ctx.energyConfiguration).toEqual([3, 6, 9, 12]);
  });
});

describe('test setup', () => {
  it('finishBridgeForTest plays the bridge through with the real rules: the same saved state as finishing it by hand', async () => {
    const { game, backend } = setup();
    expect(game.finishBridgeForTest()).toBe(true);
    expect(game.crossingOpen()).toBe(true);
    expect(game.progress.xp).toBe(40);
    expect(game.projectProgress().complete).toBe(true);
    expect(game.activeQuestId()).toBe('q_wheel_01');
    await game.flush();
    const reopened = await new SaveStore(backend, ctx).open();
    expect(reopened.kind).toBe('loaded');
    // a second call changes nothing and pays nothing
    expect(game.finishBridgeForTest()).toBe(true);
    expect(game.progress.xp).toBe(40);
  });

  it('finishWheelForTest plays the wheel through with the real rules after the bridge: the regulator is next', async () => {
    const { game } = setup();
    expect(game.finishBridgeForTest()).toBe(true);
    expect(game.finishWheelForTest()).toBe(true);
    expect(game.wheelFixed()).toBe(true);
    expect(game.progress.xp).toBe(80);
    expect(game.activeQuestId()).toBe('q_regulator_01');
  });
});

describe('the open land (D65): build anywhere past the village, clear wild things, lines in one tap each', () => {
  const firstTree = () => {
    for (const [key, id] of WOODLAND.removableScenery!) if (id.startsWith('tree:')) return { id, cell: key.split(',').map(Number) as unknown as Vec3i };
    throw new Error('no removable tree');
  };

  it('clears a wild tree with the Remove tool, saves it, and undo puts it back', async () => {
    const { game, messages, store } = setup();
    const { id, cell } = firstTree();
    game.build.tool = 'remove';
    expect(at(game, cell)?.kind).toBe('applied');
    expect(messages.at(-1)).toBe('Cleared away the tree. Undo puts it back.');
    expect(game.world.cleared?.has(id)).toBe(true);
    // the whole trunk is gone: the explorer can walk where it stood, and build there
    expect(isSolid(WOODLAND, game.world, cell)).toBe(false);
    expect(isSolid(WOODLAND, game.world, [cell[0], cell[1] + 2, cell[2]])).toBe(false);
    expect(game.snapshot().cleared).toEqual([id]);
    await game.flush();
    const back = await store.open();
    expect(back.kind === 'loaded' && worldFromSave(back.save).cleared?.has(id)).toBe(true);
    game.undo();
    expect(game.world.cleared?.has(id)).toBe(false);
    expect(isSolid(WOODLAND, game.world, cell)).toBe(true);
    expect(game.snapshot().cleared).toBeUndefined();
  });

  it('builds in the open land but not in the village', () => {
    const { game } = setup();
    expect(at(game, [-30, groundHeight(WOODLAND, -30, -40), -40])?.kind).toBe('applied');
    expect(at(game, [12, 2, 2])).toMatchObject({ kind: 'rejected', reason: 'not_buildable' });
  });

  it('after Place the next spot is straight ahead, and a run keeps its direction whichever way the camera turns', () => {
    const { game } = setup();
    game.buildForward = [1, 0];
    at(game, [0, 2, 0]);
    expect(game.build.cursor).toEqual([1, 2, 0]);
    game.buildForward = [0, -1]; // the camera turned: the line still runs east
    game.confirmBuild();
    expect(game.build.cursor).toEqual([2, 2, 0]);
    // a piece placed up high keeps its height along the line
    game.buildForward = [0, 1];
    at(game, [5, 4, 5]);
    expect(game.build.cursor).toEqual([5, 4, 6]);
  });
});

describe('chapter 3: the orchard that grew sideways', () => {
  async function chapterTwoDone() {
    const first = finishingGame(await chapterOneDoneSave());
    expect(first.game.finishNotesForTest()).toBe(true);
    expect(first.game.finishOrchestraForTest()).toBe(true);
    expect(first.game.finishPostForTest()).toBe(true);
    expect(first.game.finishRecordForTest()).toBe(true);
    await first.game.flush();
    return finishingGame({ ...first.game.snapshot(), schemaVersion: 9, writeCount: 11 });
  }
  const answer = (game: Game, id: string) => {
    const view = game.openChallenge(id)!;
    expect(game.submitChallenge(id, view.variant.answer.map(toString))?.tone).toBe('correct');
    game.applyChallenge(id);
    return view;
  };

  it('quest 1: the leaning trees, the booster, the four gates shared 3 + 3 + 3 + 3; paid once', async () => {
    const { game, backend, rewards } = await chapterTwoDone();
    expect(game.activeQuestId()).toBe('q_orchard_01');
    expect(mouseAt(game)).toEqual([51.6, 3, 24.2]);
    expect(game.orchardView()).toMatchObject({ lean: 1, rows: [0, 0, 6, 6], booster: true, saplings: false, mark: false, outline: [] });
    game.placeAvatarForTest(51.6, 23.4);
    expect(said(game.interact('npc_field_mouse'))).toMatch(/leaning sideways/);
    expect(game.goal()?.id).toBe('poi_orchard');
    game.placeAvatarForTest(54.5, 23.4);
    expect(said(game.interact('poi_orchard'))).toMatch(/Twelve fruit trees/);
    game.placeAvatarForTest(59.4, 23.4);
    expect(said(game.interact('npc_inventor'))).toMatch(/Growth Booster/);
    game.placeAvatarForTest(51.9, 23.4);
    expect(said(game.interact('poi_sluice'))).toMatch(/two apple channels/);
    expect(game.interact('poi_sluice')).toMatchObject({ challenge: 'orchard_plan' });
    expect(game.turnGate(0, 1)).toBeNull();
    const view = answer(game, 'orchard_plan');
    expect(view.title).toBe("The orchard's water");
    expect(game.waterReady()).toBe(true);
    expect(game.gates).toEqual([0, 0, 0, 0]);
    // the old way: all to the pears
    for (let i = 0; i < 6; i++) { game.turnGate(2, 1); game.turnGate(3, 1); }
    expect(game.openGates()).toMatchObject({ kind: 'refused' });
    expect(rewards).toEqual([]);
    for (let i = 0; i < 3; i++) { game.turnGate(2, -1); game.turnGate(3, -1); game.turnGate(0, 1); game.turnGate(1, 1); }
    expect(game.gates).toEqual([3, 3, 3, 3]);
    const r = game.openGates()!;
    expect(r.kind).toBe('shared');
    if (r.kind !== 'shared') return;
    expect(said(r)).toMatch(/3 units to each row/);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_orchard_01_v1']);
    expect(game.progress.xp).toBe(360);
    expect(game.orchardView()).toMatchObject({ lean: 0.12, rows: [3, 3, 3, 3], booster: false });
    expect(game.openGates()).toBeNull();
    expect(said(game.interact('poi_sluice'))).toMatch(/all four channels/);
    expect(game.activeQuestId()).toBe('q_orchard_02');
    await game.flush();
    const later = await reloadGame(backend);
    expect(later.game.orchardView().lean).toBe(0.12);
    expect(later.game.progress.xp).toBe(360);
  });

  it('quest 2: the beds must really be built; the saplings go in; paid once', async () => {
    const { game, rewards } = await chapterTwoDone();
    expect(game.finishOrchardForTest()).toBe(true);
    rewards.length = 0;
    game.placeAvatarForTest(51.6, 23.4);
    expect(said(game.interact('npc_field_mouse'))).toMatch(/Eight little saplings/);
    expect(game.goal()?.id).toBe('poi_bed_plot');
    game.placeAvatarForTest(53.9, 27.5);
    expect(said(game.interact('poi_bed_plot'))).toMatch(/4 blocks long and 1 block wide/);
    expect(game.interact('poi_bed_plot')).toMatchObject({ challenge: 'beds_plan' });
    expect(game.orchardView().outline).toEqual(Array(8).fill(true));
    answer(game, 'beds_plan');
    game.placeAvatarForTest(51.0, 27.0);
    const cells = orchardBedCells();
    for (const c of cells.slice(0, 7)) expect(game.tryEditForTest({ type: 'place', cell: c, material: 'timber' }).kind).toBe('applied');
    expect(game.orchardView().outline.filter(Boolean)).toHaveLength(1);
    game.interact('poi_bed_plot');
    expect(rewards).toEqual([]);
    expect(game.tryEditForTest({ type: 'place', cell: cells[7]!, material: 'timber' }).kind).toBe('applied');
    expect(said(game.interact('poi_bed_plot'))).toMatch(/plant the saplings/);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_orchard_02_v1']);
    expect(game.progress.xp).toBe(400);
    expect(game.orchardView()).toMatchObject({ saplings: true, outline: [] });
    expect(game.activeQuestId()).toBe('q_orchard_03');
  });

  it('quest 3: the sluice surges every 3 beats, like the chime-wings; paid once', async () => {
    const { game, rewards } = await chapterTwoDone();
    expect(game.finishOrchardForTest()).toBe(true);
    expect(game.finishBedsForTest()).toBe(true);
    rewards.length = 0;
    expect(game.npcPlaces().find((n) => n.id === 'npc_hedgehog')!.position).toEqual([51.8, 3, 21.0]);
    game.placeAvatarForTest(51.8, 21.6);
    expect(said(game.interact('npc_hedgehog'))).toMatch(/It surges/);
    game.placeAvatarForTest(51.9, 23.4);
    expect(said(game.interact('poi_sluice'))).toMatch(/gushes, stops/);
    expect(game.orchardView().surgeEvery).toBe(3);
    expect(game.interact('poi_sluice')).toMatchObject({ challenge: 'surge_plan' });
    answer(game, 'surge_plan');
    expect(game.boardRhythm()?.id).toBe('sluice_board_01');
    for (const b of [2, 4, 6, 8, 10, 12]) game.toggleCup(b);
    expect(game.listen()).toMatchObject({ kind: 'refused' });
    for (const b of [2, 4, 6, 8, 10, 12, 3, 6, 9, 12]) game.toggleCup(b);
    const r = game.listen()!;
    expect(r.kind).toBe('listening');
    if (r.kind !== 'listening') return;
    expect(said(r)).toMatch(/Three places, one rhythm/);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_orchard_03_v1']);
    expect(game.progress.xp).toBe(440);
    expect(game.activeQuestId()).toBe('q_orchard_04');
  });

  it('quest 4: fair, not equal (3 to each row, 2 to each bed), the fourth mark; chapter 3 complete; paid once', async () => {
    const { game, backend, rewards } = await chapterTwoDone();
    expect(game.finishOrchardForTest()).toBe(true);
    expect(game.finishBedsForTest()).toBe(true);
    expect(game.finishSurgeForTest()).toBe(true);
    rewards.length = 0;
    game.placeAvatarForTest(51.6, 23.4);
    expect(said(game.interact('npc_field_mouse'))).toMatch(/share it equally/);
    game.placeAvatarForTest(59.4, 23.4);
    expect(said(game.interact('npc_inventor'))).toMatch(/not equal, but it is fair/);
    game.placeAvatarForTest(51.9, 23.4);
    expect(game.interact('poi_sluice')).toMatchObject({ challenge: 'fair_plan' });
    answer(game, 'fair_plan');
    expect(game.gates).toEqual([0, 0, 0, 0, 0, 0]);
    // equal shares are not fair: 16 does not go equally into 6, and the saplings would be flooded
    for (let g = 0; g < 6; g++) for (let i = 0; i < 2; i++) game.turnGate(g, 1);
    expect(game.openGates()).toMatchObject({ kind: 'refused' });
    for (let g = 0; g < 4; g++) game.turnGate(g, 1);
    expect(game.gates).toEqual([3, 3, 3, 3, 2, 2]);
    const r = game.openGates()!;
    expect(r.kind).toBe('shared');
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_orchard_04_v1']);
    expect(game.progress.xp).toBe(480);
    expect(game.orchardView()).toMatchObject({ rows: [3, 3, 3, 3], beds: [2, 2], mark: false });
    expect(game.story.quests['q_orchard_04']!.stage).toBe('mark');
    expect(said(game.interact('poi_sluice'))).toMatch(/ring with three dots/);
    expect(game.story.flags).toContain('chapter3_complete');
    expect(game.orchardView().mark).toBe(true);
    expect(game.story.quests['q_orchard_04']!.stage).toBe('done');
    expect(game.progress.xp).toBe(480);
    await game.flush();
    const later = await reloadGame(backend);
    expect(later.game.story.flags).toContain('chapter3_complete');
    expect(later.game.orchardView()).toMatchObject({ mark: true, saplings: true, beds: [2, 2] });
  });

  it('every grade asks about the same orchard', () => {
    const tiers = (id: string) => CHALLENGE_CONTEXTS.find((c) => c.id === id)!.tiers.map((v) => v.answer.map(toString).join(', '));
    expect(tiers('orchard_plan')).toEqual(['12', '12', '3', '3', '3', '1/4, 3', '3']);
    expect(tiers('beds_plan')).toEqual(['8', '8', '4', '1/4', '10', '2', '10']);
    expect(tiers('surge_plan')).toEqual(['4', '9', '12', '1/4', '3', '2', '10']);
    expect(tiers('fair_plan')).toEqual(['16', '16', '2', '3', '4', '1/2', '3, 1']);
    for (const id of ['orchard_plan', 'beds_plan', 'surge_plan', 'fair_plan']) {
      expect(CHALLENGE_CONTEXTS.find((c) => c.id === id)!.tiers.map((v) => v.grade)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    }
  });
});

describe('chapter 4: a map that won\'t stay still', () => {
  async function chapterThreeDone() {
    const first = finishingGame(await chapterOneDoneSave());
    for (const f of ['finishNotesForTest', 'finishOrchestraForTest', 'finishPostForTest', 'finishRecordForTest', 'finishOrchardForTest', 'finishBedsForTest', 'finishSurgeForTest', 'finishFairForTest'] as const) expect(first.game[f]()).toBe(true);
    await first.game.flush();
    return finishingGame({ ...first.game.snapshot(), schemaVersion: 9, writeCount: 13 });
  }
  const answer = (game: Game, id: string) => {
    const view = game.openChallenge(id)!;
    expect(game.submitChallenge(id, view.variant.answer.map(toString))?.tone).toBe('correct');
    game.applyChallenge(id);
    return view;
  };
  const place = (game: Game, cells: readonly (readonly [number, number, number])[]) => {
    for (const c of cells) expect(game.tryEditForTest({ type: 'place', cell: c as Vec3i, material: 'timber' }).kind).toBe('applied');
  };

  it('all four quests play through with the hooks; paid once each; chapter 4 complete', async () => {
    const { game, rewards } = await chapterThreeDone();
    expect(game.progress.xp).toBe(480);
    expect(game.activeQuestId()).toBe('q_map_01');
    for (const f of ['finishPathForTest', 'finishRootsForTest', 'finishMarkersForTest', 'finishRidgeForTest'] as const) expect(game[f]()).toBe(true);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_map_01_v1', 'rcpt_q_map_02_v1', 'rcpt_q_map_03_v1', 'rcpt_q_map_04_v1']);
    expect(game.progress.xp).toBe(640);
  });

  it('quest 1: the moved path, the ridge, the map, the end waymarker must really be built; paid once', async () => {
    const { game, backend, rewards } = await chapterThreeDone();
    expect(mouseAt(game)).toEqual([60.4, 4, 21.4]);
    expect(game.grassView()).toMatchObject({ ridgeStep: 6, creakEvery: null, pennant: false, boundary: false });
    game.placeAvatarForTest(60.4, 22.2);
    expect(said(game.interact('npc_field_mouse'))).toMatch(/all bent/);
    expect(game.goal()?.id).toBe('poi_old_stump');
    expect(said(game.interact('poi_old_stump'))).toMatch(/old stump/);
    expect(said(game.interact('poi_root_ridge'))).toMatch(/a root/);
    expect(said(game.interact('npc_hedgehog'))).toMatch(/wandering grasslands/);
    expect(game.interact('poi_flower_patch')).toMatchObject({ challenge: 'path_plan' });
    const view = answer(game, 'path_plan');
    expect(view.title).toBe('A path that moved');
    expect(game.grassView().outline.slice(0, 2)).toEqual([true, true]);
    game.placeAvatarForTest(72.5, 21.5);
    place(game, endMarkerCells().slice(0, 1));
    game.interact('poi_flower_patch');
    expect(rewards).toEqual([]);
    place(game, endMarkerCells().slice(1));
    expect(said(game.interact('poi_flower_patch'))).toMatch(/12 steps from the stump/);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_map_01_v1']);
    expect(game.progress.xp).toBe(520);
    expect(game.grassView().outline.every((o) => !o)).toBe(true);
    expect(game.activeQuestId()).toBe('q_map_02');
    await game.flush();
    const later = await reloadGame(backend);
    expect(later.game.progress.xp).toBe(520);
  });

  it('quest 2: the roots creak every 4 beats, not 3; paid once', async () => {
    const { game, rewards } = await chapterThreeDone();
    expect(game.finishPathForTest()).toBe(true);
    rewards.length = 0;
    expect(said(game.interact('npc_hedgehog'))).toMatch(/beat board/);
    expect(said(game.interact('poi_root_ridge'))).toMatch(/creaks/);
    expect(game.grassView().creakEvery).toBe(4);
    expect(game.interact('poi_root_ridge')).toMatchObject({ challenge: 'roots_plan' });
    answer(game, 'roots_plan');
    expect(game.boardRhythm()?.id).toBe('roots_board_01');
    for (const b of [3, 6, 9, 12]) game.toggleCup(b);
    expect(game.listen()).toMatchObject({ kind: 'refused' });
    for (const b of [3, 6, 9, 4, 8]) game.toggleCup(b);
    const r = game.listen()!;
    expect(r.kind).toBe('listening');
    if (r.kind !== 'listening') return;
    expect(said(r)).toMatch(/both rhythms land together/);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_map_02_v1']);
    expect(game.progress.xp).toBe(560);
  });

  it('quest 3: waymarkers every 4 steps, both ends; three to build, 2 blocks high; paid once', async () => {
    const { game, rewards } = await chapterThreeDone();
    expect(game.finishPathForTest()).toBe(true);
    expect(game.finishRootsForTest()).toBe(true);
    rewards.length = 0;
    expect(game.npcPlaces().find((n) => n.id === 'npc_inventor')!.position).toEqual([65.5, 4, 19.4]);
    expect(said(game.interact('npc_inventor'))).toMatch(/One every 4 steps/);
    expect(said(game.interact('poi_old_stump'))).toMatch(/12 steps east/);
    expect(game.interact('poi_old_stump')).toMatchObject({ challenge: 'markers_plan' });
    answer(game, 'markers_plan');
    expect(game.grassView().outline.slice(2, 8)).toEqual(Array(6).fill(true));
    game.placeAvatarForTest(64.5, 22.5);
    place(game, pathMarkerCells().slice(0, 5));
    game.interact('poi_old_stump');
    expect(rewards).toEqual([]);
    place(game, pathMarkerCells().slice(5));
    expect(said(game.interact('poi_old_stump'))).toMatch(/stay put/);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_map_03_v1']);
    expect(game.progress.xp).toBe(600);
  });

  it('quest 4: three records disagree; the flag at step 7; the ridge surfaces there; the fifth mark; chapter 4 complete', async () => {
    const { game, backend, rewards } = await chapterThreeDone();
    for (const f of ['finishPathForTest', 'finishRootsForTest', 'finishMarkersForTest'] as const) expect(game[f]()).toBe(true);
    rewards.length = 0;
    expect(said(game.interact('npc_field_mouse'))).toMatch(/3, 5, 7, 9/);
    expect(said(game.interact('npc_crow'))).toMatch(/sat on it/);
    expect(said(game.interact('npc_hedgehog'))).toMatch(/3, 4, 5, 6/);
    expect(game.interact('poi_root_ridge')).toMatchObject({ challenge: 'ridge_plan' });
    answer(game, 'ridge_plan');
    expect(game.grassView().outline.at(-1)).toBe(true);
    game.placeAvatarForTest(67.5, 22.5);
    place(game, ridgeFlagCells());
    expect(said(game.interact('poi_root_ridge'))).toMatch(/step 7/);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_map_04_v1']);
    expect(game.progress.xp).toBe(640);
    expect(game.grassView()).toMatchObject({ pennant: true, boundary: false, ridgeStep: 6 });
    expect(game.story.quests['q_map_04']!.stage).toBe('mark');
    expect(said(game.interact('poi_root_ridge'))).toMatch(/ring with three dots/);
    expect(game.story.flags).toContain('chapter4_complete');
    expect(game.grassView()).toMatchObject({ boundary: true, ridgeStep: 7 });
    expect(game.progress.xp).toBe(640);
    await game.flush();
    const later = await reloadGame(backend);
    expect(later.game.story.flags).toContain('chapter4_complete');
    expect(later.game.grassView()).toMatchObject({ boundary: true, pennant: true });
  });

  it('every grade asks about the same path, roots, waymarkers and ridge', () => {
    const tiers = (id: string) => CHALLENGE_CONTEXTS.find((c) => c.id === id)!.tiers.map((v) => v.answer.map(toString).join(', '));
    expect(tiers('path_plan')).toEqual(['12', '12', '12', '12', '12', '12', '12']);
    expect(tiers('roots_plan')).toEqual(['3', '8', '12', '3', '12', '4, 12', '4']);
    expect(tiers('markers_plan')).toEqual(['4', '3', '12', '4', '6', '8', '4']);
    expect(tiers('ridge_plan')).toEqual(['7', '7', '3', '7', '7', '7', '7']);
    for (const id of ['path_plan', 'roots_plan', 'markers_plan', 'ridge_plan']) {
      expect(CHALLENGE_CONTEXTS.find((c) => c.id === id)!.tiers.map((v) => v.grade)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    }
  });
});

describe('chapter 5: under the old fields', () => {
  async function chapterFourDone() {
    const first = finishingGame(await chapterOneDoneSave());
    for (const f of ['finishNotesForTest', 'finishOrchestraForTest', 'finishPostForTest', 'finishRecordForTest', 'finishOrchardForTest', 'finishBedsForTest', 'finishSurgeForTest', 'finishFairForTest', 'finishPathForTest', 'finishRootsForTest', 'finishMarkersForTest', 'finishRidgeForTest'] as const) expect(first.game[f]()).toBe(true);
    await first.game.flush();
    return finishingGame({ ...first.game.snapshot(), schemaVersion: 9, writeCount: 13 });
  }
  const answer = (game: Game, id: string) => {
    const view = game.openChallenge(id)!;
    expect(game.submitChallenge(id, view.variant.answer.map(toString))?.tone).toBe('correct');
    game.applyChallenge(id);
    return view;
  };
  const place = (game: Game, cells: readonly (readonly [number, number, number])[]) => {
    for (const c of cells) expect(game.tryEditForTest({ type: 'place', cell: c as Vec3i, material: 'timber' }).kind).toBe('applied');
  };
  const at = (game: Game, id: string) => game.npcPlaces().find((n) => n.id === id)!.position;

  it('all four quests play through with the hooks; paid once each; chapter 5 and the first story complete', async () => {
    const { game, rewards, chapters } = await chapterFourDone();
    expect(game.progress.xp).toBe(640);
    expect(game.activeQuestId()).toBe('q_fields_01');
    for (const f of ['finishBarnForTest', 'finishFlumesForTest', 'finishHumForTest', 'finishStoneForTest'] as const) expect(game[f]()).toBe(true);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_fields_01_v1', 'rcpt_q_fields_02_v1', 'rcpt_q_fields_03_v1', 'rcpt_q_fields_04_v1']);
    expect(game.progress.xp).toBe(800);
    expect(chapters.length).toBe(1);
    expect(game.fieldsView()).toMatchObject({ hatch: 'drained', green: true, stone: 'running', flumes: [2, 4, 6] });
  });

  it('quest 1: the map of marks, the turtle, the sagging beam; both props must really be built; paid once', async () => {
    const { game, backend, rewards } = await chapterFourDone();
    expect(at(game, 'npc_turtle')).toEqual([77.4, 3, 22.2]);
    expect(game.fieldsView()).toMatchObject({ hatch: 'shut', humEvery: null, stone: 'cellar', green: false });
    game.placeAvatarForTest(66.5, 23.2);
    expect(said(game.interact('npc_hedgehog'))).toMatch(/further east/);
    expect(at(game, 'npc_hedgehog')).toEqual([76.3, 3, 19.6]);
    expect(game.goal()?.id).toBe('npc_turtle');
    game.placeAvatarForTest(77.4, 23.0);
    expect(said(game.interact('npc_turtle'))).toMatch(/barn hums/);
    game.placeAvatarForTest(81.5, 21.8);
    expect(said(game.interact('poi_cellar_hatch'))).toMatch(/sags/);
    expect(game.interact('poi_cellar_hatch')).toMatchObject({ challenge: 'props_plan' });
    const view = answer(game, 'props_plan');
    expect(view.title).toBe('The barn that hums');
    expect(game.fieldsView().outline).toEqual(Array(6).fill(true));
    game.placeAvatarForTest(81.5, 22.4);
    place(game, barnPropCells().slice(0, 5));
    game.placeAvatarForTest(81.5, 21.8);
    game.interact('poi_cellar_hatch');
    expect(rewards).toEqual([]);
    game.placeAvatarForTest(81.5, 22.4);
    place(game, barnPropCells().slice(5));
    game.placeAvatarForTest(81.5, 21.8);
    expect(said(game.interact('poi_cellar_hatch'))).toMatch(/dark water/);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_fields_01_v1']);
    expect(game.progress.xp).toBe(680);
    expect(game.fieldsView()).toMatchObject({ hatch: 'flooded' });
    expect(game.fieldsView().outline.every((o) => !o)).toBe(true);
    expect(game.activeQuestId()).toBe('q_fields_02');
    await game.flush();
    const later = await reloadGame(backend);
    expect(later.game.progress.xp).toBe(680);
    expect(later.game.fieldsView().hatch).toBe('flooded');
  });

  it('quest 2: 12 units into flumes 2, 4 and 6; equal shares refused; paid once', async () => {
    const { game, rewards } = await chapterFourDone();
    expect(game.finishBarnForTest()).toBe(true);
    rewards.length = 0;
    expect(at(game, 'npc_inventor')).toEqual([86.2, 3, 23.4]);
    game.placeAvatarForTest(86.2, 24.2);
    expect(said(game.interact('npc_inventor'))).toMatch(/inefficient/);
    game.placeAvatarForTest(84.5, 24.6);
    expect(said(game.interact('poi_old_fields'))).toMatch(/2 steps long/);
    game.placeAvatarForTest(81.5, 21.8);
    expect(game.interact('poi_cellar_hatch')).toMatchObject({ challenge: 'flume_plan' });
    answer(game, 'flume_plan');
    expect(game.interact('poi_cellar_hatch')).toMatchObject({ water: true });
    for (let i = 0; i < 4; i++) for (const b of [0, 1, 2]) game.turnGate(b, 1);
    const refused = game.openGates()!;
    expect(refused).toMatchObject({ kind: 'refused' });
    if (refused.kind === 'refused') expect(refused.text).toMatch(/spill/);
    expect(rewards).toEqual([]);
    for (let i = 0; i < 2; i++) { game.turnGate(0, -1); game.turnGate(2, 1); }
    expect(game.gates).toEqual([2, 4, 6]);
    const r = game.openGates()!;
    expect(r.kind).toBe('shared');
    expect(said(r.kind === 'shared' ? r : null)).toMatch(/green shoots/i);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_fields_02_v1']);
    expect(game.progress.xp).toBe(720);
    expect(game.fieldsView()).toMatchObject({ hatch: 'drained', green: true, flumes: [2, 4, 6] });
  });

  it('quest 3: the hum comes every 6 beats, every second chime; paid once', async () => {
    const { game, rewards } = await chapterFourDone();
    expect(game.finishBarnForTest()).toBe(true);
    expect(game.finishFlumesForTest()).toBe(true);
    rewards.length = 0;
    game.placeAvatarForTest(76.3, 20.4);
    expect(said(game.interact('npc_hedgehog'))).toMatch(/louder/);
    game.placeAvatarForTest(81.5, 21.8);
    expect(said(game.interact('poi_cellar_hatch'))).toMatch(/stone/);
    expect(game.fieldsView().humEvery).toBe(6);
    expect(game.interact('poi_cellar_hatch')).toMatchObject({ challenge: 'hum_plan' });
    answer(game, 'hum_plan');
    expect(game.boardRhythm()?.id).toBe('hum_board_01');
    for (const b of [3, 6, 9, 12]) game.toggleCup(b);
    expect(game.listen()).toMatchObject({ kind: 'refused' });
    for (const b of [3, 9]) game.toggleCup(b);
    const r = game.listen()!;
    expect(r.kind).toBe('listening');
    if (r.kind !== 'listening') return;
    expect(said(r)).toMatch(/all three meet on beat 12/);
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_fields_03_v1']);
    expect(game.progress.xp).toBe(760);
  });

  it('quest 4: the stone is lifted, its rings take 4, 3 and 2; the turtle does not know why; chapter 5 complete once', async () => {
    const { game, backend, rewards, chapters } = await chapterFourDone();
    for (const f of ['finishBarnForTest', 'finishFlumesForTest', 'finishHumForTest'] as const) expect(game[f]()).toBe(true);
    rewards.length = 0;
    game.placeAvatarForTest(86.2, 24.2);
    expect(said(game.interact('npc_inventor'))).toMatch(/measured the steps/);
    expect(game.fieldsView().stone).toBe('plinth');
    game.placeAvatarForTest(84.5, 21.6);
    expect(said(game.interact('poi_counting_stone'))).toMatch(/ring with three dots/);
    game.placeAvatarForTest(77.4, 23.0);
    expect(said(game.interact('npc_turtle'))).toMatch(/counting stone/);
    game.placeAvatarForTest(84.5, 21.6);
    expect(game.interact('poi_counting_stone')).toMatchObject({ challenge: 'stone_plan' });
    answer(game, 'stone_plan');
    for (let i = 0; i < 3; i++) for (const b of [0, 1, 2]) game.turnGate(b, 1);
    expect(game.openGates()).toMatchObject({ kind: 'refused' });
    game.turnGate(2, -1);
    game.turnGate(0, 1);
    expect(game.gates).toEqual([4, 3, 2]);
    expect(game.openGates()?.kind).toBe('shared');
    expect(rewards.map((x) => x.id)).toEqual(['rcpt_q_fields_04_v1']);
    expect(game.progress.xp).toBe(800);
    expect(game.fieldsView().stone).toBe('running');
    expect(game.story.flags).not.toContain('chapter5_complete');
    expect(game.goal()?.id).toBe('npc_turtle');
    game.placeAvatarForTest(77.4, 23.0);
    expect(said(game.interact('npc_turtle'))).toMatch(/I do not know/);
    expect(game.story.flags).toContain('chapter5_complete');
    expect(chapters.length).toBe(1);
    expect(said(game.interact('npc_turtle'))).toMatch(/sit with me/);
    expect(chapters.length).toBe(1);
    expect(game.progress.xp).toBe(800);
    await game.flush();
    const later = await reloadGame(backend);
    expect(later.game.story.flags).toContain('chapter5_complete');
    expect(later.game.fieldsView()).toMatchObject({ stone: 'running', green: true });
  });

  it('every grade asks about the same props, flumes, hum and counting stone', () => {
    const tiers = (id: string) => CHALLENGE_CONTEXTS.find((c) => c.id === id)!.tiers.map((v) => v.answer.map(toString).join(', '));
    expect(tiers('props_plan')).toEqual(['6', '6', '4', '6', '6', '6', '3']);
    expect(tiers('flume_plan')).toEqual(['6', '6', '6', '6', '4', '1/3', '2, 4, 6']);
    expect(tiers('hum_plan')).toEqual(['2', '12', '12', '2', '12', '2', '6']);
    expect(tiers('stone_plan')).toEqual(['4', '9', '3', '2', '9', '4, 3, 2', '2, 1']);
    for (const id of ['props_plan', 'flume_plan', 'hum_plan', 'stone_plan']) {
      expect(CHALLENGE_CONTEXTS.find((c) => c.id === id)!.tiers.map((v) => v.grade)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    }
  });
});
