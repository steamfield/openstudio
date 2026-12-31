/** Stores project files and their private index, catalogue, thumbnail and assistant sidecars. */

import * as nodeFs from 'node:fs/promises';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { ProjectFormatError } from '@openstudio/core/errors';
import { withoutBundledGeometry } from '@openstudio/core/geography/reference';
import { parseProject, projectFileWithSize } from '@openstudio/core/project';
import {
  type AssistantRecord,
  assistantPart,
  parseAssistantRecord,
} from '@openstudio/library/assistant-record';
import { isChartId } from '@openstudio/library/chart-id';
import { recordFor, withThumbnail } from '@openstudio/library/chart-record';
import { ChartNotFoundError, StaleWriteError } from '@openstudio/library/errors';
import type { ChartEvent } from '@openstudio/library/events';
import {
  type CatalogueStorage,
  createProjectStore,
  type ProjectCatalogue,
  type ProjectStore,
} from '@openstudio/library/projects';
import { needsThumbnail, refreshedThumbnail, thumbnailFor } from '@openstudio/library/thumbnail';
import type {
  ChartMeta,
  ChartRecord,
  ChartStore,
  PurgeOptions,
  PutOptions,
} from '@openstudio/library/types';
import { createLogger, type Logger } from '../logging';
import { type AgentEdit, AgentEdits } from './agent-edits';
import { readAssistant, writeAssistant } from './assistant-file';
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
import { atomicWrite, hasCode, readProjectText, remove, withSpaceError } from './io';
import { MissingChartError } from './missing-chart';
import { type PersonParts, PersonPartsFile } from './person-parts';
import { CATALOGUE_FILE, CatalogueFile } from './projects';
import { upgradeSearch } from './search-index';

/** Only the filesystem operations needed for chart files, sidecars and atomic writes. */
export type FileStoreFs = Pick<
  typeof nodeFs,
  'mkdir' | 'readdir' | 'lstat' | 'readFile' | 'writeFile' | 'rename' | 'unlink'
>;

/** A folder-backed chart store with change notifications and derived metadata. */
export type FileStore = ChartStore & {
  kind: 'file';
  readonly derivesMeta: true;
  /** Saves a chart and its shared assistant sidecar unless explicitly disabled.
   * @throws Project, stale-write and filesystem errors when the chart cannot be saved.
   */
  put(
    record: { meta: Pick<ChartMeta, 'id'>; body: string; assistant?: AssistantRecord | null },
    options?: PutOptions & { assistant?: false },
  ): Promise<ChartMeta>;
  /** Reads a chart, optionally leaving the shared assistant sidecar unopened.
   * @throws Filesystem errors when the chart cannot be read.
   */
  get(id: string, options?: { assistant: false }): Promise<ChartRecord | null>;
  /** Purges trash and reports chart ids removed entirely, excluding live shadow files.
   * With `only`, removes nothing outside the listed ids and never a live chart's shadow file.
   * @throws Filesystem errors when trash cannot be removed.
   */
  purgeRemoved(
    before: number,
    options?: PurgeOptions,
  ): Promise<{ purged: number; removed: string[] }>;
  /** IDs retained across an outside removal, for startup attribution collection. */
  missingIds(): string[];
  misnamed(): Promise<string[]>;
  subscribe(listener: (event: ChartEvent) => void): () => void;
  /** Calls `listener` after each project or filing change that reached disk. */
  subscribeProjects(listener: () => void): () => void;
  changed(fileName: string): Promise<void>;
  /** Runs work while writes are held.
   * @throws Errors from the held work or a pending index write.
   */
  hold<T>(work: () => Promise<T>): Promise<T>;
  /** The live chart's last agent batch since this store opened, in fixed sentences, or null. */
  lastAgentEdit(id: string): AgentEdit | null;
  /** The parts of the chart on disk that a person set since an agent last saved it. */
  personParts(id: string): Promise<PersonParts>;
  close(): Promise<void>;
};

/**
 * Opens or initializes a chart folder and its private sidecar directories.
 * @throws {StoreFullError} When the filesystem has no space for initialization.
 * @throws {Error} When the folder or its index cannot be read or written.
 */
