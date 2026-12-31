/**
 * Keeps the accounts library's view of which charts are live, re-reading the server's summaries
 * whenever the library list is read again, and asks the server whether a visible or status-sorted live chart has
 * unpublished changes once per saved revision and public version.
 */
import type { PublicationSummary } from '@openstudio/library/publishing';
import type { ChartMeta } from '@openstudio/library/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AccountsApi } from '../../accounts/api';
import { useChartStore } from '../../app/StoreProvider';
import { libraryFailureDetail } from '../../charts/library-failure';
import { chartStatus, type LibraryMatch } from '../query';
import { type ChangeCheck, changeKey, liveById, publicationLabel } from './publication-state';

/** The last answer to "which charts are live", or why there is none. */
export type Listing =
  | { kind: 'loading' }
  | { kind: 'failed'; message: string }
  | { kind: 'ready'; live: ReadonlyMap<string, PublicationSummary> };

/** Reads the live list; a refresh keeps the previous answer on screen until the new one lands. */
function useListing(api: AccountsApi, charts: ChartMeta[] | null) {
  const { location } = useChartStore();
  const [listing, setListing] = useState<Listing>({ kind: 'loading' });
  // Only the newest request may write, so a slow earlier answer never replaces a later one.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const id = ++latest.current;
    try {
      const { charts: summaries } = await api.publishing.list();
      if (id === latest.current) setListing({ kind: 'ready', live: liveById(summaries) });
    } catch (cause) {
      console.error('Could not read which charts are published.', cause);
      if (id === latest.current)
        setListing({ kind: 'failed', message: libraryFailureDetail(cause, location) });
    }
  }, [api, location]);
  useEffect(() => {
    // A new charts array means the library was read again, after a write here or elsewhere.
    if (charts) void load();
  }, [charts, load]);
  useEffect(
    () => () => {
      latest.current++;
    },
    [],
  );
  return { listing, reload: load };
}

/** Asks the server about unpublished changes, once per chart revision and public version. */
function useChangeChecks(api: AccountsApi) {
  const [checks, setChecks] = useState<ReadonlyMap<string, ChangeCheck>>(new Map());
  const asked = useRef(new Set<string>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const record = useCallback((key: string, check: ChangeCheck) => {
    if (!mounted.current) return;
    setChecks((current) => {
      // Keep a failed answer in place during a retry so mounting a row cannot reorder it away.
      if (check === 'checking' && current.has(key)) return current;
      return new Map(current).set(key, check);
    });
  }, []);
  const check = useCallback(
    (chart: ChartMeta, summary: PublicationSummary) => {
      const key = changeKey(chart.id, chart.revision, summary.version);
      if (asked.current.has(key)) return;
      asked.current.add(key);
      record(key, 'checking');
      api.publishing.status(chart.id).then(
        (status) => record(key, status.changed ? 'changed' : 'same'),
        (cause: unknown) => {
          console.error('Could not check a published chart for changes.', cause);
          // Forget the question so the next visit to this row asks again.
          asked.current.delete(key);
          record(key, 'failed');
        },
      );
    },
    [api, record],
  );
  return { checks, check };
}

/** Publication state for the accounts library: the live list and per-row change checks. */
export function usePublications(api: AccountsApi, charts: ChartMeta[] | null) {
  return { ...useListing(api, charts), ...useChangeChecks(api) };
}

/** What {@link usePublications} gives the library. */
export type Publications = ReturnType<typeof usePublications>;

/** Resolve off-screen live charts for Status sorting. Keep the base order until every answer lands. */
export function usePublicationOrder(
  rows: LibraryMatch[],
  publications: Publications | null,
  reverse = false,
) {
  const live = publications?.listing.kind === 'ready' ? publications.listing.live : undefined;
  const pending: ChartMeta[] = [];
  const labels = new Map<string, string>();
  let checking = 0;
  if (live && publications) {
    for (const { chart } of rows) {
      const summary = live.get(chart.id);
      if (!summary || chart.status !== 'ok' || chart.pendingData) continue;
      const check = publications.checks.get(changeKey(chart.id, chart.revision, summary.version));
      if (!check) pending.push(chart);
      else if (check === 'checking') checking++;
      else labels.set(chart.id, publicationLabel(summary, check));
    }
  }

  useEffect(() => {
    if (!live || !publications) return;
    // Limit background checks while the visible rows keep priority.
    for (const chart of pending.slice(0, Math.max(0, 4 - checking))) {
      const summary = live.get(chart.id);
      if (summary) publications.check(chart, summary);
    }
  });

  if (!labels.size || pending.length || checking) return rows;
  const label = ({ chart }: LibraryMatch) => labels.get(chart.id) ?? chartStatus(chart);
  return rows.toSorted((a, b) => (reverse ? -1 : 1) * label(a).localeCompare(label(b), 'en'));
}
