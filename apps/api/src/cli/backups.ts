/** Validates the backup schedule before the database opens. */
import type { BackupScheduleSettings } from '../backup-schedule';

type Environment = Record<string, string | undefined>;

const DEFAULT_KEEP = 7;

/** The backup schedule, undefined when none is set, or the sentence that refuses the settings. */
export function backupScheduleSetting(
  env: Environment,
): BackupScheduleSettings | string | undefined {
  const hours = env.OPENSTUDIO_BACKUP_HOURS;
  const keep = env.OPENSTUDIO_BACKUP_KEEP;
  if (!hours)
    return keep ? 'Set OPENSTUDIO_BACKUP_HOURS to use OPENSTUDIO_BACKUP_KEEP.' : undefined;
  if (!wholeNumber(hours, 720))
    return 'Set OPENSTUDIO_BACKUP_HOURS to a whole number of hours from 1 to 720.';
  if (keep && !wholeNumber(keep, 365))
    return 'Set OPENSTUDIO_BACKUP_KEEP to a whole number of backups from 1 to 365.';
  return { hours: Number(hours), keep: keep ? Number(keep) : DEFAULT_KEEP };
}

function wholeNumber(text: string, max: number): boolean {
  return /^[1-9]\d*$/.test(text) && Number(text) <= max;
}
