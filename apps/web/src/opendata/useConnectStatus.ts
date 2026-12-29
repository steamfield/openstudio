/** Tracks connection feedback and exposes only masked key metadata. */
import { type RefObject, useCallback, useState } from 'react';
import type { OpenDataKeyLine } from '../assistant/keys/vault';
import { ConnectDeniedError, ConnectError } from './connect';
import type { ConnectAttempt } from './connect-attempt';

function metadataFor(kept: OpenDataKeyLine | null): OpenDataKeyLine | null {
  if (!kept) return null;
  const { label, remembered, email } = kept;
  return { label, remembered, ...(email === undefined ? {} : { email }) };
}

/** Keeps canceled requests and unmounted surfaces from reporting late failures. */
export function useConnectStatus(mounted: RefObject<boolean>) {
  const [line, setLine] = useState<OpenDataKeyLine | null>(null);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [success, setSuccess] = useState<string>();
  const [blocked, setBlocked] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const showError = useCallback(
    async (cause: unknown, attempt?: ConnectAttempt) => {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      const refusal =
        cause instanceof ConnectError
          ? undefined
          : (await import('./connect-keys')).storageRefusal(cause);
      if (!mounted.current || attempt?.signal.aborted) return;
      if (cause instanceof ConnectDeniedError) {
        setNotice(cause.message);
        return;
      }
      if (!(cause instanceof ConnectError) && !refusal)
        console.error('OpenData connection failed unexpectedly.', {
          errorClass: cause instanceof Error ? cause.name : typeof cause,
        });
      setError(
        cause instanceof ConnectError
          ? cause.message
          : (refusal ?? 'OpenData could not connect. Try again.'),
      );
    },
    [mounted],
  );

  const clearStatus = useCallback(() => {
    setError(undefined);
    setNotice(undefined);
    setSuccess(undefined);
    setBlocked(false);
  }, []);

  const updateLine = useCallback((kept: OpenDataKeyLine | null) => setLine(metadataFor(kept)), []);
  return {
    status: { line, error, notice, success, waiting, blocked },
    updateLine,
    setError,
    setNotice,
    setSuccess,
    setBlocked,
    setWaiting,
    clearStatus,
    showError,
  };
}
