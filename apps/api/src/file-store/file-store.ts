import type * as fs from 'node:fs/promises';
import type { ChartStore } from '@openstudio/library/types';

/** Only the filesystem operations needed for chart files, sidecars and atomic writes. */
export type FileStoreFs = Pick<
  typeof fs,
  'mkdir' | 'readdir' | 'lstat' | 'readFile' | 'writeFile' | 'rename' | 'unlink'
>;

export type FileStore = ChartStore & {
  kind: 'file';
  misnamed(): Promise<string[]>;
  close(): Promise<void>;
};

export function createFileStore(
  _folder: string,
  _options: { now: () => number; fs?: FileStoreFs },
): Promise<FileStore> {
  throw new Error('createFileStore lands in phase 2 lane a');
}
