/** The recovery actions and masked key form shared by both OpenData connection surfaces. */
import { useState } from 'react';
import type { useConnectOpenData } from '../../opendata/useConnectOpenData';
import { Button, Checkbox, Field, TextField } from '../../ui';
import { rememberAllowed } from './vault-names';

/** Introduces the key form. */
export const OPENDATA_PASTE_COPY = 'Paste an OpenData key';
/** Labels the password field. */
export const OPENDATA_KEY_COPY = 'OpenData key';
/** Labels the device storage choice. */
export const REMEMBER_DEVICE_COPY = 'Remember on this device';
/** Names the link to OpenData settings. */
export const OPENDATA_GET_KEY_COPY = 'Get a key';

type Connection = ReturnType<typeof useConnectOpenData>;

/** Keeps recovery available even when browser isolation severs the popup. */
export function OpenDataWait({ connect, onPaste }: { connect: Connection; onPaste(): void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p aria-live="polite" className="type-body text-ink-2">
        Finish connecting in the OpenData window. If you closed it, open it again or paste a key.
      </p>
      <Button onPress={() => void connect.start()}>Open again</Button>
      <Button
        onPress={() => {
          connect.cancel();
          onPaste();
        }}
      >
        Paste a key instead
      </Button>
      <Button onPress={connect.cancel}>Cancel</Button>
    </div>
  );
}

/** Accepts a pasted key without putting it into a chart or a search request. */
export function OpenDataKeyForm({
  connect,
  defaultRemember = false,
  error,
}: {
  connect: Connection;
  defaultRemember?: boolean;
  error?: string;
}) {
  const [key, setKey] = useState('');
  const [remember, setRemember] = useState(defaultRemember);
  const [connecting, setConnecting] = useState(false);
  return (
    <form
      noValidate
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!key.trim() || connecting) return;
        setConnecting(true);
        void connect
          .pasteKey(key.trim(), remember && rememberAllowed(location.hostname))
          .finally(() => setConnecting(false));
      }}
    >
      <p className="type-body">{OPENDATA_PASTE_COPY}</p>
      <Field
        label={OPENDATA_KEY_COPY}
        layout="stack"
        error={error}
        help={
          <Button
            variant="text"
            href="https://tryopendata.ai/settings/api-keys?name=OpenStudio"
            target="_blank"
            rel="noopener noreferrer"
          >
            {OPENDATA_GET_KEY_COPY}
          </Button>
        }
      >
        <TextField
          label={OPENDATA_KEY_COPY}
          type="password"
          value={key}
          onChange={setKey}
          isMono
          isDisabled={connecting}
        />
      </Field>
      {rememberAllowed(location.hostname) && (
        <Checkbox
          label={REMEMBER_DEVICE_COPY}
          value={remember}
          onChange={setRemember}
          isDisabled={connecting}
          description="Off, the key is gone when this tab closes. On, it stays in this browser, encrypted, until you forget it."
        />
      )}
      <div>
        <Button variant="secondary" type="submit" isDisabled={!key.trim() || connecting}>
          {connecting ? 'Connecting' : 'Use this key'}
        </Button>
      </div>
    </form>
  );
}
