/** Takes backups on an interval and keeps the newest few, so a server needs no cron job. */
import { BackupRunningError, type Backups, pruneScheduled } from './backup';
import { newestSnapshot, type Snapshot, scheduledDirectory } from './backup-format';
import type { Logger } from './logging';

/** How long an overdue backup waits, so it doesn't compete with the server starting. */
const SOON_MS = 10_000;
/** How long to wait for a running manual backup to finish. */
const RUNNING_RETRY_MS = 30_000;
/** The longest delay a timer takes. A longer one would fire at once. */
const MAX_TIMER_MS = 2 ** 31 - 1;

/** How often to back up and how many scheduled snapshots to keep. */
export interface BackupScheduleSettings {
  hours: number;
  keep: number;
}

/** What a schedule needs from its server. */
export interface BackupScheduleOptions {
  backups: Backups;
  everyMs: number;
  keep: number;
  now: () => number;
  /** Called after each scheduled snapshot has been saved. */
  taken: () => void;
  setTimeout: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>;
  logger: Logger;
}

/**
 * Starts the schedule; a backup is due one interval after the newest scheduled snapshot, or soon
 * when there is none. A failure is logged and tried again an interval later.
 * @returns A handle whose `stop` cancels the next backup. One already running isn't interrupted,
 * but nothing follows it.
 */
export function startBackupSchedule(options: BackupScheduleOptions): { stop(): void } {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function waitThenBackUp(delay: number): void {
    if (stopped) return;
    const step = Math.min(delay, MAX_TIMER_MS);
    const startTimer = options.setTimeout;
    timer = startTimer(() => {
      if (step < delay) waitThenBackUp(delay - step);
      else void takeScheduled(options, () => stopped).then(waitThenBackUp);
    }, step);
    // The listening server keeps the process alive; a pending backup alone shouldn't.
    timer.unref();
  }

  void firstDelay(options).then(waitThenBackUp);
  return {
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

/** Works out the first wait from the snapshots a previous run left. */
async function firstDelay(options: BackupScheduleOptions): Promise<number> {
  try {
    const newest = await newestSnapshot(scheduledDirectory(options.backups.directory));
    return newest ? delayAfter(newest, options) : SOON_MS;
  } catch (error) {
    logFailure(options.logger, error, 'scheduled backups could not be read');
    return options.everyMs;
  }
}

/** Takes one scheduled snapshot, prunes old ones and returns the wait before the next. */
async function takeScheduled(
  options: BackupScheduleOptions,
  stopped: () => boolean,
): Promise<number> {
  try {
    const snapshot = await options.backups.take({ scheduled: true });
    options.taken();
    if (!stopped()) await prune(options, snapshot);
    return delayAfter(snapshot, options);
  } catch (error) {
    if (error instanceof BackupRunningError) return RUNNING_RETRY_MS;
    // Shutdown closes the database under a running backup, and the next start takes it again.
    if (!stopped()) logFailure(options.logger, error, 'scheduled backup failed');
    return options.everyMs;
  }
}

/** Deletes snapshots beyond the limit. A failure is logged and leaves the new snapshot standing. */
async function prune({ backups, keep, logger }: BackupScheduleOptions, latest: Snapshot) {
  try {
    await pruneScheduled(backups.directory, { keep, latest: latest.name });
  } catch (error) {
    logFailure(logger, error, 'old scheduled backups could not be deleted');
  }
}

/** The rest of the interval since a snapshot. One dated in the future counts as taken now. */
function delayAfter(
  { createdAt }: Snapshot,
  { everyMs, now }: Pick<BackupScheduleOptions, 'everyMs' | 'now'>,
): number {
  const age = Math.max(0, now() - createdAt);
  return Math.max(SOON_MS, everyMs - age);
}

/** Logs classes, codes and frames only, since a message can hold a path or a person's data. */
function logFailure(logger: Logger, error: unknown, message: string): void {
  const cause = error instanceof Error ? error.cause : undefined;
  logger.error(
    {
      errorClass: error instanceof Error ? error.constructor.name : typeof error,
      code: errorCode(error) ?? errorCode(cause),
      stack:
        error instanceof Error
          ? error.stack
              ?.split('\n')
              .filter((line) => /^\s+at\s/.test(line))
              .join('\n')
          : undefined,
    },
    message,
  );
}

/** The system code an error carries, such as ENOSPC. */
function errorCode(error: unknown): string | undefined {
  return error instanceof Error && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined;
}
