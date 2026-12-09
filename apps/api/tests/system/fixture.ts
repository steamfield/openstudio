/** Builds accounts-mode System requests over real sessions, SQLite and temporary files. */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMemoryStore } from '@openstudio/library/memory-store';
import type { AccountsDeps } from '../../src/accounts/deps';
import { createApp } from '../../src/app';
import { createLogger } from '../../src/logging';
import type { DiskSpace } from '../../src/system';

/** Creates a fixed three-byte data folder and a configurable System app.
 * @throws Filesystem errors when temporary data cannot be created or removed.
 */
export async function systemFixture(accounts: AccountsDeps, suffix = '') {
  const folder = await mkdtemp(join(tmpdir(), `openstudio-system-${suffix}`));
  await writeFile(join(folder, 'data'), 'abc');
  const backupDirectory = join(folder, 'backups');
  const records: Record<string, unknown>[] = [];
  const logger = createLogger('debug', {
    write: (line) => {
      records.push(JSON.parse(line));
    },
  });
  /** Constructs the app with fixed process facts. */
  function app(options: { disk?: DiskSpace | null; docker?: boolean; folderLabel?: string } = {}) {
    return createApp({
      mode: 'accounts',
      accounts,
      site: accounts.site,
      folder,
      folderLabel: options.folderLabel,
      version: 'system-test',
      token: '',
      store: createMemoryStore(),
      assets: { embedded: new Map() },
      logger,
      operations: {
        backupDirectory,
        docker: options.docker ?? false,
        system: {
          startedAt: 1000,
          rssBytes: () => 52428800,
          diskSpace: async () =>
            options.disk === undefined ? { totalBytes: 1000, freeBytes: 500 } : options.disk,
        },
      },
    });
  }
  return {
    folder,
    backupDirectory,
    records,
    app,
    cleanup: () => rm(folder, { recursive: true, force: true }),
  };
}
