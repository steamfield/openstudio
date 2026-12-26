/**
 * Publication objects in any path-style S3-compatible bucket.
 * Every request names one exact key, path style; nothing lists the bucket.
 */

import type { PublishedFile } from '@openstudio/core/published-folder';
import { AwsClient } from 'aws4fetch';
import { serviceUrl } from './service-url';
import { checkKey, type PublishStorage, publicationCache } from './storage';

const REQUEST_TIMEOUT_MS = 15_000;
const BUCKET_NAME = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;

/** A bucket request that was refused, redirected or not answered. Never carries credentials or response text. */
export class PublicationStorageError extends Error {
  override name = 'PublicationStorageError';
}

/** Server-only settings for one path-style S3 bucket. */
export interface BucketSettings {
  endpoint: string;
  region: string;
  bucket: string;
  /** Folder inside the bucket that holds every object, without outer slashes. */
  prefix?: string;
  /** A fixed key pair, or `aws` for whatever the platform's role provides. */
  credentials: { accessKeyId: string; secretAccessKey: string } | 'aws';
  /** Defaults to 15 seconds per request. */
  timeoutMs?: number;
}

/** The action each request method performs, as error messages name it. */
const ACTIONS = { GET: 'read', PUT: 'write', DELETE: 'remove' } as const;

type Send = (
  method: 'GET' | 'PUT' | 'DELETE',
  key: string,
  file?: PublishedFile,
) => Promise<Response>;

/**
 * Opens a bucket as publication storage.
 *
 * @throws {Error} When the endpoint or bucket name is malformed.
 */
export function s3Publications(settings: BucketSettings): PublishStorage {
  const send = signedSender(settings);
  const storage: PublishStorage = {
    async read(key) {
      checkKey(key);
      const response = await send('GET', key);
      if (response.status === 404) return discard(response, null);
      await expectSuccess(response, 'read', key);
      return guarded('read', key, async () => new Uint8Array(await response.arrayBuffer()));
    },
    async put(file) {
      checkKey(file.key);
      await expectSuccess(await send('PUT', file.key, file), 'write', file.key);
    },
    async remove(key) {
      checkKey(key);
      const response = await send('DELETE', key);
      // S3 answers 204 for a missing key, but some compatible stores answer 404; both mean gone.
      if (response.status === 404) return discard(response, undefined);
      await expectSuccess(response, 'remove', key);
    },
  };
  return storage;
}

/** Signs and sends one object request, without retries or redirects, bounded by the timeout. */
function signedSender(settings: BucketSettings): Send {
  if (!BUCKET_NAME.test(settings.bucket)) throw new Error('Publication bucket name is malformed');
  const endpoint = serviceUrl(settings.endpoint, 'Publication storage endpoint');
  const root = `${endpoint.origin}${endpoint.pathname.replace(/\/$/, '')}/${settings.bucket}/`;
  if (settings.credentials === 'aws') throw new Error('AWS role credentials are not built yet.');
  const client = new AwsClient({
    ...settings.credentials,
    service: 's3',
    region: settings.region,
    retries: 0,
  });
  const timeoutMs = settings.timeoutMs ?? REQUEST_TIMEOUT_MS;
  return (method, key, file) =>
    guarded(ACTIONS[method], key, async () => {
      const signed = await client.sign(`${root}${key}`, {
        method,
        ...(file ? await upload(file) : {}),
      });
      return fetch(signed, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    });
}

/** The body and metadata headers for one object, with its payload hash signed. */
async function upload(file: PublishedFile): Promise<RequestInit> {
  const body =
    typeof file.contents === 'string'
      ? new TextEncoder().encode(file.contents)
      : new Uint8Array(file.contents);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', body));
  return {
    body,
    headers: {
      'Content-Type': file.contentType,
      'Cache-Control': publicationCache[file.cache],
      'X-Amz-Content-Sha256': Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join(
        '',
      ),
    },
  };
}

/** Throws unless the bucket answered with success, and releases the body it will not read. */
async function expectSuccess(response: Response, action: string, key: string): Promise<void> {
  if (response.ok && response.status < 300) {
    if (action !== 'read') await response.body?.cancel();
    return;
  }
  await response.body?.cancel();
  if (response.status >= 300 && response.status < 400)
    throw new PublicationStorageError(`Publication storage redirected the ${action} of ${key}`);
  throw new PublicationStorageError(
    `Publication storage refused the ${action} of ${key} (HTTP ${response.status})`,
  );
}

/** Releases a response body and returns the given value. */
async function discard<T>(response: Response, value: T): Promise<T> {
  await response.body?.cancel();
  return value;
}

/** Runs a network step and turns a transport failure or timeout into a storage error with its cause. */
async function guarded<T>(action: string, key: string, step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (cause) {
    if (cause instanceof PublicationStorageError) throw cause;
    throw new PublicationStorageError(
      `Publication storage did not answer the ${action} of ${key}`,
      {
        cause,
      },
    );
  }
}
