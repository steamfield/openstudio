/** Reads and atomically replaces a folder's project catalogue in `.openstudio/projects.json`. */
import { constants } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from '@hono/zod-openapi';
import { isChartId } from '@openstudio/library/chart-id';
import { StoreUnavailableError } from '@openstudio/library/errors';
import { EXAMPLES_ID, type ProjectCatalogue } from '@openstudio/library/projects';
import type { Logger } from '../logging';
import type { FileStoreFs } from './file-store';
import { atomicWrite, hasCode } from './io';

/** The catalogue's path inside a chart folder. */
export const CATALOGUE_FILE = '.openstudio/projects.json';

const personSchema = z.object({ id: z.string(), name: z.string().nullable() });
const catalogueSchema = z.object({
  projects: z.array(
    z.object({
      id: z.string().refine(isChartId),
      name: z.string().min(1),
      note: z.string(),
      archived: z.boolean(),
      createdAt: z.number(),
      createdBy: personSchema.optional(),
      visibility: z.literal('workspace'),
    }),
  ),
  assignments: z.record(z.string().refine(isChartId), z.string().min(1)),
});

const unreadable = (cause: unknown) =>
  new StoreUnavailableError(
    `The project list in ${CATALOGUE_FILE} can't be read. Fix or remove that file and try again.`,
    { cause },
  );

/** An empty catalogue, used only when the folder has never saved one. */
export function emptyCatalogue(): ProjectCatalogue {
  return { projects: [], assignments: {} };
}

/**
 * Reads the catalogue without following links. A missing file is an empty catalogue.
 * @throws {StoreUnavailableError} When the file is a link, is not JSON, or has the wrong shape.
 * @throws Filesystem errors other than a missing file, unchanged.
 */
export async function readCatalogue(folder: string, fs: FileStoreFs): Promise<ProjectCatalogue> {
  let text: string;
  try {
    text = await fs.readFile(join(folder, CATALOGUE_FILE), {
      encoding: 'utf8',
      flag: constants.O_RDONLY | constants.O_NOFOLLOW,
    });
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return emptyCatalogue();
    if (hasCode(error, 'ELOOP')) throw unreadable(error);
    throw error;
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw unreadable(error);
  }
  const parsed = catalogueSchema.safeParse(value);
  if (!parsed.success) throw unreadable(parsed.error);
  const ids = new Set([EXAMPLES_ID]);
  const names = new Set<string>();
  for (const project of parsed.data.projects) {
    const name = project.name.trim().toLowerCase();
    if (!name || ids.has(project.id) || names.has(name))
      throw unreadable(new Error('Invalid or duplicate project.'));
    ids.add(project.id);
    names.add(name);
  }
  if (Object.values(parsed.data.assignments).some((id) => !ids.has(id)))
    throw unreadable(new Error('Unknown project.'));
  return parsed.data;
}

/**
 * Replaces the catalogue through a staged rename, so readers never see a partial file.
 * @throws {StoreFullError} When the folder has no space left.
 * @throws Filesystem errors when the file cannot be written.
 */
export async function writeCatalogue(
  folder: string,
  catalogue: ProjectCatalogue,
  fs: FileStoreFs,
): Promise<void> {
  await atomicWrite(folder, join(folder, CATALOGUE_FILE), JSON.stringify(catalogue, null, 2), fs);
}

/** Drops assignments to charts the index no longer holds, so a new file never inherits them. */
export function withoutOrphans(
  catalogue: ProjectCatalogue,
  known: (chartId: string) => boolean,
): ProjectCatalogue {
  const assignments = Object.fromEntries(
    Object.entries(catalogue.assignments).filter(([chartId]) => known(chartId)),
  );
  return { projects: catalogue.projects, assignments };
}

/**
 * Holds the folder's catalogue in memory and applies each change in turn, writing the
 * whole file before the in-memory copy changes. While the file is unreadable every read and
 * change reads it again and throws, so an unreadable file is never treated as empty.
 */
