/** Manages agent tokens and discards each new secret when its one-time view closes. */
import { ForbiddenError, SignedOutError, StoreUnavailableError } from '@openstudio/library/errors';
import { useEffect, useState } from 'react';
import { AccountError, type AccountsApi, type AgentTokenInfo } from '../../accounts/api';
import {
  Button,
  Dialog,
  Field,
  Loading,
  Notice,
  Segmented,
  TextField,
  useLoadingTransition,
} from '../../ui';
import { TokenCreated } from './TokenCreated';
import { TokenList } from './TokenList';

const EXPIRIES = [
  { value: 'never', label: 'Never' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
];

/** Loads, creates and revokes tokens through the current member's API. */
export function TokensDialog({ api, onClose }: { api: AccountsApi; onClose(): void }) {
  const [tokens, setTokens] = useState<AgentTokenInfo[] | null>(null);
  const [name, setName] = useState('');
  const [expiry, setExpiry] = useState('never');
  const [secret, setSecret] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [nameError, setNameError] = useState<string>();
  useEffect(() => {
    let active = true;
    void api.listTokens().then(
      (listed) => {
        if (active) setTokens(listed);
      },
      (cause: unknown) => {
        if (active) setProblem(accountFailure(cause));
      },
    );
    return () => {
      active = false;
    };
  }, [api]);

  async function create() {
    setPending(true);
    setProblem(undefined);
    setNameError(undefined);
    try {
      const expiresAt = expiry === 'never' ? null : Date.now() + Number(expiry) * 86_400_000;
      const created = await api.createToken({ name, expiresAt });
      setTokens((listed) => [...(listed ?? []), created.info]);
      setSecret(created.token);
      setName('');
    } catch (cause) {
      if (cause instanceof AccountError && cause.field === 'name') setNameError(cause.message);
      else setProblem(accountFailure(cause));
    } finally {
      setPending(false);
    }
  }

  async function revoke(id: string) {
    setPending(true);
    setProblem(undefined);
    try {
      await api.revokeToken(id);
      setTokens(await api.listTokens());
    } catch (cause) {
      setProblem(accountFailure(cause));
      if (cause instanceof AccountError && cause.code === 'not_found') {
        try {
          setTokens(await api.listTokens());
        } catch (refreshCause) {
          setProblem(accountFailure(refreshCause));
        }
      }
    } finally {
      setPending(false);
    }
  }

  const loading = useLoadingTransition(!tokens && !problem);
  return (
    <Dialog
      title="Agent tokens"
      isOpen
      onOpenChange={() => onClose()}
      actions={
        <Button onPress={secret ? () => setSecret(null) : onClose}>
          {secret ? 'Done' : 'Close'}
        </Button>
      }
    >
      {problem && <Notice tone="danger" title={problem} />}
      {secret ? (
        <TokenCreated token={secret} />
      ) : (
        <>
          {tokens && !loading.visible ? (
            <TokenList tokens={tokens} pending={pending} onRevoke={(id) => void revoke(id)} />
          ) : (
            !problem && <Loading label="Loading agent tokens" transition={loading.props} />
          )}
          <form
            noValidate
            className="grid min-w-0 gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!pending) void create();
            }}
          >
            <Field label="Name" layout="stack" error={nameError}>
              <TextField
                label="Name"
                autoFocus
                value={name}
                onChange={(value) => {
                  setNameError(undefined);
                  setName(value);
                }}
              />
            </Field>
            <Field label="Expires" layout="stack">
              <Segmented label="Expires" options={EXPIRIES} value={expiry} onChange={setExpiry} />
            </Field>
            <div>
              <Button type="submit" variant="primary" isDisabled={pending || tokens === null}>
                Create token
              </Button>
            </div>
          </form>
        </>
      )}
    </Dialog>
  );
}

/** Returns an expected refusal verbatim and logs unexpected failures with their original cause. */
function accountFailure(cause: unknown): string {
  if (
    cause instanceof AccountError ||
    cause instanceof SignedOutError ||
    cause instanceof ForbiddenError ||
    cause instanceof StoreUnavailableError
  )
    return cause.message;
  console.error('Could not complete the account action.', cause);
  return 'Could not complete the request. Try again, or reload the page.';
}
