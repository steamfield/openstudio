/** Owns cancellable OpenRouter sign-in and completes callbacks at panel level. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useEditor } from '../editor/EditorProvider';
import { FIND_DATA_RESUME_KEY, isFindDataRequest } from '../opendata/request';
import { readSessionItem, removeSessionItem } from '../shared/session-storage';
import type { AssistantSession } from './assistant-session';
import { announceKeyChange } from './key-present';
import { OPENROUTER_CALLBACK_KEY } from './keys/openrouter-names';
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
  let rememberError: string | undefined;
  if (remember) {
    try {
      await keepKey('openrouter', key, { remember: true, hostname: location.hostname });
    } catch (cause) {
      if (!(cause instanceof KeyStorageError)) throw cause;
      rememberError = cause.message;
      remember = false;
    }
  }
  // Retain the exchanged key even if a chart change disposes this session during sign-in.
  if (!remember) await keepKey('openrouter', key, { remember: false, hostname: location.hostname });
  announceKeyChange(!remember);
  await session.connect({ provider: 'openrouter', key, remember });
  return rememberError;
}

/** Finishes same-tab sign-in once per panel mount, retaining every exchanged key. */
export function useFinishSignIn(session: AssistantSession, connected: boolean) {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { chartId } = useEditor();
  const { error, setError, showError } = useSignInError();
  const [rememberError, setRememberError] = useState<string>();
  const [finishing, setFinishing] = useState(
    () => readSessionItem(OPENROUTER_CALLBACK_KEY) !== null,
  );
  const completion = useRef<Promise<void> | null>(null);
  useEffect(() => {
    if (connected) setError(undefined);
  }, [connected, setError]);
  const clearError = () => {
    setError(undefined);
    setRememberError(undefined);
  };
  useEffect(() => {
    async function finish() {
      if (readSessionItem(OPENROUTER_CALLBACK_KEY) === null) {
        removeSessionItem(FIND_DATA_RESUME_KEY);
        return;
      }
      const savedRequest = readSessionItem(FIND_DATA_RESUME_KEY);
      removeSessionItem(FIND_DATA_RESUME_KEY);
      const remember = readSessionItem(REMEMBER_SIGN_IN) === 'true';
      removeSessionItem(REMEMBER_SIGN_IN);
      let requestError: unknown;
      try {
        if (savedRequest) {
          let saved: unknown;
          try {
            saved = JSON.parse(savedRequest);
          } catch (cause) {
            throw new SignInError(
              'The saved data request could not be read. Choose the dataset again.',
              { cause },
            );
          }
          if (
            !saved ||
            typeof saved !== 'object' ||
            !('chartId' in saved) ||
            typeof saved.chartId !== 'string' ||
            !('request' in saved) ||
            !isFindDataRequest(saved.request)
          )
            throw new SignInError(
              'The saved data request could not be read. Choose the dataset again.',
            );
          if (saved.chartId === chartId && mounted.current) session.findData(saved.request);
        }
      } catch (cause) {
        requestError = cause;
      }
      // Exchange even an unrestorable request's code so its single-use key is retained.
      const key = await finishSignInInThisTab();
      if (key) {
        const refusal = await acceptKey(session, key, remember);
        if (!mounted.current) return;
        setRememberError(refusal);
      }
      if (requestError) throw requestError;
    }
    completion.current ??= finish()
      .catch((cause) => {
        if (mounted.current) showError(cause);
      })
      .finally(() => {
        if (mounted.current) setFinishing(false);
      });
  }, [session, showError, chartId]);
  return { finishing, error: rememberError ?? error, clearError, setRememberError };
}

/** Starts and cancels sign-in, showing failures without exposing credentials. */
export function useSignIn(
  session: AssistantSession,
  limits: SignInLimits,
  remember: boolean,
  save: () => Promise<boolean>,
  onStart: () => void,
  onRememberError: (message: string | undefined) => void,
) {
  const { chartId } = useEditor();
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
    onStart();
    setWaiting(true);
    try {
      const key = await signInWithPopup(limits, controller.signal);
      setWaiting(false);
      onRememberError(await acceptKey(session, key, remember));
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
    onStart();
    try {
      if (!(await save())) {
        setError(
          "The chart could not be saved, so this tab can't leave yet. Use the OpenRouter window instead.",
        );
        return;
      }
      const request = session.view().findData?.request;
      if (request)
        sessionStorage.setItem(FIND_DATA_RESUME_KEY, JSON.stringify({ chartId, request }));
      else removeSessionItem(FIND_DATA_RESUME_KEY);
      sessionStorage.setItem(REMEMBER_SIGN_IN, String(remember));
      await signInInThisTab(limits, location.href);
    } catch (cause) {
      removeSessionItem(REMEMBER_SIGN_IN);
      removeSessionItem(FIND_DATA_RESUME_KEY);
      showError(cause);
    }
  }
  return { waiting, error, cancel, signIn, sameTab };
}
