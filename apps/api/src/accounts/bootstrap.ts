/** Opens accounts storage and assembles authentication services from supplied platform dependencies. */
import { randomBytes } from 'node:crypto';
import { chmodSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createModelClient } from '@openstudio/assistant/providers';
import { createKeyring } from '../assistant-proxy/keyring';
import type { Audit } from '../audit';
import { type LocalArgs, UsageError } from '../cli/args';
import { migrate } from '../db/migrate';
import { MIGRATIONS } from '../db/migrations';
import type { SqlDatabase } from '../db/sqlite';
import { hasCode } from '../file-store/io';
import { FONT_FACES } from '../fonts';
import type { Site } from '../public-url';
import { createAuth, type PasswordHasher, type SqliteHandle } from './auth';
import { createBackoff } from './backoff';
import type { AccountsDeps } from './deps';
import { capExistingSessions, endPasswordSessions } from './existing-sessions';
import { createFirstAdmin, type FirstAdminSettings } from './first-admin';
import { organizationOnly } from './oidc/settings';
import { createSessions } from './sessions';
import { ensureSetupCode, needsSetup, setupCodeFile } from './setup';
import { listMembers } from './users';

type AccountsDatabase = SqlDatabase & SqliteHandle;

interface BootstrapOptions {
  db: AccountsDatabase;
  site: Site;
  secret: string;
  /** The longest a session lasts, counted from sign-in. */
  sessionHours?: number;
  folder: string;
  passwords: PasswordHasher;
  audit: Audit;
  env: Record<string, string | undefined>;
  fontDirectory: string;
  now?: () => number;
}

/** Removes environment overrides that can re-enable Better Auth telemetry. */
function clearAuthTelemetry(env: Record<string, string | undefined>): void {
  delete env.BETTER_AUTH_TELEMETRY;
  delete env.BETTER_AUTH_TELEMETRY_ENDPOINT;
}

/**
 * Keeps sessions and password hashes from other users. SQLite gives its journal files the same mode.
 * Only a file's owner may change its mode, and a server that isn't the owner can still use it.
 * @throws Filesystem errors other than a refusal.
 */
function makePrivate(path: string): void {
  try {
    chmodSync(path, 0o600);
  } catch (error) {
    if (!hasCode(error, 'EPERM')) throw error;
  }
}

/**
 * Opens and migrates the accounts database when accounts mode is enabled.
 * @throws {NewerDatabaseError} When a newer install wrote the database.
 * @throws Database or filesystem errors when the database cannot be opened or migrated.
 */
export function openAccountsDatabase<DatabaseHandle extends AccountsDatabase>(
  folder: string,
  accounts: LocalArgs['accounts'],
  Database: new (path: string, options: { create: boolean; strict: boolean }) => DatabaseHandle,
): DatabaseHandle | undefined {
  if (!accounts) return undefined;
  const path = join(folder, '.openstudio/server.db');
  const db = new Database(path, { create: true, strict: true });
  try {
    makePrivate(path);
    db.run('PRAGMA journal_mode = WAL');
    db.run('PRAGMA foreign_keys = ON');
    db.run('PRAGMA busy_timeout = 5000');
    migrate(db, MIGRATIONS);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/** Builds accounts services using the runtime password hasher and one shared database, and holds
 * existing sessions to the session cap.
 * @throws Authentication, database or filesystem errors when services or page fonts cannot load.
 */
export async function accountsDependencies({
  db,
  site,
  secret,
  sessionHours,
  folder,
  passwords,
  audit,
  env,
  fontDirectory,
  now = Date.now,
}: BootstrapOptions): Promise<AccountsDeps> {
  clearAuthTelemetry(env);
  const auth = createAuth({
    database: db,
    secret,
    origin: site.origin,
    secure: site.secure,
    sessionHours,
    passwords,
  });
  if (sessionHours !== undefined) capExistingSessions(db, sessionHours);
  const backoff = createBackoff(now);
  return {
    db,
    auth,
    backoff,
    audit,
    site,
    pageFonts: await loadPageFonts(fontDirectory),
    assistant: {
      keyring: createKeyring(secret),
      connect: (provider, key) => createModelClient(provider, { key }),
    },
    sessions: createSessions({ auth, db, backoff, secret, now }),
    setupFile: setupCodeFile(folder),
    clock: { now, randomBytes: (length) => new Uint8Array(randomBytes(length)) },
  };
}

/** Reads the fonts shared by accounts pages relative to the process entry's asset directory.
 * @throws Filesystem errors when a bundled font cannot be read.
 */
async function loadPageFonts(directory: string): Promise<AccountsDeps['pageFonts']> {
  return new Map(
    await Promise.all(
      FONT_FACES.filter((face) =>
        [
          'SchibstedGrotesk-Variable.woff2',
          'Newsreader-Variable.woff2',
          'IBMPlexMono-Regular.woff2',
        ].includes(face.file),
      ).map(async (face) => [face.file, await readFile(resolve(directory, face.path))] as const),
    ),
  );
}

/**
 * Creates the configured first admin, ends sessions that passwords-off no longer allows, then reads
 * setup state and registers both displayed forms of the setup code for log redaction.
 * @throws {UsageError} When passwords are off and nobody could become the first admin.
 * @throws Authentication, database, hashing and filesystem errors when setup state cannot be read
 * or saved.
 */
export async function accountsStartState(
  accounts: AccountsDeps,
  secrets: string[],
  firstAdmin?: FirstAdminSettings,
) {
  if (firstAdmin) await createFirstAdmin(accounts, firstAdmin);
  const passwordsOff = organizationOnly(accounts);
  if (passwordsOff && needsSetup(accounts.db))
    throw new UsageError(
      'This server has no admin yet. Set OPENSTUDIO_ADMIN_EMAIL and OPENSTUDIO_WORKSPACE to create one who signs in with your organization.',
    );
  endPasswordSessions(accounts.db, passwordsOff);
  const setupCode = await ensureSetupCode(accounts.db, accounts.setupFile, () =>
    randomBytes(16).toString('hex'),
  );
  if (setupCode) secrets.push(setupCode, setupCode.match(/.{1,8}/g)?.join('-') ?? setupCode);
  const members = listMembers(accounts.db);
  return {
    setupCode,
    members: members.length,
    admins: members.filter((member) => member.role === 'admin').length,
  };
}
