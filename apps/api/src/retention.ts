/** Routes chart retention through accounts attribution when accounts are enabled. */
import type { Attribution } from './attribution/attribution';
import type { FileStore } from './file-store/file-store';

/** Purges expired charts through the daily accounts attribution path.
 * @throws Store and database errors when purge or collection fails.
 */
export function purgeExpiredCharts(
  store: FileStore,
  before: number,
  attribution?: Attribution,
): Promise<number> {
  return attribution ? attribution.purge(store, before) : store.purge(before);
}
