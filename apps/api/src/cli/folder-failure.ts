/** Turns folder startup failures into corrective CLI refusals. */
import { join } from 'node:path';
import { StoreFullError } from '@openstudio/library/errors';
import { UsageError } from './args';

/**
 * Adds a corrective startup sentence for folder permission and capacity failures.
 * @throws {UsageError} When the folder cannot be read or written.
 * @throws The original error for other failures.
 */
export function folderFailure(path: string, error: unknown): never {
  if (error instanceof StoreFullError)
    throw new UsageError(`The chart folder ${path} is full. Free some space and start again.`, {
      cause: error,
    });
  const permission = hasCode(error, 'EACCES') || hasCode(error, 'EPERM');
  if (permission && error instanceof Error && 'syscall' in error && error.syscall === 'scandir')
    throw new UsageError(`Cannot read ${join(path, 'charts')}. Fix its permissions.`, {
      cause: error,
    });
  if (!permission && !hasCode(error, 'EROFS') && !hasCode(error, 'ENOTDIR')) throw error;
  throw new UsageError(`Cannot write to ${path}. Choose a folder you can write to.`, {
    cause: error,
  });
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}
