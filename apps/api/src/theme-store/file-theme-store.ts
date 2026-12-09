/** Stores themes and content-addressed fonts in the workspace data folder. */
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import * as nodeFs from 'node:fs/promises';
import { join } from 'node:path';
import { ThemeFormatError } from '@openstudio/core/theme/parse';
import { StoreUnavailableError } from '@openstudio/library/errors';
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
  /** Runs work inside the write queue.
   * @throws Errors from held work; StoreFullError for disk capacity failures. */
  hold<T>(work: () => Promise<T>): Promise<T>;
  /** Collects unreferenced uploads strictly older than a day through the write queue.
   * @throws StoreUnavailableError after close; StoreFullError or filesystem errors on failure. */
  sweep(): Promise<void>;
  /** Refuses new writes and waits for every queued write to finish. */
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
  private closed = false;
  private queue: Promise<unknown> = Promise.resolve();
  /** Entries matching published bodies while a newer revision is staged or has failed. */
  private readonly publishing = new Map<string, ThemeIndex['themes'][string] | undefined>();
  constructor(
    private readonly folder: string,
    private readonly fs: FileStoreFs,
    private readonly index: ThemeIndex,
    private readonly options: { now: () => number; defaults: ThemeDefaults },
  ) {}

  private entry(id: string) {
    return Object.hasOwn(this.index.themes, id) ? this.index.themes[id] : undefined;
  }
  /** Returns the metadata for the published body, independently of the revision floor. */
  private publishedEntry(id: string) {
    return this.publishing.has(id) ? this.publishing.get(id) : this.entry(id);
  }
  private path(id: string): string {
    return join(this.folder, 'themes', `${id}${THEME_SUFFIX}`);
  }
  private requireOpen(): void {
    if (this.closed) throw new StoreUnavailableError('The theme store is closed.');
  }
  private async queued<T>(work: () => Promise<T>): Promise<T> {
    this.requireOpen();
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
      storedAt: this.publishedEntry(meta.id)?.storedAt ?? 0,
    }));
  }
  sweep(): Promise<void> {
    return this.queued(async () => {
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
    });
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
    const entry = this.publishedEntry(id);
    if (entry?.deletedAt !== undefined) return null;
    try {
      const body = await readProjectText(this.path(id), this.fs);
      if (entry !== this.publishedEntry(id)) return this.get(id);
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
    const checked = checkedMeta({ meta, body }, entry.revision);
    return { ...checked, id, status: checked.id === id ? checked.status : 'damaged' };
  }
  async put(
    record: ThemeRecord,
    { expectedRevision }: { expectedRevision?: number | null } = {},
  ): Promise<ThemeMeta> {
    this.requireOpen();
    const input = structuredClone(record);
    const incoming = incomingMeta(input);
    if (!isThemeId(incoming.id))
      throw new ThemeFormatError(
        'Theme ids can be at most 100 characters: lowercase letters, digits and hyphens.',
      );
    return this.queued(async () => {
      const entry = this.entry(incoming.id);
      const previous = await this.get(incoming.id);
      checkRevision(
        entry && entry.deletedAt === undefined
          ? (previous?.meta ?? this.meta(incoming.id, '', entry))
          : (previous?.meta ?? null),
        expectedRevision,
      );
      await requireAssets(this.folder, this.index, this.fs, incoming.assetIds);
      const meta = { ...incoming, revision: (entry?.revision ?? previous?.meta.revision ?? 0) + 1 };
      const storedAt = bodyTime(
        meta.assetIds.map((id) => this.index.assets[id]),
        this.options.now(),
      );
      const previousStoredAt = this.publishedEntry(incoming.id)?.storedAt ?? 0;
      await this.writeBody(meta, input.body, storedAt);
      await this.collectPrevious(previous, previousStoredAt);
      return meta;
    });
  }
  /** Stages bytes before persisting the revision floor, then publishes the body.
   * @throws StoreFullError or filesystem errors when staging, indexing or publishing fails. */
  private async writeBody(meta: ThemeMeta, body: string, storedAt: number): Promise<void> {
    const temporary = join(
      this.folder,
      '.openstudio/tmp',
      `${meta.id}${THEME_SUFFIX}-${randomUUID()}`,
    );
    try {
      await this.fs.writeFile(temporary, body, { flag: 'wx' });
      this.publishing.set(meta.id, this.publishedEntry(meta.id));
      this.index.themes[meta.id] = { revision: meta.revision, updatedAt: meta.updatedAt, storedAt };
      await this.persist();
      await this.fs.rename(temporary, this.path(meta.id));
      this.publishing.delete(meta.id);
    } finally {
      await remove(temporary, this.fs);
    }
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
    this.requireOpen();
    allowWrite(id);
    if (!isThemeId(id)) throw new ThemeNotFoundError(id);
    return this.queued(async () => {
      const entry = this.entry(id);
      const previous = await this.get(id);
      if (!previous || entry?.deletedAt !== undefined) throw new ThemeNotFoundError(id);
      checkRevision(previous.meta, expectedRevision);
      const previousStoredAt = this.publishedEntry(id)?.storedAt ?? 0;
      await remove(this.path(id), this.fs);
      this.index.themes[id] = {
        revision: entry?.revision ?? previous.meta.revision,
        updatedAt: previous.meta.updatedAt,
        storedAt: previousStoredAt,
        deletedAt: this.options.now(),
      };
      this.publishing.delete(id);
      await this.persist();
      if (this.options.defaults.get() === id) this.options.defaults.set(null);
      await this.collectPrevious(previous, previousStoredAt);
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
      if (!(await assetExists(this.folder, id, this.fs))) return null;
      return new Blob([
        await this.fs.readFile(assetPath(this.folder, id), {
          flag: constants.O_RDONLY | constants.O_NOFOLLOW,
        }),
      ]);
    } catch (error) {
      if (hasCode(error, 'ENOENT') || hasCode(error, 'ELOOP')) return null;
      throw error;
    }
  }
  /** Holds later mutations until work completes.
   * @throws Errors from held work; StoreFullError for disk capacity failures. */
  hold<T>(work: () => Promise<T>): Promise<T> {
    return this.closed ? work() : this.queued(work);
  }
  async close(): Promise<void> {
    this.closed = true;
    await Promise.allSettled([this.queue]);
  }
}
