/** The process services the background commands need, so tests can replace them. */

/** The process services that finding and starting a server need. */
export interface ServerProcesses {
  fetch: typeof globalThis.fetch;
  now(): number;
  /** This program's own build, compared with the running server's. Read once, since an update can
   * replace the program's file while it runs. */
  build: string;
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
