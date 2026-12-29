/** Owns cancellable OpenData connections and finishes redirects on their original surface. */
import { useCallback, useLayoutEffect, useRef } from 'react';
import { useKeyScope } from '../assistant/keys/use-key-scope';
import { removeSessionItem } from '../shared/session-storage';
import {
  ConnectError,
  type ConnectedOpenData,
  ConnectPopupBlockedError,
  connectInPopup,
  connectInThisTab,
  token,
} from './connect';
import { beginAttempt, type ConnectAttempt, type ConnectResume } from './connect-attempt';
import { CONNECT_RESUME, CONNECT_SESSION } from './connect-names';
import { useConnectReturn } from './useConnectReturn';
import { useConnectStatus } from './useConnectStatus';

/** The question retained during a connection. */
export type { ConnectResume } from './connect-attempt';

interface ConnectOptions {
  resume?: ConnectResume;
  returnHash?: string;
  save?(): Promise<boolean>;
  onConnected(resume?: ConnectResume): void | Promise<void>;
  onReturn?(resume: ConnectResume): ConnectResume | undefined;
}

/** Connects a key for the current draft and exposes only its masked metadata.
 * @throws Error when called outside StoreProvider.
 */
export function useConnectOpenData(options: ConnectOptions) {
  const scope = useKeyScope();
  const mounted = useRef(true);
  const latest = useRef(options);
  latest.current = options;
  const active = useRef<ConnectAttempt | null>(null);
  const {
    status,
    updateLine,
    setWaiting,
    setError,
    setNotice,
    setBlocked,
    setSuccess,
    clearStatus,
    showError,
  } = useConnectStatus(mounted);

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
    updateLine(saved.kept);
    setNotice(saved.notice);
    if (saved.refusal) setError(saved.refusal.message);
    if (!saved.notice)
      setSuccess(
        connection.email ? `Connected to OpenData as ${connection.email}` : 'Connected to OpenData',
      );
    const retry = retrySearch.current;
    retrySearch.current = undefined;
    if (retry && resume?.surface === 'search' && !resume.question && scope?.current(true))
      resume = retry;
    await latest.current.onConnected(resume);
  }

  const refresh = useCallback(async () => {
    try {
      const kept = await (await import('./connect-keys')).readConnectedKey();
      if (mounted.current && !active.current) updateLine(kept);
    } catch (cause) {
      await showError(cause);
    }
  }, [showError, updateLine]);

  const { finishing, retrySearch } = useConnectReturn({
    scope,
    mounted,
    active,
    refresh,
    accept,
    onReturn: options.onReturn,
    showError,
  });
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current?.controller.abort();
    };
  }, []);
  const cancel = useCallback(() => {
    active.current?.controller.abort();
    active.current = null;
    setWaiting(false);
  }, [setWaiting]);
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
      if (mounted.current) updateLine(null);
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
    ...status,
    finishing,
    start,
    cancel,
    sameTab,
    disconnect,
    clearStatus,
    refresh,
    pasteKey,
  };
}
