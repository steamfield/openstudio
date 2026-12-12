/** Opens the served folder's chart store as the server runs it, stamping writes with one clock. */
import { newProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { recordFor } from '@openstudio/library/chart-record';
import { createAttribution } from './attribution/attribution';
import type { SqlDatabase } from './db/sqlite';
import { createFileStore, type FileStore } from './file-store/file-store';
import type { Logger } from './logging';

/**
 * Opens the folder store, seeding the sample chart on first run. Every chart write, the seed
 * included, is stamped with `now`, so in accounts mode chart times agree with account rows.
 *
 * @param options.db - The accounts database, whose recorded creation times rebuild a lost index.
 * @throws Filesystem and database errors when the store cannot be opened.
 */
export function openLocalStore(
  folder: string,
  options: { logger: Logger; now: () => number; db?: SqlDatabase },
): Promise<FileStore> {
  const { logger, now, db } = options;
  return createFileStore(folder, {
    logger,
    now,
    createdAtFor: db ? createAttribution(db, { logger }).createdAtFor : undefined,
    seed: async (store) => {
      const project = newProject(structuredClone(revenueSpec));
      await store.put(
        { meta: recordFor(project, null, now()), body: serializeProject(project) },
        { expectedRevision: null },
      );
    },
  });
}
