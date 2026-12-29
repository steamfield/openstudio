/**
 * Keeps a chart's find-data request in this tab's storage, so reopening the chart in the same
 * tab can offer to resume it. Each entry names the library and the signed-in owner it belongs
 * to; an entry read under another owner or library is removed without being shown. The owner is
 * worked out in `pending-owner.ts`.
 */
import { CONNECT_RESUME } from './connect-names';
import { FIND_DATA_RESUME_KEY, type FindDataRequest, isFindDataRequest } from './request';

const PREFIX = 'openstudio-opendata-pending:';
/** Unsent assistant text, written by `assistant-draft.ts` with the same owner fields. */
export const DRAFT_PREFIX = 'openstudio-assistant-draft:';
/** The served library's owner the tab last opened for, to check the sign-in return paths. */
const OWNER_KEY = 'openstudio-opendata-pending-owner';
/** The owner of a library without a session token. */
export const LOCAL_OWNER = 'local';

/** Whose searches these are: one library, for one signed-in owner. */
export interface PendingOwner {
  /** The library, as `browser`, `folder:<path>` or `server:<host>`. */
  library: string;
  /** A one-way digest of the library's session token, or `local` when it has none. */
  owner: string;
}

/** Whose pending request this is: one chart, in one library, for one signed-in owner. */
export interface PendingScope extends PendingOwner {
  chartId: string;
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
      const theirs = entry && !sameOwner(entry, scope);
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

/**
 * Removes every search and unsent request this tab holds for another owner or library, and entries it cannot read.
 * The two sign-in return paths name no owner, so a served library may only keep them
 * for a known, matching owner. Only a served library leaves a note of its owner: a browser library
 * has one owner. Never throws for refused storage.
 */
export function claimPendingSearches(owner: PendingOwner): void {
  try {
    for (const key of pendingKeys()) {
      const entry = parseEntry(sessionStorage.getItem(key));
      if (!entry || !sameOwner(entry, owner)) sessionStorage.removeItem(key);
    }
    for (const key of keysUnder(DRAFT_PREFIX)) {
      const draft = ownerOf(parseJson(sessionStorage.getItem(key)));
      if (!draft || !sameOwner(draft, owner)) sessionStorage.removeItem(key);
    }
    const marker = sessionStorage.getItem(OWNER_KEY);
    const last = marker === null ? null : ownerOf(parseJson(marker));
    if (marker === null ? owner.owner !== LOCAL_OWNER : !last || !sameOwner(last, owner)) {
      sessionStorage.removeItem(CONNECT_RESUME);
      sessionStorage.removeItem(FIND_DATA_RESUME_KEY);
    }
    if (owner.owner === LOCAL_OWNER) sessionStorage.removeItem(OWNER_KEY);
    else
      sessionStorage.setItem(
        OWNER_KEY,
        JSON.stringify({ library: owner.library, owner: owner.owner }),
      );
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

/** Removes everything the member typed that only this tab holds: searches and unsent requests. */
export function forgetTabRequests(): void {
  forgetPendingSearches();
  forgetAssistantDrafts();
}

let clearLiveDrafts: (() => void) | undefined;

/** Registers the lazy assistant's in-memory cleanup for the lifetime of this page. */
export function onForgetAssistantDrafts(clear: () => void): void {
  clearLiveDrafts = clear;
}

/** Clears mounted and in-memory drafts even when tab storage is unavailable. */
export function forgetAssistantDrafts(): void {
  clearLiveDrafts?.();
  try {
    for (const key of keysUnder(DRAFT_PREFIX)) sessionStorage.removeItem(key);
  } catch (cause) {
    if (!(cause instanceof DOMException)) throw cause;
  }
}

function pendingKeys(): string[] {
  return keysUnder(PREFIX);
}

function keysUnder(prefix: string): string[] {
  const keys: string[] = [];
  for (let index = 0; index < sessionStorage.length; index += 1) {
    const key = sessionStorage.key(index);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  return keys;
}

function sameOwner(a: PendingOwner, b: PendingOwner): boolean {
  return a.owner === b.owner && a.library === b.library;
}

function ownerOf(value: unknown): PendingOwner | null {
  if (
    !value ||
    typeof value !== 'object' ||
    !('library' in value) ||
    typeof value.library !== 'string' ||
    !('owner' in value) ||
    typeof value.owner !== 'string'
  )
    return null;
  return { library: value.library, owner: value.owner };
}

function parseJson(text: string | null): unknown {
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch (cause) {
    if (cause instanceof SyntaxError) return null;
    throw cause;
  }
}

function parseEntry(text: string | null): StoredEntry | null {
  const value = parseJson(text);
  const owner = ownerOf(value);
  if (!owner || !value || typeof value !== 'object' || !('request' in value)) return null;
  return isFindDataRequest(value.request) ? { ...owner, request: value.request } : null;
}
