/** Stores themes and content-addressed fonts in the workspace data folder. */
import { createHash } from 'node:crypto';
import * as nodeFs from 'node:fs/promises';
import { join } from 'node:path';
import { ThemeFormatError } from '@openstudio/core/theme/parse';
import { ThemeNotFoundError } from '@openstudio/library/theme-errors';
import {
  allowWrite,
  assetTime,
  bodyTime,
  checkedMeta,
  checkRevision,
  incomingMeta,
  themeAssetIds,
} from '@openstudio/library/theme-record';
import type { ThemeMeta, ThemeRecord, ThemeStore } from '@openstudio/library/theme-types';
import type { FileStoreFs } from '../file-store/file-store';
import { atomicWrite, hasCode, readProjectText, remove, withSpaceError } from '../file-store/io';
import type { Logger } from '../logging';
import { assetExists, assetPath, collectAssets, requireAssets } from './theme-assets';
import {
  isAssetId,
  isThemeId,
  readThemeIndex,
  rebuildThemeIndex,
  THEME_SUFFIX,
  type ThemeIndex,
  themeIds,
  writeThemeIndex,
} from './theme-index';

/** Workspace settings supplied by the accounts database. */
export interface ThemeDefaults {
  /** Reads the saved default. @throws Settings backend errors. */
  get(): string | null;
  /** Stores or clears the default. @throws Settings backend errors. */
  set(id: string | null): void;
}
/** A theme store whose pending writes can be drained before database shutdown. */
export type FileThemeStore = ThemeStore & {
  kind: 'file';
  /** Waits for every queued write to finish. */
  close(): Promise<void>;
};

/** Opens theme directories, recovers the index and sweeps uploads older than one day.
 * @throws StoreFullError when initialization or sweeping runs out of space.
 * @throws Filesystem errors when the folder cannot be read or written. */
export async function createFileThemeStore(
  folder: string,
  options: {
    now: () => number;
    defaults: ThemeDefaults;
    fs?: FileStoreFs;
    logger?: Logger;
  },
): Promise<FileThemeStore> {
  return withSpaceError(async () => {
    const fs = options.fs ?? nodeFs;
    for (const directory of ['themes', 'themes/assets', '.openstudio/tmp'])
      await fs.mkdir(join(folder, directory), { recursive: true });
    const index =
      (await readThemeIndex(folder, fs, options.logger)) ?? (await rebuildThemeIndex(folder, fs));
    const store = new DiskThemes(folder, fs, index, options);
    await store.sweep();
    return store;
  });
}

class DiskThemes implements FileThemeStore {
  readonly kind = 'file';
  private queue: Promise<unknown> = Promise.resolve();
  constructor(
    private readonly folder: string,
    private readonly fs: FileStoreFs,
    private readonly index: ThemeIndex,
    private readonly options: { now: () => number; defaults: ThemeDefaults },
  ) {}

