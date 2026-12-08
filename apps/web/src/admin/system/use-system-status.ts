/** Reads server status independently for each mounted admin surface. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AccountsApi, SystemStatus } from '../../accounts/api';
import { adminFailure } from '../admin-failure';

type Status =
  | { kind: 'loading' }
  | { kind: 'ready'; value: SystemStatus }
  | { kind: 'failed'; message: string };

/** Loads and refreshes status, reporting failures and ignoring answers after unmount. */
export function useSystemStatus(api: AccountsApi) {
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  const request = useRef<AbortController | null>(null);
  const reload = useCallback(() => {
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    void api.systemStatus().then(
      (value) => {
        if (current.signal.aborted) return;
        const disk = value.storage.disk;
        setStatus({
          kind: 'ready',
          value: {
            ...value,
            storage: { ...value.storage, disk: disk && disk.totalBytes > 0 ? disk : null },
          },
        });
      },
      (cause: unknown) => {
        if (!current.signal.aborted) setStatus({ kind: 'failed', message: adminFailure(cause) });
      },
    );
  }, [api]);
  useEffect(() => {
    reload();
    return () => request.current?.abort();
  }, [reload]);
  return { status, reload };
}
