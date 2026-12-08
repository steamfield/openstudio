/** Shares server status across admin surfaces and preserves it during refreshes. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AccountsApi, SystemStatus } from '../../accounts/api';
import { adminFailure } from '../admin-failure';

/** The initial load result or the most recent successful server status. */
export type SystemStatusState =
  | { kind: 'loading' }
  | { kind: 'ready'; value: SystemStatus }
  | { kind: 'failed'; message: string };

/** Loads status and leaves refresh failures to the control that requested them.
 * @throws API refusals or transport errors from the reload promise when a refresh fails.
 */
export function useSystemStatus(api: AccountsApi | null) {
  const [status, setStatus] = useState<SystemStatusState>({ kind: 'loading' });
  const request = useRef<AbortController | null>(null);
  const reload = useCallback(async () => {
    if (!api) return;
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    try {
      const value = await api.systemStatus();
      if (current.signal.aborted) return;
      const disk = value.storage.disk;
      setStatus({
        kind: 'ready',
        value: {
          ...value,
          storage: { ...value.storage, disk: disk && disk.totalBytes > 0 ? disk : null },
        },
      });
    } catch (cause) {
      if (!current.signal.aborted) throw cause;
    }
  }, [api]);
  useEffect(() => {
    void reload().catch((cause: unknown) => {
      setStatus({ kind: 'failed', message: adminFailure(cause) });
    });
    return () => request.current?.abort();
  }, [reload]);
  return { status, reload };
}