export class CatalogueFile {
  private current: ProjectCatalogue = emptyCatalogue();
  private unavailable = true;
  private readonly forgotten = new Set<string>();
  private tail: Promise<unknown> = Promise.resolve();
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly folder: string,
    private readonly fs: FileStoreFs,
    private readonly known: (id: string) => boolean,
    private readonly logger: Logger,
  ) {}

  /**
   * Loads the file, pruning assignments to unknown charts and saving only if any were pruned.
   * Only startup has a complete index. During sync a catalogue may precede its chart files.
   * @throws Filesystem errors when pruned assignments cannot be saved.
   */
  async open(): Promise<void> {
    await this.reload(true);
  }

  private async reload(startup: boolean): Promise<void> {
    try {
      this.current = await this.readAndPrune(startup);
      this.unavailable = false;
    } catch (error) {
      if (!(error instanceof StoreUnavailableError)) throw error;
      this.unavailable = true;
      this.logger.warn({ errorClass: error.name }, error.message);
    }
  }

  /** The last confirmed filing, including while an outside replacement is unreadable. */
  projectOf(chartId: string): string | undefined {
    if (this.forgotten.has(chartId)) return undefined;
    const assignments = this.current.assignments;
    return Object.hasOwn(assignments, chartId) ? assignments[chartId] : undefined;
  }

  /** Reloads outside edits, suppressing the watcher's echo of our own writes. */
  refresh(): Promise<void> {
    return this.serial(async () => {
      const previous = this.current;
      const unavailable = this.unavailable;
      await this.reload(false);
      if (unavailable !== this.unavailable || !isDeepStrictEqual(previous, this.current))
        this.notify();
    });
  }

  /** Calls `listener` after every catalogue change that reached disk. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * A private copy of the catalogue after every change queued before this call.
   * @throws {StoreUnavailableError} When the file cannot be parsed.
   * @throws Filesystem errors when the file cannot be read.
   */
  read(): Promise<ProjectCatalogue> {
    return this.serial(async () => structuredClone(await this.loaded()));
  }

  /**
   * Applies `edit` to a draft and saves it. A throwing edit or failed write changes nothing.
   * @throws Errors from `edit`, the read errors of {@link read}, and filesystem write errors.
   */
  change<T>(edit: (draft: ProjectCatalogue) => T): Promise<T> {
    return this.serial(async () => {
      // A write can arrive before the watcher delivers an outside replacement.
      const draft = await this.readAndPrune(false);
      const result = edit(draft);
      await writeCatalogue(this.folder, draft, this.fs);
      this.current = draft;
      this.unavailable = false;
      this.notify();
      return result;
    });
  }

  /**
   * Removes one chart's assignment, writing only when it had one.
   * @throws The errors of {@link change}.
   */
  async unassign(chartId: string): Promise<void> {
    if (this.unavailable) {
      this.forgotten.add(chartId);
      return;
    }
    if (this.projectOf(chartId) === undefined) return;
    await this.change((draft) => {
      delete draft.assignments[chartId];
    });
  }

  private async loaded(): Promise<ProjectCatalogue> {
    if (this.unavailable) {
      this.current = await this.readAndPrune(false);
      this.unavailable = false;
    }
    return this.current;
  }

  private async readAndPrune(startup: boolean): Promise<ProjectCatalogue> {
    const loaded = await readCatalogue(this.folder, this.fs);
    if (!startup && !this.forgotten.size) return loaded;
    const pruned = withoutOrphans(loaded, startup ? this.known : (id) => !this.forgotten.has(id));
    if (Object.keys(pruned.assignments).length !== Object.keys(loaded.assignments).length)
      await writeCatalogue(this.folder, pruned, this.fs);
    this.forgotten.clear();
    return pruned;
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.tail.then(work, work);
    this.tail = next;
    return next;
  }

  private notify(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (error) {
        this.logger.error(
          { errorClass: error instanceof Error ? error.constructor.name : typeof error },
          'project listener failed',
        );
      }
    }
  }
}
