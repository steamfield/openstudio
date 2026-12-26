/**
 * First run: until an admin exists the server shows the setup page, which needs the setup code
 * printed at start and written to `.openstudio/setup-code`.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { SqlDatabase } from '../db/sqlite';
import type { Auth } from './auth';
import { AccountInputError, checkEmail, checkName, checkPassword } from './input';
import type { Member } from './types';
import { createMember } from './users';

/** The setup-code file in the data folder. */
export interface SetupCodeFile {
  /** Reads a trimmed code, or null for a missing or blank file.
   * @throws Filesystem errors other than a missing file.
   */
  read(): Promise<string | null>;
  /** Writes an owner-readable code.
   * @throws Filesystem errors when the code cannot be written or secured.
   */
  write(code: string): Promise<void>;
  /** Removes the file if present.
   * @throws Filesystem errors when the file cannot be removed.
   */
  remove(): Promise<void>;
}

/** The form's fields. */
export interface SetupInput {
  code: string;
  name: string;
  email: string;
  password: string;
  workspace: string;
}

/** The typed code is not the server's setup code. */
export class SetupCodeError extends Error {
  override name = 'SetupCodeError';
  constructor() {
    super("That setup code doesn't match. Copy it again from the server log or the file.");
  }
}

/** An admin already exists. */
export class SetupDoneError extends Error {
  override name = 'SetupDoneError';
  constructor() {
    super('This server is already set up. Sign in instead.');
  }
}

/** `.openstudio/setup-code` under the data folder, written owner-readable only. */
export function setupCodeFile(folder: string): SetupCodeFile {
  const directory = join(folder, '.openstudio');
  const path = join(directory, 'setup-code');
  return {
    async read() {
      try {
        return (await readFile(path, 'utf8')).trim() || null;
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
        throw error;
      }
    },
    async write(code) {
      await mkdir(directory, { recursive: true });
      const temporary = join(directory, `.setup-code-${randomBytes(16).toString('hex')}`);
      try {
        await writeFile(temporary, code, { flag: 'wx', mode: 0o600 });
        await rename(temporary, path);
      } finally {
        await rm(temporary, { force: true });
      }
    },
    async remove() {
      await rm(path, { force: true });
    },
  };
}

/** True until an admin exists.
 * @throws Database errors when setup state cannot be read.
 */
export function needsSetup(db: SqlDatabase): boolean {
  return db.prepare('SELECT id FROM "user" WHERE role = \'admin\' LIMIT 1').get() === null;
}

/**
 * Returns the code to print at start: the stored one, or a new one written to the file. Null once
 * set up, after deleting a leftover file.
 * @throws Database, filesystem or code-generation errors when setup state cannot be maintained.
 * @param newCode - 128 random bits as 32 hex characters.
 */
export async function ensureSetupCode(
  db: SqlDatabase,
  file: SetupCodeFile,
  newCode: () => string,
): Promise<string | null> {
  if (!needsSetup(db)) {
    await file.remove();
    return null;
  }
  const stored = await file.read();
  if (stored !== null) return stored;
  const code = newCode();
  await file.write(code);
  return code;
}

/**
 * Persists the workspace name, creates the first admin and attempts code-file cleanup. The code compares
 * in constant time, ignoring case, spaces and dashes.
 * @throws {SetupDoneError} When an admin already exists.
 * @throws {SetupCodeError} When the code doesn't match.
 * @throws {AccountInputError} When a field is invalid.
 * @throws {EmailTakenError} When the email is already a member.
 * @throws Authentication, database, hashing or filesystem errors when setup cannot complete.
 */
export async function completeSetup(
  deps: { db: SqlDatabase; auth: Auth; file: SetupCodeFile },
  input: SetupInput,
): Promise<Member> {
  const previous = setupQueue;
  let release = () => {};
  setupQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    if (!needsSetup(deps.db)) throw new SetupDoneError();
    const stored = await deps.file.read();
    if (!matchesCode(stored, input.code)) {
      throw new SetupCodeError();
    }
    const name = checkName(input.name);
    const email = checkEmail(input.email);
    const password = checkPassword(input.password);
    const workspace = checkWorkspace(input.workspace);
    deps.db
      .prepare('INSERT OR REPLACE INTO setting (key, value) VALUES (?, ?)')
      .run('workspace.name', workspace);
    const member = await createMember(deps.auth, { name, email, password, role: 'admin' });
    await removeAfterSetup(deps.file);
    return member;
  } finally {
    release();
  }
}

/**
 * Trims a workspace name.
 * @throws {AccountInputError} When it is empty or longer than 60 characters.
 */
export function checkWorkspace(name: string): string {
  const workspace = typeof name === 'string' ? name.trim() : '';
  if (!workspace || workspace.length > 60)
    throw new AccountInputError('workspace', 'Name the workspace, such as "Metro Desk".');
  return workspace;
}

/** The workspace name from setup, or null before setup.
 * @throws Database errors when the setting cannot be read.
 */
export function workspaceName(db: SqlDatabase): string | null {
  return (
    db.prepare<{ value: string }>('SELECT value FROM setting WHERE key = ?').get('workspace.name')
      ?.value ?? null
  );
}

/** Serializes setup attempts without retaining failures in the queue. */
let setupQueue = Promise.resolve();

/** Compares nonempty normalized setup codes through fixed-length SHA-256 digests. */
function matchesCode(stored: string | null, provided: string): boolean {
  if (stored === null) return false;
  const expected = normalizeCode(stored);
  const actual = normalizeCode(provided);
  return (
    !!expected &&
    !!actual &&
    timingSafeEqual(
      createHash('sha256').update(expected).digest(),
      createHash('sha256').update(actual).digest(),
    )
  );
}

/** Removes setup-code separators and case differences without accepting wrong input types. */
function normalizeCode(code: string): string {
  return typeof code === 'string' ? code.replace(/[\s-]/g, '').toLowerCase() : '';
}

/** Leaves successful setup intact if code-file cleanup must be retried at next start. */
async function removeAfterSetup(file: SetupCodeFile): Promise<void> {
  try {
    await file.remove();
  } catch {
    // Setup has succeeded. This module has no logger; ensureSetupCode retries cleanup at next start.
  }
}
