/** Takes backups on an interval and keeps the newest few, so a server needs no cron job. */
import type { Backups } from './backup';
import type { Logger } from './logging';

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

/** Starts the schedule; the first backup is due one interval after the newest scheduled snapshot. */
export function startBackupSchedule(_options: BackupScheduleOptions): { stop(): void } {
  throw new Error('Scheduled backups are not built yet.');
}
