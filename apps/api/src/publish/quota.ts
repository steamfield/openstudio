/** Publication usage is charged in the same transaction as its reservation or commit. */
import { PublishRefusedError } from '@openstudio/library/publishing';
import type { SqlDatabase } from '../db/sqlite';
/** Limits are checked before the first put, including new immutable files and rollback writes. */
export const defaultLimits = { bytes: 8_000_000_000, writes: 800_000, daily: 50 };
function usage(db: SqlDatabase, account: string, period: string) {
  return (
    db
      .prepare<{ used: number }>('SELECT used FROM publish_usage WHERE account=? AND period=?')
      .get(account, period)?.used ?? 0
  );
}

/** Charge a reservation or release its unused rollback allowance. */
export function spend(db: SqlDatabase, account: string, period: string, n: number) {
  db.prepare(
    'INSERT INTO publish_usage VALUES (?,?,?) ON CONFLICT(account,period) DO UPDATE SET used=used+excluded.used',
  ).run(account, period, n);
}

/** Reserve writes and check the current member and storage allowances.
 * @throws {PublishRefusedError} When a new edition exceeds any allowance.
 */
export function reserve(
  { db, now, limits }: { db: SqlDatabase; now: number; limits: typeof defaultLimits },
  files: { key: string; bytes: number; replaces: number | undefined }[],
  member: string | null,
) {
  const day = new Date(now).toISOString().slice(0, 10);
  const month = day.slice(0, 7);
  if (member && usage(db, member, day) >= limits.daily)
    throw new PublishRefusedError('publish_quota');
  const total =
    db
      .prepare<{ bytes: number }>('SELECT COALESCE(SUM(bytes),0) AS bytes FROM publish_object')
      .get()?.bytes ?? 0;
  const change = files.reduce((sum, file) => sum + file.bytes - (file.replaces ?? 0), 0);
  if (member && total + change > limits.bytes) throw new PublishRefusedError('publish_storage');
  const replacements = files.filter((file) => file.replaces !== undefined).length;
  const writes = files.length + replacements;
  // Keep takedown available when publishing has stopped. Charge even attempts that might have reached S3.
  if (member && usage(db, '', month) + writes > limits.writes)
    throw new PublishRefusedError('publish_writes');
  spend(db, '', month, writes);
}
