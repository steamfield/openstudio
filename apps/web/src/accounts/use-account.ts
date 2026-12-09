/** Connects account screens to the active server and current member. */
import { useEffect, useMemo, useState } from 'react';
import { useChartStore } from '../app/StoreProvider';
import { type AccountProfile, type AccountsApi, createAccountsApi } from './api';

/** Returns the account client only in a server workspace.
 * @throws Error when called outside StoreProvider.
 */
export function useAccountsApi(): AccountsApi | null {
  const { location, token } = useChartStore();
  return useMemo(
    () =>
      location.kind === 'server' && token
        ? createAccountsApi({ base: globalThis.location.origin, fetch: globalThis.fetch, token })
        : null,
    [location, token],
  );
}

/** The current member's loading state and explicit reload action. */
export type AccountState =
  | { status: 'loading' }
  | { status: 'ready'; me: AccountProfile; reload(): void }
  | { status: 'failed'; error: Error };

/** Loads the current profile and ignores answers after the client or reload changes.
 * @throws Error when called outside StoreProvider.
 */
export function useAccount(): AccountState {
  const api = useAccountsApi();
  const [state, setState] = useState<AccountState>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    let request = 0;
    const reload = () => {
      const current = ++request;
      setState({ status: 'loading' });
      if (!api) return;
      void api.me().then(
        (me) => {
          if (active && current === request) setState({ status: 'ready', me, reload });
        },
        (cause: unknown) => {
          if (active && current === request)
            setState({
              status: 'failed',
              error:
                cause instanceof Error
                  ? cause
                  : new Error('Could not load the account.', { cause }),
            });
        },
      );
    };
    reload();
    return () => {
      active = false;
    };
  }, [api]);
  return state;
}
