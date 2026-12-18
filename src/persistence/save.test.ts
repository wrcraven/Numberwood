import { describe, expect, it } from 'vitest';
import { BASIC_MATERIAL_IDS } from '../content/materials.ts';
import { WOODLAND } from '../content/woodland.ts';
import { PALETTE_IDS } from '../content/palette.ts';
import { STORY } from '../content/story.ts';
import { CHALLENGE_CONTEXTS } from '../content/challenges.ts';
import { ENCOUNTERS } from '../content/encounters.ts';
import { BRIDGE_PROJECT, PROJECTS } from '../content/projects.ts';
import { DEFAULT_APPEARANCE } from '../domain/avatar/appearance.ts';
import { initialLearning } from '../domain/learning/challenge.ts';
import { initialStory, interact } from '../domain/narrative/story.ts';
import { initialProgress } from '../domain/progress/progress.ts';
import { editsForSave, MemoryBackend, parseSave, SaveStore, worldFromSave, type Save } from './save.ts';

const ctx = { region: WOODLAND, placeableMaterials: BASIC_MATERIAL_IDS, story: STORY, challenges: CHALLENGE_CONTEXTS, projects: PROJECTS, palette: PALETTE_IDS, encounters: ENCOUNTERS };
const base = (): Omit<Save, 'writeCount' | 'schemaVersion'> => ({
  contentVersion: WOODLAND.contentVersion,
  profileId: 'local-1a2b3c4d',
  savedAt: 1_000,
  worldRevision: 1,
  edits: [{ cell: [5, 2, 5], material: 'timber', rotation: 0, shape: 'cube', color: null }],
  checkpoint: [13.5, 2, 7.5],
  heading: 0,
  settings: { reducedMotion: false, readAloud: true, music: 0.6 },
  story: interact(STORY, initialStory(STORY), 'npc_inventor').state,
  learning: initialLearning('adding'),
  appearance: { ...DEFAULT_APPEARANCE, species: 'fox', hat: 'acorn_cap' },
  progress: initialProgress(),
  encounter: null,
});

describe('save store', () => {
  it('starts fresh, writes, and reloads the exact edits', async () => {
    const backend = new MemoryBackend();
    const store = new SaveStore(backend, ctx);
    expect(await store.open()).toEqual({ kind: 'fresh' });
    expect((await store.write(base())).ok).toBe(true);
    const reopened = await new SaveStore(backend, ctx).open();
    expect(reopened.kind).toBe('loaded');
    if (reopened.kind !== 'loaded') return;
    const world = worldFromSave(reopened.save);
    expect(world.edits.get('5,2,5')).toEqual({ material: 'timber', rotation: 0, shape: 'cube', color: null });
    expect(editsForSave(world)).toEqual(base().edits);
  });

  it('keeps the previous good snapshot and falls back to it when current is corrupt', async () => {
    const backend = new MemoryBackend();
    const store = new SaveStore(backend, ctx);
    await store.write(base());
    await store.write({ ...base(), worldRevision: 2, edits: [] });
    expect(backend.slot.previous).toContain('"worldRevision":1');
    backend.slot = { ...backend.slot, current: '{not json' };
    const r = await new SaveStore(backend, ctx).open();
    expect(r).toMatchObject({ kind: 'loaded', usedBackup: true, save: { worldRevision: 1 } });
  });

  it('refuses a newer schema without touching the stored data', async () => {
    const backend = new MemoryBackend();
    const newer = JSON.stringify({ ...base(), schemaVersion: 10, writeCount: 1 });
    backend.slot = { current: newer, previous: null };
    const r = await new SaveStore(backend, ctx).open();
    expect(r).toMatchObject({ kind: 'blocked', reason: 'unsupported_newer_version' });
    expect(backend.slot.current).toBe(newer);
  });

  it('rejects a stale write from a second tab instead of overwriting', async () => {
    const backend = new MemoryBackend();
    const tabA = new SaveStore(backend, ctx);
    const tabB = new SaveStore(backend, ctx);
    await tabA.open();
    await tabB.open();
    expect((await tabA.write(base())).ok).toBe(true);
    const r = await tabB.write({ ...base(), edits: [] });
    expect(r).toMatchObject({ ok: false, reason: 'conflict' });
    expect(backend.slot.current).toContain('timber');
  });

  it('reports storage errors (e.g. quota) and keeps the last valid snapshot', async () => {
    const backend = new MemoryBackend();
    const store = new SaveStore(backend, ctx);
    await store.write(base());
    const before = backend.slot;
    backend.failNextWrite = 'QuotaExceededError';
    expect(await store.write({ ...base(), edits: [] })).toEqual({ ok: false, reason: 'storage_error', detail: 'QuotaExceededError' });
    expect(backend.slot).toBe(before);
    expect((await store.write({ ...base(), edits: [] })).ok).toBe(true);
  });
});

