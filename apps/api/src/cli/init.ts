/** `openstudio init <folder>`: sets a repository up so an agent can make charts in it. */
import type { LineOutput } from './line-output';

/** What the command needs from the process. */
export interface InitDeps extends LineOutput {
  cwd: string;
  /** The PATH variable, to say when an agent won't find `openstudio`. */
  path: string | undefined;
}

/** Creates the folder and its `.mcp.json` entry, or says what stands in the way. Returns the exit status. */
export async function runInit(_argv: string[], _deps: InitDeps): Promise<number> {
  throw new Error('openstudio init is not built yet.');
}
