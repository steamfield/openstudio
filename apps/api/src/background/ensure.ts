/** Finds a folder's running server or starts one, and keeps it from stopping while in use. */
import type { ServerRecord } from './server-record';

/** A folder's server can't be joined or started. The message says what to do. */
export class ServerStartError extends Error {
  override name = 'ServerStartError';
}

/** A running server, and whether this call started it. */
export interface EnsuredServer extends ServerRecord {
  started: boolean;
}

/** The process services that finding and starting a server need. */
export interface ServerProcesses {
  fetch: typeof globalThis.fetch;
  now(): number;
  isRunning(pid: number): boolean;
  /** Asks a process to stop, as SIGTERM does. */
  stop(pid: number): void;
  /** Starts this same program with `args`, detached, with its output appended to `logPath`. */
  start(args: string[], logPath: string): void;
}

/** One client's use of a server that would otherwise stop when idle. */
export interface Attachment {
  /** Says the client is still there. A failed beat is not an error: the next call finds out. */
  beat(): Promise<void>;
}

/**
 * Joins the server of an existing folder, or starts one and waits for it.
 * @throws {ServerStartError} When it is another version, is too old to have a record, or doesn't start.
 */
export async function ensureServer(
  _folder: string,
  _processes: ServerProcesses,
): Promise<EnsuredServer> {
  throw new Error('ensureServer is not built yet.');
}

/** Registers a client of `server`. Its first beat attaches it. */
export function attach(
  _server: ServerRecord,
  _processes: Pick<ServerProcesses, 'fetch'>,
): Attachment {
  throw new Error('attach is not built yet.');
}
