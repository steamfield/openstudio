/** Displays credential metadata and inline forms without retaining closed key drafts. */
import { PROVIDERS } from '@openstudio/assistant/providers';
import type { OrganizationProvider } from '@openstudio/assistant/proxy-wire';
import { useState } from 'react';
import { AccountError, type AccountsApi, type ProviderKeyInfo } from '../../../accounts/api';
import { Button, Field, Notice, TextField } from '../../../ui';
import { adminFailure } from '../../admin-failure';
import { memberDate } from '../../member-times';
import { KEY_ORDER } from './model-list';

/** Lists all providers and warnings for keys encrypted with a different server secret.
 * @throws RangeError when a key timestamp cannot be formatted.
 */
export function ProviderKeys({
  api,
  keys,
  onChanged,
}: {
  api: AccountsApi;
  keys: ProviderKeyInfo[];
  onChanged: (provider: OrganizationProvider, key: ProviderKeyInfo | null) => void;
}) {
  return (
    <div className="grid gap-4">
      {KEY_ORDER.flatMap((provider) => {
        const key = keys.find((key) => key.provider === provider);
        const label = PROVIDERS[provider].label;
        return key && !key.readable
          ? [
              <Notice key={provider} tone="warning" title={`The ${label} key can't be decrypted`}>
                {`OPENSTUDIO_SECRET changed after the key was saved, so this server can't read it. Members can't use ${label} models until you enter the key again with Replace key.`}
              </Notice>,
            ]
          : [];
      })}
      <section aria-labelledby="provider-keys-heading" className="grid gap-3">
        <h2 id="provider-keys-heading" className="type-heading">
          Provider keys
        </h2>
        <p className="type-body text-muted">
          Members' assistant requests go through this server with these keys. A saved key is
          encrypted and never shown again.
        </p>
        <ul className="grid">
          {KEY_ORDER.map((provider) => (
            <KeyRow
              key={provider}
              api={api}
              provider={provider}
              info={keys.find((key) => key.provider === provider)}
              onChanged={onChanged}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}

function KeyRow({
  api,
  provider,
  info,
  onChanged,
}: {
  api: AccountsApi;
  provider: OrganizationProvider;
  info?: ProviderKeyInfo;
  onChanged: (provider: OrganizationProvider, key: ProviderKeyInfo | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState('');
  const [field, setField] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const label = PROVIDERS[provider].label;
  const close = () => {
    setOpen(false);
    setKey('');
    setField('');
  };
  async function save() {
    setBusy(true);
    setField('');
    setError('');
    try {
      const saved = await api.putProviderKey(provider, key);
      close();
      onChanged(provider, saved);
    } catch (cause) {
      if (cause instanceof AccountError && cause.field === 'key') setField(cause.message);
      else setError(adminFailure(cause));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    setError('');
    try {
      await api.deleteProviderKey(provider);
    } catch (cause) {
      if (!(cause instanceof AccountError && cause.code === 'not_found')) {
        setError(adminFailure(cause));
        return;
      }
    } finally {
      setBusy(false);
    }
    close();
    onChanged(provider, null);
  }
  return (
    <li aria-label={label} className="grid gap-3 border-b border-line py-3">
      <div className="grid grid-cols-3 items-center gap-4">
        <span className="type-body-strong">{label}</span>
        <span className="type-body text-muted">
          {info ? (
            <>
              {info.readable ? 'Saved ' : "Can't be decrypted "}
              {memberDate(info.updatedAt, Date.now())}
            </>
          ) : (
            'No key'
          )}
        </span>
        <div className="flex justify-end gap-2">
          <Button
            isDisabled={busy || open}
            onPress={() => {
              setOpen(true);
              setError('');
            }}
          >
            {info ? 'Replace key' : 'Add key'}
          </Button>
          {info && (
            <Button isDisabled={busy} onPress={() => void remove()}>
              Remove
            </Button>
          )}
        </div>
      </div>
      {open && (
        <form
          noValidate
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <Field
            layout="stack"
            label={`${label} key`}
            error={field}
            help="The key is encrypted on this server when you save it. Nobody can see it again, you included; to change it, replace it."
          >
            <TextField
              label={`${label} key`}
              type="password"
              value={key}
              onChange={(value) => {
                setKey(value);
                setField('');
              }}
              isDisabled={busy}
              autoFocus
            />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" isDisabled={busy}>
              Save key
            </Button>
            <Button isDisabled={busy} onPress={close}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      {error && <Notice tone="danger" title={error} />}
    </li>
  );
}
