/** Consumes the single-use same-tab handoff on the originating surface. */
import { type RefObject, useEffect, useEffectEvent, useRef, useState } from 'react';
import type { useKeyScope } from '../assistant/keys/use-key-scope';
import { readSessionItem, removeSessionItem } from '../shared/session-storage';
import { type ConnectedOpenData, finishConnectInThisTab } from './connect';
import {
  type ConnectAttempt,
  type ConnectResume,
  readResume,
  resumeAttempt,
} from './connect-attempt';
import { CONNECT_CALLBACK, CONNECT_RESUME, CONNECT_SESSION } from './connect-names';

interface ReturnOptions {
  scope: ReturnType<typeof useKeyScope>;
  mounted: RefObject<boolean>;
  active: RefObject<ConnectAttempt | null>;
  refresh(): Promise<void>;
  accept(
    attempt: ConnectAttempt,
    connection: ConnectedOpenData,
    resume?: ConnectResume,
  ): Promise<void>;
  onReturn?(resume: ConnectResume): ConnectResume | undefined;
  showError(cause: unknown, attempt?: ConnectAttempt): Promise<void>;
}

/** Restores the saved question independently of the verified code exchange. */
export function useConnectReturn({
  scope,
  mounted,
  active,
  refresh,
  accept,
  onReturn,
  showError,
}: ReturnOptions) {
  const retrySearch = useRef<ConnectResume | undefined>(undefined);
  const [finishing, setFinishing] = useState(() => readSessionItem(CONNECT_CALLBACK) !== null);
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
        try {
          if (saved) resume = readResume(saved, attempt.identity.chartId);
        } catch (cause) {
          resumeError = cause;
        }
        // The saved identity matched. Keep its question private until this attempt or
        // a fresh connection verifies the member. Never reuse the returned code.
        if (resume?.surface === 'search') retrySearch.current = resume;
        await attempt.verify();
        retrySearch.current = undefined;
        if (resume && onReturn) resume = onReturn(resume);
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
  useEffect(() => {
    void finish();
  }, []);

  return { finishing, retrySearch };
}
