/** Owns cancellable OpenRouter sign-in and completes callbacks at panel level. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AssistantSession } from './assistant-session';
import { announceKeyChange } from './key-present';
import {
  finishSignInInThisTab,
  PopupBlockedError,
  SignInError,
  type SignInLimits,
  signInInThisTab,
  signInWithPopup,
} from './keys/openrouter-pkce';
import { KeyStorageError, keepKey } from './keys/vault';

const REMEMBER_SIGN_IN = 'openstudio-openrouter-remember';

function useSignInError() {
  const [error, setError] = useState<string>();
  const showError = useCallback((cause: unknown) => {
    if (
      cause instanceof PopupBlockedError ||
      cause instanceof SignInError ||
      cause instanceof KeyStorageError
    )
      setError(cause.message);
    else if (cause instanceof TypeError || cause instanceof DOMException)
      setError('OpenRouter sign-in could not finish. Start sign-in again.');
    else {
      console.error('OpenRouter sign-in failed', {
        errorClass: cause instanceof Error ? cause.name : typeof cause,
      });
      setError('OpenRouter sign-in stopped unexpectedly. Start sign-in again.');
    }
  }, []);
  return { error, setError, showError };
}

async function acceptKey(session: AssistantSession, key: string, remember: boolean) {
  // Retain the exchanged key even if a chart change disposes this session during sign-in.
  await keepKey('openrouter', key, { remember: false, hostname: location.hostname });
  if (remember) await keepKey('openrouter', key, { remember: true, hostname: location.hostname });
  announceKeyChange(!remember);
  await session.connect({ provider: 'openrouter', key, remember });
}

/** Finishes same-tab sign-in once per panel mount, retaining every exchanged key. */
export function useFinishSignIn(session: AssistantSession) {
  const { error, showError } = useSignInError();
  const completion = useRef<Promise<void> | null>(null);
  useEffect(() => {
    async function finish() {
      const remember = sessionStorage.getItem(REMEMBER_SIGN_IN) === 'true';
      sessionStorage.removeItem(REMEMBER_SIGN_IN);
      const key = await finishSignInInThisTab();
      if (key) await acceptKey(session, key, remember);
    }
    completion.current ??= finish().catch(showError);
  }, [session, showError]);
  return error;
}

/** Starts and cancels sign-in, showing failures without exposing credentials. */
export function useSignIn(
  session: AssistantSession,
  limits: SignInLimits,
  remember: boolean,
  save: () => Promise<boolean>,
) {
  const { error, setError, showError } = useSignInError();
  const [waiting, setWaiting] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const cancel = () => {
    pending.current?.abort();
    pending.current = null;
    setWaiting(false);
  };
  async function signIn() {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setError(undefined);
    setWaiting(true);
    try {
      const key = await signInWithPopup(limits, controller.signal);
      setWaiting(false);
      await acceptKey(session, key, remember);
    } catch (cause) {
      if (!controller.signal.aborted) showError(cause);
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setWaiting(false);
      }
    }
  }
  async function sameTab() {
    cancel();
    setError(undefined);
    try {
      if (!(await save())) {
        setError(
          "The chart could not be saved, so this tab can't leave yet. Use the OpenRouter window instead.",
        );
        return;
      }
      sessionStorage.setItem(REMEMBER_SIGN_IN, String(remember));
      await signInInThisTab(limits, location.href);
    } catch (cause) {
      sessionStorage.removeItem(REMEMBER_SIGN_IN);
      showError(cause);
    }
  }
  return { waiting, error, cancel, signIn, sameTab };
}
