/** Preserves filesystem behavior while replacing the available-block result for spawned tests.
 * @throws Error when OPENSTUDIO_TEST_DISK_USED is not a fraction from zero to one.
 */
import type { BigIntStatsFs, PathLike, StatFsOptions, StatsFs } from 'node:fs';
import { statfs as realStatfs } from 'node:fs/promises';

/** Keeps every filesystem operation other than statfs unchanged. */
export * from 'node:fs/promises';

const setting = process.env.OPENSTUDIO_TEST_DISK_USED;
const used = Number(setting);
if (!setting?.trim() || !Number.isFinite(used) || used < 0 || used > 1)
  throw new Error('OPENSTUDIO_TEST_DISK_USED must be a number from 0 to 1.');

/** Reads the real filesystem geometry and substitutes its free-block count.
 * @throws Filesystem errors from statfs.
 */
export function statfs(
  path: PathLike,
  options?: StatFsOptions & { bigint?: false },
): Promise<StatsFs>;
/** Reads big-integer filesystem geometry with substituted available blocks.
 * @throws Filesystem errors from statfs.
 */
export function statfs(
  path: PathLike,
  options: StatFsOptions & { bigint: true },
): Promise<BigIntStatsFs>;
/** Preserves the numeric representation requested by the caller.
 * @throws Filesystem errors from statfs.
 */
export async function statfs(
  path: PathLike,
  options?: StatFsOptions,
): Promise<StatsFs | BigIntStatsFs> {
  if (options?.bigint) {
    const stats = await realStatfs(path, { ...options, bigint: true });
    const free = BigInt(Math.floor(Number(stats.blocks) * (1 - used)));
    return { ...stats, bavail: free, bfree: free };
  }
  const stats = await realStatfs(path, { ...options, bigint: false });
  const free = Math.floor(stats.blocks * (1 - used));
  return { ...stats, bavail: free, bfree: free };
}
