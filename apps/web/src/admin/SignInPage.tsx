/** Shows the organization sign-in provider and lets an administrator turn it on or off. */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { AccountsApi, SignInSettings } from '../accounts/api';
import { Button, Loading, Notice, Switch, useLoadingTransition } from '../ui';
import { adminFailure } from './admin-failure';

const SWITCH_LABEL = 'Allow organization sign-in';

/** The first read, or the last settings the server confirmed and any refusal since. */
type SignInState =
  | { kind: 'loading' }
  | { kind: 'failed'; message: string }
  | { kind: 'ready'; settings: SignInSettings; busy: boolean; error: string | null };

/** Loads and changes the settings, ignoring answers that a newer request or unmount made stale. */
function useSignInSettings(api: AccountsApi) {
  const [state, setState] = useState<SignInState>({ kind: 'loading' });
  // Each request takes the next number; only the newest one may write state.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const id = ++latest.current;
    setState({ kind: 'loading' });
    try {
      const settings = await api.signInSettings();
      if (id === latest.current) setState({ kind: 'ready', settings, busy: false, error: null });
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
  const setEnabled = async (settings: SignInSettings, enabled: boolean) => {
    const id = ++latest.current;
    setState({ kind: 'ready', settings, busy: true, error: null });
    try {
      const next = await api.setSignInEnabled(enabled);
      if (id === latest.current)
        setState({ kind: 'ready', settings: next, busy: false, error: null });
    } catch (cause) {
      // A refusal, signed out included, leaves the switch on the last value the server confirmed.
      if (id === latest.current)
        setState({ kind: 'ready', settings, busy: false, error: adminFailure(cause) });
    }
  };
  return { state, load, setEnabled };
}

/** The issuer and callback to register, the switch, and the password fallback. */
export function SignInPage({ api }: { api: AccountsApi }) {
  const { state, load, setEnabled } = useSignInSettings(api);
  const unconfiguredId = useId();
  const loading = useLoadingTransition(state.kind === 'loading');
  if (state.kind === 'loading' || loading.visible)
    return (
      <Loading
        className="pt-6"
        layout="text"
        transition={loading.props}
        label="Reading the sign-in settings"
      />
    );
  if (state.kind === 'failed')
    return (
      <div className="pt-6">
        <Notice
          tone="danger"
          title={state.message}
          actions={<Button onPress={() => void load()}>Try again</Button>}
        />
      </div>
    );
  const { settings, busy, error } = state;
  const configured = settings.issuer !== null;
  return (
    <div className="grid max-w-2xl gap-4 pt-6">
      <p className="type-body text-ink-2">
        Members can sign in through your organization. They need a verified email address that
        matches an existing account the first time they sign in.
      </p>
      <dl className="type-body grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-ink-2">
        <dt>Issuer</dt>
        <dd className="type-data min-w-0 break-words text-ink">
          {settings.issuer ?? 'Not configured'}
        </dd>
        <dt>Callback URL</dt>
        <dd className="type-data min-w-0 break-words text-ink">{settings.callback}</dd>
      </dl>
      <Switch
        label={SWITCH_LABEL}
        value={settings.enabled}
        onChange={(enabled) => void setEnabled(settings, enabled)}
        isDisabled={!configured || busy}
        aria-describedby={configured ? undefined : unconfiguredId}
      />
      {!configured && (
        <p id={unconfiguredId} className="type-caption text-muted">
          Configure OpenID Connect on the server first.
        </p>
      )}
      {error && <Notice tone="danger" title={error} />}
      <section aria-label="Password sign-in" className="grid gap-2 border-line border-t pt-4">
        <h2 className="type-heading text-ink">Password sign-in</h2>
        <p className="type-body text-ink-2">Password sign-in is always available.</p>
      </section>
    </div>
  );
}
