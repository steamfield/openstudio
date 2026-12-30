/** Reads, rebuilds and persists chart metadata and thumbnail indexes. */
import { createHash } from 'node:crypto';
import type { Stats } from 'node:fs';
import * as nodeFs from 'node:fs/promises';
import { join } from 'node:path';
import { z } from '@hono/zod-openapi';
import { isChartId } from '@openstudio/library/chart-id';
import { LINKED_FILE_REASON } from '@openstudio/library/chart-record';
import { deriveMeta } from '@openstudio/library/derive-meta';
import type { ChartMeta } from '@openstudio/library/types';
import type { FileStoreFs } from './file-store';
import { atomicWrite, hasCode, readProjectText, remove } from './io';
import type { PersonPartsFile } from './person-parts';

/** One indexed chart with the file identity used to detect external edits. */
export interface IndexEntry {
  /** Filing lives in the project catalogue and is joined on read, never indexed here. */
  meta: Omit<ChartMeta, 'thumbnail' | 'projectId'>;
  mtimeMs: number;
  ino: number;
  size: number;
  sha256: string;
}

/** The persisted chart index and first-run seed state. */
export interface FileIndex {
  seeded: boolean;
  charts: Record<string, IndexEntry>;
  /** One identity per absent file, until it returns. Filing stays in the catalogue. */
  missing?: Record<string, { createdAt: number; revision: number; sha256: string }>;
}

const searchSchema = z.object({
  description: z.string(),
  notes: z.string(),
  source: z.string(),
  byline: z.string(),
  columns: z.array(z.string()),
});
const metaSchema = z.object({
  id: z.string().refine(isChartId),
  title: z.string(),
  typeLabel: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
  revision: z.number().int().positive(),
  bytes: z.number().nonnegative(),
  formatVersion: z.number().int().nullable(),
  status: z.enum(['ok', 'damaged', 'newer']),
  statusReason: z.string().optional(),
  themeId: z.string().optional(),
  pendingData: z.boolean().optional(),
  search: searchSchema.optional(),
  deletedAt: z.number().optional(),
});
const indexSchema = z.object({
  seeded: z.boolean(),
  missing: z
    .record(
      z.string().refine(isChartId),
      z.object({
        createdAt: z.number(),
        revision: z.number().int().positive(),
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
      }),
    )
    .optional(),
  charts: z.record(
    z.string().refine(isChartId),
    z.object({
      meta: metaSchema,
      mtimeMs: z.number(),
      ino: z.number(),
      size: z.number().nonnegative(),
      sha256: z.string().regex(/^[a-f0-9]{64}$/),
    }),
  ),
});

/** Reads a saved index, returning null for missing or corrupt contents.
 * @throws Filesystem errors when the index cannot be read.
 */
export async function readIndex(
  folder: string,
  { fs = nodeFs }: { fs?: FileStoreFs } = {},
): Promise<FileIndex | null> {
  let value: unknown;
  try {
    value = JSON.parse(await fs.readFile(join(folder, '.openstudio/library.json'), 'utf8'));
  } catch (error) {
    if (hasCode(error, 'ENOENT') || error instanceof SyntaxError) return null;
    throw error;
  }
  const parsed = indexSchema.safeParse(value);
  if (!parsed.success) return null;
  if (Object.entries(parsed.data.charts).some(([id, entry]) => id !== entry.meta.id)) return null;
  return parsed.data;
}

/** Atomically persists the chart index.
 * @throws Filesystem and store-space errors when the index cannot be written.
 */
export async function writeIndex(
  folder: string,
  index: FileIndex,
  { fs = nodeFs }: { fs?: FileStoreFs } = {},
): Promise<void> {
  await atomicWrite(
    folder,
    join(folder, '.openstudio/library.json'),
    JSON.stringify(index, null, 2),
    fs,
  );
}

