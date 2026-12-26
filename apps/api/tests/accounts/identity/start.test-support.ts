/** Starts accounts mode the way `main.ts` does, over a real database file that outlives a restart. */
import { Database } from 'bun:sqlite';
import { onTestFinished } from 'bun:test';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  accountsDependencies,
  accountsStartState,
  openAccountsDatabase,
} from '../../../src/accounts/bootstrap';
import type { FirstAdminSettings } from '../../../src/accounts/first-admin';
import type { OidcSettings } from '../../../src/accounts/oidc/settings';

/** Organization sign-in as the only way in, against a provider nothing contacts. */
export const ORGANIZATION_ONLY: OidcSettings = {
  issuer: 'https://identity.example.org',
  clientId: 'studio',
  clientSecret: 'client-secret-value',
  only: true,
};
const SECRET = 'start-tests-secret-at-least-32-characters';

/** The operator's settings for one start. */
export interface StartSettings {
  sessionHours?: number;
  oidc?: OidcSettings;
  firstAdmin?: FirstAdminSettings;
}

/**
 * Opens the folder's database and its services without running the start checks.
 * @throws Database and filesystem errors when the services cannot open.
 */
export async function openAccounts(folder: string, settings: StartSettings = {}) {
  mkdirSync(join(folder, '.openstudio'), { recursive: true });
  const db = openAccountsDatabase(folder, { secret: SECRET }, Database);
  if (!db) throw new Error('Accounts mode did not open a database.');
  onTestFinished(() => db.close());
  const deps = await accountsDependencies({
    db,
    site: {
      origin: 'http://127.0.0.1:6170',
      host: '127.0.0.1:6170',
      secure: false,
      trustProxy: false,
    },
    secret: SECRET,
    sessionHours: settings.sessionHours,
    folder,
    passwords: {
      hash: (value) => Bun.password.hash(value, { algorithm: 'argon2id' }),
      verify: (value, hash) => Bun.password.verify(value, hash),
    },
    audit: { record: () => undefined },
    env: {},
    fontDirectory: resolve(import.meta.dirname, '../../../src'),
    now: () => Date.now(),
  });
  deps.oidc = settings.oidc;
  return { db, deps };
}

/**
 * Starts the server's accounts services; `stop` closes the database so the folder can start again.
 * @throws {UsageError} When the start is refused.
 */
export async function startAccounts(folder: string, settings: StartSettings = {}) {
  const { db, deps } = await openAccounts(folder, settings);
  const secrets: string[] = [];
  const state = await accountsStartState(deps, secrets, settings.firstAdmin);
  return { db, deps, state, secrets, stop: () => db.close() };
}

/** The browser's `Cookie` header after a response set these cookies. */
export function cookieHeaders(headers: Headers): Headers {
  return new Headers({
    cookie: headers
      .getSetCookie()
      .map((cookie) => cookie.split(';')[0])
      .join('; '),
  });
}
