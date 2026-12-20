/**
 * The open chart's publication for the Publish card and the top bar: the server's status, the
 * badge for the current project, and Publish and Unpublish with their progress and failures.
 */
import type { StudioProject } from '@openstudio/core/project';
import type { StoreLocation } from '@openstudio/library/location';
import type { PublishStatus } from '@openstudio/library/publishing';
import { type Dispatch, type RefObject, useCallback, useMemo, useRef, useState } from 'react';
import { takedownChange } from '../accounts/takedown';
import { type PublicationState, usePublication } from '../accounts/use-publication';
import type { ChartSession } from '../charts/chart-session';
import {
  type PublicationBadge,
  type PublishFailure,
  publicationBadge,
  publishFailure,
  publishSaved,
} from './commands/publish';
import type { ChartAccess, EditorAction, EditorState } from './state/state';

/** What the last Publish or Unpublish press did, while the card still shows it. */
export type PublishActivity =
  | { status: 'idle' }
  | { status: 'changed'; message: string }
  | { status: 'working'; action: 'publish' | 'unpublish' }
  | { status: 'succeeded'; action: 'publish' | 'unpublish'; version: number }
  | { status: 'failed'; action: 'publish' | 'unpublish'; message: string };

/** Publishing as the editor offers it. */
export interface Publishing {
  state: PublicationState;
  activity: PublishActivity;
  /** The top bar badge; null when there is nothing to say or publishing is unavailable. */
  badge: PublicationBadge;
  /** Whether this tab may publish or unpublish now: it owns the chart and nothing is running. */
  canAct: boolean;
  publish(noindex: boolean): Promise<void>;
  unpublish(): Promise<void>;
  /** Asks the server for the status again, as after a failed read. */
  reload(): void;
}

interface PublishingDeps {
  chartId: string;
  session: ChartSession | null;
  location: StoreLocation;
  project: StudioProject;
  access: ChartAccess;
  latestState: RefObject<EditorState>;
  dispatch: Dispatch<EditorAction>;
  flush(): Promise<boolean>;
}

const UNSAVED = 'Not published, because the latest edits did not save.';

/** The badge for a loaded publication, or none while it loads, failed or is unavailable. */
function badgeFor(state: PublicationState, project: StudioProject): PublicationBadge {
  return state.status === 'ready' ? publicationBadge(state.publication, project) : null;
}

/**
 * Follows the chart's publication and runs Publish and Unpublish one at a time. A result that
 * lands after the editor moved to another chart or session is dropped.
 */
export function usePublishing(deps: PublishingDeps): Publishing {
  const { chartId, session, location, project, access, latestState, dispatch, flush } = deps;
  const publication = usePublication(chartId);
  const { client, state, accept, reload } = publication;
  const [activity, setActivity] = useState<PublishActivity>({ status: 'idle' });
  const running = useRef(false);
  const openSession = useRef(session);
  openSession.current = session;
  const badge = useMemo(() => badgeFor(state, project), [state, project]);

  const showFailure = useCallback(
    (action: 'publish' | 'unpublish', failure: PublishFailure) => {
      if (failure.kind === 'conflict') {
        // The editor's own conflict notice explains a save this tab has not seen.
        setActivity({ status: 'idle' });
        dispatch({ type: 'saveConflicted', current: failure.current, location });
        return;
      }
      // The publication moved on elsewhere: show what is live now before the next press.
      if (failure.kind === 'stale-version') reload();
      setActivity({ status: 'failed', action, message: failure.message });
    },
    [dispatch, location, reload],
  );

  const run = useCallback(
    async (
      action: 'publish' | 'unpublish',
      send: (current: PublishStatus) => Promise<PublishStatus | 'unsaved'>,
    ) => {
      if (!client || !session || state.status !== 'ready' || running.current) return;
      if (latestState.current.access !== 'owner') return;
      running.current = true;
      const stillOpen = () => openSession.current === session;
      setActivity({ status: 'working', action });
      try {
        const next = await send(state.publication);
        if (!stillOpen()) return;
        if (next === 'unsaved') {
          // The save's own notice says why; the card says what did not happen.
          setActivity({ status: 'failed', action, message: UNSAVED });
          return;
        }
        accept(chartId, next);
        setActivity({ status: 'succeeded', action, version: next.version });
      } catch (error) {
        if (!stillOpen()) return;
        const message = action === 'unpublish' && takedownChange(error);
        if (message) {
          reload();
          setActivity({ status: 'changed', message });
        } else showFailure(action, publishFailure(error));
      } finally {
        running.current = false;
      }
    },
    [client, session, state, latestState, accept, chartId, showFailure, reload],
  );

  const publish = useCallback(
    (noindex: boolean) =>
      run('publish', async (current) => {
        if (!client || !session) return 'unsaved';
        const outcome = await publishSaved(
          { client, chartId, flush, revision: () => session.revision() },
          { expectedVersion: current.version, noindex },
        );
        return outcome.status === 'published' ? outcome.publication : 'unsaved';
      }),
    [run, client, session, chartId, flush],
  );
  const unpublish = useCallback(
    () =>
      run('unpublish', (current) =>
        client ? client.unpublish(chartId, current.version) : Promise.resolve('unsaved' as const),
      ),
    [run, client, chartId],
  );
  return {
    state,
    activity,
    badge,
    canAct:
      client !== null &&
      session !== null &&
      state.status === 'ready' &&
      activity.status !== 'working' &&
      access === 'owner',
    publish,
    unpublish,
    reload,
  };
}
