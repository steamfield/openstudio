/** Reads and rebuilds the disposable index of theme files and font uploads. */
import { join } from 'node:path';
import { z } from '@hono/zod-openapi';
import { BUILT_IN_IDS } from '@openstudio/core/theme/types';
import { THEME_ID_PATTERN } from '@openstudio/library/theme-ids';
import type { FileStoreFs } from '../file-store/file-store';
import { atomicWrite, hasCode, readProjectText } from '../file-store/io';
import type { Logger } from '../logging';

/** The filename suffix used by stored themes. */
export const THEME_SUFFIX = '.theme.json';
/** Accepts ids that fit a portable theme filename and are not reserved. */
export function isThemeId(id: string): boolean {
  return (
    typeof id === 'string' &&
    THEME_ID_PATTERN.test(id) &&
    !BUILT_IN_IDS.some((builtIn) => builtIn === id)
  );
}
/** Accepts the lowercase SHA-256 address of an uploaded font. */
export function isAssetId(id: string): boolean {
  return typeof id === 'string' && /^[a-f0-9]{64}$/.test(id);
}
const entrySchema = z.strictObject({
  revision: z.number().int().positive(),
  updatedAt: z.number(),
  storedAt: z.number(),
  deletedAt: z.number().optional(),
});
const indexSchema = z.strictObject({
  version: z.literal(1),
  themes: z.record(z.string().refine(isThemeId), entrySchema),
  assets: z.record(z.string().refine(isAssetId), z.strictObject({ addedAt: z.number() })),
});
/** Revision floors and write times retained independently of theme bodies. */
export type ThemeIndex = z.infer<typeof indexSchema>;

/** Reads a valid index, recovering missing, unreadable or malformed indexes by rebuilding.
 * @throws Filesystem errors other than an absent or unreadable index. */
export async function readThemeIndex(
  folder: string,
  fs: FileStoreFs,
  logger?: Logger,
): Promise<ThemeIndex | null> {
  let value: unknown;
  try {
    value = JSON.parse(await fs.readFile(join(folder, '.openstudio/themes.json'), 'utf8'));
  } catch (error) {
    if (
      !(error instanceof SyntaxError) &&
      !['ENOENT', 'EACCES', 'EPERM'].some((code) => hasCode(error, code))
    )
      throw error;
    // A folder that never held a theme has no index; only a lost or damaged one is news.
    if (!hasCode(error, 'ENOENT'))
      logger?.warn(
        { errorClass: error instanceof Error ? error.name : typeof error },
        'rebuilding theme index',
      );
    return null;
  }
  const parsed = indexSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  logger?.warn('rebuilding invalid theme index');
  return null;
}

/** Atomically persists theme revision floors and asset upload times.
 * @throws StoreFullError or filesystem errors when the index cannot be written. */
export async function writeThemeIndex(
  folder: string,
  index: ThemeIndex,
  fs: FileStoreFs,
): Promise<void> {
  await atomicWrite(
    folder,
    join(folder, '.openstudio/themes.json'),
    JSON.stringify(index, null, 2),
    fs,
  );
}

/** Lists valid theme filenames in id order.
 * @throws Filesystem errors when the directory cannot be listed. */
export async function themeIds(folder: string, fs: FileStoreFs): Promise<string[]> {
  return (await fs.readdir(join(folder, 'themes')))
    .filter((name) => name.endsWith(THEME_SUFFIX))
    .map((name) => name.slice(0, -THEME_SUFFIX.length))
    .filter(isThemeId)
    .sort();
}

/** Rebuilds revision one and upload times from regular files, ignoring linked files.
 * @throws Filesystem errors when theme or asset files cannot be read. */
export async function rebuildThemeIndex(folder: string, fs: FileStoreFs): Promise<ThemeIndex> {
  const index: ThemeIndex = { version: 1, themes: {}, assets: {} };
  for (const id of await themeIds(folder, fs)) {
    const path = join(folder, 'themes', `${id}${THEME_SUFFIX}`);
    if ((await readProjectText(path, fs)) === null) continue;
    const stat = await fs.lstat(path);
    index.themes[id] = { revision: 1, updatedAt: stat.mtimeMs, storedAt: stat.mtimeMs };
  }
  for (const name of await fs.readdir(join(folder, 'themes/assets'))) {
    if (!name.endsWith('.woff2') || !isAssetId(name.slice(0, -6))) continue;
    const stat = await fs.lstat(join(folder, 'themes/assets', name));
    if (stat.isFile()) index.assets[name.slice(0, -6)] = { addedAt: stat.mtimeMs };
  }
  return index;
}
