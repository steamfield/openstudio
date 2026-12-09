/** Real temporary theme folders and serialized theme records for server tests. */
import { afterEach } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ThemeRecord } from '@openstudio/library/theme-types';
import {
  createFileThemeStore,
  type FileThemeStore,
  type ThemeDefaults,
} from '../../src/theme-store/file-theme-store';

/** Creates an isolated in-memory workspace default. */
export function defaults(): ThemeDefaults {
  let id: string | null = null;
  return {
    get: () => id,
    set: (next) => {
      id = next;
    },
  };
}
/** Serializes a valid theme with controllable id, name and font references. */
export function record(id = 'herald', assets: string[] = [], name = id): ThemeRecord {
  return {
    meta: { id, name, revision: 0, updatedAt: 100, status: 'ok', assetIds: assets, editable: true },
    body: JSON.stringify({
      format: 'openstudio-theme',
      version: 1,
      id,
      name,
      config: {},
      footer: { attribution: true },
      fonts: assets.map((assetId) => ({
        family: 'Herald Sans',
        weight: '400',
        style: 'normal',
        assetId,
      })),
    }),
  };
}
/** Tracks real stores and folders for finalization after every case.
 * @throws Filesystem errors when setup or cleanup cannot complete. */
export function folders() {
  const paths: string[] = [];
  const stores: FileThemeStore[] = [];
  afterEach(async () => {
    for (const store of stores.splice(0)) await store.close();
    for (const path of paths.splice(0)) await rm(path, { recursive: true, force: true });
  });
  return {
    async temp() {
      const path = await mkdtemp(join(tmpdir(), 'theme-store-'));
      paths.push(path);
      return path;
    },
    async open(path: string, options: Partial<Parameters<typeof createFileThemeStore>[1]> = {}) {
      const store = await createFileThemeStore(path, {
        now: Date.now,
        defaults: defaults(),
        ...options,
      });
      stores.push(store);
      return store;
    },
  };
}
