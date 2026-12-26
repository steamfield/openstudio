/**
 * Supplies the keys that sign bucket requests: the operator's fixed pair, or the short-lived ones
 * the AWS provider chain finds for this machine, pod or container.
 */
import type { BucketSettings } from './s3';

/** How long one bucket request, or one credentials fetch before it, may take. */
export const REQUEST_TIMEOUT_MS = 15_000;

/** Credentials this close to expiring are fetched again, as the AWS SDKs do. */
const RENEW_BEFORE_EXPIRY_MS = 5 * 60_000;

/** What signs one request. Role credentials come with a session token. */
export interface SigningKeys {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
}

/** Keys from the provider chain. Without an expiration they last as long as the process. */
interface RoleKeys extends SigningKeys {
  expiration?: Date;
}

/**
 * Opens the credentials a bucket's settings name. Role credentials are cached until shortly before
 * they expire, and requests that need them at the same time share one fetch.
 *
 * @returns A function that rejects with the provider's own error, or a `TimeoutError` after the
 *   request timeout. A provider's error can quote credentials, so callers must not log it.
 */
export function bucketCredentials(settings: BucketSettings): () => Promise<SigningKeys> {
  const { credentials } = settings;
  if (credentials !== 'aws') return async () => credentials;
  const timeoutMs = settings.timeoutMs ?? REQUEST_TIMEOUT_MS;
  return renewedBeforeExpiry(() => withinTimeout(roleKeys(), timeoutMs));
}

/**
 * Asks the AWS provider chain for credentials.
 * Each fetch builds a new chain: a kept one adds a second cache, can hand back nearly expired
 * credentials, and prints a failed refresh to the console with the provider's message.
 */
async function roleKeys(): Promise<RoleKeys> {
  // Loaded only here, so servers with fixed keys or disk storage never run the AWS packages.
  const { fromNodeProviderChain } = await import('@aws-sdk/credential-providers');
  return fromNodeProviderChain()();
}

/**
 * Caches fetched keys until they near expiry. A failed fetch is forgotten, so the next call retries;
 * until the cached keys really expire, a failed renewal goes on using them.
 */
function renewedBeforeExpiry(fetchKeys: () => Promise<RoleKeys>): () => Promise<SigningKeys> {
  let current: RoleKeys | undefined;
  let pending: Promise<RoleKeys> | undefined;
  async function renew() {
    try {
      current = await fetchKeys();
      return current;
    } catch (error) {
      if (current && !expiresWithin(current, 0)) return current;
      throw error;
    } finally {
      pending = undefined;
    }
  }
  return async () => {
    if (current && !expiresWithin(current, RENEW_BEFORE_EXPIRY_MS)) return current;
    pending ??= renew();
    return pending;
  };
}

function expiresWithin({ expiration }: RoleKeys, ms: number): boolean {
  return expiration !== undefined && expiration.getTime() - Date.now() <= ms;
}

/** Stops waiting after the timeout. The chain takes no abort signal, so its own work may finish later. */
async function withinTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  const expired = Promise.withResolvers<never>();
  const timer = setTimeout(
    () => expired.reject(new DOMException('AWS credentials took too long', 'TimeoutError')),
    timeoutMs,
  );
  try {
    return await Promise.race([work, expired.promise]);
  } finally {
    clearTimeout(timer);
  }
}
