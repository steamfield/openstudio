/** The commands that find, start and stop a folder's server: `local --ensure` and `stop`. */
import type { LineOutput } from '../cli/line-output';
import type { ServerProcesses } from './ensure';

/** Runs `local <folder> --ensure [--json]` and returns its exit status. */
export async function runEnsure(
  _argv: string[],
  _output: LineOutput,
  _processes: ServerProcesses,
): Promise<number> {
  throw new Error('openstudio local --ensure is not built yet.');
}

/** Runs `stop <folder>` and returns its exit status. */
export async function runStop(
  _argv: string[],
  _output: LineOutput,
  _processes: ServerProcesses,
): Promise<number> {
  throw new Error('openstudio stop is not built yet.');
}
