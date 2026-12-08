/** Stores theme records, defaults and font assets in memory. */

import { ThemeAssetMissingError, ThemeNotFoundError } from './theme-errors';
import {
  allowWrite,
  assetTime,
  bodyTime,
  checkedMeta,
  checkRevision,
  hashAsset,
  incomingMeta,
  themeAssetIds,
} from './theme-record';
import type { ThemeMeta, ThemeStore } from './theme-types';

interface BodyEntry {
  id: string;
  body: string;
  storedAt: number;
}
type StoredThemeMeta = ThemeMeta & { deletedAt?: number };
interface StoredThemeRecord extends BodyEntry {
  meta: StoredThemeMeta;
}
interface AssetEntry {
  id: string;
  file: Blob;
  addedAt: number;
}

/** Creates an in-memory theme store.
 * @throws ThemeNotAllowedError, ThemeFormatError, ThemeAssetMissingError or StaleThemeError from put.
 * @throws ThemeNotAllowedError, ThemeNotFoundError or StaleThemeError from delete.
 * @throws When reading or hashing asset bytes fails in putAsset.
 */
export function createMemoryThemeStore(): ThemeStore {
  const records = new Map<string, StoredThemeRecord>();
  const assets = new Map<string, AssetEntry>();
  let defaultId: string | null = null;
  function collectPrevious(previous?: StoredThemeRecord) {
    const referenced = new Set([...records.values()].flatMap(({ body }) => themeAssetIds(body)));
    for (const id of themeAssetIds(previous?.body ?? '')) {
      const asset = assets.get(id);
      if (asset && asset.addedAt <= (previous?.storedAt ?? 0) && !referenced.has(id))
        assets.delete(id);
    }
  }
  return {
    kind: 'memory',
    async list() {
      return [...records.values()]
        .filter(({ meta }) => meta.deletedAt === undefined)
        .map(({ meta, body }) => ({ meta: checkedMeta({ meta, body }, meta.revision), body }));
    },
    async get(id) {
      const record = records.get(id);
      return record && record.meta.deletedAt === undefined
        ? { meta: checkedMeta(record, record.meta.revision), body: record.body }
        : null;
    },
    async put(record, { expectedRevision } = {}) {
      const input = structuredClone(record);
      const incoming = incomingMeta(input);
      const previous = records.get(input.meta.id);
      checkRevision(previous?.meta ?? null, expectedRevision);
      const meta = { ...incoming, revision: (previous?.meta.revision ?? 0) + 1 };
      const missing = meta.assetIds.filter((id) => !assets.has(id));
      if (missing.length > 0) throw new ThemeAssetMissingError(missing);
      records.set(meta.id, {
        id: meta.id,
        meta,
        body: input.body,
        storedAt: bodyTime(
          meta.assetIds.map((id) => assets.get(id)),
          Date.now(),
        ),
      });
      collectPrevious(previous);
      return structuredClone(meta);
    },
    async delete(id, { expectedRevision } = {}) {
      allowWrite(id);
      const previous = records.get(id);
      if (!previous || previous.meta.deletedAt !== undefined) throw new ThemeNotFoundError(id);
      checkRevision(previous.meta, expectedRevision);
      records.set(id, { ...previous, meta: { ...previous.meta, deletedAt: Date.now() }, body: '' });
      if (defaultId === id) defaultId = null;
      collectPrevious(previous);
    },
    async getDefaultId() {
      return defaultId;
    },
    async setDefaultId(id) {
      defaultId = id;
    },
    async putAsset(file) {
      const id = await hashAsset(file);
      assets.set(id, {
        id,
        file,
        addedAt: assetTime(id, [...records.values()], assets.get(id), Date.now()),
      });
      return id;
    },
    async getAsset(id) {
      return assets.get(id)?.file ?? null;
    },
  };
}
