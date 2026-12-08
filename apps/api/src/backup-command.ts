/** Declares the backup and restore command boundary. */
import type { SqlDatabase } from './db/sqlite';

/** Process services used by backup and restore commands. */
export type CommandIo = {
  stdout(line: string): void;
  stderr(line: string): void;
  /** Opens an existing database, returning null when it is missing.
   * @throws Database or filesystem errors when opening fails.
   */
  openDatabase(path: string): (SqlDatabase & { close(): void }) | null;
  hostname: string;
  pid: number;
  isRunning(pid: number): boolean;
  fetch: typeof fetch;
  now(): number;
};

/** Runs a backup or restore command and returns its exit status.
 * @throws {Error} Until commands are implemented.
 */
export async function runBackupCommand(
  _argv: string[],
  _env: Record<string, string | undefined>,
  _io: CommandIo,
): Promise<number> {
  throw new Error('not implemented');
}