describe('save validation', () => {
  const text = (over: Record<string, unknown>) => JSON.stringify({ ...base(), schemaVersion: 6, writeCount: 1, ...over });
  it.each([
    ['tampered edit into protected land', { edits: [{ cell: [17, 1, 15], material: 'timber', rotation: 0 }] }, 'invalid_content'],
    ['quest-only material', { edits: [{ cell: [5, 2, 5], material: 'timber_deck', rotation: 0 }] }, 'invalid_content'],
    ['duplicate cells', { edits: [{ cell: [5, 2, 5], material: 'timber', rotation: 0 }, { cell: [5, 2, 5], material: 'stone', rotation: 0 }] }, 'corrupt'],
    ['fractional cell', { edits: [{ cell: [5.5, 2, 5], material: 'timber', rotation: 0 }] }, 'corrupt'],
    ['bad rotation', { edits: [{ cell: [5, 2, 5], material: 'timber', rotation: 45 }] }, 'corrupt'],
    ['NaN checkpoint', { checkpoint: [null, 2, 3] }, 'corrupt'],
    ['other region', { contentVersion: 'elsewhere' }, 'wrong_region'],
    ['personal data shaped id', { profileId: 'Jane Smith' }, 'corrupt'],
    ['unknown story flag', { story: { quests: {}, flags: ['flying'], journal: [] } }, 'invalid_content'],
    ['missing story', { story: undefined }, 'invalid_content'],
    ['ordinary block in a deck cell', { edits: [{ cell: [...BRIDGE_PROJECT.ordered[0]!.cell], material: 'timber', rotation: 0 }] }, 'invalid_content'],
    ['deck plank off the outline', { edits: [{ cell: [17, 2, 15], material: 'timber_deck', rotation: 0 }] }, 'invalid_content'],
    ['unknown hat', { appearance: { ...DEFAULT_APPEARANCE, hat: 'crown_of_power' } }, 'invalid_content'],
    ['music louder than full', { settings: { reducedMotion: false, readAloud: true, music: 3 } }, 'corrupt'],
    ['sound effects not on or off', { settings: { reducedMotion: false, readAloud: true, music: 0.6, sounds: 'loud' } }, 'corrupt'],
    ['grade label as readiness', { learning: { ...initialLearning(), readiness: 'grade_3' } }, 'invalid_content'],
  ])('rejects %s', (_label, over, reason) => {
    expect(parseSave(text(over), ctx)).toMatchObject({ ok: false, reason });
  });

  it('sound effects: off is kept, and a save from before them reads as on (D71)', () => {
    const off = parseSave(text({ settings: { reducedMotion: false, readAloud: true, music: 0.6, sounds: false } }), ctx);
    expect(off.ok && off.save.settings).toEqual({ reducedMotion: false, readAloud: true, music: 0.6, sounds: false });
    const before = parseSave(text({}), ctx);
    expect(before.ok && before.save.settings.sounds).toBeUndefined();
  });

  it('a save from the smaller first woodland still loads: the world only grew around it', () => {
    const r = parseSave(text({ contentVersion: 'woodland-m0-1', edits: [{ cell: [5, 2, 5], material: 'timber', rotation: 0 }] }), ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.contentVersion).toBe(WOODLAND.contentVersion);
    expect(r.save.edits).toHaveLength(1);
  });

  it('blocks on the meadow and out in the open land are fine; in the village they are not', () => {
    expect(parseSave(text({ edits: [{ cell: [-15, 2, -15], material: 'timber', rotation: 0 }] }), ctx).ok).toBe(true);
    expect(parseSave(text({ edits: [{ cell: [-16, 2, -15], material: 'timber', rotation: 0 }] }), ctx).ok).toBe(true);
    expect(parseSave(text({ edits: [{ cell: [12, 2, 2], material: 'timber', rotation: 0 }] }), ctx)).toMatchObject({ ok: false, reason: 'invalid_content' });
  });

  it('every block from before shapes is a plain cube in its own colour', () => {
    const r = parseSave(text({ edits: [{ cell: [5, 2, 5], material: 'stone', rotation: 90 }] }), ctx);
    expect(r.ok && r.save.edits[0]).toEqual({ cell: [5, 2, 5], material: 'stone', rotation: 90, shape: 'cube', color: null });
  });

  it('keeps painted pieces of every kind; refuses unknown pieces and colours, and anything but plain planks in the deck', () => {
    const v7 = (edits: unknown[]) => JSON.stringify({ ...base(), schemaVersion: 7, writeCount: 1, edits });
    const ok = parseSave(v7([
      { cell: [5, 2, 5], material: 'brick', rotation: 90, shape: 'stairs', color: 'cherry' },
      { cell: [6, 2, 5], material: 'timber', rotation: 0, shape: 'lantern', color: null },
    ]), ctx);
    expect(ok.ok && ok.save.edits.map((e) => [e.shape, e.color])).toEqual([['stairs', 'cherry'], ['lantern', null]]);
    expect(parseSave(v7([{ cell: [5, 2, 5], material: 'brick', rotation: 0, shape: 'spaceship', color: null }]), ctx)).toMatchObject({ ok: false, reason: 'invalid_content' });
    // a colour the explorer mixed is kept exactly; anything else that is not a paint-box colour is refused
    const mixed = parseSave(v7([{ cell: [5, 2, 5], material: 'brick', rotation: 0, shape: 'cube', color: '#ff0000' }]), ctx);
    expect(mixed.ok && mixed.save.edits[0]!.color).toBe('#ff0000');
    for (const bad of ['#FF0000', '#ff00', 'red', '#ff00000', 7]) {
      expect(parseSave(v7([{ cell: [5, 2, 5], material: 'brick', rotation: 0, shape: 'cube', color: bad }]), ctx)).toMatchObject({ ok: false, reason: 'invalid_content' });
    }
    const deck = [...BRIDGE_PROJECT.ordered[0]!.cell];
    expect(parseSave(v7([{ cell: deck, material: 'timber_deck', rotation: 0, shape: 'cube', color: 'cherry' }]), ctx)).toMatchObject({ ok: false, reason: 'invalid_content' });
    expect(parseSave(v7([{ cell: deck, material: 'timber_deck', rotation: 0, shape: 'slab', color: null }]), ctx)).toMatchObject({ ok: false, reason: 'invalid_content' });
  });

  it('keeps deck planks placed in the outline', () => {
    const edits = BRIDGE_PROJECT.ordered.slice(0, 3).map((p) => ({ cell: [...p.cell], material: 'timber_deck', rotation: 0 }));
    const r = parseSave(text({ edits }), ctx);
    expect(r.ok && r.save.edits).toHaveLength(3);
  });
});

