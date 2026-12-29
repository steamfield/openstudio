/** Owns cancellable OpenData connections and finishes redirects on their original surface. */
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { useKeyScope } from '../assistant/keys/use-key-scope';
import type { OpenDataKeyLine } from '../assistant/keys/vault';
import { readSessionItem, removeSessionItem } from '../shared/session-storage';
import {
  ConnectDeniedError,
  ConnectError,
  type ConnectedOpenData,
  ConnectPopupBlockedError,
  connectInPopup,
  connectInThisTab,
  finishConnectInThisTab,
  token,
} from './connect';
import {
  beginAttempt,
  type ConnectAttempt,
  type ConnectResume,
  readResume,
  resumeAttempt,
} from './connect-attempt';
import { CONNECT_CALLBACK, CONNECT_RESUME, CONNECT_SESSION } from './connect-names';

/** The question retained during a connection. */
export type { ConnectResume } from './connect-attempt';

function metadataFor(kept: OpenDataKeyLine | null): OpenDataKeyLine | null {
  if (!kept) return null;
  const { label, remembered, email } = kept;
  return { label, remembered, ...(email === undefined ? {} : { email }) };
}

interface ConnectOptions {
  resume?: ConnectResume;
  returnHash?: string;
  save?(): Promise<boolean>;
  onConnected(resume?: ConnectResume): void | Promise<void>;
  onReturn?(resume: ConnectResume): void;
}

/** Connects a key for the current draft and exposes only its masked metadata.
 * @throws Error when called outside StoreProvider.
 */
export function useConnectOpenData(options: ConnectOptions) {
  const scope = useKeyScope();
  const mounted = useRef(true);
  const latest = useRef(options);
  latest.current = options;
  const [line, setLine] = useState<OpenDataKeyLine | null>(null);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [success, setSuccess] = useState<string>();
  const [finishing, setFinishing] = useState(() => readSessionItem(CONNECT_CALLBACK) !== null);
  const [blocked, setBlocked] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const active = useRef<ConnectAttempt | null>(null);
  const showError = useCallback(async (cause: unknown, attempt?: ConnectAttempt) => {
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
  }, []);

  async function accept(
    attempt: ConnectAttempt,
    connection: ConnectedOpenData,
    resume?: ConnectResume,
    remember?: boolean,
  ) {
    const { keepConnectedKey } = await import('./connect-keys');
    await attempt.verify();
    if (!attempt.current()) return;
    const saved = await keepConnectedKey(connection.key, connection.email, attempt, remember);
    if (!attempt.current()) return;
    setWaiting(false);
    setLine(metadataFor(saved.kept));
    setNotice(saved.notice);
    if (saved.refusal) setError(saved.refusal.message);
    if (!saved.notice)
      setSuccess(
        connection.email ? `Connected to OpenData as ${connection.email}` : 'Connected to OpenData',
      );
    await latest.current.onConnected(resume);
  }

  const refresh = useCallback(async () => {
    try {
      const kept = await (await import('./connect-keys')).readConnectedKey();
      if (mounted.current && !active.current) setLine(metadataFor(kept));
    } catch (cause) {
      await showError(cause);
    }
  }, [showError]);

  const finish = useEffectEvent(async () => {
    const saved = readSessionItem(CONNECT_RESUME);
    removeSessionItem(CONNECT_RESUME);
    if (!finishing) {
      removeSessionItem(CONNECT_SESSION);
      return refresh();
    }
    let resume: ConnectResume | undefined;
    let resumeError: unknown;
    try {
      const connection = await finishConnectInThisTab(async (identity, state) => {
        const attempt = resumeAttempt(scope, identity, state);
        active.current = attempt;
        await attempt.verify();
        try {
          if (saved) resume = readResume(saved, attempt.identity.chartId);
        } catch (cause) {
          resumeError = cause;
        }
        if (resume) latest.current.onReturn?.(resume);
        return attempt.signal;
      });
      const attempt = active.current;
      if (connection && attempt) await accept(attempt, connection, resume);
      if (resumeError && attempt?.current()) await showError(resumeError, attempt);
    } catch (cause) {
      await showError(cause, active.current ?? undefined);
    } finally {
      active.current = null;
      if (mounted.current) setFinishing(false);
    }
  });
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current?.controller.abort();
    };
  }, []);
  useEffect(() => {
    void finish();
  }, []);

  const clearStatus = useCallback(() => {
    setError(undefined);
    setNotice(undefined);
    setSuccess(undefined);
    setBlocked(false);
  }, []);
  const cancel = useCallback(() => {
    active.current?.controller.abort();
    active.current = null;
    setWaiting(false);
  }, []);
  async function run(action: (attempt: ConnectAttempt) => Promise<void>, popup = false) {
    if (finishing) return;
    cancel();
    clearStatus();
    let attempt: ConnectAttempt | undefined;
    try {
      attempt = beginAttempt(scope, token(), Date.now());
      active.current = attempt;
      setWaiting(popup);
      await action(attempt);
    } catch (cause) {
      if (attempt?.signal.aborted) return;
      if (cause instanceof ConnectPopupBlockedError) setBlocked(true);
      await showError(cause, attempt);
    } finally {
      if (mounted.current && active.current === attempt) {
        active.current = null;
        setWaiting(false);
      }
    }
  }
  function start() {
    return run(async (attempt) => {
      const connection = await connectInPopup(attempt.signal, attempt);
      if (attempt.current()) await accept(attempt, connection, options.resume);
    }, true);
  }
  function pasteKey(key: string, remember: boolean) {
    return run((attempt) => accept(attempt, { key, email: '' }, options.resume, remember));
  }
  function sameTab() {
    return run(async (attempt) => {
      if (options.save && !(await options.save()))
        throw new ConnectError('The chart could not be saved. Try connecting in the popup again.');
      if (!attempt.current()) return;
      try {
        const destination = new URL(location.href);
        if (options.returnHash) destination.hash = options.returnHash;
        await connectInThisTab(destination.href, attempt, options.resume);
      } catch (cause) {
        if (active.current === attempt) {
          removeSessionItem(CONNECT_RESUME);
          removeSessionItem(CONNECT_SESSION);
        }
        throw cause;
      }
    });
  }
  async function disconnect() {
    cancel();
    clearStatus();
    const { forgetConnectedKey, storageRefusal } = await import('./connect-keys');
    try {
      await forgetConnectedKey();
      if (mounted.current) setLine(null);
      return true;
    } catch (cause) {
      if (storageRefusal(cause) === undefined)
        console.error('OpenData disconnect failed unexpectedly.', {
          errorClass: cause instanceof Error ? cause.name : typeof cause,
        });
      if (mounted.current)
        setError(
          'OpenStudio couldn’t forget the OpenData key. Try again or clear this site’s data.',
        );
      return false;
    }
  }
  return {
    line,
    error,
    notice,
    success,
    finishing,
    waiting,
    blocked,
    start,
    cancel,
    sameTab,
    disconnect,
    clearStatus,
    refresh,
    pasteKey,
  };
}