  private entry(id: string) {
    return Object.hasOwn(this.index.themes, id) ? this.index.themes[id] : undefined;
  }
  private path(id: string): string {
    return join(this.folder, 'themes', `${id}${THEME_SUFFIX}`);
  }
  private queued<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(
      () => withSpaceError(work),
      () => withSpaceError(work),
    );
    this.queue = next;
    return next;
  }
  private persist(): Promise<void> {
    return writeThemeIndex(this.folder, this.index, this.fs);
  }
  private async bodies(): Promise<{ body: string; storedAt: number }[]> {
    return (await this.list()).map(({ meta, body }) => ({
      body,
      storedAt: this.entry(meta.id)?.storedAt ?? 0,
    }));
  }
  async sweep(): Promise<void> {
    // Strictly older than a day; normal post-write collection includes its cutoff.
    const candidates = Object.keys(this.index.assets).filter(
      (id) => this.index.assets[id].addedAt < this.options.now() - 86_400_000,
    );
    await collectAssets(this.folder, this.index, this.fs, {
      bodies: await this.bodies(),
      candidates,
      cutoff: Infinity,
    });
    await this.persist();
  }
  async list(): Promise<ThemeRecord[]> {
    const records: ThemeRecord[] = [];
    for (const id of await themeIds(this.folder, this.fs)) {
      const record = await this.get(id);
      if (record) records.push(record);
    }
    return records;
  }
  async get(id: string): Promise<ThemeRecord | null> {
    if (!isThemeId(id)) return null;
    const entry = this.entry(id);
    if (entry?.deletedAt !== undefined) return null;
    try {
      const body = await readProjectText(this.path(id), this.fs);
      if (body === null) return null;
      const updatedAt = entry?.updatedAt ?? (await this.fs.lstat(this.path(id))).mtimeMs;
      return { meta: this.meta(id, body, { revision: entry?.revision ?? 1, updatedAt }), body };
    } catch (error) {
      if (hasCode(error, 'ENOENT')) return null;
      throw error;
    }
  }
  private meta(
    id: string,
    body: string,
    entry: { revision: number; updatedAt: number },
  ): ThemeMeta {
    const meta: ThemeMeta = {
      id,
      name: id,
      revision: entry.revision,
      updatedAt: entry.updatedAt,
      status: 'ok',
      assetIds: [],
      editable: true,
    };
    return checkedMeta({ meta, body }, entry.revision);
  }
  async put(
    record: ThemeRecord,
    { expectedRevision }: { expectedRevision?: number | null } = {},
  ): Promise<ThemeMeta> {
    const input = structuredClone(record);
    const incoming = incomingMeta(input);
    if (!isThemeId(incoming.id))
      throw new ThemeFormatError(
        'Choose a theme id of at most 240 lowercase letters, digits or hyphens.',
      );
    return this.queued(async () => {
      const entry = this.entry(incoming.id);
      const previous = await this.get(incoming.id);
      checkRevision(
        entry && entry.deletedAt === undefined
          ? (previous?.meta ?? this.meta(incoming.id, '', entry))
          : null,
        expectedRevision,
      );
      await requireAssets(this.folder, this.index, this.fs, incoming.assetIds);
      const meta = { ...incoming, revision: (entry?.revision ?? 0) + 1 };
      const storedAt = bodyTime(
        meta.assetIds.map((id) => this.index.assets[id]),
        this.options.now(),
      );
      await atomicWrite(this.folder, this.path(meta.id), input.body, this.fs);
      this.index.themes[meta.id] = { revision: meta.revision, updatedAt: meta.updatedAt, storedAt };
      await this.persist();
      await this.collectPrevious(previous, entry?.storedAt ?? 0);
      return meta;
    });
  }
  private async collectPrevious(previous: ThemeRecord | null, storedAt: number): Promise<void> {
    await collectAssets(this.folder, this.index, this.fs, {
      bodies: await this.bodies(),
      candidates: themeAssetIds(previous?.body ?? ''),
      cutoff: storedAt,
    });
    await this.persist();
  }
  async delete(
    id: string,
    { expectedRevision }: { expectedRevision?: number } = {},
  ): Promise<void> {
    allowWrite(id);
    if (!isThemeId(id)) throw new ThemeNotFoundError(id);
    return this.queued(async () => {
      const entry = this.entry(id);
      const previous = await this.get(id);
      if (!previous || entry?.deletedAt !== undefined) throw new ThemeNotFoundError(id);
      checkRevision(previous.meta, expectedRevision);
      await remove(this.path(id), this.fs);
      this.index.themes[id] = {
        revision: previous.meta.revision,
        updatedAt: previous.meta.updatedAt,
        storedAt: entry?.storedAt ?? 0,
        deletedAt: this.options.now(),
      };
      await this.persist();
      if (this.options.defaults.get() === id) this.options.defaults.set(null);
      await this.collectPrevious(previous, entry?.storedAt ?? 0);
    });
  }
  async getDefaultId(): Promise<string | null> {
    return this.options.defaults.get();
  }
  setDefaultId(id: string | null): Promise<void> {
    return this.queued(async () => {
      this.options.defaults.set(id);
    });
  }
  putAsset(file: Blob): Promise<string> {
    return this.queued(async () => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const id = createHash('sha256').update(bytes).digest('hex');
      if (!(await assetExists(this.folder, id, this.fs)))
        await atomicWrite(this.folder, assetPath(this.folder, id), bytes, this.fs);
      this.index.assets[id] = {
        addedAt: assetTime(id, await this.bodies(), this.index.assets[id], this.options.now()),
      };
      await this.persist();
      return id;
    });
  }
  async getAsset(id: string): Promise<Blob | null> {
    if (!isAssetId(id)) return null;
    try {
      return new Blob([await this.fs.readFile(assetPath(this.folder, id))]);
    } catch (error) {
      if (hasCode(error, 'ENOENT')) return null;
      throw error;
    }
  }
  async close(): Promise<void> {
    await Promise.allSettled([this.queue]);
  }
}
