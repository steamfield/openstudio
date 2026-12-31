/**
 * The admin's Published tab: every live chart on the server with its publisher, date, version and
 * public link, and an Unpublish that asks first. Takedown stays available while publishing is off,
 * and works for a chart whose library file is gone, because it reads the server's records only.
 */

import type { PublicationSummary } from '@openstudio/library/publishing';
import { PublishRefusedError } from '@openstudio/library/publishing';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AccountsApi } from '../accounts/api';
import { takedownChange } from '../accounts/takedown';
import {
  Button,
  Dialog,
  DialogPresence,
  Loading,
  Notice,
  useLoadingTransition,
  Working,
} from '../ui';
import { adminFailure } from './admin-failure';
import { memberDate } from './member-times';

type Listing =
  | { kind: 'loading' }
  | { kind: 'failed'; message: string }
  | { kind: 'ready'; enabled: boolean; charts: PublicationSummary[] };

/** Publication refusals are written for the reader; everything else goes through adminFailure. */
function publishedFailure(cause: unknown): string {
  if (cause instanceof PublishRefusedError) return cause.message;
  return adminFailure(cause);
}

/** Reads the admin list, ignoring answers that a newer read or unmount made stale. */
function usePublishedList(api: AccountsApi) {
  const [listing, setListing] = useState<Listing>({ kind: 'loading' });
  const latest = useRef(0);
  const load = useCallback(async () => {
    const id = ++latest.current;
    setListing({ kind: 'loading' });
    try {
      const { enabled, charts } = await api.publishing.list(true);
      const live = charts.filter((chart) => chart.published);
      if (id === latest.current) setListing({ kind: 'ready', enabled, charts: live });
    } catch (cause) {
      if (id === latest.current) setListing({ kind: 'failed', message: publishedFailure(cause) });
    }
  }, [api]);
  useEffect(() => {
    void load();
    return () => {
      latest.current++;
    };
  }, [load]);
  return { listing, load };
}

/** Asks before taking `chart` down, and keeps a refusal in the dialog until it is closed. */
function UnpublishDialog({
  api,
  chart,
  onClose,
  onDone,
}: {
  api: AccountsApi;
  chart: PublicationSummary;
  onClose: () => void;
  onDone: (change?: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await api.publishing.unpublish(chart.chartId, chart.version);
      onDone();
    } catch (cause) {
      const change = takedownChange(cause);
      if (change) return onDone(change);
      setError(publishedFailure(cause));
      setBusy(false);
    }
  }
  return (
    <Dialog
      isOpen
      title={`Unpublish ${chart.title}?`}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      actions={
        <>
          <Button variant="ghost" isDisabled={busy} onPress={onClose}>
            Cancel
          </Button>
          <Button variant="primary" isDisabled={busy} onPress={() => void confirm()}>
            Unpublish
          </Button>
        </>
      }
    >
      <p>
        Every article that embeds this chart will show a notice that it is no longer available. The
        chart stays in the library and can be published again under the same link.
      </p>
      {busy && <Working label="Unpublishing" />}
      {error && <Notice tone="danger" title={error} />}
    </Dialog>
  );
}

function PublishedTable({
  charts,
  onUnpublish,
}: {
  charts: PublicationSummary[];
  onUnpublish: (chart: PublicationSummary) => void;
}) {
  const now = Date.now();
  return (
    <table aria-label="Published charts" className="type-body w-full table-fixed text-left">
      <thead className="type-body-strong border-b border-line-strong">
        <tr>
          <th scope="col" className="w-2/5 py-2 pr-4">
            Chart
          </th>
          <th scope="col" className="py-2 pr-4">
            Published by
          </th>
          <th scope="col" className="py-2 pr-4">
            Published
          </th>
          <th scope="col" className="w-20 py-2 pr-4">
            Version
          </th>
          <th scope="col" className="w-32">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {charts.map((chart) => (
          <tr key={chart.chartId} className="border-b border-line">
            <td className="py-3 pr-4">
              {chart.url ? (
                <a
                  href={chart.url}
                  target="_blank"
                  rel="noreferrer"
                  className="block truncate text-ink hover:underline focus-visible:focus-ring"
                  title={chart.title}
                >
                  {chart.title}
                </a>
              ) : (
                <span className="block truncate">{chart.title}</span>
              )}
            </td>
            <td className="truncate py-3 pr-4 text-muted">{chart.publisher ?? 'Removed member'}</td>
            <td className="py-3 pr-4 text-muted">
              {chart.publishedAt === null ? 'Unknown' : memberDate(chart.publishedAt, now)}
            </td>
            <td className="type-data py-3 pr-4">{chart.version}</td>
            <td className="py-3 text-right">
              <Button aria-label={`Unpublish ${chart.title}`} onPress={() => onUnpublish(chart)}>
                Unpublish
              </Button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Lists live charts for takedown; the System tab holds the publishing switch. */
export function PublishedPage({ api }: { api: AccountsApi }) {
  const { listing, load } = usePublishedList(api);
  const [notice, setNotice] = useState('');
  const [target, setTarget] = useState<PublicationSummary | null>(null);
  const loading = useLoadingTransition(listing.kind === 'loading');
  if (listing.kind === 'loading' || loading.visible)
    return (
      <Loading
        className="pt-6"
        layout="table"
        transition={loading.props}
        label="Reading published charts"
      />
    );
  if (listing.kind === 'failed')
    return (
      <div className="pt-6">
        <Notice
          tone="danger"
          title={listing.message}
          actions={<Button onPress={() => void load()}>Try again</Button>}
        />
      </div>
    );
  return (
    <div className="grid gap-4 pt-6">
      {notice && <Notice title={notice} />}
      {!listing.enabled && (
        <Notice
          isLive={false}
          title="Publishing is off. Members cannot publish, and you can still unpublish."
        />
      )}
      {listing.charts.length ? (
        <PublishedTable charts={listing.charts} onUnpublish={setTarget} />
      ) : (
        <p className="type-body text-muted">No published charts.</p>
      )}
      <DialogPresence>
        {target && (
          <UnpublishDialog
            api={api}
            chart={target}
            onClose={() => setTarget(null)}
            onDone={(change) => {
              setNotice(change ?? '');
              setTarget(null);
              void load();
            }}
          />
        )}
      </DialogPresence>
    </div>
  );
}
