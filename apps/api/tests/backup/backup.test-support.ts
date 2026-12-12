/** Shared real stores, accounts databases and chart text for the backup tests. */
import { Database } from 'bun:sqlite';
import { afterEach } from 'bun:test';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { createAuth } from '../../src/accounts/auth';
import { createSessions } from '../../src/accounts/sessions';
import { createBackups } from '../../src/backup';
import { createFileStore } from '../../src/file-store/file-store';
import { accountsDeps } from '../helpers/accounts';
import { tempFolder } from '../helpers/temp-folder';

/** The fixed clock every backup fixture uses. */
export const NOW = Date.parse('2026-12-08T14:03:22.123Z');

/** Closers for the stores and databases a test opened; they run last-opened first after each test. */
export const cleanups: (() => Promise<unknown> | undefined)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Creates a temporary folder and registers its cleanup.
 * @throws Filesystem errors when creating the folder fails.
 */
export async function temp() {
  return tempFolder('openstudio-backup-');
}

/** Creates a real chart store and a fixed-clock backup service.
 * @throws Filesystem and store errors when initialization fails.
 */
export async function fixture() {
  const folder = await temp();
  const store = await createFileStore(folder, { now: () => NOW });
  cleanups.push(() => store.close());
  const directory = join(folder, 'backups');
  const backups = createBackups({
    folder,
    directory,
    store,
    db: null,
    now: () => NOW,
    version: 'test',
  });
  return { folder, directory, store, backups };
}

/** Creates valid chart text whose title identifies its revision. */
export function chart(title = 'Original') {
  const project = newProject(structuredClone(revenueSpec));
  project.spec.chrome = { ...project.spec.chrome, title };
  return JSON.stringify(project, null, 2);
}

/** Enumerates the full regular-file payload, relative to a folder.
 * @throws Filesystem errors when enumeration fails.
 */
export async function files(folder: string, prefix = ''): Promise<string[]> {
  const result: string[] = [];
  for (const entry of await fs.readdir(join(folder, prefix), { withFileTypes: true })) {
    const path = join(prefix, entry.name);
    if (entry.isDirectory()) result.push(...(await files(folder, path)));
    else result.push(path);
  }
  return result.sort();
}

/** Opens a durable migrated database with real account services.
 * @throws SQLite, filesystem and auth errors when opening fails.
 */
export async function diskAccounts(folder: string, existing = false) {
  const base = accountsDeps({ secure: false });
  await fs.mkdir(join(folder, '.openstudio'), { recursive: true });
  const path = join(folder, '.openstudio/server.db');
  if (!existing) base.db.prepare('VACUUM INTO ?').run(path);
  base.db.close();
  const db = new Database(path, { strict: true });
  db.run('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0;');
  cleanups.push(() => {
    db.close();
    return undefined;
  });
  const secret = 'backup-tests-secret-with-at-least-32-characters';
  const auth = createAuth({
    database: db,
    secret,
    origin: base.site.origin,
    secure: false,
    passwords: {
      hash: (value) => Bun.password.hash(value, { algorithm: 'argon2id' }),
      verify: (value, hash) => Bun.password.verify(value, hash),
    },
  });
  const sessions = createSessions({ auth, db, backoff: base.backoff, secret, now: Date.now });
  return { ...base, db, auth, sessions };
}
