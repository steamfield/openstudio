/**
 * The dialog a deletion opens when some of its charts are live. It lists each live chart with an
 * Unpublish button for its publisher and admins, or who to ask, and offers the deletion only once
 * every one of them is down, so a choice is never half deleted.
 */
import { useState } from 'react';
import type { AccountsApi } from '../../accounts/api';
import { reviewVersion, takedownChange } from '../../accounts/takedown';
import { useChartStore } from '../../app/StoreProvider';
import { libraryFailureDetail } from '../../charts/library-failure';
import { Button, Dialog, Notice, Working } from '../../ui';
import {
  askToUnpublish,
  canTakeDown,
  type LiveChart,
  unpublishFirstSentence,
  type Viewer,
} from './publication-state';

type Takedown = { kind: 'busy' } | { kind: 'done' } | { kind: 'failed'; message: string };

function useTakedowns(api: AccountsApi, onUnpublished: () => void) {
  const { location } = useChartStore();
  const [updated, setUpdated] = useState<ReadonlyMap<string, LiveChart>>(new Map());
  const [takedowns, setTakedowns] = useState<ReadonlyMap<string, Takedown>>(new Map());
  const mark = (id: string, takedown: Takedown) =>
    setTakedowns((current) => new Map(current).set(id, takedown));
  async function unpublish({ id, summary }: LiveChart) {
    mark(id, { kind: 'busy' });
    try {
      try {
        await api.publishing.unpublish(id, summary.version);
      } catch (cause) {
        if (!takedownChange(cause)) throw cause;
        const { charts } = await api.publishing.list();
        const latest = charts.find((chart) => chart.chartId === id && chart.published);
        if (latest) {
          setUpdated((rows) => new Map(rows).set(id, { id, title: latest.title, summary: latest }));
          mark(id, { kind: 'failed', message: reviewVersion(latest.version) });
          return;
        }
      }
      mark(id, { kind: 'done' });
      onUnpublished();
    } catch (cause) {
      console.error('Could not unpublish the chart before deleting it.', cause);
      mark(id, { kind: 'failed', message: libraryFailureDetail(cause, location) });
    }
  }
  return { takedowns, unpublish, updated };
}

function LiveRow({
  chart,
  viewer,
  takedown,
  onUnpublish,
}: {
  chart: LiveChart;
  viewer: Viewer | null;
  takedown?: Takedown;
  onUnpublish: () => void;
}) {
  const allowed = viewer !== null && canTakeDown(chart.summary, viewer);
  return (
    <li className="grid gap-2 border-line border-b py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="type-body-strong truncate text-ink">{chart.title}</p>
          <p className="type-caption text-muted">
            {chart.summary.publisher ? `Published by ${chart.summary.publisher}` : 'Published'}
          </p>
        </div>
        {takedown?.kind === 'done' ? (
          <span className="type-caption text-ink-2">Unpublished</span>
        ) : takedown?.kind === 'busy' ? (
          <Working label={`Unpublishing ${chart.title}`} />
        ) : allowed ? (
          <Button onPress={onUnpublish} aria-label={`Unpublish ${chart.title}`}>
            Unpublish
          </Button>
        ) : (
          <span className="type-caption text-muted">{askToUnpublish(chart.summary)}</span>
        )}
      </div>
      {takedown?.kind === 'failed' && <Notice tone="danger" title={takedown.message} />}
    </li>
  );
}

/** Lists the live charts in a deletion; Delete stays off until all of them are unpublished. */
export function UnpublishFirstDialog({
  api,
  viewer,
  live,
  total,
  onClose,
  onDelete,
  onUnpublished,
}: {
  api: AccountsApi;
  viewer: Viewer | null;
  live: LiveChart[];
  total: number;
  onClose: () => void;
  onDelete: () => void;
  onUnpublished: () => void;
}) {
  const { takedowns, unpublish, updated } = useTakedowns(api, onUnpublished);
  const cleared = live.every(({ id }) => takedowns.get(id)?.kind === 'done');
  const busy = live.some(({ id }) => takedowns.get(id)?.kind === 'busy');
  const noun = total === 1 ? 'chart' : `${total} charts`;
  return (
    <Dialog
      isOpen
      title="Unpublish before deleting"
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      actions={
        <>
          <Button variant="ghost" isDisabled={busy} onPress={onClose}>
            Cancel
          </Button>
          <Button variant="primary" isDisabled={!cleared} onPress={onDelete}>
            Delete {noun}
          </Button>
        </>
      }
    >
      <p>{unpublishFirstSentence(live.length, total)}</p>
      <p className="type-caption text-muted">
        Unpublishing replaces the chart in every article that embeds it with a notice that it is no
        longer available.
      </p>
      <ul aria-label="Published charts" className="grid">
        {live
          .map((chart) => updated.get(chart.id) ?? chart)
          .map((chart) => (
            <LiveRow
              key={chart.id}
              chart={chart}
              viewer={viewer}
              takedown={takedowns.get(chart.id)}
              onUnpublish={() => void unpublish(chart)}
            />
          ))}
      </ul>
    </Dialog>
  );
}
