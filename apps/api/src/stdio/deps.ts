/** What `openstudio mcp` needs from its process. */
import type * as fs from 'node:fs/promises';
import type { Attachment, EnsuredServer } from '../background/ensure';
import type { ServerRecord } from '../background/server-record';

/** Read-only filesystem operations available to the command. */
export type FileAccess = Pick<typeof fs, 'stat' | 'readFile'>;

/** What the command needs from the process. */
export interface StdioDeps {
  /** Where a relative folder starts when the client names no roots. */
  cwd: string;
  files?: FileAccess;
  /** @throws {ServerStartError} With a sentence the agent can act on. */
  ensureServer(folder: string): Promise<EnsuredServer>;
  attach(server: ServerRecord): Attachment;
  fetch: typeof globalThis.fetch;
  setInterval(callback: () => void, delay: number): ReturnType<typeof setInterval>;
}
