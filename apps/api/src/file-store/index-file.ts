import { createHash } from 'node:crypto';
import * as nodeFs from 'node:fs/promises';
import { join } from 'node:path';
import { z } from '@hono/zod-openapi';
import { isChartId } from '@openstudio/library/chart-id';
import { deriveMeta } from '@openstudio/library/derive-meta';
import type { ChartMeta } from '@openstudio/library/types';
import type { FileStoreFs } from './file-store';
import { atomicWrite, hasCode, remove } from './io';

export interface IndexEntry {
  meta: Omit<ChartMeta, 'thumbnail'>;
  mtimeMs: number;
  ino: number;
  size: number;
  sha256: string;
}

export interface FileIndex {
  seeded: boolean;
  charts: Record<string, IndexEntry>;
}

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
  deletedAt: z.number().optional(),
});
const indexSchema = z.object({
  seeded: z.boolean(),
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

/** Missing or corrupt indexes return null, prompting a rebuild. */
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

export function hashText(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export const SUFFIX = '.studio.json';
export const LINK_REASON = 'Linked files are not opened.';

/** Exact directory names are the authority, including on case-insensitive disks. */
export async function chartNames(directory: string, fs: FileStoreFs): Promise<string[]> {
  return (await fs.readdir(directory)).filter((name) => name.endsWith(SUFFIX)).sort();
}

export async function saveThumbnail(
  folder: string,
  id: string,
  thumbnail: string | undefined,
  fs: FileStoreFs,
): Promise<void> {
  const path = join(folder, '.openstudio/thumbs', `${id}.svg`);
  if (thumbnail === undefined) return remove(path, fs);
  try {
    if ((await fs.readFile(path, 'utf8')) === thumbnail) return;
  } catch (error) {
    if (!hasCode(error, 'ENOENT')) throw error;
  }
  await atomicWrite(folder, path, thumbnail, fs);
}

export async function entryFromFile(
  path: string,
  previous: ChartMeta | null,
  options: { id: string; now: () => number; fs: FileStoreFs },
): Promise<{ entry: IndexEntry; meta: ChartMeta; body: string | null }> {
  const { fs, id, now } = options;
  let stat = await fs.lstat(path);
  let body: string | null = null;
  if (stat.isFile()) body = await fs.readFile(path, 'utf8');
  let meta = deriveMeta(id, body ?? '', previous, now());
  if (body !== null && meta.status === 'damaged') {
    await new Promise<void>((done) => setTimeout(done, 500));
    stat = await fs.lstat(path);
    body = stat.isFile() ? await fs.readFile(path, 'utf8') : null;
    meta = deriveMeta(id, body ?? '', previous, now());
  }
  if (body === null) meta = { ...meta, status: 'damaged', statusReason: LINK_REASON };
  const sha256 = hashText(body ?? `linked:${stat.mtimeMs}:${stat.ino}:${stat.size}`);
  meta.revision = (previous?.revision ?? 0) + 1;
  if (previous?.deletedAt !== undefined) meta.deletedAt = previous.deletedAt;
  const { thumbnail: _thumbnail, ...indexedMeta } = meta;
  return {
    entry: { meta: indexedMeta, mtimeMs: stat.mtimeMs, ino: stat.ino, size: stat.size, sha256 },
    meta,
    body,
  };
}

export async function rebuildIndex(
  folder: string,
  { now, fs = nodeFs }: { now: () => number; fs?: FileStoreFs },
): Promise<FileIndex> {
  const index: FileIndex = { seeded: false, charts: {} };
  for (const directory of ['charts', '.openstudio/trash']) {
    for (const name of await chartNames(join(folder, directory), fs)) {
      const id = name.slice(0, -SUFFIX.length);
      if (!isChartId(id) || Object.hasOwn(index.charts, id)) continue;
      const result = await entryFromFile(join(folder, directory, name), null, { id, now, fs });
      if (directory !== 'charts') result.entry.meta.deletedAt = result.entry.meta.updatedAt;
      index.charts[id] = result.entry;
      await saveThumbnail(folder, id, result.meta.thumbnail, fs);
    }
  }
  await writeIndex(folder, index, { fs });
  return index;
}
