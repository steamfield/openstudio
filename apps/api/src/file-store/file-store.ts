import * as nodeFs from 'node:fs/promises';
import { join } from 'node:path';
import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { MAX_PROJECT_BYTES, parseProject } from '@openstudio/core/project';
import { isChartId } from '@openstudio/library/chart-id';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { ChartNotFoundError, StaleWriteError } from '@openstudio/library/errors';
import type { ChartMeta, ChartRecord, ChartStore, PutOptions } from '@openstudio/library/types';
import {
  chartNames,
  entryFromFile,
  type FileIndex,
  hashText,
  type IndexEntry,
  readIndex,
  rebuildIndex,
  SUFFIX,
  saveThumbnail,
  writeIndex,
} from './index-file';
import { atomicWrite, hasCode, remove, withSpaceError } from './io';

/** Only the filesystem operations needed for chart files, sidecars and atomic writes. */
export type FileStoreFs = Pick<
  typeof nodeFs,
  'mkdir' | 'readdir' | 'lstat' | 'readFile' | 'writeFile' | 'rename' | 'unlink'
>;

export type FileStore = ChartStore & {
  kind: 'file';
  misnamed(): Promise<string[]>;
  close(): Promise<void>;
};

export async function createFileStore(
  folder: string,
  options: { now: () => number; fs?: FileStoreFs },
): Promise<FileStore> {
  const fs = options.fs ?? nodeFs;
  return withSpaceError(async () => {
    for (const directory of [
      'charts',
      '.openstudio',
      '.openstudio/trash',
      '.openstudio/tmp',
      '.openstudio/thumbs',
    ])
      await fs.mkdir(join(folder, directory), { recursive: true });
    try {
      await fs.writeFile(join(folder, '.openstudio/.gitignore'), '*', { flag: 'wx' });
    } catch (error) {
      if (!hasCode(error, 'EEXIST')) throw error;
    }
    const index =
      (await readIndex(folder, { fs })) ?? (await rebuildIndex(folder, { ...options, fs }));
    const store = new DiskStore(folder, fs, options.now, index);
    await store.loadThumbnails();
    return store;
  });
}

class DiskStore implements FileStore {
  readonly kind = 'file';
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly thumbnails = new Map<string, string>();
  private indexWrite: Promise<void> = Promise.resolve();

  constructor(
    private readonly folder: string,
    private readonly fs: FileStoreFs,
    private readonly now: () => number,
    private readonly index: FileIndex,
  ) {}

  async loadThumbnails(): Promise<void> {
    for (const id of Object.keys(this.index.charts)) {
      try {
        this.thumbnails.set(id, await this.fs.readFile(this.thumbnailPath(id), 'utf8'));
      } catch (error) {
        if (!hasCode(error, 'ENOENT')) throw error;
      }
    }
  }

  private thumbnailPath(id: string): string {
    return join(this.folder, '.openstudio/thumbs', `${id}.svg`);
  }

  private path(id: string, deleted: boolean): string {
    return join(this.folder, deleted ? '.openstudio/trash' : 'charts', `${id}${SUFFIX}`);
  }

  private entry(id: string): IndexEntry | undefined {
    return Object.hasOwn(this.index.charts, id) ? this.index.charts[id] : undefined;
  }

  private meta(id: string): ChartMeta | null {
    const entry = this.entry(id);
    if (!entry) return null;
    const thumbnail = this.thumbnails.get(id);
    return { ...entry.meta, ...(thumbnail === undefined ? {} : { thumbnail }) };
  }

  private queued<T>(id: string, work: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(id) ?? Promise.resolve();
    const next = previous.then(
      () => withSpaceError(work),
      () => withSpaceError(work),
    );
    this.queues.set(id, next);
    const finished = () => {
      if (this.queues.get(id) === next) this.queues.delete(id);
    };
    void next.then(finished, finished);
    return next;
  }

  private persist(): Promise<void> {
    const write = () => writeIndex(this.folder, this.index, { fs: this.fs });
    this.indexWrite = this.indexWrite.then(write, write);
    return this.indexWrite;
  }

