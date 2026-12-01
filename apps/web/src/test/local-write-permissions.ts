/** Forces real local-server writes to fail while preserving read access. */
import { chmod } from 'node:fs/promises';
import { join } from 'node:path';

export async function setLocalWritesBlocked(folder: string, blocked: boolean): Promise<void> {
  await chmod(join(folder, 'charts'), blocked ? 0o500 : 0o700);
}
