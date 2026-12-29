/** Keeps unsaved results reachable from chat and asks before leaving the chart. */
import { useLayoutEffect, useState } from 'react';
import { parseAppRoute } from '../app/routes';
import { guardUnload } from '../app/unload';
import { Button, Dialog } from '../ui';
import type { AssistantSession, FindDataView } from './assistant-session';
import { resultCounts, reviewCopy } from './data-review-copy';

/** Shows a hidden search's progress or the result waiting for the author. */
export function ReviewResult({
  search,
  session,
}: {
  search: FindDataView;
  session: AssistantSession;
}) {
  const { proposal, review, running } = search;
  return (
    <section
      aria-label="OpenData result"
      className="type-body flex shrink-0 flex-col gap-1 border-t border-line p-3 wrap-anywhere"
    >
      {proposal && (
        <>
          <h3 className="type-body-strong">{proposal.proposal.title}</h3>
          <p className="type-caption text-muted">{resultCounts(proposal)}</p>
        </>
      )}
      <p aria-live="polite">
        {running
          ? reviewCopy.searching
          : (review?.reason ?? search.error ?? (proposal ? reviewCopy.ready : 'Search finished.'))}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button autoFocus onPress={session.openReview}>
          {proposal ? 'Review result' : 'View search'}
        </Button>
        <Button variant="text" onPress={session.cancelDataRevision}>
          Discard
        </Button>
      </div>
    </section>
  );
}

/** Protects the in-memory result while the tray is open or closed. */
export function ReviewLeaveGuard({
  chartId,
  session,
}: {
  chartId: string;
  session: AssistantSession;
}) {
  const [leave, setLeave] = useState<() => void>();
  useLayoutEffect(() => {
    const stop = guardUnload(() => Boolean(session.view().findData?.proposal));
    let url = location.href;
    let saved = history.state;
    // Chart routes skip the app's leave guard. Hold the hash before its route listener runs.
    function guard() {
      const route = parseAppRoute(location.hash);
      if (route.name === 'chart' && route.id === chartId) {
        url = location.href;
        saved = history.state;
        return;
      }
      if (!session.view().findData?.proposal) return;
      const target = location.href;
      const state = history.state;
      history.pushState(saved, '', url);
      setLeave(() => () => {
        session.cancelDataRevision();
        history.replaceState(state, '', target);
        window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL: url, newURL: target }));
      });
    }
    window.addEventListener('popstate', guard);
    return () => {
      stop();
      window.removeEventListener('popstate', guard);
    };
  }, [chartId, session]);
  return (
    <Dialog
      title="Leave this chart?"
      isOpen={!!leave}
      onOpenChange={() => setLeave(undefined)}
      actions={
        <>
          <Button onPress={() => setLeave(undefined)}>Stay</Button>
          <Button onPress={leave}>Leave</Button>
        </>
      }
    >
      This result is not saved. Leaving will discard it.
    </Dialog>
  );
}

/** A new dataset or chat revision needs explicit permission to replace a finished review. */
export function ReplaceReview({ session }: { session: AssistantSession }) {
  const cancel = () => session.resolveReplacement(false);
  return (
    <Dialog
      title="Discard this result?"
      isOpen
      onOpenChange={cancel}
      actions={
        <>
          <Button onPress={cancel}>Cancel</Button>
          <Button onPress={() => session.resolveReplacement(true)}>Discard and continue</Button>
        </>
      }
    >
      The new data request will replace the result waiting for review.
    </Dialog>
  );
}
