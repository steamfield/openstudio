/**
 * Where readers find each published file. A server that moved from its own disk to a bucket has
 * charts in both, and articles keep embedding the address a chart was published with.
 */
import type { SqlDatabase } from '../db/sqlite';
import { storedFile } from './inventory';
import { currentLocation, DISK } from './location';

/** The current reader address and the one this server serves its own disk at, each ending in a slash. */
export interface ReaderAddresses {
  base: string;
  disk: string;
}

/** The address this server serves its own disk at. */
export function diskReaderBase(site: { origin: string }): string {
  return `${site.origin}/p/`;
}

/**
 * The reader address a stored file answers at, or undefined when it's in an earlier bucket, whose
 * address the current settings no longer hold.
 */
export function readerBase(
  db: SqlDatabase,
  key: string,
  { base, disk }: ReaderAddresses,
): string | undefined {
  const location = storedFile(db, key)?.location;
  if (!location || location === currentLocation(db)) return base;
  return location === DISK ? disk : undefined;
}
