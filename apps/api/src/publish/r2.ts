import type { PublishStorage } from './storage';
export interface BucketSettings {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** The public custom domain with a trailing slash. */
  base: string;
  purge?: { zoneId: string; token: string };
}
export function r2Publications(_settings: BucketSettings): PublishStorage {
  throw new Error('not implemented');
}
