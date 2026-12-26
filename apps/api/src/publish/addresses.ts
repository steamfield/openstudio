/**
 * Where readers find each published file. A server that moved between its own disk and a bucket has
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
 * The address a chart's file answers at now, from its path under a reader address, such as
 * `c/<public id>/` or `c/<public id>/v/2/`. A file in an earlier bucket has the address its chart
 * was last written to, or none when the chart is unknown.
 */
export function publishedAddress(
  db: SqlDatabase,
  path: string,
  { base, disk }: ReaderAddresses,
): string | undefined {
  const location = storedFile(db, fileKey(path))?.location;
  if (!location || location === currentLocation(db)) return base + path;
  if (location === DISK) return disk + path;
  const [folder, publicId, ...rest] = path.split('/');
  const chart = db
    .prepare<{ url: string }>('SELECT url FROM chart_publish WHERE publicId=?')
    .get(publicId);
  return folder === 'c' && chart ? chart.url + rest.join('/') : undefined;
}

/** The stored key for a path under a reader address, where a folder means its page. */
export function fileKey(path: string): string {
  return path.endsWith('/') ? `${path}index.html` : path;
}
