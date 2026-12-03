/** Owns cancellable connect UI and finishes same-tab callbacks on their original surface. */

import { useCallback, useEffect, useRef, useState } from 'react';
import { formatAppRoute } from '../app/routes';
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
} from './connect';
import { CONNECT_CALLBACK, CONNECT_RESUME, CONNECT_SESSION } from './connect-names';
import { type FindDataRequest, isFindDataRequest } from './request';

export type ConnectResume =
  | { surface: 'chart'; chartId: string; request: FindDataRequest }
  | { surface: 'search'; question: string };

function readResume(text: string): ConnectResume {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (cause) {
    throw new ConnectError('The saved OpenData request could not be read. Start again.', { cause });
  }
  if (value && typeof value === 'object' && 'surface' in value) {
    if (value.surface === 'search' && 'question' in value && typeof value.question === 'string')
      return { surface: 'search', question: value.question };
    if (
      value.surface === 'chart' &&
      'chartId' in value &&
      typeof value.chartId === 'string' &&
      'request' in value
    ) {
      if (isFindDataRequest(value.request))
        return { surface: 'chart', chartId: value.chartId, request: value.request };
    }
  }
  throw new ConnectError('The saved OpenData request could not be read. Start again.');
}
function metadataFor(kept: OpenDataKeyLine | null): OpenDataKeyLine | null {
  if (!kept) return null;
  const { label, remembered, email } = kept;
  return { label, remembered, ...(email === undefined ? {} : { email }) };
}

interface ConnectOptions {
  resume?: ConnectResume;
  save?(): Promise<boolean>;
  onConnected(resume?: ConnectResume): void | Promise<void>;
  onReturn?(resume: ConnectResume): void;
}

export function useConnectOpenData(options: ConnectOptions) {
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
  const controller = useRef<AbortController | null>(null);
  const completion = useRef<Promise<void> | null>(null);
  const showError = useCallback(async (cause: unknown) => {
    if (!mounted.current || (cause instanceof DOMException && cause.name === 'AbortError')) return;
    if (cause instanceof ConnectDeniedError) {
      setNotice(cause.message);
      setError(undefined);
      return;
    }
    const refusal = (await import('./connect-keys')).storageRefusal(cause);
    if (!mounted.current) return;
    if (
      !(
        cause instanceof ConnectError ||
        refusal !== undefined ||
        cause instanceof TypeError ||
        cause instanceof DOMException
      )
    ) {
      console.error('OpenData connection failed unexpectedly.', {
        errorClass: cause instanceof Error ? cause.name : typeof cause,
      });
    }
    setError(
      cause instanceof ConnectError
        ? cause.message
        : (refusal ?? 'OpenData could not connect. Try again.'),
    );
  }, []);
  const accept = useCallback(
    async (result: ConnectedOpenData, resume?: ConnectResume) => {
      const { keepConnectedKey } = await import('./connect-keys');
      const { kept, refusal } = await keepConnectedKey(result.key, result.email);
      if (!mounted.current) return;
      if (refusal) await showError(refusal);
      if (!mounted.current) return;
      setLine(metadataFor(kept));
      setSuccess(
        result.email ? `Connected to OpenData as ${result.email}` : 'Connected to OpenData',
      );
      await latest.current.onConnected(resume);
    },
    [showError],
  );
  useEffect(() => {
    mounted.current = true;
    async function finish() {
      if (readSessionItem(CONNECT_CALLBACK) === null) {
        removeSessionItem(CONNECT_SESSION);
        removeSessionItem(CONNECT_RESUME);
        const kept = await (await import('./connect-keys')).readConnectedKey();
        if (mounted.current) setLine(metadataFor(kept));
        return;
      }
      const saved = readSessionItem(CONNECT_RESUME);
      removeSessionItem(CONNECT_RESUME);
      try {
        let resume: ConnectResume | undefined;
        let resumeError: unknown;
        try {
          resume = saved ? readResume(saved) : undefined;
          if (resume && mounted.current) latest.current.onReturn?.(resume);
        } catch (cause) {
          resumeError = cause;
        }
        // The code is single use. Retain its key even if the request can't be restored.
        const result = await finishConnectInThisTab();
        if (result) await accept(result, resume);
        if (resumeError) await showError(resumeError);
      } finally {
        removeSessionItem(CONNECT_SESSION);
        removeSessionItem(CONNECT_CALLBACK);
        if (mounted.current) setFinishing(false);
      }
    }
    completion.current ??= finish().catch(showError);
    return () => {
      mounted.current = false;
      controller.current?.abort();
    };
  }, [accept, showError]);

  const clearStatus = useCallback(() => {
    setError(undefined);
    setNotice(undefined);
    setSuccess(undefined);
    setBlocked(false);
  }, []);
  const cancel = () => {
    controller.current?.abort();
    controller.current = null;
    setWaiting(false);
  };
  async function start() {
    if (finishing) return;
    cancel();
    setNotice(undefined);
    setSuccess(undefined);
    const pending = new AbortController();
    controller.current = pending;
    setError(undefined);
    setBlocked(false);
    setWaiting(true);
    try {
      const result = await connectInPopup(pending.signal);
      if (!pending.signal.aborted) await accept(result, latest.current.resume);
    } catch (cause) {
      if (!pending.signal.aborted) {
        if (cause instanceof ConnectPopupBlockedError) setBlocked(true);
        await showError(cause);
      }
    } finally {
      if (mounted.current && controller.current === pending) {
        controller.current = null;
        setWaiting(false);
      }
    }
  }
  async function sameTab() {
    if (finishing) return;
    cancel();
    setNotice(undefined);
    setSuccess(undefined);
    setError(undefined);
    try {
      if (latest.current.save && !(await latest.current.save()))
        throw new ConnectError('The chart could not be saved. Try connecting in the popup again.');
      if (latest.current.resume)
        sessionStorage.setItem(CONNECT_RESUME, JSON.stringify(latest.current.resume));
      const destination = new URL(location.href);
      if (latest.current.resume?.surface === 'search')
        destination.hash = formatAppRoute({
          name: 'new',
          view: 'find',
          q: latest.current.resume.question,
        });
      await connectInThisTab(destination.href);
    } catch (cause) {
      removeSessionItem(CONNECT_RESUME);
      removeSessionItem(CONNECT_SESSION);
      await showError(cause);
    }
  }
  async function disconnect() {
    setError(undefined);
    const { forgetConnectedKey, storageRefusal } = await import('./connect-keys');
    try {
      await forgetConnectedKey();
      if (!mounted.current) return true;
      setLine(null);
      setSuccess(undefined);
      return true;
    } catch (cause) {
      if (storageRefusal(cause) === undefined)
        console.error('OpenData disconnect failed unexpectedly.', {
          errorClass: cause instanceof Error ? cause.name : typeof cause,
        });
      if (!mounted.current) return false;
      setError('OpenStudio couldn’t forget the OpenData key. Try again or clear this site’s data.');
      return false;
    }
  }
  const refresh = useCallback(async () => {
    try {
      const kept = await (await import('./connect-keys')).readConnectedKey();
      if (!mounted.current) return;
      setLine(metadataFor(kept));
      if (kept) {
        setError(undefined);
        setNotice(undefined);
        setSuccess(undefined);
      }
    } catch (cause) {
      await showError(cause);
    }
  }, [showError]);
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
  };
}