describe('save migration', () => {
  // exactly what an M0 build wrote (schema 1, no story)
  const m0 = JSON.stringify({
    contentVersion: 'woodland-m0-1', profileId: 'local-1a2b3c4d', savedAt: 5, writeCount: 3, worldRevision: 2,
    edits: [{ cell: [5, 2, 5], material: 'timber', rotation: 0 }, { cell: [5, 3, 5], material: 'moss', rotation: 0 }],
    checkpoint: [6.5, 2, 6.5], heading: 1, settings: { reducedMotion: true }, schemaVersion: 1,
  });
  it('upgrades a v1 save to v9: keeps every block and setting, starts the chapter fresh, no encounter under way', () => {
    const r = parseSave(m0, ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.schemaVersion).toBe(9);
    expect(r.save.encounter).toBeNull();
    expect(r.save.appearance).toEqual(DEFAULT_APPEARANCE);
    expect(r.save.settings).toEqual({ reducedMotion: true, readAloud: true, music: 0.6 });
    expect(r.save.learning).toEqual(initialLearning('unsure'));
    expect(r.save.edits).toHaveLength(2);
    expect(r.save.settings.reducedMotion).toBe(true);
    expect(r.save.writeCount).toBe(3);
    expect(r.save.story).toEqual(initialStory(STORY));
  });
  it('a v2 save keeps its story progress and gains an empty learning record', () => {
    const v2 = JSON.stringify({ ...base(), learning: undefined, schemaVersion: 2, writeCount: 1 });
    const r = parseSave(v2, ctx);
    expect(r.ok && r.save.story.quests['q_bridge_01']!.stage).toBe('inspect');
    expect(r.ok && r.save.learning.readiness).toBe('unsure');
  });
  it('a v3 save keeps learning and gains the default explorer and sound on', () => {
    const { appearance: _a, ...v3 } = { ...base(), settings: { reducedMotion: false }, schemaVersion: 3, writeCount: 1 };
    const r = parseSave(JSON.stringify(v3), ctx);
    expect(r.ok && r.save.learning.readiness).toBe('adding');
    expect(r.ok && r.save.appearance).toEqual(DEFAULT_APPEARANCE);
    expect(r.ok && r.save.settings.readAloud).toBe(true);
  });
  it('a v4 save keeps its look and gains the default name', () => {
    const { name: _n, eyes: _e, packColor: _p, markColor: _m, ...look } = base().appearance;
    const r = parseSave(JSON.stringify({ ...base(), appearance: look, schemaVersion: 4, writeCount: 1 }), ctx);
    expect(r.ok && r.save.appearance).toEqual({ ...look, name: 'Pip', eyes: 'dark', packColor: 'leather', markColor: 'shade' });
  });
  it('a v5 save keeps its look; new colours start where the old look was (light socks stay light)', () => {
    const { eyes: _e, packColor: _p, markColor: _m, ...look } = { ...base().appearance, marking: 'socks' as const };
    const r = parseSave(JSON.stringify({ ...base(), appearance: look, schemaVersion: 5, writeCount: 1 }), ctx);
    expect(r.ok && r.save.appearance).toEqual({ ...look, eyes: 'dark', packColor: 'leather', markColor: 'snow' });
  });
  it('refuses a colour that is not on the palette', () => {
    const r = parseSave(JSON.stringify({ ...base(), appearance: { ...base().appearance, eyes: '#ff00ff' }, schemaVersion: 6, writeCount: 1 }), ctx);
    expect(r).toMatchObject({ ok: false, reason: 'invalid_content' });
  });
  it('refuses a typed name that is not on the list', () => {
    const r = parseSave(JSON.stringify({ ...base(), appearance: { ...base().appearance, name: 'Alex Smith' }, schemaVersion: 6, writeCount: 1 }), ctx);
    expect(r).toMatchObject({ ok: false, reason: 'invalid_content' });
  });
  it('a store holding a v1 save loads it and the next write is v9 without a false conflict', async () => {
    const backend = new MemoryBackend();
    backend.slot = { current: m0, previous: null };
    const store = new SaveStore(backend, ctx);
    const opened = await store.open();
    expect(opened.kind).toBe('loaded');
    if (opened.kind !== 'loaded') return;
    const { writeCount: _w, schemaVersion: _s, ...rest } = opened.save;
    expect((await store.write(rest)).ok).toBe(true);
    expect(JSON.parse(backend.slot.current!).schemaVersion).toBe(9);
    expect(backend.slot.previous).toBe(m0); // the original v1 text is kept as the backup
  });
});
