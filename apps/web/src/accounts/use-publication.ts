/**
 * Follows one chart's publication on an accounts server: the status the server last reported,
 * reloaded on request and replaced by the status a publish or takedown returns.
 */
import type { PublishStatus } from '@openstudio/library/publishing';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AccountsApi } from './api';
import { useAccountsApi } from './use-account';

/** The accounts client's publishing requests. */
export type PublishingClient = AccountsApi['publishing'];

/** What the editor knows about a chart's publication. */
export type PublicationState =
  | { status: 'unavailable' }
  | { status: 'loading' }
  | { status: 'failed'; error: unknown }
  | { status: 'ready'; publication: PublishStatus };

/** A chart's publication state with the client and the ways to refresh it. */
export interface PublicationHandle {
  /** The server's publishing requests, or null outside accounts mode. */
  client: PublishingClient | null;
  state: PublicationState;
  /** Asks the server again; a slower earlier answer is then ignored. */
  reload(): void;
  /** Shows a status a publish or takedown for `chartId` returned, unless the chart has changed. */
  accept(chartId: string, publication: PublishStatus): void;
}

/**
 * Loads `chartId`'s publication from the signed-in server and drops answers that arrive after
 * the chart, the client or a newer request replaced the one they answer.
 * @throws Error when called outside StoreProvider.
 */
export function usePublication(chartId: string): PublicationHandle {
  const api = useAccountsApi();
  const client = api?.publishing ?? null;
  const [state, setState] = useState<PublicationState>({
    status: client ? 'loading' : 'unavailable',
  });
  const request = useRef(0);
  const current = useRef(chartId);
  current.current = chartId;
  const load = useCallback(() => {
    const asked = ++request.current;
    if (!client) {
      setState({ status: 'unavailable' });
      return;
    }
    void client.status(chartId).then(
      (publication) => {
        if (asked === request.current) setState({ status: 'ready', publication });
      },
      (error: unknown) => {
        if (asked === request.current) setState({ status: 'failed', error });
      },
    );
  }, [client, chartId]);
  useEffect(() => {
    load();
    return () => {
      // Answers for a chart or client this hook no longer shows are ignored.
      request.current++;
    };
  }, [load]);
  const accept = useCallback((forChart: string, publication: PublishStatus) => {
    if (forChart !== current.current) return;
    request.current++;
    setState({ status: 'ready', publication });
  }, []);
  return { client, state, reload: load, accept };
}
