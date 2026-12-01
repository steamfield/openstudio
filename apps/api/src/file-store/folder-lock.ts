export interface FolderLock {
  release(): Promise<void>;
}

export class FolderLockedError extends Error {
  override name = 'FolderLockedError';

  constructor(readonly pid: number) {
    super(`Another OpenStudio is using this folder (process ${pid}). Stop it first.`);
  }
}

export function takeFolderLock(
  _folder: string,
  _options: { pid: number; hostname: string; isRunning: (pid: number) => boolean },
): Promise<FolderLock> {
  throw new Error('takeFolderLock lands in phase 2 lane a');
}
