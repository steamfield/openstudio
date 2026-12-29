/**
 * Who this page's private data searches belong to. The owner is worked out once, when the library
 * opens and before any screen renders, and tab storage is cleared of every search that belongs to
 * someone else. A search is kept or offered only while the library's session is the one the
 * owner was worked out for.
 */
import { isPendingData } from '@openstudio/core/pending-data';
import type { StudioProject } from '@openstudio/core/project';
import { StoreFolderChangedError } from '@openstudio/library/errors';
import type { StoreLocation } from '@openstudio/library/location';
import type { StoreToken } from '@openstudio/library/served-request';
import {
  claimPendingSearches,
  forgetPendingSearches,
  keepPendingRequest,
  LOCAL_OWNER,
  type PendingOwner,
} from './pending-request';
import { isFindDataRequest } from './request';

/** The owner of this page's searches, while the library's session stays the same. */
export interface SessionOwner extends PendingOwner {
  /** Whether the library still uses the session this owner was worked out for. */
  current(): boolean;
  /** Lets the library distinguish a new search from a return to a waiting draft. */
  openingSearch?(chartId: string): void;
  /** A verified refresh can keep the live conversation even when tab storage is out of date. */
  access(): 'current' | 'changed' | 'unverified';
}

/**
 * The library and owner for `location`. The owner is a SHA-256 digest of the session token, so
 * the token itself never reaches storage; in accounts mode the token is the session's, so signing
 * out or in as someone else changes the owner. Null when the owner cannot be verified: a server
 * library without a token, or a page without Web Crypto (an insecure origin).
 */
export async function pendingOwner(
  location: StoreLocation,
  token: string | null,
): Promise<PendingOwner | null> {
  const library =
    location.kind === 'browser'
      ? 'browser'
      : location.kind === 'folder'
        ? `folder:${location.path}`
        : `server:${location.host}`;
  if (!token) return location.kind === 'server' ? null : { library, owner: LOCAL_OWNER };
  if (!globalThis.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`openstudio-pending-owner:${token}`),
  );
  const owner = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  return { library, owner };
}

/**
 * Works out the opening library's owner and removes every search in tab storage that is not
 * theirs, including the sign-in return paths. When the owner cannot be verified, every search
 * goes. Never rejects: a failure is logged and treated as unverifiable, so the library still
 * opens.
 */
export async function openSessionOwner(library: {
  location: StoreLocation;
  token?: StoreToken;
}): Promise<SessionOwner | null> {
  let owner: PendingOwner | null = null;
  let token: string | null = null;
  try {
    token = library.token ? library.token.currentToken() : null;
    owner = await pendingOwner(library.location, token);
  } catch (cause) {
    console.error('Could not work out who owns the saved data searches.', {
      errorClass: cause instanceof Error ? cause.name : typeof cause,
    });
  }
  if (!owner) {
    forgetPendingSearches();
    return null;
  }
  claimPendingSearches(owner);
  const credential = library.token;
  function access(original = false): ReturnType<SessionOwner['access']> {
    if (!credential) return 'current';
    try {
      const same = credential.currentToken() === token;
      if (original && !same) return 'unverified';
      return (credential.refreshVerified ?? same) ? 'current' : 'unverified';
    } catch (cause) {
      if (cause instanceof StoreFolderChangedError) return 'changed';
      throw cause;
    }
  }
  return { ...owner, current: () => access(true) === 'current', access };
}

/**
 * Keeps the search a new chart opens with under the chart's id as soon as the chart exists, so
 * leaving before its editor opens still keeps it. Only a waiting table keeps a search.
 */
export function keepOpeningSearch(
  owner: SessionOwner | null,
  chartId: string,
  project: StudioProject,
  opening: unknown,
): void {
  if (!owner?.current() || !isFindDataRequest(opening) || !isPendingData(project)) return;
  owner.openingSearch?.(chartId);
  keepPendingRequest({ chartId, library: owner.library, owner: owner.owner }, opening);
}
