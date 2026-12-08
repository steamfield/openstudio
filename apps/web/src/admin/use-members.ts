/** Loads the admin lists and reconciles access changes and stale member actions. */
import { ForbiddenError } from '@openstudio/library/errors';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccountError,
  type AccountLink,
  type AccountsApi,
  type MemberSummary,
} from '../accounts/api';
import { adminFailure } from './admin-failure';

/** The member and invite lists from the same refresh. */
export interface MembersData {
  members: MemberSummary[];
  invites: AccountLink[];
}

/** Owns list loading, refreshes and action refusal presentation. */
export function useMembers(api: AccountsApi) {
  const [data, setData] = useState<MembersData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const refresh = useCallback(() => {
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    void Promise.all([api.listMembers(), api.listInvites()]).then(
      ([members, invites]) => {
        if (!current.signal.aborted) setData({ members, invites });
      },
      (cause: unknown) => {
        if (current.signal.aborted) return;
        setData(null);
        setError(adminFailure(cause));
      },
    );
  }, [api]);
  useEffect(() => {
    refresh();
    return () => request.current?.abort();
  }, [refresh]);
  const failure = (cause: unknown, inDialog = false) => {
    const message = adminFailure(cause);
    // A refusal for the role empties the page, so the page keeps its own notice even when a dialog raised it.
    if (!inDialog || cause instanceof ForbiddenError) setError(message);
    if (cause instanceof ForbiddenError) {
      request.current?.abort();
      setData(null);
    }
    if (cause instanceof AccountError && cause.code === 'not_found') refresh();
    return message;
  };
  const act = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      refresh();
    } catch (cause) {
      failure(cause);
    }
  };
  return { data, error, refresh, failure, act };
}
