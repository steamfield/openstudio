/** Defines the observable theme storage rules shared by browser and server adapters. */

import { ThemeFormatError } from '@openstudio/core/theme/parse';
import { BUILT_IN_IDS, type StudioTheme } from '@openstudio/core/theme/types';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
  ThemeNotFoundError,
} from '../src/theme-errors';
import type { ThemeRecord, ThemeStore } from '../src/theme-types';

/** A theme record with the exact metadata and asset order expected by the store contract. */
export function themeRecord(id = 'herald', assetIds: string[] = []): ThemeRecord {
  const theme: StudioTheme = {
    format: 'openstudio-theme',
    version: 1,
    id,
    name: id,
    config: {},
    footer: { attribution: true },
    fonts: assetIds.map((assetId) => ({
      family: 'Herald Sans',
      weight: '400',
      style: 'normal',
      assetId,
    })),
  };
  return {
    meta: { id, name: id, revision: 0, updatedAt: 100, status: 'ok', assetIds, editable: true },
    body: JSON.stringify(theme),
  };
}

/** Runs all fifteen shared theme storage cases against an adapter. */
export function describeThemeStore(
  api: {
    describe: (name: string, run: () => void) => unknown;
    it: (name: string, run: () => Promise<void>) => unknown;
    expect: (actual: unknown) => {
      toBe(expected: unknown): unknown;
      toBeNull(): unknown;
      toEqual(expected: unknown): unknown;
      toMatchObject(expected: object): unknown;
      rejects: {
        toBeInstanceOf(
          expected:
            | typeof StaleThemeError
            | typeof ThemeNotFoundError
            | typeof ThemeNotAllowedError
            | typeof ThemeFormatError
            | typeof ThemeAssetMissingError,
        ): unknown;
        toMatchObject(expected: object): unknown;
        toHaveProperty(key: string, value: unknown): unknown;
      };
    };
  },
  make: () => Promise<ThemeStore> | ThemeStore,
): void {
  const { describe, it, expect } = api;
  const createStore = make;
  describe('shared themes', () => {
    it('reads and lists a new theme at revision one and advances an accepted edit', async () => {
      const store = await createStore();
      const input = themeRecord();
      expect(await store.get(input.meta.id)).toBeNull();
      const meta = await store.put(input, { expectedRevision: null });
      expect(meta).toEqual({ ...input.meta, revision: 1 });
      expect(await store.get(meta.id)).toEqual({ meta, body: input.body });
      expect(await store.list()).toEqual([{ meta, body: input.body }]);
      expect(await store.put(input, { expectedRevision: 1 })).toEqual({ ...meta, revision: 2 });
    });

    it('rejects stale puts and deletes with the current metadata without changing the record', async () => {
      const store = await createStore();
      const input = themeRecord();
      const current = await store.put(input);
      for (const write of [
        () => store.put(themeRecord('herald'), { expectedRevision: 0 }),
        () => store.put(themeRecord('herald'), { expectedRevision: null }),
        () => store.delete('herald', { expectedRevision: 0 }),
      ]) {
        const result = write();
        await expect(result).rejects.toBeInstanceOf(StaleThemeError);
        await expect(result).rejects.toMatchObject({ current });
      }
      expect(await store.get('herald')).toEqual({ meta: current, body: input.body });
      await store.delete('herald', { expectedRevision: 1 });
      expect(await store.get('herald')).toBeNull();
      expect(await store.list()).toEqual([]);
    });

    it('reports missing deletes and puts expecting an existing revision', async () => {
      const store = await createStore();
      await expect(store.delete('missing')).rejects.toBeInstanceOf(ThemeNotFoundError);
      const write = store.put(themeRecord(), { expectedRevision: 1 });
      await expect(write).rejects.toBeInstanceOf(StaleThemeError);
      await expect(write).rejects.toMatchObject({ current: null });
      expect(await store.list()).toEqual([]);
    });

    it('refuses writes and deletes of every reserved id', async () => {
      for (const id of BUILT_IN_IDS) {
        const store = await createStore();
        const saving = store.put(themeRecord(id));
        await expect(saving).rejects.toBeInstanceOf(ThemeNotAllowedError);
        await expect(saving).rejects.toHaveProperty(
          'message',
          'Built-in themes cannot be changed. Duplicate this one to edit it.',
        );
        await expect(store.delete(id)).rejects.toBeInstanceOf(ThemeNotAllowedError);
        expect(await store.list()).toEqual([]);
      }
    });

    it('addresses assets by hex SHA-256 of their bytes and reads their exact content', async () => {
      const store = await createStore();
      const bytes = new Blob(['abc']);
      const id = await store.putAsset(bytes);
      expect(id).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
      expect(await store.putAsset(new Blob(['abc']))).toBe(id);
      expect(await store.putAsset(new Blob(['abcd']))).toBe(
        '88d4266fd4e6338d13b845fcf289579d209c897823b9217da3e161936f031589',
      );
      expect(await (await store.getAsset(id))?.text()).toBe('abc');
      expect(await store.getAsset('missing')).toBeNull();
    });

    it('keeps pending uploads and collects only references dropped by the changed theme', async () => {
      const store = await createStore();
      const pending = await store.putAsset(new Blob(['pending']));
      const shared = await store.putAsset(new Blob(['shared']));
      await store.put(themeRecord('unrelated'));
      expect(await (await store.getAsset(pending))?.text()).toBe('pending');
      await store.put(themeRecord('a', [shared]));
      await store.put(themeRecord('b', [shared]));
      await store.delete('a');
      expect(await (await store.getAsset(pending))?.text()).toBe('pending');
      expect(await (await store.getAsset(shared))?.text()).toBe('shared');
      await store.put(themeRecord('b'));
      expect(await store.getAsset(shared)).toBeNull();
      await store.put(themeRecord('a', [pending]));
      await store.delete('a');
      expect(await store.getAsset(pending)).toBeNull();
    });

    it('retains a revision floor across deletion and recreation of the same id', async () => {
      const store = await createStore();
      const input = themeRecord();
      const original = await store.put(input);
      await store.delete(original.id);
      expect(await store.get(original.id)).toBeNull();
      expect(await store.list()).toEqual([]);
      await expect(store.delete(original.id)).rejects.toBeInstanceOf(ThemeNotFoundError);
      const deletedWrite = store.put(input, { expectedRevision: original.revision });
      await expect(deletedWrite).rejects.toBeInstanceOf(StaleThemeError);
      await expect(deletedWrite).rejects.toMatchObject({ current: null });
      const recreated = await store.put(input, { expectedRevision: null });
      const stale = store.put(input, { expectedRevision: original.revision });
      await expect(stale).rejects.toBeInstanceOf(StaleThemeError);
      await expect(stale).rejects.toMatchObject({ current: recreated });
      expect(recreated.revision).toBe(original.revision + 1);
      expect(await store.get(original.id)).toEqual({ meta: recreated, body: input.body });
    });

    it('derives readable metadata names from the body on put, get and list', async () => {
      const store = await createStore();
      const input = themeRecord();
      input.meta.name = 'Outdated metadata';
      const meta = await store.put(input);
      expect(meta).toEqual({ ...themeRecord().meta, revision: 1 });
      expect(await store.get(meta.id)).toEqual({ meta, body: input.body });
      expect(await store.list()).toEqual([{ meta, body: input.body }]);
    });

    it('refuses a write whose metadata id differs from its readable body id', async () => {
      const store = await createStore();
      const input = themeRecord();
      input.meta.id = 'other-id';
      await expect(store.put(input)).rejects.toBeInstanceOf(ThemeFormatError);
      expect(await store.get('other-id')).toBeNull();
      expect(await store.get('herald')).toBeNull();
      expect(await store.list()).toEqual([]);
    });

    it('keeps stored metadata intact when a caller edits a stale-write error', async () => {
      const store = await createStore();
      const input = themeRecord();
      const meta = await store.put(input);
      const stale: unknown = await store
        .put(input, { expectedRevision: 0 })
        .catch((error: unknown) => error);
      expect(stale).toMatchObject({ name: 'StaleThemeError', current: meta });
      if (!(stale instanceof StaleThemeError) || !stale.current)
        throw new Error('Expected the stored metadata in the stale-write error.');
      stale.current.updatedAt = 999;
      stale.current.name = 'Changed through the error';
      stale.current.assetIds.push('changed-through-the-error');
      expect(await store.get(meta.id)).toEqual({ meta, body: input.body });
    });

    it('stores and clears the default id independently of themes', async () => {
      const store = await createStore();
      expect(await store.getDefaultId()).toBeNull();
      await store.setDefaultId('broadsheet');
      expect(await store.getDefaultId()).toBe('broadsheet');
      await store.setDefaultId(null);
      expect(await store.getDefaultId()).toBeNull();
    });

    it('refuses invalid bodies without storing a record', async () => {
      for (const body of [
        '{broken',
        JSON.stringify({ version: 1 }),
        JSON.stringify({ version: 2 }),
      ]) {
        const store = await createStore();
        await expect(store.put({ ...themeRecord(), body })).rejects.toBeInstanceOf(
          ThemeFormatError,
        );
        expect(await store.get('herald')).toBeNull();
        expect(await store.list()).toEqual([]);
      }
    });

    it('refuses missing font assets without changing the record or collecting stored assets', async () => {
      const store = await createStore();
      const stored = await store.putAsset(new Blob(['stored font']));
      const input = themeRecord('herald', [stored]);
      const meta = await store.put(input);
      const saving = store.put(themeRecord('herald', ['missing-a', stored, 'missing-b']), {
        expectedRevision: meta.revision,
      });
      await expect(saving).rejects.toBeInstanceOf(ThemeAssetMissingError);
      await expect(saving).rejects.toMatchObject({
        name: 'ThemeAssetMissingError',
        assetIds: ['missing-a', 'missing-b'],
        message: 'This theme uses a font file that is no longer stored. Upload the font again.',
      });
      expect(await store.get('herald')).toEqual({ meta, body: input.body });
      expect(await (await store.getAsset(stored))?.text()).toBe('stored font');
      await expect(store.put(themeRecord('new', ['missing-a']))).rejects.toMatchObject({
        name: 'ThemeAssetMissingError',
        assetIds: ['missing-a'],
      });
      expect(await store.get('new')).toBeNull();
    });

    it('clears a deleted default while keeping another theme’s default', async () => {
      const store = await createStore();
      await store.put(themeRecord('a'));
      await store.put(themeRecord('b'));
      await store.setDefaultId('a');
      await store.delete('b');
      expect(await store.getDefaultId()).toBe('a');
      await store.delete('a');
      expect(await store.getDefaultId()).toBeNull();
    });

    it('isolates stored metadata from mutations of inputs and returned values', async () => {
      const store = await createStore();
      const input = themeRecord();
      const write = store.put(input);
      input.meta.name = 'Changed';
      input.meta.assetIds.push('changed');
      input.body = '{}';
      const meta = await write;
      meta.updatedAt = 999;
      meta.name = 'Changed again';
      (await store.list())[0].meta.assetIds.push('also changed');
      expect(await store.get('herald')).toEqual({
        meta: { ...themeRecord().meta, revision: 1 },
        body: themeRecord().body,
      });
    });
  });
}
