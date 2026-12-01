/** Owns one cancellable OpenRouter sign-in and completes same-tab callbacks. */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AssistantSession } from './assistant-session';
import {
  finishSignInInThisTab,
  PopupBlockedError,
  SignInError,
  type SignInLimits,
  signInInThisTab,
  signInWithPopup,
} from './keys/openrouter-pkce';

const REMEMBER_SIGN_IN = 'openstudio-openrouter-remember';

/** Starts and cancels sign-in, showing expected failures without exposing credentials. */
export function useSignIn(
  session: AssistantSession,
  limits: SignInLimits,
  remember: boolean,
  save: () => Promise<boolean>,
) {
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string>();
  const pending = useRef<AbortController | null>(null);
  const showError = useCallback((cause: unknown) => {
    if (cause instanceof PopupBlockedError || cause instanceof SignInError) setError(cause.message);
    else if (cause instanceof TypeError || cause instanceof DOMException) {
      setError('OpenRouter sign-in could not finish. Start sign-in again.');
    } else throw cause;
  }, []);
  useEffect(() => {
    let active = true;
    async function finish() {
      const remembered = sessionStorage.getItem(REMEMBER_SIGN_IN) === 'true';
      sessionStorage.removeItem(REMEMBER_SIGN_IN);
      const key = await finishSignInInThisTab();
      if (key && active)
        await session.connect({ provider: 'openrouter', key, remember: remembered });
    }
    void finish().catch((cause: unknown) => {
      if (active) showError(cause);
    });
    return () => {
      active = false;
      pending.current?.abort();
    };
  }, [session, showError]);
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
      if (!controller.signal.aborted) {
        setWaiting(false);
        await session.connect({ provider: 'openrouter', key, remember });
      }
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
        setError('The chart could not be saved. Save it before signing in in this tab.');
        return;
      }
      sessionStorage.setItem(REMEMBER_SIGN_IN, String(remember));
      await signInInThisTab(limits, location.href);
    } catch (cause) {
      showError(cause);
    }
  }
  return { waiting, error, cancel, signIn, sameTab };
}
