/**
 * Keeps a chart's find-data request in this tab's storage, so reopening the chart in the same
 * tab can offer to resume it. Each entry names the library and the signed-in owner it belongs
 * to; an entry read under another owner or library is removed without being shown.
 */
import type { StoreLocation } from '@openstudio/library/location';
import { CONNECT_RESUME } from './connect-names';
import { FIND_DATA_RESUME_KEY, type FindDataRequest, isFindDataRequest } from './request';

const PREFIX = 'openstudio-opendata-pending:';

/** Whose pending request this is: one chart, in one library, for one signed-in owner. */
export interface PendingScope {
  chartId: string;
  /** The library, as `browser`, `folder:<path>` or `server:<host>`. */
  library: string;
  /** A one-way digest of the library's session token, or `local` when it has none. */
  owner: string;
}

/** What tab storage holds for a chart. */
export type PendingRead =
  | { kind: 'found'; request: FindDataRequest }
  | { kind: 'none' }
  /** The browser refused tab storage. */
  | { kind: 'unavailable' }
  /** The stored entry could not be read; it was removed. */
  | { kind: 'invalid' };

interface StoredEntry {
  library: string;
  owner: string;
  request: FindDataRequest;
}

/**
 * The scope for `chartId` in the library at `location`. The owner is a SHA-256 digest of the
 * session token, so the token itself never reaches storage; in accounts mode the token is the
 * session's, so signing out or in as someone else changes the owner. Returns null when the
 * owner cannot be verified because this page has no Web Crypto (an insecure origin).
 */
export async function pendingScope(
  chartId: string,
  location: StoreLocation,
  token: string | null,
): Promise<PendingScope | null> {
  const library =
    location.kind === 'browser'
      ? 'browser'
      : location.kind === 'folder'
        ? `folder:${location.path}`
        : `server:${location.host}`;
  if (!token) return location.kind === 'server' ? null : { chartId, library, owner: 'local' };
  if (!globalThis.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`openstudio-pending-owner:${token}`),
  );
  const owner = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  return { chartId, library, owner };
}

/**
 * Stores `request` for the scope's chart. Returns false when the browser refuses tab storage;
 * the request then lasts only while the chart stays open.
 */
export function keepPendingRequest(scope: PendingScope, request: FindDataRequest): boolean {
  const entry: StoredEntry = { library: scope.library, owner: scope.owner, request };
  try {
    sessionStorage.setItem(PREFIX + scope.chartId, JSON.stringify(entry));
    return true;
  } catch (cause) {
    if (!(cause instanceof DOMException)) throw cause;
    return false;
  }
}

/**
 * Reads the scope's request. Entries this tab holds for another owner or library, and entries it
 * cannot read, are removed, so a request never outlives the account that made it. An entry for
 * another chart of the same owner stays.
 */
export function readPendingRequest(scope: PendingScope): PendingRead {
  try {
    const own = PREFIX + scope.chartId;
    let read: PendingRead = { kind: 'none' };
    for (const key of pendingKeys()) {
      const entry = parseEntry(sessionStorage.getItem(key));
      const theirs = entry && (entry.owner !== scope.owner || entry.library !== scope.library);
      // An unreadable entry can't show whose it is, so it goes too.
      if (!entry || theirs) sessionStorage.removeItem(key);
      if (key === own)
        read = !entry
          ? { kind: 'invalid' }
          : theirs
            ? { kind: 'none' }
            : { kind: 'found', request: entry.request };
    }
    return read;
  } catch (cause) {
    if (!(cause instanceof DOMException)) throw cause;
    return { kind: 'unavailable' };
  }
}

/** Removes the stored request for `chartId`, whoever made it. Never throws for refused storage. */
export function forgetPendingRequest(chartId: string): void {
  try {
    sessionStorage.removeItem(PREFIX + chartId);
  } catch (cause) {
    if (!(cause instanceof DOMException)) throw cause;
  }
}

/** Clear this session's private searches, including the two sign-in return paths. */
export function forgetPendingSearches(): void {
  try {
    for (const key of [...pendingKeys(), CONNECT_RESUME, FIND_DATA_RESUME_KEY])
      sessionStorage.removeItem(key);
  } catch (cause) {
    if (!(cause instanceof DOMException)) throw cause;
  }
}

function pendingKeys(): string[] {
  const keys: string[] = [];
  for (let index = 0; index < sessionStorage.length; index += 1) {
    const key = sessionStorage.key(index);
    if (key?.startsWith(PREFIX)) keys.push(key);
  }
  return keys;
}

function parseEntry(text: string | null): StoredEntry | null {
  if (text === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (cause) {
    if (cause instanceof SyntaxError) return null;
    throw cause;
  }
  if (
    !value ||
    typeof value !== 'object' ||
    !('library' in value) ||
    typeof value.library !== 'string' ||
    !('owner' in value) ||
    typeof value.owner !== 'string' ||
    !('request' in value) ||
    !isFindDataRequest(value.request)
  )
    return null;
  return { library: value.library, owner: value.owner, request: value.request };
}
