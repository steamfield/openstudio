/** Loads the demo's pending access requests and records an admin's decisions on them. */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type AccessDecision,
  type AccessRequest,
  AccountError,
  type AccountsApi,
} from '../accounts/api';
import { adminFailure } from './admin-failure';

const STALE_DECISION =
  'Someone already decided this request, or it was deleted. The list now shows what is still pending.';

/** Where the request list stands. */
export type RequestList =
  | { status: 'loading' }
  | { status: 'failed'; message: string }
  | { status: 'ready'; requests: AccessRequest[] };

/** The sentence an admin reads after deciding one request. */
export function decisionSentence(request: AccessRequest, decision: AccessDecision): string {
  return decision === 'approve'
    ? `Approved ${request.name}. They can create an account from their private request page.`
    : `Declined ${request.name}.`;
}

/**
 * A refusal that means the row on screen is out of date: someone else decided the request,
 * or it was deleted. The list is read again so the row goes away.
 */
function isStaleDecision(cause: unknown): boolean {
  return cause instanceof AccountError && (cause.code === 'conflict' || cause.code === 'not_found');
}

/** Owns the list, the rows being decided and the last decision's outcome. */
export function useAccessRequests(api: AccountsApi) {
  const [list, setList] = useState<RequestList>({ status: 'loading' });
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [outcome, setOutcome] = useState<{ tone: 'done' | 'failed'; message: string } | null>(null);
  const current = useRef<AbortController | null>(null);

  const reload = useCallback(() => {
    current.current?.abort();
    const load = new AbortController();
    current.current = load;
    setList((previous) => (previous.status === 'ready' ? previous : { status: 'loading' }));
    void api.listAccessRequests().then(
      (requests) => {
        if (!load.signal.aborted) setList({ status: 'ready', requests });
      },
      (cause: unknown) => {
        if (!load.signal.aborted) setList({ status: 'failed', message: adminFailure(cause) });
      },
    );
  }, [api]);

  useEffect(() => {
    reload();
    return () => current.current?.abort();
  }, [reload]);

  const mark = (ids: string[], deciding: boolean) =>
    setBusy((previous) => {
      const next = new Set(previous);
      for (const id of ids) {
        if (deciding) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  /** Sends one decision per request in order, stopping at the first refusal. */
  const decide = async (requests: AccessRequest[], decision: AccessDecision) => {
    const ids = requests.map(({ id }) => id);
    mark(ids, true);
    setOutcome(null);
    let decidedCount = 0;
    try {
      for (const request of requests) {
        await api.decideAccessRequest(request.id, decision);
        decidedCount += 1;
      }
      const [only] = requests;
      setOutcome({
        tone: 'done',
        message:
          requests.length === 1 && only
            ? decisionSentence(only, decision)
            : `Declined ${requests.length} requests.`,
      });
    } catch (cause) {
      const problem = isStaleDecision(cause) ? STALE_DECISION : adminFailure(cause);
      setOutcome({
        tone: 'failed',
        message: decidedCount
          ? `Declined ${decidedCount} of ${requests.length} requests. ${problem}`
          : problem,
      });
      // Nothing changed on the server, so the rows on screen are still right and stay pressable.
      if (!isStaleDecision(cause) && decidedCount === 0) return;
    } finally {
      mark(ids, false);
    }
    reload();
  };

  return { list, busy, outcome, reload, decide };
}
