/** Opens a new chart or returns a dataset choice to an existing draft. */

import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { HeadingError } from '@openstudio/core/import/headings';
import { isPendingData } from '@openstudio/core/pending-data';
import type { StudioProject } from '@openstudio/core/project';
import { chartTitle } from '@openstudio/library/chart-record';
import { EXAMPLES_ID, ProjectError } from '@openstudio/library/projects';
import { readChart } from '@openstudio/library/read-chart';
import { useEffect, useRef, useState } from 'react';
import { showAppNotice } from '../app/notices';
import { chartHash, type EditorRoute, parseAppRoute } from '../app/routes';
import { useChartStore } from '../app/StoreProvider';
import { isChartOwnedElsewhere } from '../charts/chart-lock';
import { ChartFilingError, createChart } from '../charts/library-actions';
import { libraryFailureDetail } from '../charts/library-failure';
import {
  ALREADY_FILLED,
  SESSION_CHANGED,
  stageOpeningSearch,
  takeOpeningSearch,
} from '../opendata/opening-search';
import { keepOpeningSearch } from '../opendata/pending-owner';
import type { FindDataRequest } from '../opendata/request';

/** Whether `cause` is a refusal of the author's file or text, with a message written to be shown. */
export function isRefusal(cause: unknown): cause is Error {
  return (
    cause instanceof ProjectFormatError ||
    cause instanceof ImportRefusedError ||
    cause instanceof SyntaxError
  );
}

/** Goes to `hash`. With `replace` the page being left drops out of the address and history. */
function goTo(hash: string, replace = false): void {
  if (replace) location.replace(hash);
  else location.hash = hash;
}

/** Saves new charts one at a time and reports the pending state and the last failure. */
export function useStartChart(projectId?: string) {
  const {
    store,
    unavailableReason,
    location: storeLocation,
    pendingOwner,
    rowDefaults,
  } = useChartStore();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');
  const [headings, setHeadings] = useState<HeadingError>();
  const saving = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  /**
   * Creates and opens the chart `buildProject` resolves with; null means the author backed out.
   * Reads opening options after building the project so file refusals use the same notice.
   * Resolves with the failure sentence when the chart couldn't be created, else undefined.
   */
  async function start(
    buildProject: () => StudioProject | Promise<StudioProject | null>,
    options: {
      firstSuggestion: boolean;
      example?: boolean;
      search?: FindDataRequest;
      /** The step the chart opens on; Data unless given. */
      open?: EditorRoute;
      /** Puts the chart in place of the current history entry, for an address that should not stay. */
      replace?: boolean;
    },
  ): Promise<string | undefined> {
    if (saving.current) return undefined;
    saving.current = true;
    setPending(true);
    setFailure('');
    setHeadings(undefined);
    const startingHash = location.hash;
    const isCurrent = () => active.current && location.hash === startingHash;
    try {
      const project = await buildProject();
      if (!project || !isCurrent()) return undefined;
      const chart = await createChart(
        store,
        project,
        Date.now(),
        storeLocation,
        projectId ?? (options.example ? EXAMPLES_ID : undefined),
      );
      // Once saved, the chart opens while the route is unchanged, even if the intake unmounted:
      // the empty library swaps it out while an example's filing lands after the save.
      if (location.hash === startingHash) {
        const { search, firstSuggestion } = options;
        if (search && pendingOwner?.current()) {
          rowDefaults?.created(chart.id);
          keepOpeningSearch(pendingOwner, chart.id, project, search);
        }
        goTo(chartHash(chart.id, options.open ?? { name: 'data' }), options.replace);
        if (search) stageOpeningSearch(chart.id, search, pendingOwner);
        if (firstSuggestion) history.replaceState({ ...history.state, firstSuggestion: true }, '');
      }
      return undefined;
    } catch (cause) {
      if (cause instanceof ChartFilingError) {
        if (location.hash === startingHash) goTo('#/', options.replace);
        showAppNotice({ message: cause.message });
        return undefined;
      }
      const refusal = isRefusal(cause);
      // A refused file or destination is the author's to fix; only store and unexpected failures are logged.
      if (!refusal && !(cause instanceof ProjectError))
        console.error('Could not create the chart.', cause);
      const message = refusal ? cause.message : libraryFailureDetail(cause, storeLocation);
      if (isCurrent()) {
        setFailure(message);
        if (cause instanceof HeadingError) setHeadings(cause);
      }
      return message;
    } finally {
      saving.current = false;
      if (active.current) setPending(false);
    }
  }

  return {
    unavailableReason,
    start,
    pending,
    failure,
    headings,
    clearFailure: () => {
      setFailure('');
      setHeadings(undefined);
    },
  };
}

interface WaitingDraft {
  id: string;
  title: string;
  question?: string;
  back: string;
  open(choice: FindDataRequest | { paste: string }): void;
}

/** Loads the existing draft without creating a chart or putting its title in the URL.
 * @throws Error outside StoreProvider.
 */
export function useWaitingDraft(id: string) {
  const { store, pendingOwner, location: where } = useChartStore();
  const [draft, setDraft] = useState<WaitingDraft>();
  useEffect(() => {
    let active = true;
    const back = chartHash(id, { name: 'data' });
    function current() {
      const route = parseAppRoute(location.hash);
      return active && route.name === 'new' && route.chartId === id;
    }
    function refuse(message?: string) {
      if (!current()) return;
      goTo(back, true);
      if (message) stageOpeningSearch(id, { message }, null);
    }
    async function load() {
      const record = await store.get(id);
      if (!record || record.meta.deletedAt !== undefined) return refuse();
      const chart = readChart(record);
      if (chart.status !== 'ready') return refuse();
      if (!isPendingData(chart.project)) return refuse(ALREADY_FILLED);
      if (await isChartOwnedElsewhere(id)) return refuse();
      if (!pendingOwner?.current()) return refuse(SESSION_CHANGED);
      if (!current()) return;
      const opening = takeOpeningSearch(id);
      setDraft({
        id,
        question: opening && 'question' in opening ? opening.question : undefined,
        back,
        title: chartTitle(chart.project.spec),
        open(choice) {
          if (!current()) return;
          if (!pendingOwner?.current()) return refuse(SESSION_CHANGED);
          if ('question' in choice) keepOpeningSearch(pendingOwner, id, chart.project, choice);
          goTo(back);
          stageOpeningSearch(id, choice, pendingOwner);
        },
      });
    }
    void load().catch((cause: unknown) => {
      if (!current()) return;
      console.error('Could not open the chart.', {
        errorClass: cause instanceof Error ? cause.name : typeof cause,
      });
      refuse(libraryFailureDetail(cause, where));
    });
    return () => {
      active = false;
    };
  }, [id, store, pendingOwner, where]);
  return draft;
}
