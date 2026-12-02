/** Owns cancellable connect UI and finishes same-tab callbacks on their original surface. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { OpenDataKeyLine } from '../assistant/keys/vault';
import {
  CONNECT_CALLBACK,
  CONNECT_RESUME,
  CONNECT_SESSION,
  ConnectError,
  type ConnectedOpenData,
  ConnectPopupBlockedError,
  connectInPopup,
  connectInThisTab,
  finishConnectInThisTab,
} from './connect';
import type { FindDataRequest } from './request';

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
      const request = value.request;
      if (
        request &&
        typeof request === 'object' &&
        'question' in request &&
        typeof request.question === 'string' &&
        'dataset' in request &&
        typeof request.dataset === 'string' &&
        'summary' in request
      ) {
        // Check the saved summary before passing it back to the session and tools.
        const summary = request.summary;
        if (isSummary(summary))
          return {
            surface: 'chart',
            chartId: value.chartId,
            request: { question: request.question, dataset: request.dataset, summary },
          };
      }
    }
  }
  throw new ConnectError('The saved OpenData request could not be read. Start again.');
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function isSummary(value: unknown): value is FindDataRequest['summary'] {
  if (!isRecord(value)) return false;
  const requiredText = ['ref', 'name', 'provider', 'slug', 'pageUrl'];
  const optionalText = [
    'description',
    'descriptionLayman',
    'temporalGranularity',
    'geographicScope',
    'agency',
    'period',
    'lastUpdated',
  ];
  return (
    requiredText.every((field) => typeof value[field] === 'string') &&
    optionalText.every((field) => value[field] === undefined || typeof value[field] === 'string') &&
    (value.rows === undefined || (typeof value.rows === 'number' && Number.isFinite(value.rows))) &&
    Array.isArray(value.limitations) &&
    value.limitations.every((item) => typeof item === 'string') &&
    Array.isArray(value.views) &&
    value.views.every((item) => typeof item === 'string') &&
    Array.isArray(value.columns) &&
    value.columns.every(
      (column) =>
        isRecord(column) &&
        typeof column.name === 'string' &&
        typeof column.type === 'string' &&
        (column.description === undefined || typeof column.description === 'string') &&
        Array.isArray(column.sampleValues),
    )
  );
}

interface ConnectOptions {
  resume?: ConnectResume;
  save?(): Promise<boolean>;
  onConnected(resume?: ConnectResume): void | Promise<void>;
  onReturn?(resume: ConnectResume): void;
}

export function useConnectOpenData(options: ConnectOptions) {
  const latest = useRef(options);
  latest.current = options;
  const [line, setLine] = useState<OpenDataKeyLine | null>(null);
  const [error, setError] = useState<string>();
  const [blocked, setBlocked] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const completion = useRef<Promise<void> | null>(null);
  const showError = useCallback(async (cause: unknown) => {
    if (cause instanceof DOMException && cause.name === 'AbortError') return;
    const { KeyStorageError } = await import('../assistant/keys/vault');
    if (
      !(
        cause instanceof ConnectError ||
        cause instanceof KeyStorageError ||
        cause instanceof TypeError ||
        cause instanceof DOMException
      )
    ) {
      console.error('OpenData connection failed unexpectedly.', {
        errorClass: cause instanceof Error ? cause.name : typeof cause,
      });
    }
    setError(
      cause instanceof ConnectError || cause instanceof KeyStorageError
        ? cause.message
        : 'OpenData could not connect. Try again.',
    );
  }, []);
  const accept = useCallback(
    async (result: ConnectedOpenData, resume?: ConnectResume) => {
      const { keepOpenDataKey, rememberAllowed, KeyStorageError } = await import(
        '../assistant/keys/vault'
      );
      const remember = rememberAllowed(location.hostname);
      let kept: OpenDataKeyLine;
      try {
        kept = await keepOpenDataKey(result.key, { remember, email: result.email });
      } catch (cause) {
        if (!(cause instanceof KeyStorageError)) throw cause;
        kept = await keepOpenDataKey(result.key, { remember: false, email: result.email });
        await showError(cause);
      }
      setLine(kept);
      await latest.current.onConnected(resume);
    },
    [showError],
  );
  useEffect(() => {
    async function finish() {
      if (sessionStorage.getItem(CONNECT_CALLBACK) === null) {
        setLine(await (await import('../assistant/keys/vault')).getOpenDataKey());
        return;
      }
      const saved = sessionStorage.getItem(CONNECT_RESUME);
      sessionStorage.removeItem(CONNECT_RESUME);
      try {
        const resume = saved ? readResume(saved) : undefined;
        if (resume) latest.current.onReturn?.(resume);
        const result = await finishConnectInThisTab();
        if (result) await accept(result, resume);
      } finally {
        sessionStorage.removeItem(CONNECT_SESSION);
        sessionStorage.removeItem(CONNECT_CALLBACK);
      }
    }
    completion.current ??= finish().catch(showError);
    return () => controller.current?.abort();
  }, [accept, showError]);

  const cancel = () => {
    controller.current?.abort();
    controller.current = null;
    setWaiting(false);
  };
  async function start() {
    cancel();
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
      if (controller.current === pending) {
        controller.current = null;
        setWaiting(false);
      }
    }
  }
  async function sameTab() {
    cancel();
    setError(undefined);
    try {
      if (latest.current.save && !(await latest.current.save()))
        throw new ConnectError('The chart could not be saved. Try connecting in the popup again.');
      if (latest.current.resume)
        sessionStorage.setItem(CONNECT_RESUME, JSON.stringify(latest.current.resume));
      await connectInThisTab(location.href);
    } catch (cause) {
      sessionStorage.removeItem(CONNECT_RESUME);
      sessionStorage.removeItem(CONNECT_SESSION);
      await showError(cause);
    }
  }
  async function disconnect() {
    setError(undefined);
    try {
      await (await import('../assistant/keys/vault')).forgetOpenDataKey();
      setLine(null);
    } catch (cause) {
      await showError(cause);
    }
  }
  return {
    line,
    error,
    waiting,
    blocked,
    start,
    cancel,
    sameTab,
    disconnect,
    refresh: async () => setLine(await (await import('../assistant/keys/vault')).getOpenDataKey()),
  };
}
