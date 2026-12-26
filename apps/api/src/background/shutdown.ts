/** The one way a running server stops, whether a signal, `openstudio stop` or idleness asks. */

const DEADLINE_MS = 5_000;

/** What stopping a server involves. The process owner supplies each step. */
export interface ShutdownSteps {
  /** Ends timers, watchers and event streams at once, so no new work starts. */
  stopWork(): void;
  /** Finishes requests in progress, closes the stores and releases the folder. */
  close(): Promise<void>;
  closeLogs(): Promise<void>;
  /** Logs a failure without its message, which may hold private text. */
  logFailure(error: unknown, message: string): void;
  /** Prints one line on stderr, for when the logs themselves have failed. */
  printError(line: string): void;
  /** Exits at once, leaving none of the server's files behind. */
  forceExit(): void;
  exit(status: 0 | 1): void;
}

/**
 * Builds the server's stop function. Calls after the first do nothing.
 * It exits 0 after a clean close, and 1 when closing fails or takes more than five seconds.
 */
export function createShutdown(steps: ShutdownSteps): () => void {
  let stopping = false;
  return () => {
    if (stopping) return;
    stopping = true;
    steps.stopWork();
    const deadline = setTimeout(() => {
      steps.logFailure(
        new Error('Shutdown did not finish within five seconds.'),
        'close timed out',
      );
      steps.forceExit();
    }, DEADLINE_MS);
    deadline.unref();
    void closeAndExit(steps);
  };
}

async function closeAndExit(steps: ShutdownSteps): Promise<void> {
  try {
    await steps.close();
    await steps.closeLogs();
    steps.exit(0);
  } catch (error) {
    steps.logFailure(error, 'close failed');
    try {
      // Closing twice is safe, and the first try may have been the one that failed.
      await steps.closeLogs();
    } catch (failure) {
      steps.printError(
        `Could not close log files: ${failure instanceof Error ? failure.name : typeof failure}`,
      );
    }
    steps.exit(1);
  }
}
