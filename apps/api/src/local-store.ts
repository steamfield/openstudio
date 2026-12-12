/**
 * Opens the served folder's chart and theme stores as the server runs them. In accounts mode both
 * stamp writes with the accounts clock, so chart, theme and account times come from one clock.
 */
import { newProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { recordFor } from '@openstudio/library/chart-record';
import type { AccountsDeps } from './accounts/deps';
import { defaultThemeId, setDefaultThemeId } from './accounts/workspace-settings';
import { createAttribution } from './attribution/attribution';
import type { SqlDatabase } from './db/sqlite';
import { createFileStore, type FileStore } from './file-store/file-store';
import type { Logger } from './logging';
import { createFileThemeStore, type FileThemeStore } from './theme-store/file-theme-store';

/**
 * Opens the folder store, seeding the sample chart on first run. Every chart write, the seed
 * included, is stamped with the accounts clock once `accounts()` returns accounts, and with the
 * system clock before that and in local mode. Accounts are set up after the store opens, which is
 * why they are read through a getter rather than passed in.
 *
 * @param options.db - The accounts database, whose recorded creation times rebuild a lost index.
 * @throws Filesystem and database errors when the store cannot be opened.
 */
export function openLocalStore(
  folder: string,
  options: { logger: Logger; accounts: () => AccountsDeps | undefined; db?: SqlDatabase },
): Promise<FileStore> {
  const { logger, accounts, db } = options;
  const now = () => accounts()?.clock.now() ?? Date.now();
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

/**
 * Opens the folder's theme store for an accounts server, stamping with the accounts clock and
 * keeping the workspace default theme in the accounts database.
 * @throws Filesystem errors when the theme folders or index cannot be read or written.
 */
export function openAccountsThemeStore(
  folder: string,
  accounts: AccountsDeps,
  logger: Logger,
): Promise<FileThemeStore> {
  return createFileThemeStore(folder, {
    now: accounts.clock.now,
    defaults: {
      get: () => defaultThemeId(accounts.db),
      set: (id) => setDefaultThemeId(accounts.db, id),
    },
    logger,
  });
}