  private async save(id: string, entry: IndexEntry, thumbnail: string | undefined): Promise<void> {
    this.index.charts[id] = entry;
    if (thumbnail === undefined) this.thumbnails.delete(id);
    else this.thumbnails.set(id, thumbnail);
    await saveThumbnail(this.folder, id, thumbnail, this.fs);
    await this.persist();
  }

  private async exactPath(id: string, deleted: boolean): Promise<string | null> {
    const path = this.path(id, deleted);
    const directory = join(this.folder, deleted ? '.openstudio/trash' : 'charts');
    return (await chartNames(directory, this.fs)).includes(`${id}${SUFFIX}`) ? path : null;
  }

  private async refresh(
    id: string,
    force = false,
    locations?: Map<string, boolean>,
  ): Promise<ChartMeta | null> {
    const previous = this.meta(id);
    const live = locations
      ? locations.get(id) === false
      : (await this.exactPath(id, false)) !== null;
    const location = locations?.get(id);
    let path: string | null = null;
    if (locations) {
      if (location !== undefined) path = this.path(id, location);
    } else path = await this.exactPath(id, !live);
    if (path === null) {
      if (previous) {
        delete this.index.charts[id];
        this.thumbnails.delete(id);
        await remove(this.thumbnailPath(id), this.fs);
        await this.persist();
      }
      return null;
    }
    const old = this.entry(id);
    const stat = await this.fs.lstat(path);
    if (
      !force &&
      old &&
      stat.mtimeMs === old.mtimeMs &&
      stat.ino === old.ino &&
      stat.size === old.size &&
      !live === (old.meta.deletedAt !== undefined)
    )
      return previous;
    const result = await entryFromFile(path, previous, { id, fs: this.fs, now: this.now });
    if (
      old?.sha256 === result.entry.sha256 &&
      previous &&
      !live === (previous.deletedAt !== undefined)
    ) {
      this.index.charts[id] = { ...result.entry, meta: old.meta };
      await this.persist();
      return previous;
    }
    if (!live && result.entry.meta.deletedAt === undefined)
      result.entry.meta.deletedAt = result.entry.meta.updatedAt;
    if (live) delete result.entry.meta.deletedAt;
    await this.save(id, result.entry, result.meta.thumbnail);
    return this.meta(id);
  }

  async misnamed(): Promise<string[]> {
    return (await chartNames(join(this.folder, 'charts'), this.fs)).filter(
      (name) => !isChartId(name.slice(0, -SUFFIX.length)),
    );
  }