export async function createFileStore(
  folder: string,
  options: {
    now: () => number;
    fs?: FileStoreFs;
    /** Supplies a recorded chart creation time when rebuilding a missing index. */
    createdAtFor?: (id: string) => number | undefined;
    seed?: (store: ChartStore) => Promise<void>;
    logger?: Logger;
  },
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
    const firstRun = await isFirstRun(folder, fs);
    const saved = await readIndex(folder, { fs });
    const logger = options.logger ?? createLogger('warn');
    const parts = new PersonPartsFile(folder, fs, logger);
    const index = saved ?? (await rebuildIndex(folder, { ...options, fs, parts }));
    if (saved) await upgradeSearch(folder, index, fs, logger);
    const store = new DiskStore(folder, fs, options.now, {
      index,
      logger,
      parts,
    });
    await store.loadThumbnails();
    await store.openCatalogue();
    if (firstRun && options.seed) {
      await options.seed(store);
      await store.markSeeded();
    }
    return store;
  });
}

async function isFirstRun(folder: string, fs: FileStoreFs): Promise<boolean> {
  try {
    await fs.lstat(join(folder, '.openstudio/library.json'));
    return false;
  } catch (error) {
    if (!hasCode(error, 'ENOENT')) throw error;
  }
  return (
    (await chartNames(join(folder, 'charts'), fs)).length === 0 &&
    (await chartNames(join(folder, '.openstudio/trash'), fs)).length === 0
  );
}

class DiskStore implements FileStore {
  readonly kind = 'file';
  readonly projects: ProjectStore;
  readonly derivesMeta = true;
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly listeners = new Set<(event: ChartEvent) => void>();
  private readonly removedRevisions = new Map<string, number>();
  private readonly thumbnails = new Map<string, string>();
  private readonly agentEdits = new AgentEdits();
  private indexWrite: Promise<void> = Promise.resolve();
  private dirty = false;
  private writing = false;
  private closed = false;
  private barrier: Promise<void> = Promise.resolve();
  private holds = 0;
  private readonly drains: Promise<void>[] = [];

  private readonly index: FileIndex;
  private readonly logger: Logger;
  private readonly catalogue: CatalogueFile;
  private readonly parts: PersonPartsFile;

  constructor(
    private readonly folder: string,
    private readonly fs: FileStoreFs,
    private readonly now: () => number,
    options: { index: FileIndex; logger: Logger; parts: PersonPartsFile },
  ) {
    this.index = options.index;
    this.parts = options.parts;
    this.logger = options.logger;
    this.catalogue = new CatalogueFile(
      folder,
      fs,
      (id) => this.entry(id) !== undefined || this.missing(id) !== undefined,
      this.logger,
    );
    this.projects = createProjectStore(this.catalogueStorage(), now);
  }

  /** Loads the project catalogue once the index knows which charts exist.
   * @throws Filesystem errors when the catalogue cannot be read or pruned.
   */
  async openCatalogue(): Promise<void> {
    await this.catalogue.open();
  }

  subscribeProjects(listener: () => void): () => void {
    return this.catalogue.subscribe(listener);
  }

  /** Orders catalogue changes behind held writes, and a move behind its chart's queue. */
  private catalogueStorage(): CatalogueStorage {
    return {
      read: () => this.catalogue.read(),
      change: <T>(edit: (draft: ProjectCatalogue) => T, chartId?: string) => {
        if (chartId === undefined)
          return this.queued(CATALOGUE_QUEUE, () => this.catalogue.change(edit));
        return this.queued(chartId, async () => {
          if (!isChartId(chartId) || !(await this.refresh(chartId)))
            throw new ChartNotFoundError(chartId);
          return this.catalogue.change(edit);
        });
      },
    };
  }

