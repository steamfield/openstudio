/** Loads workspace reports and reconciles mutation failures at the admin boundary. */
import { ForbiddenError, SignedOutError } from '@openstudio/library/errors';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccountError,
  type AccountsApi,
  type AssistantSettings,
  type WorkspaceAssistantUsage,
} from '../../../accounts/api';
import { adminFailure } from '../../admin-failure';

/** The settings and weekly reports from one load. */
export interface UsageData {
  current: WorkspaceAssistantUsage;
  previous: WorkspaceAssistantUsage | null;
  settings: AssistantSettings;
}

/** Loads required data together and preserves this week when only the prior week fails. */
export function useUsage(api: AccountsApi, saved: number) {
  const [data, setData] = useState<UsageData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const revision = useRef<{ saved: number } | null>(null);
  useEffect(() => {
    const request = { saved };
    revision.current = request;
    setError(null);
    setData(null);
    const current = api.workspaceUsage();
    const previous = current.then((week) => api.workspaceUsage(week.weekStart - 7 * 86400000));
    void Promise.all([current, api.assistantSettings(), Promise.allSettled([previous])]).then(
      ([week, settings, [last]]) => {
        if (revision.current !== request) return;
        setData({
          current: week,
          settings,
          previous: last.status === 'fulfilled' ? last.value : null,
        });
        if (last.status === 'rejected') setError(adminFailure(last.reason));
      },
      (cause: unknown) => {
        if (revision.current !== request) return;
        setData(null);
        setForbidden(cause instanceof ForbiddenError || cause instanceof SignedOutError);
        setError(adminFailure(cause));
      },
    );
    return () => {
      revision.current = null;
    };
  }, [api, saved]);
  const reload = useCallback(
    async (savedLimit = true) => {
      const request = revision.current;
      try {
        const current = await api.workspaceUsage();
        if (revision.current === request) setData((value) => value && { ...value, current });
      } catch (cause) {
        if (revision.current !== request) return;
        setData(null);
        const failure = adminFailure(cause);
        setError(savedLimit ? 'Weekly limit saved. The page could not refresh usage.' : failure);
      }
    },
    [api],
  );
  const failure = async (cause: unknown) => {
    setError(adminFailure(cause));
    if (cause instanceof AccountError && cause.code === 'not_found') await reload(false);
  };
  return { data, error, forbidden, reload, failure, clearError: () => setError(null) };
}
