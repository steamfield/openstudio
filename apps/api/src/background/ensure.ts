/** Finds a folder's running server or starts one, and keeps it from stopping while in use. */
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { BEAT_PATH } from './beat-route';
import { answeringServer, existingFolder, MissingFolderError } from './find-server';
import { type LockHolder, lockHolder } from './lock-holder';
import { readLastServer, type ServerRecord } from './server-record';

const START_TIMEOUT_MS = 10_000;
/** How long a server without a record may still be one that is only now starting. */
const OLDER_SERVER_MS = 2_000;
const POLL_MS = 50;
const BEAT_TIMEOUT_MS = 2_000;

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
  /** This program's own build, compared with the running server's. */
  build(): string;
  isRunning(pid: number): boolean;
  /** Asks a process to stop, as SIGTERM does. A process that is already gone is not an error. */
  stop(pid: number): void;
  /**
   * Starts this same program with `args`, detached, with its output appended to `logPath`.
   * @returns The new process's pid.
   * @throws When the process can't be started.
   */
  start(args: string[], logPath: string): number;
}

/** One client's use of a server that would otherwise stop when idle. */
export interface Attachment {
  /** Says the client is still there. A failed beat is not an error: the next call finds out. */
  beat(): Promise<void>;
}

/**
 * Joins the server of an existing folder, or starts one and waits for it.
 * When two callers start one at once, the folder lock picks the server and both join it.
 * @throws {ServerStartError} When the folder is missing, or its server is another version, is too
 * old to have a record, or doesn't start.
 * @throws Filesystem errors when the folder's private files can't be read or written.
 */
export async function ensureServer(
  folder: string,
  processes: ServerProcesses,
): Promise<EnsuredServer> {
  const root = await servedFolder(folder);
  let waitingSince = processes.now();
  let started: number | undefined;
  for (;;) {
    const server = await answeringServer(root, processes);
    if (server) {
      refuseOtherBuild(server, processes.build());
      return { ...server, started: server.pid === started };
    }
    const holder = await lockHolder(root, processes);
    if (holder === null && started === undefined) {
      started = await startServer(root, processes);
      waitingSince = processes.now();
    } else {
      await refuseHopelessWait(root, processes, {
        holder,
        started,
        waitedMs: processes.now() - waitingSince,
      });
    }
    await sleep(POLL_MS);
  }
}

/** @throws {ServerStartError} When the folder doesn't exist. */
async function servedFolder(folder: string): Promise<string> {
  try {
    return await existingFolder(folder);
  } catch (error) {
    if (!(error instanceof MissingFolderError)) throw error;
    throw new ServerStartError(error.message, { cause: error });
  }
}

function startLog(root: string): string {
  return join(root, '.openstudio/logs/background.log');
}

async function startServer(root: string, processes: ServerProcesses): Promise<number> {
  const log = startLog(root);
  await mkdir(dirname(log), { recursive: true });
  return processes.start(['local', root, '--no-open', '--port', 'auto'], log);
}

/** @throws {ServerStartError} When the running server and this command are different builds. */
function refuseOtherBuild(server: ServerRecord, build: string): void {
  if (server.version === APP_VERSION && server.build === build) return;
  const sameVersion = server.version === APP_VERSION;
  const running = sameVersion ? `${server.version} (build ${server.build})` : server.version;
  const own = sameVersion ? `${APP_VERSION} (build ${build})` : APP_VERSION;
  throw new ServerStartError(
    `OpenStudio ${running} is running for this folder and this command is ${own}. Run ${stopCommand(server.folder)}, then try again.`,
  );
}

/**
 * Ends a wait that can't succeed: an older server, a start that failed, or too long a wait.
 * @throws {ServerStartError} With what to do about it.
 */
async function refuseHopelessWait(
  root: string,
  processes: Pick<ServerProcesses, 'isRunning'>,
  wait: { holder: LockHolder | null; started: number | undefined; waitedMs: number },
): Promise<void> {
  const { holder, started, waitedMs } = wait;
  if (holder?.isBackup) {
    // A backup is usually short, and this call can start the server once it ends.
    if (waitedMs < START_TIMEOUT_MS) return;
    throw new ServerStartError(
      `This folder is being backed up (process ${holder.pid}). Try again when that finishes.`,
    );
  }
  const othersServer = holder !== null && holder.pid !== started ? holder.pid : null;
  if (
    othersServer !== null &&
    waitedMs >= OLDER_SERVER_MS &&
    !(await keepsRecords(root, othersServer))
  )
    throw new ServerStartError(
      `This folder is open in an older OpenStudio (process ${othersServer}). Run ${stopCommand(root)}.`,
    );
  if (holder === null && started !== undefined && !processes.isRunning(started))
    throw new ServerStartError(
      `OpenStudio stopped while it was starting. Its log is ${startLog(root)}.`,
    );
  if (waitedMs < START_TIMEOUT_MS) return;
  throw new ServerStartError(
    othersServer !== null
      ? `OpenStudio (process ${othersServer}) has this folder open but can't be joined. Run ${stopCommand(root)}, then try again.`
      : `OpenStudio didn't start in 10 seconds. Its log is ${startLog(root)}.`,
  );
}

/** Whether the lock's process is a server that will write a record, and so is worth waiting for. */
async function keepsRecords(root: string, holder: number): Promise<boolean> {
  return (await readLastServer(root))?.pid === holder;
}

/** The command that stops a folder's server, with the folder quoted when a shell would split it. */
function stopCommand(folder: string): string {
  const plain = /^[A-Za-z0-9_./-]+$/.test(folder);
  return `openstudio stop ${plain ? folder : `'${folder.replaceAll("'", "'\\''")}'`}`;
}

/** Registers a client of `server`. Its first beat attaches it. */
export function attach(
  server: ServerRecord,
  processes: Pick<ServerProcesses, 'fetch'>,
): Attachment {
  return {
    async beat() {
      try {
        const token = await readFile(join(server.folder, '.openstudio/token'), 'utf8');
        const response = await processes.fetch(`${server.url}${BEAT_PATH}`, {
          method: 'POST',
          headers: { origin: server.url, 'x-openstudio-token': token.trim() },
          signal: AbortSignal.timeout(BEAT_TIMEOUT_MS),
        });
        await response.body?.cancel();
      } catch {
        // The server may have stopped or be restarting. The client's next call finds that out and
        // starts another one, so there is nothing to do about it here.
      }
    },
  };
}
