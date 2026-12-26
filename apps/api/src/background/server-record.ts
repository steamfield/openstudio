/** The file a running local server leaves in its folder, so other commands can find it. */

/** What `.openstudio/server.json` says about the server that owns the folder. */
export interface ServerRecord {
  /** The address it listens on, such as `http://127.0.0.1:6170`. */
  url: string;
  pid: number;
  /** The folder's real path. */
  folder: string;
  version: string;
  /** Tells two builds of the same version apart. */
  build: string;
  /** Only a server an agent started stops itself when idle. */
  startedBy: 'person' | 'agent';
}

/**
 * Reads the folder's record without checking that its server still runs.
 * @returns Null when there is no record or it can't be read as one.
 * @throws Filesystem errors other than a missing file.
 */
export async function readServerRecord(_folder: string): Promise<ServerRecord | null> {
  throw new Error('readServerRecord is not built yet.');
}