  async list({ includeDeleted = false } = {}): Promise<ChartMeta[]> {
    const observed = new Map(Object.entries(this.index.charts));
    const locations = new Map<string, boolean>();
    for (const deleted of [true, false]) {
      const directory = join(this.folder, deleted ? '.openstudio/trash' : 'charts');
      for (const name of await chartNames(directory, this.fs)) {
        const id = name.slice(0, -SUFFIX.length);
        if (isChartId(id)) locations.set(id, deleted);
      }
    }
    const ids = new Set([...observed.keys(), ...locations.keys()]);
    const metas = await Promise.all(
      [...ids].map((id) =>
        this.queued(id, () =>
          this.refresh(id, false, observed.get(id) === this.entry(id) ? locations : undefined),
        ),
      ),
    );
    return metas
      .filter(
        (meta): meta is ChartMeta =>
          meta !== null && (includeDeleted || meta.deletedAt === undefined),
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  getMeta(id: string): Promise<ChartMeta | null> {
    if (!isChartId(id)) return Promise.resolve(null);
    return this.queued(id, () => this.refresh(id));
  }

  get(id: string): Promise<ChartRecord | null> {
    if (!isChartId(id)) return Promise.resolve(null);
    return this.queued(id, async () => {
      const meta = await this.refresh(id);
      if (!meta) return null;
      const path = await this.exactPath(id, meta.deletedAt !== undefined);
      if (!path || !(await this.fs.lstat(path)).isFile()) return null;
      return { meta, body: await this.fs.readFile(path, 'utf8') };
    });
  }

  put(record: ChartRecord, { expectedRevision }: PutOptions = {}): Promise<ChartMeta> {
    const id = record.meta.id;
    if (!isChartId(id)) return Promise.reject(new ProjectFormatError('Choose a valid chart id.'));
    return this.queued(id, async () => {
      const body = JSON.stringify(parseProject(record.body), null, 2);
      if (new TextEncoder().encode(body).length > MAX_PROJECT_BYTES)
        throw new ImportRefusedError('Choose a Studio project smaller than 20 MB.');
      const previous = await this.refresh(id, expectedRevision !== undefined);
      if (
        expectedRevision !== undefined &&
        (expectedRevision !== (previous?.revision ?? null) || previous?.deletedAt !== undefined)
      )
        throw new StaleWriteError('The chart changed before it could be saved.', previous);
      const meta = deriveMeta(id, body, previous, this.now());
      meta.revision = (previous?.revision ?? 0) + 1;
      if (previous?.deletedAt !== undefined) meta.deletedAt = previous.deletedAt;
      const path = this.path(id, meta.deletedAt !== undefined);
      await atomicWrite(this.folder, path, body, this.fs);
      const stat = await this.fs.lstat(path);
      const { thumbnail, ...indexedMeta } = meta;
      await this.save(
        id,
        {
          meta: indexedMeta,
          mtimeMs: stat.mtimeMs,
          ino: stat.ino,
          size: stat.size,
          sha256: hashText(body),
        },
        thumbnail,
      );
      return { ...meta };
    });
  }

  delete(id: string, at: number): Promise<void> {
    if (!isChartId(id)) return Promise.reject(new ChartNotFoundError(id));
    return this.queued(id, async () => {
      const meta = await this.refresh(id);
      if (!meta) throw new ChartNotFoundError(id);
      if (meta.deletedAt === undefined)
        await this.fs.rename(this.path(id, false), this.path(id, true));
      const entry = this.entry(id);
      if (!entry) throw new ChartNotFoundError(id);
      this.index.charts[id] = {
        ...entry,
        meta: { ...entry.meta, revision: meta.revision + 1, deletedAt: at },
      };
      await this.persist();
    });
  }

  restore(id: string): Promise<void> {
    if (!isChartId(id)) return Promise.reject(new ChartNotFoundError(id));
    return this.queued(id, async () => {
      const deleted = this.meta(id);
      const live = await this.exactPath(id, false);
      if (live && deleted?.deletedAt !== undefined)
        throw new StaleWriteError(
          'A live chart already has this id.',
          await this.refresh(id, true),
        );
      const meta = await this.refresh(id);
      if (!meta) throw new ChartNotFoundError(id);
      if (meta.deletedAt !== undefined)
        await this.fs.rename(this.path(id, true), this.path(id, false));
      const entry = this.entry(id);
      if (!entry) throw new ChartNotFoundError(id);
      const restored = { ...entry.meta, revision: meta.revision + 1 };
      delete restored.deletedAt;
      this.index.charts[id] = { ...entry, meta: restored };
      await this.persist();
    });
  }

  async purge(before: number, { keep = [] }: { keep?: readonly string[] } = {}): Promise<number> {
    const retained = new Set(keep);
    const purged = await Promise.all(
      Object.keys(this.index.charts).map((id) =>
        this.queued(id, async () => {
          const meta = await this.refresh(id);
          if (meta?.deletedAt === undefined || meta.deletedAt >= before || retained.has(id))
            return 0;
          await remove(this.path(id, true), this.fs);
          await remove(this.thumbnailPath(id), this.fs);
          delete this.index.charts[id];
          this.thumbnails.delete(id);
          await this.persist();
          return 1;
        }),
      ),
    );
    return purged.reduce<number>((sum, value) => sum + value, 0);
  }

  async close(): Promise<void> {
    // Operation failures are returned to their callers; closing waits for all queued work.
    await Promise.allSettled(this.queues.values());
    await this.indexWrite;
  }
}