  subscribe(listener: (event: ChartEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(
    id: string,
    revision: number,
    origin?: PutOptions['origin'],
    editor?: PutOptions['editor'],
  ): void {
    for (const listener of this.listeners) {
      try {
        listener({
          id,
          revision,
          ...(origin?.changes.length ? { change: origin } : {}),
          ...(editor === undefined ? {} : { editor }),
        });
      } catch (error) {
        this.logger.error(
          {
            id,
            revision,
            errorClass: error instanceof Error ? error.constructor.name : typeof error,
          },
          'chart event listener failed',
        );
      }
    }
  }

  /** A nameless directory notification requires checking all known and present files. */
  async changed(fileName: string): Promise<void> {
    if (this.closed) return;
    if (fileName === CATALOGUE_FILE)
      return this.queued(CATALOGUE_QUEUE, () => this.catalogue.refresh());
    if (fileName === '') {
      const metas = await this.scan(true, true);
      if (this.closed) return;
      await Promise.all(
        metas.map(({ id }) => this.queued(id, () => this.refresh(id, true, undefined, true))),
      );
      return;
    }
    if (!fileName.endsWith(SUFFIX)) return;
    const id = fileName.slice(0, -SUFFIX.length);
    if (!isChartId(id)) return;
    await this.queued(id, () => this.refresh(id, true, undefined, true));
  }

  async loadThumbnails(): Promise<void> {
    for (const [id, entry] of Object.entries(this.index.charts)) {
      let thumbnail: string | undefined;
      try {
        thumbnail = await this.fs.readFile(this.thumbnailPath(id), 'utf8');
      } catch (error) {
        if (!hasCode(error, 'ENOENT')) throw error;
      }
      if (needsThumbnail({ ...entry.meta, thumbnail })) {
        thumbnail = await this.refreshThumbnail(entry);
      }
      if (thumbnail) this.thumbnails.set(id, thumbnail);
    }
  }

  private async refreshThumbnail(entry: IndexEntry): Promise<string | undefined> {
    const { id, deletedAt } = entry.meta;
    try {
      const body = await readProjectText(this.path(id, deletedAt !== undefined), this.fs);
      // Changed files get their preview when refresh derives the new revision.
      if (body === null || hashText(body) !== entry.sha256) return undefined;
      const thumbnail = refreshedThumbnail(entry.meta, body);
      await saveThumbnail(this.folder, id, thumbnail, this.fs);
      return thumbnail;
    } catch (error) {
      this.logger.warn(
        { id, errorClass: error instanceof Error ? error.constructor.name : typeof error },
        'Could not refresh the saved chart preview.',
      );
      return undefined;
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
    const projectId = this.catalogue.projectOf(id);
    return {
      ...entry.meta,
      ...(projectId === undefined ? {} : { projectId }),
      ...(thumbnail === undefined ? {} : { thumbnail }),
    };
  }

  private queued<T>(id: string, work: () => Promise<T>): Promise<T> {
    const key = id.toLowerCase();
    const previous = this.queues.get(key) ?? Promise.resolve();
    const barrier = this.barrier;
    const run = async () => {
      await barrier;
      return withSpaceError(work);
    };
    const next = previous.then(run, run);
    this.queues.set(key, next);
    const finished = () => {
      if (this.queues.get(key) === next) this.queues.delete(key);
    };
    void next.then(finished, finished);
    return next;
  }

  private persist(): Promise<void> {
    this.dirty = true;
    if (!this.writing) {
      this.writing = true;
      this.indexWrite = this.flushIndex();
    }
    return this.indexWrite;
  }

  private async flushIndex(): Promise<void> {
    try {
      await setImmediate();
      while (this.dirty) {
        this.dirty = false;
        await writeIndex(this.folder, this.index, { fs: this.fs });
        await setImmediate();
      }
    } finally {
      this.writing = false;
    }
  }

  async markSeeded(): Promise<void> {
    this.index.seeded = true;
    await this.persist();
  }

  private async save(id: string, entry: IndexEntry, thumbnail: string | undefined): Promise<void> {
    const missing = this.missing(id);
    if (missing) {
      if (missing.sha256 !== entry.sha256) await this.catalogue.unassign(id);
      delete this.index.missing?.[id];
    }
    this.index.charts[id] = entry;
    await this.persist();
    const saved = await saveThumbnail(this.folder, id, thumbnail, this.fs);
    if (saved && thumbnail !== undefined) this.thumbnails.set(id, thumbnail);
    else this.thumbnails.delete(id);
  }

  private async refuseCaseCollision(id: string): Promise<void> {
    const expected = `${id}${SUFFIX}`;
    for (const directory of ['charts', '.openstudio/trash']) {
      const names = await this.fs.readdir(join(this.folder, directory));
      const collision = names.find(
        (name) => name !== expected && name.toLowerCase() === expected.toLowerCase(),
      );
      if (!collision) continue;
      let current: ChartMeta | null = null;
      try {
        const collisionId = collision.slice(0, -SUFFIX.length);
        current = await this.refresh(collisionId, true);
        if (!current) {
          const file = await entryFromFile(join(this.folder, directory, collision), null, {
            id: collisionId,
            fs: this.fs,
            now: this.now,
          });
          current = file.meta;
          if (directory !== 'charts') current.deletedAt = current.updatedAt;
        }
      } catch (error) {
        if (!hasCode(error, 'EACCES') && !hasCode(error, 'EPERM') && !hasCode(error, 'ENOENT'))
          throw error;
      }
      throw new StaleWriteError(
        'A chart already has this name with different capitalization.',
        current,
      );
    }
  }

  private async renameChart(id: string, deleted: boolean): Promise<void> {
    await this.refuseCaseCollision(id);
    try {
      await this.fs.rename(this.path(id, !deleted), this.path(id, deleted));
    } catch (error) {
      if (hasCode(error, 'ENOENT')) throw new ChartNotFoundError(id, { cause: error });
      throw error;
    }
  }

  missingIds(): string[] {
    return Object.keys(this.index.missing ?? {});
  }

  private missing(id: string) {
    const missing = this.index.missing;
    return missing && Object.hasOwn(missing, id) ? missing[id] : undefined;
  }

  private async forget(id: string, purged = false): Promise<null> {
    const previous = this.entry(id);
    if (previous) {
      const revision = previous.meta.revision + 1;
      if (!purged) {
        const missing = (this.index.missing ??= {});
        missing[id] = { revision, createdAt: previous.meta.createdAt, sha256: previous.sha256 };
      }
      delete this.index.charts[id];
      this.thumbnails.delete(id);
      this.agentEdits.forget(id);
      await this.persist();
      await remove(this.thumbnailPath(id), this.fs);
      if (purged) {
        await writeAssistant(this.folder, id, null, this.fs);
        this.removedRevisions.set(id, revision);
        await this.catalogue.unassign(id);
      }
      this.emit(id, revision);
    }
    return null;
  }

  private async exactPath(id: string, deleted: boolean): Promise<string | null> {
    const path = this.path(id, deleted);
    const directory = join(this.folder, deleted ? '.openstudio/trash' : 'charts');
    try {
      return (await chartNames(directory, this.fs)).includes(`${id}${SUFFIX}`) ? path : null;
    } catch (error) {
      if (hasCode(error, 'ENOENT')) return null;
      throw error;
    }
  }

  private async refresh(
    id: string,
    force = false,
    locations?: Map<string, boolean>,
    watched = false,
  ): Promise<ChartMeta | null> {
    const live = locations
      ? locations.get(id) === false
      : (await this.exactPath(id, false)) !== null;
    const location = locations?.get(id);
    let path: string | null = null;
    if (locations) {
      if (location !== undefined) path = this.path(id, location);
    } else path = await this.exactPath(id, !live);
    if (path === null) return watched ? this.retryMissing(id) : this.forget(id);
    try {
      return await this.refreshPath(id, path, live, force);
    } catch (error) {
      if (!hasCode(error, 'ENOENT')) throw error;
      return watched ? this.retryMissing(id) : this.retryRefresh(id);
    }
  }

  private async retryMissing(id: string): Promise<ChartMeta | null> {
    // Backup-rename saves leave a gap longer than the watcher's coalescing window.
    await new Promise<void>((resolve) => setTimeout(resolve, 500));
    return this.retryRefresh(id);
  }

  private async retryRefresh(id: string): Promise<ChartMeta | null> {
    // An outside writer may move or remove the file after readdir/stat. Resolve once more.
    const live = await this.exactPath(id, false);
    const path = live ?? (await this.exactPath(id, true));
    if (path === null) return this.forget(id);
    try {
      return await this.refreshPath(id, path, live !== null, true);
    } catch (error) {
      if (hasCode(error, 'ENOENT')) return this.forget(id);
      throw error;
    }
  }

  private async refreshPath(
    id: string,
    path: string,
    live: boolean,
    force: boolean,
  ): Promise<ChartMeta | null> {
    const previous = this.meta(id);
    const old = this.entry(id);
    const stat = await this.fs.lstat(path);
    const sameLocation = !live === (old?.meta.deletedAt !== undefined);
    if (
      !force &&
      old &&
      sameLocation &&
      stat.mtimeMs === old.mtimeMs &&
      stat.ino === old.ino &&
      stat.size === old.size
    )
      return previous;
    const result = await entryFromFile(path, old ?? null, {
      id,
      fs: this.fs,
      now: this.now,
      stat,
      forceDerive: !sameLocation,
    });
    if (old?.sha256 === result.entry.sha256 && previous && sameLocation) {
      if (
        result.entry.mtimeMs !== old.mtimeMs ||
        result.entry.ino !== old.ino ||
        result.entry.size !== old.size
      ) {
        this.index.charts[id] = result.entry;
        await this.persist();
      }
      return previous;
    }
    // Bytes this store did not write replace whatever the last agent batch described.
    this.agentEdits.forget(id);
    if (!live && result.entry.meta.deletedAt === undefined)
      result.entry.meta.deletedAt = result.entry.meta.updatedAt;
    if (live) delete result.entry.meta.deletedAt;
    const missing = this.missing(id);
    if (missing) result.entry.meta.createdAt = missing.createdAt;
    result.entry.meta.revision = Math.max(
      (missing?.revision ?? 0) + 1,
      result.entry.meta.revision,
      (this.removedRevisions.get(id) ?? 0) + 1,
    );
    await this.save(id, result.entry, result.meta.thumbnail);
    await this.parts.observe(result.entry.meta, result.body);
    this.removedRevisions.delete(id);
    this.emit(id, result.entry.meta.revision);
    return this.meta(id);
  }

  async misnamed(): Promise<string[]> {
    return (await chartNames(join(this.folder, 'charts'), this.fs)).filter(
      (name) => !isChartId(name.slice(0, -SUFFIX.length)),
    );
  }

  async list({ includeDeleted = false } = {}): Promise<ChartMeta[]> {
    if (this.drains.length) {
      return this.heldRead(() =>
        Object.keys(this.index.charts)
          .map((id) => this.meta(id))
          .filter(
            (meta): meta is ChartMeta =>
              meta !== null && (includeDeleted || meta.deletedAt === undefined),
          )
          .sort((a, b) => b.updatedAt - a.updatedAt),
      );
    }
    return this.scan(includeDeleted);
  }

  private async scan(includeDeleted: boolean, watched = false): Promise<ChartMeta[]> {
    const observed = new Map(Object.entries(this.index.charts));
    const locations = new Map<string, boolean>();
    for (const deleted of [true, false]) {
      const directory = join(this.folder, deleted ? '.openstudio/trash' : 'charts');
      let names: string[];
      try {
        names = await chartNames(directory, this.fs);
      } catch (error) {
        if (!hasCode(error, 'ENOENT')) throw error;
        names = [];
      }
      for (const name of names) {
        const id = name.slice(0, -SUFFIX.length);
        if (isChartId(id)) locations.set(id, deleted);
      }
    }
    if (this.closed) return [];
    const ids = new Set([...observed.keys(), ...locations.keys()]);
    const metas = await Promise.all(
      [...ids].map((id) =>
        this.queued(id, () =>
          this.refresh(
            id,
            false,
            observed.get(id) === this.entry(id) ? locations : undefined,
            watched,
          ),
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
    if (this.drains.length) return this.heldRead(() => this.meta(id));
    return this.queued(id, () => this.refresh(id));
  }

  get(id: string, options?: { assistant: false }): Promise<ChartRecord | null> {
    if (!isChartId(id)) return Promise.resolve(null);
    if (this.drains.length) return this.heldRead(() => this.heldRecord(id, options));
    return this.queued(id, async () => {
      try {
        return await this.readRecord(id, false, options);
      } catch (error) {
        if (hasCode(error, 'ENOENT')) return this.forget(id);
        throw error;
      }
    });
  }

  /** Orders reads after the current drain without waiting for held work.
   * @throws Pending index and read errors when a consistent read cannot complete.
   */
  private async heldRead<T>(read: () => T | Promise<T>): Promise<T> {
    if (!this.holds) await this.drains[0];
    return read();
  }

  /** Reads the stable held chart without refreshing the index.
   * @throws Filesystem errors when reading fails.
   */
  private async heldRecord(
    id: string,
    options?: { assistant: false },
  ): Promise<ChartRecord | null> {
    const meta = this.meta(id);
    if (!meta) return null;
    const body = await readProjectText(this.path(id, meta.deletedAt !== undefined), this.fs);
    if (body === null) return null;
    const assistant =
      options?.assistant === false
        ? {}
        : await assistantPart(() => readAssistant(this.folder, id, this.fs, this.logger));
    return { meta, body, ...assistant };
  }

  private async readRecord(
    id: string,
    force = false,
    options?: { assistant: false },
  ): Promise<ChartRecord | null> {
    const meta = await this.refresh(id, force);
    if (!meta) return null;
    const path = await this.exactPath(id, meta.deletedAt !== undefined);
    if (!path) return this.forget(id);
    const body = await readProjectText(path, this.fs);
    if (body !== null && hashText(body) === this.entry(id)?.sha256) {
      const assistant =
        options?.assistant === false
          ? {}
          : await assistantPart(() => readAssistant(this.folder, id, this.fs, this.logger));
      return { meta, body, ...assistant };
    }
    return force ? null : this.readRecord(id, true, options);
  }

  put(
    record: { meta: Pick<ChartMeta, 'id'>; body: string; assistant?: AssistantRecord | null },
    {
      expectedRevision,
      origin,
      editor,
      assistant: sidecarOption,
    }: PutOptions & { assistant?: false } = {},
  ): Promise<ChartMeta> {
    const id = record.meta.id;
    if (!isChartId(id)) return Promise.reject(new ProjectFormatError('Choose a valid chart id.'));
    return this.queued(id, async () => {
      const assistant =
        record.assistant == null ? record.assistant : parseAssistantRecord(record.assistant);
      // A bundled map is written without its boundaries or matched keys, whoever sends the body.
      const project = withoutBundledGeometry(parseProject(record.body));
      const { body, bytes } = projectFileWithSize(project);
      await this.refuseCaseCollision(id);
      const previous = await this.refresh(id, expectedRevision !== undefined);
      this.checkRevision(id, previous, expectedRevision);
      const meta = {
        ...withThumbnail(
          recordFor(project, previous, this.now(), bytes),
          thumbnailFor(project.spec),
        ),
        id,
      };
      const existing = previous ?? this.missing(id);
      meta.createdAt = existing?.createdAt ?? meta.createdAt;
      meta.revision = (existing?.revision ?? this.removedRevisions.get(id) ?? 0) + 1;
      if (previous?.deletedAt !== undefined) meta.deletedAt = previous.deletedAt;
      const sidecar = existing ? assistant : (assistant ?? null);
      return this.writeRecord(meta, body, sidecar, {
        expectedRevision,
        origin,
        editor,
        assistant: sidecarOption,
      });
    });
  }

  private checkRevision(id: string, previous: ChartMeta | null, expected?: number | null): void {
    if (expected === undefined) return;
    if (expected !== (previous?.revision ?? null) || previous?.deletedAt !== undefined)
      throw new StaleWriteError('The chart changed before it could be saved.', previous);
    // A new chart would take over the conversation and filing kept for the missing one.
    if (expected === null && this.missing(id)) throw new MissingChartError(id);
  }

  /**
   * Writes a chart and what is kept beside it, inside the chart's queue after a refresh.
   * @throws {StaleWriteError} When the file changed since the refresh, which would otherwise lose
   * that change and count it as nobody's.
   * @throws Filesystem errors when the chart can't be written.
   */
  private async writeRecord(
    meta: ChartMeta,
    body: string,
    assistant?: AssistantRecord | null,
    {
      expectedRevision,
      origin,
      editor,
      assistant: sidecarOption,
    }: PutOptions & { assistant?: false } = {},
  ): Promise<ChartMeta> {
    const { id } = meta;
    const path = this.path(id, meta.deletedAt !== undefined);
    const previous = origin ? this.entry(id)?.meta : undefined;
    const previousBody = previous?.status === 'ok' ? await readProjectText(path, this.fs) : null;
    if (
      typeof expectedRevision === 'number' &&
      previousBody !== null &&
      hashText(previousBody) !== this.entry(id)?.sha256
    )
      throw new StaleWriteError(
        'The chart changed before it could be saved.',
        await this.refresh(id, true),
      );
    if (assistant !== undefined && sidecarOption !== false)
      await writeAssistant(this.folder, id, assistant, this.fs);
    const stat = await atomicWrite(this.folder, path, body, this.fs);
    const { thumbnail, projectId: _projectId, ...indexedMeta } = meta;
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
    this.removedRevisions.delete(id);
    if (origin) {
      const replaced =
        previous && previousBody !== null ? { meta: previous, body: previousBody } : null;
      await this.parts.agentSaved(id, body, replaced);
      this.agentEdits.record(id, meta.revision, origin);
    } else await this.parts.observe(meta, body);
    this.emit(id, meta.revision, origin, editor);
    return this.meta(id) ?? meta;
  }

  /**
   * Reads the private sidecar after checking the chart's path without opening its body.
   * @throws {ChartNotFoundError} When no chart has the id.
   * @throws {AssistantRecordError} When a stored conversation can't be read.
   * @throws {Error} When the chart directories cannot be listed.
   */
  getAssistant(id: string): Promise<AssistantRecord | null> {
    if (!isChartId(id)) return Promise.reject(new ChartNotFoundError(id));
    if (this.drains.length)
      return this.heldRead(async () => {
        if (!this.meta(id)) throw new ChartNotFoundError(id);
        return readAssistant(this.folder, id, this.fs, this.logger);
      });
    return this.queued(id, async () => {
      if (!(await this.exactPath(id, false)) && !(await this.exactPath(id, true))) {
        await this.forget(id);
        throw new ChartNotFoundError(id);
      }
      return readAssistant(this.folder, id, this.fs, this.logger);
    });
  }

  /**
   * Writes assistant state under the same per-chart queue without advancing the revision.
   * @throws {ChartNotFoundError} When the chart does not exist.
   * @throws {AssistantRecordError} When the assistant record is malformed.
   * @throws {Error} When the filesystem cannot persist the sidecar.
   */
  putAssistant(id: string, assistant: AssistantRecord | null): Promise<void> {
    if (!isChartId(id)) return Promise.reject(new ChartNotFoundError(id));
    return this.queued(id, async () => {
      if (!(await this.refresh(id))) throw new ChartNotFoundError(id);
      await writeAssistant(this.folder, id, assistant, this.fs);
    });
  }

  delete(id: string, at: number): Promise<void> {
    if (!isChartId(id)) return Promise.reject(new ChartNotFoundError(id));
    return this.queued(id, async () => {
      const meta = await this.refresh(id);
      if (!meta) throw new ChartNotFoundError(id);
      if (meta.deletedAt === undefined) await this.renameChart(id, true);
      const entry = this.entry(id);
      if (!entry) throw new ChartNotFoundError(id);
      this.index.charts[id] = {
        ...entry,
        meta: { ...entry.meta, revision: meta.revision + 1, deletedAt: at },
      };
      this.agentEdits.forget(id);
      await this.persist();
      this.emit(id, meta.revision + 1);
    });
  }

  restore(id: string): Promise<void> {
    if (!isChartId(id)) return Promise.reject(new ChartNotFoundError(id));
    return this.queued(id, async () => {
      await this.refuseCaseCollision(id);
      const live = await this.exactPath(id, false);
      if (live && (await this.exactPath(id, true)))
        throw new StaleWriteError(
          'A live chart already has this id.',
          await this.refresh(id, true),
        );
      const meta = await this.refresh(id);
      if (!meta) throw new ChartNotFoundError(id);
      if (meta.deletedAt !== undefined) await this.renameChart(id, false);
      const entry = this.entry(id);
      if (!entry) throw new ChartNotFoundError(id);
      const restored = { ...entry.meta, revision: meta.revision + 1 };
      delete restored.deletedAt;
      this.index.charts[id] = { ...entry, meta: restored };
      await this.persist();
      this.emit(id, restored.revision);
    });
  }

  async purge(before: number, options: PurgeOptions = {}): Promise<number> {
    return (await this.purgeRemoved(before, options)).purged;
  }

  /** Purges trash and identifies charts removed entirely.
   * @throws Filesystem errors when trash cannot be removed.
   */
  async purgeRemoved(
    before: number,
    { keep = [], only }: PurgeOptions = {},
  ): Promise<{ purged: number; removed: string[] }> {
    const retained = new Set(keep);
    const removed: string[] = [];
    const trash = await chartNames(join(this.folder, '.openstudio/trash'), this.fs);
    if (this.closed) return { purged: 0, removed };
    const ids = purgeCandidates(Object.keys(this.index.charts), trash, only);
    const purged = await Promise.all(
      [...ids].map((id) =>
        this.queued(id, async () => {
          if (retained.has(id)) return 0;
          const outcome = await this.purgeOne(id, before, only !== undefined);
          if (outcome === 'chart') removed.push(id);
          return outcome === 'kept' ? 0 : 1;
        }),
      ),
    );
    return { purged: purged.reduce<number>((sum, value) => sum + value, 0), removed };
  }

  /** Removes one expired trashed chart, or a live chart's expired shadow unless `targeted`.
   * @throws Filesystem errors when the file cannot be removed.
   */
  private async purgeOne(
    id: string,
    before: number,
    targeted: boolean,
  ): Promise<'chart' | 'shadow' | 'kept'> {
    const meta = await this.refresh(id);
    if (!meta) return 'kept';
    if (meta.deletedAt === undefined) {
      if (targeted) return 'kept';
      return (await this.purgeShadow(id, before)) ? 'shadow' : 'kept';
    }
    if (meta.deletedAt >= before) return 'kept';
    await remove(this.path(id, true), this.fs);
    await this.parts.purge(id);
    await this.forget(id, true);
    return 'chart';
  }

  private async purgeShadow(id: string, before: number): Promise<number> {
    const path = await this.exactPath(id, true);
    if (!path) return 0;
    try {
      if ((await this.fs.lstat(path)).mtimeMs >= before) return 0;
      await remove(path, this.fs);
      return 1;
    } catch (error) {
      if (hasCode(error, 'ENOENT')) return 0;
      throw error;
    }
  }

  /** Runs work while writes are held.
   * @throws Errors from the held work or a pending index write.
   */
  async hold<T>(work: () => Promise<T>): Promise<T> {
    if (this.closed) return work();
    const previous = this.barrier;
    const pending = [...this.queues.values()];
    let release = () => {};
    this.barrier = new Promise<void>((resolve) => {
      release = resolve;
    });
    const drain = previous.then(async () => {
      await Promise.allSettled(pending);
      const [write] = await Promise.allSettled([this.indexWrite]);
      if (write.status === 'rejected') await this.persist();
    });
    this.drains.push(drain);
    try {
      await drain;
      this.holds++;
      try {
        return await work();
      } finally {
        this.holds--;
      }
    } finally {
      void this.drains.shift();
      release();
    }
  }

  lastAgentEdit(id: string): AgentEdit | null {
    const edit = this.agentEdits.get(id);
    const entry = this.entry(id);
    // Only a summary of the revision line the index still holds, on a live chart.
    if (!edit || !entry || entry.meta.deletedAt !== undefined) return null;
    return edit;
  }

  async personParts(id: string): Promise<PersonParts> {
    if (!isChartId(id)) return { status: 'none' };
    const held = this.drains.length > 0;
    const compare = async (): Promise<PersonParts> => {
      const chart = held
        ? await this.heldRecord(id, { assistant: false })
        : await this.readRecord(id, false, { assistant: false });
      if (!chart) return { status: 'none' };
      return this.parts.observe(chart.meta, chart.body, !held);
    };
    return held ? this.heldRead(compare) : this.queued(id, compare);
  }

  async close(): Promise<void> {
    this.closed = true;
    this.agentEdits.clear();
    // Scans check closed after directory reads, before scheduling any more work.
    await Promise.allSettled(this.queues.values());
    await this.indexWrite;
  }
}

/** Queue key for project changes; never a chart id, so it never waits on a chart. */
const CATALOGUE_QUEUE = '.projects';

/** Ids a purge visits: every indexed or trashed chart, or only the confirmed ids. */
function purgeCandidates(
  indexed: readonly string[],
  trashNames: readonly string[],
  only: readonly string[] | undefined,
): Set<string> {
  if (only !== undefined) return new Set(only.filter(isChartId));
  return new Set([
    ...indexed,
    ...trashNames.map((name) => name.slice(0, -SUFFIX.length)).filter(isChartId),
  ]);
}
