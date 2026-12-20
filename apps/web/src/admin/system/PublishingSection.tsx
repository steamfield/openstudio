/**
 * The System page's publishing switch. It shows only what the server confirmed: a change waits
 * for the server's answer, and a refusal leaves the switch where it was with the reason beside it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AccountsApi } from '../../accounts/api';
import { Button, Loading, Notice, Switch, useLoadingTransition, Working } from '../../ui';
import { adminFailure } from '../admin-failure';
import { SystemSection } from './SystemSection';

type PublishingState =
  | { kind: 'loading' }
  | { kind: 'failed'; message: string }
  | { kind: 'ready'; enabled: boolean; busy: boolean; error: string | null };

/** Reads and changes the switch, ignoring answers that a newer request or unmount made stale. */
function usePublishingSwitch(api: AccountsApi) {
  const [state, setState] = useState<PublishingState>({ kind: 'loading' });
  const latest = useRef(0);
  const load = useCallback(async () => {
    const id = ++latest.current;
    setState({ kind: 'loading' });
    try {
      const { enabled } = await api.publishing.list(true);
      if (id === latest.current) setState({ kind: 'ready', enabled, busy: false, error: null });
    } catch (cause) {
      if (id === latest.current) setState({ kind: 'failed', message: adminFailure(cause) });
    }
  }, [api]);
  useEffect(() => {
    void load();
    return () => {
      latest.current++;
    };
  }, [load]);
  const change = async (current: boolean, enabled: boolean) => {
    const id = ++latest.current;
    setState({ kind: 'ready', enabled: current, busy: true, error: null });
    try {
      const confirmed = await api.publishing.configure(enabled);
      if (id === latest.current)
        setState({ kind: 'ready', enabled: confirmed.enabled, busy: false, error: null });
    } catch (cause) {
      if (id === latest.current)
        setState({ kind: 'ready', enabled: current, busy: false, error: adminFailure(cause) });
    }
  };
  return { state, load, change };
}

/** The Publishing row of the System page. */
export function PublishingSection({ api }: { api: AccountsApi }) {
  const { state, load, change } = usePublishingSwitch(api);
  const loading = useLoadingTransition(state.kind === 'loading');
  return (
    <SystemSection
      title="Publishing"
      help="When publishing is off, members cannot publish or republish. Live charts stay up, and admins can still unpublish them."
    >
      {loading.visible && (
        <Loading transition={loading.props} label="Reading the publishing setting" />
      )}
      {!loading.visible && state.kind === 'failed' && (
        <Notice
          tone="danger"
          title={state.message}
          actions={<Button onPress={() => void load()}>Try again</Button>}
        />
      )}
      {!loading.visible && state.kind === 'ready' && (
        <>
          <Switch
            label="Allow publishing"
            value={state.enabled}
            isDisabled={state.busy}
            onChange={(enabled) => void change(state.enabled, enabled)}
          />
          {state.busy && <Working label="Saving" />}
          {state.error && <Notice tone="danger" title={state.error} />}
        </>
      )}
    </SystemSection>
  );
}
