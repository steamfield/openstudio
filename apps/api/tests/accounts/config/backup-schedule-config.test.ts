/** Covers the settings that turn scheduled backups on. */
import { expect, test } from 'bun:test';
import { parseLocalArgs, UsageError } from '../../../src/cli/args';

const schedule = (values: Record<string, string>) =>
  parseLocalArgs(['local'], {
    OPENSTUDIO_ACCOUNTS: '1',
    OPENSTUDIO_SECRET: 'accounts-secret-with-32-characters',
    OPENSTUDIO_PUBLIC_URL: 'https://studio.example.org',
    ...values,
  }).accounts?.backupSchedule;

test('scheduled backups are off unless hours are set, and keep seven by default', () => {
  expect(schedule({ OPENSTUDIO_BACKUP_HOURS: '' })).toBeUndefined();
  expect(schedule({ OPENSTUDIO_BACKUP_HOURS: '24' })).toEqual({ hours: 24, keep: 7 });
  expect(schedule({ OPENSTUDIO_BACKUP_HOURS: '720', OPENSTUDIO_BACKUP_KEEP: '365' })).toEqual({
    hours: 720,
    keep: 365,
  });
});

const HOURS = 'Set OPENSTUDIO_BACKUP_HOURS to a whole number of hours from 1 to 720.';
const KEEP = 'Set OPENSTUDIO_BACKUP_KEEP to a whole number of backups from 1 to 365.';
test.each([
  [{ OPENSTUDIO_BACKUP_HOURS: '0' }, HOURS],
  [{ OPENSTUDIO_BACKUP_HOURS: '1.5' }, HOURS],
  [{ OPENSTUDIO_BACKUP_HOURS: '721' }, HOURS],
  [{ OPENSTUDIO_BACKUP_HOURS: '24', OPENSTUDIO_BACKUP_KEEP: '0' }, KEEP],
  [{ OPENSTUDIO_BACKUP_HOURS: '24', OPENSTUDIO_BACKUP_KEEP: '366' }, KEEP],
  [{ OPENSTUDIO_BACKUP_KEEP: '7' }, 'Set OPENSTUDIO_BACKUP_HOURS to use OPENSTUDIO_BACKUP_KEEP.'],
])('refuses %j', (values, message) => {
  expect(() => schedule(values)).toThrow(new UsageError(message));
});
