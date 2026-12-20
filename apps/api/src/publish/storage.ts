/** Object keys and response cache policy shared by disk and S3-compatible installations. */
import type { PublishedFile } from '@openstudio/core/published-folder';

/** Keys are relative to the root of an exclusively managed publication directory or bucket. */
export interface PublishStorage {
  read(key: string): Promise<Uint8Array | null>;
  put(file: PublishedFile): Promise<void>;
  remove(key: string): Promise<void>;
  purge?(keys: string[]): Promise<void>;
}

/** No absolute, hidden, encoded, empty, or parent segments.
 * @throws {Error} For malformed or non-public keys.
 */
export function checkKey(key: string): void {
  if (
    key.length > 1024 ||
    !/^(?:c|fonts|runtime)\//.test(key) ||
    key.split('/').some((part) => !/^[-A-Za-z0-9_][-A-Za-z0-9_.]*$/.test(part))
  )
    throw new Error('Invalid publication key');
}

/** Stable links refresh in a minute. Numbered pages may be removed, unlike shared runtimes. */
export const publicationCache = {
  stable: 'public, max-age=60',
  version: 'public, max-age=86400',
  shared: 'public, max-age=31536000, immutable',
} as const;
