import { describe, expect, it } from 'vitest';
import { BASIC_MATERIAL_IDS } from '../content/materials.ts';
import { WOODLAND } from '../content/woodland.ts';
import { editsForSave, MemoryBackend, parseSave, SaveStore, worldFromSave, type SaveV1 } from './save.ts';

const ctx = { region: WOODLAND, placeableMaterials: BASIC_MATERIAL_IDS };
const base = (): Omit<SaveV1, 'writeCount' | 'schemaVersion'> => ({
  contentVersion: WOODLAND.contentVersion,
  profileId: 'local-1a2b3c4d',
  savedAt: 1_000,
  worldRevision: 1,
  edits: [{ cell: [5, 2, 5], material: 'timber', rotation: 0 }],
  checkpoint: [13.5, 2, 7.5],
  heading: 0,
  settings: { reducedMotion: false },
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
    expect(world.edits.get('5,2,5')).toEqual({ material: 'timber', rotation: 0 });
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
    const newer = JSON.stringify({ ...base(), schemaVersion: 2, writeCount: 1 });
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
  const text = (over: Record<string, unknown>) => JSON.stringify({ ...base(), schemaVersion: 1, writeCount: 1, ...over });
  it.each([
    ['tampered edit into protected land', { edits: [{ cell: [17, 1, 15], material: 'timber', rotation: 0 }] }, 'invalid_content'],
    ['quest-only material', { edits: [{ cell: [5, 2, 5], material: 'timber_deck', rotation: 0 }] }, 'invalid_content'],
    ['duplicate cells', { edits: [{ cell: [5, 2, 5], material: 'timber', rotation: 0 }, { cell: [5, 2, 5], material: 'stone', rotation: 0 }] }, 'corrupt'],
    ['fractional cell', { edits: [{ cell: [5.5, 2, 5], material: 'timber', rotation: 0 }] }, 'corrupt'],
    ['bad rotation', { edits: [{ cell: [5, 2, 5], material: 'timber', rotation: 45 }] }, 'corrupt'],
    ['NaN checkpoint', { checkpoint: [null, 2, 3] }, 'corrupt'],
    ['other region', { contentVersion: 'elsewhere' }, 'wrong_region'],
    ['personal data shaped id', { profileId: 'Jane Smith' }, 'corrupt'],
  ])('rejects %s', (_label, over, reason) => {
    expect(parseSave(text(over), ctx)).toMatchObject({ ok: false, reason });
  });
});