/** Hashes chart contents to detect edits independent of file timestamps. */
export function hashText(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/** The filename suffix for a saved chart project. */
export const SUFFIX = '.studio.json';

/** Lists exact chart filenames, including on case-insensitive disks.
 * @throws Filesystem errors when the directory cannot be read.
 */
export async function chartNames(directory: string, fs: FileStoreFs): Promise<string[]> {
  return (await fs.readdir(directory))
    .filter((name) => !name.startsWith('.') && name.endsWith(SUFFIX))
    .sort();
}

/** Saves disposable thumbnails, invalidating stale sidecars when replacement fails.
 * @throws Filesystem errors when a failed thumbnail cannot be removed.
 */
export async function saveThumbnail(
  folder: string,
  id: string,
  thumbnail: string | undefined,
  fs: FileStoreFs,
): Promise<boolean> {
  const path = join(folder, '.openstudio/thumbs', `${id}.svg`);
  try {
    if (thumbnail === undefined) {
      await remove(path, fs);
      return true;
    }
    try {
      if ((await fs.readFile(path, 'utf8')) === thumbnail) return true;
    } catch (error) {
      if (!hasCode(error, 'ENOENT')) throw error;
    }
    await atomicWrite(folder, path, thumbnail, fs);
    return true;
  } catch (_error) {
    // The project and index are durable; discard this optional cache instead of failing the save.
    await remove(path, fs);
    return false;
  }
}

function digest(body: string | null, stat: Stats): string {
  return hashText(body ?? `linked:${stat.mtimeMs}:${stat.ino}:${stat.size}`);
}

/** Derives indexed metadata from a chart file and its previous entry.
 * @throws Filesystem errors when chart contents cannot be read.
 */
export async function entryFromFile(
  path: string,
  previous: IndexEntry | null,
  options: { id: string; now: () => number; fs: FileStoreFs; stat?: Stats; forceDerive?: boolean },
): Promise<{ entry: IndexEntry; meta: ChartMeta; body: string | null }> {
  const { fs, id, now } = options;
  let stat = options.stat ?? (await fs.lstat(path));
  let body = stat.isFile() ? await readProjectText(path, fs) : null;
  let sha256 = digest(body, stat);
  const unchanged = () => previous !== null && previous.sha256 === sha256 && !options.forceDerive;
  if (previous && unchanged())
    return {
      entry: { ...previous, mtimeMs: stat.mtimeMs, ino: stat.ino, size: stat.size },
      meta: previous.meta,
      body,
    };
  let meta = deriveMeta(id, body ?? '', previous?.meta ?? null, now());
  if (body !== null && meta.status === 'damaged') {
    await new Promise<void>((done) => setTimeout(done, 500));
    stat = await fs.lstat(path);
    body = stat.isFile() ? await readProjectText(path, fs) : null;
    sha256 = digest(body, stat);
    if (previous && unchanged())
      return {
        entry: { ...previous, mtimeMs: stat.mtimeMs, ino: stat.ino, size: stat.size },
        meta: previous.meta,
        body,
      };
    meta = deriveMeta(id, body ?? '', previous?.meta ?? null, now());
  }
  return derivedEntry(meta, previous, { body, stat, sha256 });
}

function derivedEntry(
  meta: ChartMeta,
  previous: IndexEntry | null,
  file: { body: string | null; stat: Stats; sha256: string },
) {
  if (file.body === null) meta = { ...meta, status: 'damaged', statusReason: LINKED_FILE_REASON };
  meta.revision = (previous?.meta.revision ?? 0) + 1;
  if (previous?.meta.deletedAt !== undefined) meta.deletedAt = previous.meta.deletedAt;
  const { thumbnail: _thumbnail, ...indexedMeta } = meta;
  return {
    entry: {
      meta: indexedMeta,
      mtimeMs: file.stat.mtimeMs,
      ino: file.stat.ino,
      size: file.stat.size,
      sha256: file.sha256,
    },
    meta,
    body: file.body,
  };
}

/** Rebuilds chart metadata from files, retaining recorded creation times when available.
 * @throws Filesystem, parsing and creation-time lookup errors when rebuilding fails.
 */
export async function rebuildIndex(
  folder: string,
  {
    now,
    fs = nodeFs,
    createdAtFor,
    parts,
  }: {
    parts: PersonPartsFile;
    now: () => number;
    fs?: FileStoreFs;
    createdAtFor?: (id: string) => number | undefined;
  },
): Promise<FileIndex> {
  const index: FileIndex = { seeded: false, charts: {} };
  const paths = new Map<string, string>();
  for (const directory of ['charts', '.openstudio/trash']) {
    for (const name of await chartNames(join(folder, directory), fs)) {
      const id = name.slice(0, -SUFFIX.length);
      if (isChartId(id) && !paths.has(id)) paths.set(id, join(folder, directory, name));
    }
  }
  const results = await Promise.all(
    [...paths].map(async ([id, path]) => {
      try {
        const result = await entryFromFile(path, null, { id, now, fs });
        const createdAt = createdAtFor?.(id);
        if (createdAt !== undefined) result.entry.meta.createdAt = createdAt;
        if (path !== join(folder, 'charts', `${id}${SUFFIX}`))
          result.entry.meta.deletedAt = result.entry.meta.updatedAt;
        index.charts[id] = result.entry;
        await parts.observe(result.entry.meta, result.body);
        return { id, thumbnail: result.meta.thumbnail };
      } catch (error) {
        if (hasCode(error, 'ENOENT')) return null;
        throw error;
      }
    }),
  );
  await writeIndex(folder, index, { fs });
  await Promise.all(
    results.map((result) => result && saveThumbnail(folder, result.id, result.thumbnail, fs)),
  );
  return index;
}
