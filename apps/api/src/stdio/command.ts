/** `openstudio mcp <folder>`: an MCP server on stdio that forwards to the folder's own server. */
import type { Readable, Writable } from 'node:stream';
import type { Attachment, EnsuredServer } from '../background/ensure';
import type { ServerRecord } from '../background/server-record';

/** The client's side of the connection. `output` carries protocol messages only. */
export interface StdioStreams {
  input: Readable;
  output: Writable;
  /** Prints one line for a person, on stderr. */
  log(line: string): void;
}

/** What the command needs from the process. */
export interface StdioDeps {
  /** Where a relative folder starts when the client names no roots. */
  cwd: string;
  /** @throws {ServerStartError} With a sentence the agent can act on. */
  ensureServer(folder: string): Promise<EnsuredServer>;
  attach(server: ServerRecord): Attachment;
  fetch: typeof globalThis.fetch;
  setInterval(callback: () => void, delay: number): ReturnType<typeof setInterval>;
}

/** Serves until the client closes `input`, then returns the exit status. */
export async function runStdio(
  _argv: string[],
  _streams: StdioStreams,
  _deps: StdioDeps,
): Promise<number> {
  throw new Error('openstudio mcp is not built yet.');
}
