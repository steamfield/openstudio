/** The commands that find, start and stop a folder's server: `local --ensure` and `stop`. */
import { parseArgs } from 'node:util';
import { UsageError } from '../cli/args';
import type { LineOutput } from '../cli/line-output';
import { ForeignFolderLockError } from '../file-store/folder-lock';
import { ensureServer, ServerStartError } from './ensure';
import { MissingFolderError } from './find-server';
import type { ServerProcesses } from './processes';
import { ServerStopError, stopServer } from './stop';

const ENSURE_USAGE = 'Use openstudio local <folder> --ensure [--json].';
const STOP_USAGE = 'Use openstudio stop <folder>.';

/**
 * Runs `local <folder> --ensure [--json]` and returns its exit status.
 * @throws Unexpected errors, such as a private file that can't be read.
 */
export async function runEnsure(
  argv: string[],
  output: LineOutput,
  processes: ServerProcesses,
): Promise<number> {
  return withRefusals(output, async () => {
    const { folder, json } = ensureArguments(argv.slice(1));
    const server = await ensureServer(folder, processes);
    const { url, pid, version, started } = server;
    output.stdout(
      json
        ? JSON.stringify({ url, pid, folder: server.folder, version, started })
        : `OpenStudio is running at ${url}/ (process ${pid}).`,
    );
  });
}

/**
 * Runs `stop <folder>` and returns its exit status.
 * @throws Unexpected errors, such as a private file that can't be read.
 */
export async function runStop(
  argv: string[],
  output: LineOutput,
  processes: ServerProcesses,
): Promise<number> {
  return withRefusals(output, async () => {
    const [folder, ...rest] = argv.slice(1);
    if (!folder || folder.startsWith('-') || rest.length > 0) throw new UsageError(STOP_USAGE);
    const stopped = await stopServer(folder, processes);
    output.stdout(stopped ? 'Stopped.' : 'Nothing is running for this folder.');
  });
}

/** @throws {UsageError} When there isn't exactly one folder, or there is an unknown option. */
function ensureArguments(args: string[]): { folder: string; json: boolean } {
  let parsed: ReturnType<typeof ensureOptions>;
  try {
    parsed = ensureOptions(args);
  } catch (error) {
    throw new UsageError(ENSURE_USAGE, { cause: error });
  }
  const [folder, ...rest] = parsed.positionals;
  if (!folder || rest.length > 0) throw new UsageError(ENSURE_USAGE);
  return { folder, json: parsed.values.json === true };
}

function ensureOptions(args: string[]) {
  return parseArgs({
    args,
    allowPositionals: true,
    options: { ensure: { type: 'boolean' }, json: { type: 'boolean' } },
  });
}

/** Runs a command, printing a refusal the person can act on instead of throwing it. */
async function withRefusals(output: LineOutput, run: () => Promise<void>): Promise<0 | 1> {
  try {
    await run();
    return 0;
  } catch (error) {
    if (!isRefusal(error)) throw error;
    output.stderr(error.message);
    return 1;
  }
}

function isRefusal(error: unknown): error is Error {
  return (
    error instanceof UsageError ||
    error instanceof ServerStartError ||
    error instanceof ServerStopError ||
    error instanceof MissingFolderError ||
    error instanceof ForeignFolderLockError
  );
}
