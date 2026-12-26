/** Identifies the program that is running, and starts it again in the background. */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, openSync, readFileSync } from 'node:fs';

/** The environment variable that tells a server an agent started it. Commands set it, not people. */
export const STARTED_BY_SETTING = 'OPENSTUDIO_STARTED_BY';

/**
 * Settings that turn a local server into one that agents on this computer can't join: a fixed
 * token, a public address, accounts or a container's port. A shell can hold them for another server.
 */
const OTHER_SERVER_SETTINGS = [
  // Clients read the token from the folder's file, which a server given its own never writes.
  'OPENSTUDIO_TOKEN',
  'OPENSTUDIO_TOKEN_FILE',
  'OPENSTUDIO_PUBLIC_URL',
  'OPENSTUDIO_TRUST_PROXY',
  'OPENSTUDIO_ACCOUNTS',
  'OPENSTUDIO_DOCKER',
];

/** Where a compiled binary keeps its own code. The path exists only inside its process. */
const COMPILED_ROOT = '/$bunfs/';

/** How this process was started. */
export interface Program {
  /** Bun, or the compiled binary itself. */
  executable: string;
  /** The script Bun runs, from `process.argv[1]`. */
  script: string;
  env: Record<string, string | undefined>;
}

/**
 * Names a build by its code, since builds from a checkout share a version.
 * Every run from source is the same build, `source`, because its files change under it.
 * @param codePath - The path of the running module, which holds the whole program once bundled.
 * @throws Filesystem errors when the code can't be read.
 */
export function buildId(codePath: string): string {
  if (codePath.endsWith('.ts')) return 'source';
  return createHash('sha256').update(readFileSync(codePath)).digest('hex').slice(0, 12);
}

/**
 * Starts the program as a background server that outlives this process and its terminal.
 * @param logPath - Receives everything the server prints, after what is already there.
 * @returns The server's pid.
 * @throws Filesystem errors when the log can't be opened, or the reason the start failed.
 */
export function startInBackground(program: Program, args: string[], logPath: string): number {
  const compiled = program.script.startsWith(COMPILED_ROOT);
  const log = openSync(logPath, 'a', 0o600);
  try {
    const server = spawn(program.executable, compiled ? args : [program.script, ...args], {
      detached: true,
      stdio: ['ignore', log, log],
      env: {
        ...program.env,
        ...Object.fromEntries(OTHER_SERVER_SETTINGS.map((name) => [name, undefined])),
        [STARTED_BY_SETTING]: 'agent',
      },
    });
    // A failed start has no pid, which is reported below. Unhandled, the event would also crash us.
    server.on('error', () => undefined);
    server.unref();
    if (server.pid === undefined)
      throw new Error(`Could not start ${program.executable} in the background.`);
    return server.pid;
  } finally {
    closeSync(log);
  }
}
