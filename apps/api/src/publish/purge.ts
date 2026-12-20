/**
 * Purges published objects from a Cloudflare zone's edge cache by absolute URL.
 * Only the URLs of the keys given are purged; nothing here can purge a whole zone.
 */
import { checkKey } from './storage';

/** Cloudflare's API root. Tests pass a loopback root in its place. */
export const CLOUDFLARE_API = 'https://api.cloudflare.com/client/v4/';

/** URLs per purge call. 30 is the per-request limit on every plan below Enterprise. */
export const PURGE_BATCH_SIZE = 30;

const PURGE_TIMEOUT_MS = 15_000;
const ZONE_ID = /^[0-9a-f]{32}$/;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** A purge call that Cloudflare refused, failed or did not answer. Never carries the token or the response text. */
export class CachePurgeError extends Error {
  override name = 'CachePurgeError';
}

/** How to reach one zone's purge endpoint for one public base address. */
export interface PurgeSettings {
  zoneId: string;
  token: string;
  /** The public custom domain with a trailing slash. */
  base: string;
  /** Defaults to Cloudflare's API root. */
  api?: string;
  /** Defaults to 15 seconds per call. */
  timeoutMs?: number;
}

/**
 * Parses a service address and refuses one that would send credentials in the clear.
 * HTTPS is required, except plain HTTP to a loopback host, which only tests use.
 *
 * @throws {Error} When the address is malformed, not HTTPS, or carries credentials, a query or a fragment.
 */
export function serviceUrl(text: string, what: string): URL {
  const url = URL.parse(text);
  if (!url) throw new Error(`${what} is not a valid URL`);
  const secure =
    url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname));
  if (!secure) throw new Error(`${what} must use HTTPS`);
  if (url.username || url.password || url.search || url.hash)
    throw new Error(`${what} must not include credentials, a query or a fragment`);
  return url;
}

/**
 * Lists the absolute URLs the edge may have cached for these keys.
 * An `index.html` is also reachable at its directory URL through the zone's rewrite rule.
 *
 * @throws {Error} For a key `checkKey` refuses.
 */
export function purgeUrls(base: string, keys: string[]): string[] {
  const urls: string[] = [];
  for (const key of keys) {
    checkKey(key);
    urls.push(`${base}${key}`);
    if (key.endsWith('/index.html')) urls.push(`${base}${key.slice(0, -'index.html'.length)}`);
  }
  return [...new Set(urls)];
}

/** Splits a list into consecutive batches of at most `size` items. */
export function batches<T>(items: T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let start = 0; start < items.length; start += size)
    groups.push(items.slice(start, start + size));
  return groups;
}

/**
 * Builds a purge function for one zone. Every batch is sent even when an earlier one fails,
 * so one refusal never leaves the remaining URLs cached.
 *
 * @throws {Error} When the zone id, base or API address is malformed.
 * @returns A function that throws `CachePurgeError` naming how many batches failed.
 */
export function cachePurge(settings: PurgeSettings): (keys: string[]) => Promise<void> {
  if (!ZONE_ID.test(settings.zoneId)) throw new Error('Cache purge zone id is malformed');
  serviceUrl(settings.base, 'Public base address');
  // Checked on the text: URL parsing turns an empty path into /, which would hide a missing slash.
  if (!settings.base.endsWith('/')) throw new Error('Public base address must end with /');
  const endpoint = new URL(
    `zones/${settings.zoneId}/purge_cache`,
    serviceUrl(settings.api ?? CLOUDFLARE_API, 'Cache purge API'),
  );
  const timeoutMs = settings.timeoutMs ?? PURGE_TIMEOUT_MS;
  return async (keys) => {
    const groups = batches(purgeUrls(settings.base, keys), PURGE_BATCH_SIZE);
    const failures: CachePurgeError[] = [];
    for (const files of groups) {
      const failure = await purgeBatch(endpoint, settings.token, files, timeoutMs);
      if (failure) failures.push(failure);
    }
    if (failures.length > 0)
      throw new CachePurgeError(
        `Cache purge failed for ${failures.length} of ${groups.length} batches`,
        { cause: new AggregateError(failures) },
      );
  };
}

/** Sends one purge call and returns its failure, or null when Cloudflare reported success. */
async function purgeBatch(
  endpoint: URL,
  token: string,
  files: string[],
  timeoutMs: number,
): Promise<CachePurgeError | null> {
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ files }),
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      return new CachePurgeError('Cache purge was redirected');
    }
    // Cloudflare can answer 200 with success false, so the body decides, not only the status.
    const answer: unknown = await response.json().catch(() => null);
    const succeeded =
      response.ok && typeof answer === 'object' && answer !== null && 'success' in answer
        ? answer.success === true
        : false;
    return succeeded ? null : new CachePurgeError(`Cache purge refused (HTTP ${response.status})`);
  } catch (cause) {
    return new CachePurgeError('Cache purge did not answer', { cause });
  }
}
