/** Reports this tab to the local server and follows open requests addressed to it. */
import { StoreFolderChangedError } from '@openstudio/library/errors';
import type { StoreToken } from '@openstudio/library/http-store';
import { onChartOpen, onFolderChanged } from './library-events';

const tab = crypto.randomUUID();

interface PresenceReport {
  chart: string | null;
  visible: boolean;
  keepalive: boolean;
  sequence: number;
}

export function startPresence(options: {
  token: StoreToken;
  fetch: typeof globalThis.fetch;
  chart(): string | null;
  open(id: string): void;
}): { report(): void; stop(): void } {
  let active = true;
  let warned = false;
  let sequence = 0;
  let queued: PresenceReport | null = null;
  let sending = false;
  let requestController: AbortController | null = null;
  let withdrawal: Promise<void> | null = null;

  async function send(report: PresenceReport, signal?: AbortSignal): Promise<void> {
    try {
      const body = JSON.stringify({ tab, chart: report.chart, visible: report.visible });
      const rejected = options.token.currentToken();
      const put = (token: string) =>
        options.fetch('/_studio/v1/presence', {
          method: 'PUT',
          headers: { 'content-type': 'application/json', 'X-OpenStudio-Token': token },
          body,
          keepalive: report.keepalive,
          ...(signal ? { signal } : {}),
        });
      let response = await put(rejected);
      if (response.status === 403 && !report.keepalive) {
        // A newer route, visibility report or withdrawal supersedes this snapshot.
        if (report.sequence !== sequence || signal?.aborted) return;
        const refreshed = await options.token.refreshToken(rejected, signal);
        if (report.sequence !== sequence || signal?.aborted) return;
        // The server no longer gives this tab a token, so every later report would be refused
        // and count toward the wrong-token limit; a withdrawal would be refused the same way.
        if (refreshed === null) {
          halt();
          return;
        }
        response = await put(refreshed);
      }
      if (!response.ok)
        throw new Error(`OpenStudio presence request failed (HTTP ${response.status}).`);
      warned = false;
    } catch (error) {
      if (signal?.aborted || error instanceof StoreFolderChangedError) return;
      if (!warned) console.warn('Could not report this editor tab to OpenStudio.', error);
      warned = true;
    }
  }

  async function drain(): Promise<void> {
    if (sending) return;
    sending = true;
    try {
      while (active && queued) {
        // A restored page must not overtake an outstanding keepalive withdrawal.
        const pending = withdrawal;
        if (pending) {
          await pending;
          if (withdrawal === pending) withdrawal = null;
          continue;
        }
        const next = queued;
        queued = null;
        const controller = new AbortController();
        requestController = controller;
        await send(next, controller.signal);
        if (requestController === controller) requestController = null;
      }
    } finally {
      sending = false;
    }
  }

  const report = () => {
    if (!active) return;
    queued = {
      chart: options.chart(),
      visible: document.visibilityState === 'visible',
      keepalive: false,
      sequence: ++sequence,
    };
    void drain();
  };
  function withdraw() {
    queued = null;
    requestController?.abort();
    // Unload cannot wait for the normal queue. Abort its request and send the withdrawal
    // immediately with keepalive; the sequence also prevents an old refusal from retrying.
    const report = { chart: null, visible: false, keepalive: true, sequence: ++sequence };
    withdrawal = withdrawal ? withdrawal.then(() => send(report)) : send(report);
  }
  const pagehide = () => {
    if (active) withdraw();
  };
  const interval = setInterval(() => {
    if (document.visibilityState === 'visible') report();
  }, 20_000);
  const stopOpen = onChartOpen((id, target) => {
    if (active && target === tab) options.open(id);
  });
  const stopFolder = onFolderChanged(stop);
  document.addEventListener('visibilitychange', report);
  window.addEventListener('pagehide', pagehide);
  window.addEventListener('pageshow', report);
  function stop() {
    if (!active) return;
    withdraw();
    halt();
  }
  function halt() {
    if (!active) return;
    active = false;
    clearInterval(interval);
    stopOpen();
    stopFolder();
    document.removeEventListener('visibilitychange', report);
    window.removeEventListener('pagehide', pagehide);
    window.removeEventListener('pageshow', report);
  }
  report();
  return { report, stop };
}
