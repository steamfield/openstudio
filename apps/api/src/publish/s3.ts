/**
 * Publication objects in any path-style S3-compatible bucket.
 * Every request names one exact key, path style; nothing lists the bucket. Amazon S3 still needs
 * `s3:ListBucket` to answer 404 rather than 403 for a missing key.
 */

import type { PublishedFile } from '@openstudio/core/published-folder';
import { AwsClient } from 'aws4fetch';
import { bucketCredentials, REQUEST_TIMEOUT_MS } from './credentials';
import { serviceUrl } from './service-url';
import { checkKey, type PublishStorage, publicationCache } from './storage';

const BUCKET_NAME = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
/** An error name or system code. Too short for an AWS secret key (40 characters) or session token. */
const FAILURE_LABEL = /^[A-Za-z_]{1,32}$/;

/**
 * A bucket request that was refused, redirected, not answered or had no credentials to sign it.
 * Never carries credentials or response text, in its message or its cause.
 */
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
  /** Defaults to 15 seconds per request, and per credentials fetch before one. */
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
      return guarded(
        unanswered('read', key),
        async () => new Uint8Array(await response.arrayBuffer()),
      );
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
  const folder = settings.prefix ? `${settings.prefix}/` : '';
  const root = `${endpoint.origin}${endpoint.pathname.replace(/\/$/, '')}/${settings.bucket}/${folder}`;
  const credentials = bucketCredentials(settings);
  const timeoutMs = settings.timeoutMs ?? REQUEST_TIMEOUT_MS;
  return async (method, key, file) => {
    const action = ACTIONS[method];
    const keys = await guarded(
      `Publication storage found no credentials for the ${action} of ${key}`,
      credentials,
    );
    return guarded(unanswered(action, key), async () => {
      const client = new AwsClient({ ...keys, service: 's3', region: settings.region, retries: 0 });
      const signed = await client.sign(`${root}${key}`, {
        method,
        ...(file ? await upload(file) : {}),
      });
      return fetch(signed, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    });
  };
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

function unanswered(action: string, key: string): string {
  return `Publication storage did not answer the ${action} of ${key}`;
}

/** Runs one step of a request and turns its failure or timeout into a storage error with this message. */
async function guarded<T>(message: string, step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (failure) {
    throw new PublicationStorageError(message, { cause: safeCause(failure) });
  }
}

/**
 * Names what failed without the original error. A credential provider's error can hold its response
 * or a command's output, and a signing error can quote the session token, in the message, stack or
 * extra fields. Loggers write all of those out for a cause.
 */
function safeCause(failure: unknown): Error {
  const cause = new Error('Details withheld because they can contain credentials');
  if (!(failure instanceof Error)) return cause;
  if (FAILURE_LABEL.test(failure.name)) cause.name = failure.name;
  const code = 'code' in failure ? failure.code : undefined;
  return typeof code === 'string' && FAILURE_LABEL.test(code)
    ? Object.assign(cause, { code })
    : cause;
}
