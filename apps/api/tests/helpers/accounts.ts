/**
 * Accounts-mode fixtures over a real migrated in-memory database, a real Better Auth instance and
 * the real Argon2id hasher. Tests use them to set a server up and sign members in the way the
 * pages do, then send the returned cookie and CSRF value with their requests.
 */
import { Database } from 'bun:sqlite';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createAuth } from '../../src/accounts/auth';
import { createBackoff } from '../../src/accounts/backoff';
import type { AccountsDeps } from '../../src/accounts/deps';
import { createSessions } from '../../src/accounts/sessions';
import { completeSetup, type SetupCodeFile } from '../../src/accounts/setup';
import type { Member, Role } from '../../src/accounts/types';
import { createMember } from '../../src/accounts/users';
import type { AssistantDeps } from '../../src/assistant-proxy/deps';
import { createKeyring } from '../../src/assistant-proxy/keyring';
import type { AuditEntry } from '../../src/audit';
import { migrate } from '../../src/db/migrate';
import { MIGRATIONS } from '../../src/db/migrations';

/** A password every fixture member uses; it passes the 12-character rule. */
export const PASSWORD = 'twelve words are enough';
/** The setup code the fixture's code file holds until setup completes. */
export const SETUP_CODE = '0123456789abcdef0123456789abcdef';
const SECRET = 'accounts-fixture-secret-at-least-32-characters';

/** A setup-code file held in memory; `contents` is what the file would hold. */
export function memorySetupFile(contents: string | null = SETUP_CODE): SetupCodeFile & {
  contents: string | null;
} {
  const file = {
    contents,
    read: async () => file.contents,
    write: async (code: string) => {
      file.contents = code;
    },
    remove: async () => {
      file.contents = null;
    },
  };
  return file;
}

/**
 * Accounts deps for one test server. `secure` picks the `__Host-` cookie and an https origin;
 * `now` is wall-clock milliseconds the test may move (Better Auth itself reads Date.now).
 * `audited` collects what the audit trail records. Close `db` in the test's finalizer.
 */
export function accountsDeps(
  options: { secure?: boolean; now?: () => number; connect?: AssistantDeps['connect'] } = {},
) {
  const secure = options.secure ?? true;
  const now = options.now ?? Date.now;
  const db = new Database(':memory:', { strict: true });
  db.run('PRAGMA foreign_keys = ON');
  migrate(db, MIGRATIONS);
  const origin = secure ? 'https://studio.example.org' : 'http://127.0.0.1:6170';
  const auth = createAuth({
    database: db,
    secret: SECRET,
    origin,
    secure,
    passwords: {
      hash: (value) => Bun.password.hash(value, { algorithm: 'argon2id' }),
      verify: (value, hash) => Bun.password.verify(value, hash),
    },
  });
  const backoff = createBackoff(now);
  const sessions = createSessions({ auth, db, backoff, secret: SECRET, now });
  const url = new URL(origin);
  const audited: AuditEntry[] = [];
  const deps: AccountsDeps & {
    db: Database;
    setupFile: ReturnType<typeof memorySetupFile>;
    audited: AuditEntry[];
  } = {
    db,
    audited,
    audit: { record: (entry) => audited.push(entry) },
    pageFonts: new Map(
      [
        'SchibstedGrotesk-Variable.woff2',
        'Newsreader-Variable.woff2',
        'IBMPlexMono-Regular.woff2',
      ].map((file) => [
        file,
        readFileSync(resolve(import.meta.dirname, '../../../../packages/fonts/files', file)),
      ]),
    ),
    auth,
    sessions,
    backoff,
    setupFile: memorySetupFile(),
    clock: { now, randomBytes: (length) => new Uint8Array(randomBytes(length)) },
    site: { origin, host: url.host, secure, trustProxy: false },
    assistant: {
      keyring: createKeyring(SECRET),
      connect:
        options.connect ??
        (async () => {
          throw new Error('no provider in this test');
        }),
    },
  };
  return deps;
}

/** Completes setup with the fixture code: Ada becomes the admin of "Metro Desk". */
export function setUp(deps: AccountsDeps): Promise<Member> {
  return completeSetup(
    { db: deps.db, auth: deps.auth, file: deps.setupFile },
    {
      code: SETUP_CODE,
      name: 'Ada',
      email: 'ada@example.org',
      password: PASSWORD,
      workspace: 'Metro Desk',
    },
  );
}

/** Adds a member directly, as an accepted invite would. */
export function addMember(
  deps: AccountsDeps,
  member: { name: string; email: string; role?: Role },
): Promise<Member> {
  return createMember(deps.auth, { ...member, password: PASSWORD, role: member.role ?? 'member' });
}

/** A signed-in browser: the `Cookie` header to send and the CSRF value its page tag carries. */
export interface Browser {
  member: Member;
  cookie: string;
  csrf: string;
  sessionId: string;
}

/** Signs a member in through `Sessions.signIn`, as the sign-in page does. */
export async function signIn(deps: AccountsDeps, email: string): Promise<Browser> {
  const result = await deps.sessions.signIn({ email, password: PASSWORD });
  if (result.kind !== 'signed-in') throw new Error(`Sign-in for ${email} returned ${result.kind}`);
  const cookie = result.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  const signedIn = await deps.sessions.resolve(new Headers({ cookie }));
  if (!signedIn) throw new Error(`The new session for ${email} did not resolve`);
  return { member: signedIn.member, cookie, csrf: signedIn.csrf, sessionId: signedIn.sessionId };
}
