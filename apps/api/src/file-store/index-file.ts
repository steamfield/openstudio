import type { ChartMeta } from '@openstudio/library/types';
import type { FileStoreFs } from './file-store';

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

/** Missing or corrupt indexes return null, prompting a rebuild. */
export function readIndex(
  _folder: string,
  _options: { fs?: FileStoreFs } = {},
): Promise<FileIndex | null> {
  throw new Error('readIndex lands in phase 2 lane a');
}

export function writeIndex(
  _folder: string,
  _index: FileIndex,
  _options: { fs?: FileStoreFs } = {},
): Promise<void> {
  throw new Error('writeIndex lands in phase 2 lane a');
}

export function rebuildIndex(
  _folder: string,
  _options: { now: () => number; fs?: FileStoreFs },
): Promise<FileIndex> {
  throw new Error('rebuildIndex lands in phase 2 lane a');
}
