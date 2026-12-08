/**
 * First run: until an admin exists the server shows the setup page, which needs the setup code
 * printed at start and written to `.openstudio/setup-code`.
 */
import type { SqlDatabase } from '../db/sqlite';
import type { Auth } from './auth';
import type { Member } from './types';

/** The setup-code file in the data folder. */
export interface SetupCodeFile {
  read(): Promise<string | null>;
  write(code: string): Promise<void>;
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
    super(
      "That setup code doesn't match. Use the code in the server log or in .openstudio/setup-code.",
    );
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
export function setupCodeFile(_folder: string): SetupCodeFile {
  throw new Error('not implemented');
}

/** True until an admin exists. */
export function needsSetup(_db: SqlDatabase): boolean {
  throw new Error('not implemented');
}

/**
 * Returns the code to print at start: the stored one, or a new one written to the file. Null once
 * set up, after deleting a leftover file.
 * @param newCode - 128 random bits as 32 hex characters.
 */
export async function ensureSetupCode(
  _db: SqlDatabase,
  _file: SetupCodeFile,
  _newCode: () => string,
): Promise<string | null> {
  throw new Error('not implemented');
}

/**
 * Creates the first admin and the workspace name, then deletes the code file. The code compares
 * in constant time, ignoring case, spaces and dashes.
 * @throws {SetupDoneError} When an admin already exists.
 * @throws {SetupCodeError} When the code doesn't match.
 * @throws {AccountInputError} When a field is invalid.
 */
export async function completeSetup(
  _deps: { db: SqlDatabase; auth: Auth; file: SetupCodeFile },
  _input: SetupInput,
): Promise<Member> {
  throw new Error('not implemented');
}

/** The workspace name from setup, or null before setup. */
export function workspaceName(_db: SqlDatabase): string | null {
  throw new Error('not implemented');
}
