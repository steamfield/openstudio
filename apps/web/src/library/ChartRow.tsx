/** A chart in either the scannable list or the thumbnail grid. */
import { LINKED_FILE_REASON } from '@openstudio/library/chart-record';
import type { ChartMeta } from '@openstudio/library/types';
import { type DragEvent, useRef } from 'react';
import type { RecentLibraryAddition } from '../charts/library-actions';
import { Button, Checkbox, Menu } from '../ui';
import { ChartThumb } from './ChartThumb';
import { createdLabel, editTime, libraryChartHash, rowEditedLabel } from './library-list';
import { usePublicationContext } from './publication/PublicationContext';
import { PublicationStatus } from './publication/PublicationStatus';
import type { LibraryMatch } from './query';
import { distinctTitle } from './title-collisions';
import type { useChartSelection } from './useChartSelection';
import { openLibraryChart, type useLibraryActions } from './useLibraryActions';

const LABELS = { duplicated: 'Just duplicated', imported: 'Just imported' };
const DAY = 86400000;
const RETENTION = 30;

interface RowProps extends LibraryMatch {
  busy: boolean;
  index: number;
  size: number;
  grid: boolean;
  name?: string;
  displayTitle: string;
  shortId?: string;
  recent?: RecentLibraryAddition['kind'];
  actions: ReturnType<typeof useLibraryActions>;
  selection: ReturnType<typeof useChartSelection>;
  onDrag: (charts: ChartMeta[]) => void;
  onMove: (charts: ChartMeta[]) => void;
  onRestore: (chart: ChartMeta) => void;
  onPurge?: (charts: ChartMeta[]) => void;
}

function RowActions(props: RowProps) {
  const { chart, actions, onMove, onRestore, onPurge } = props;
  const title = distinctTitle(props.displayTitle, props.shortId);
  if (chart.deletedAt !== undefined)
    return (
      <div className="flex items-center justify-end gap-1">
        <Button isDisabled={props.busy} variant="ghost" onPress={() => onRestore(chart)}>
          Restore
        </Button>
        {onPurge && (
          <Button isDisabled={props.busy} variant="ghost" onPress={() => onPurge([chart])}>
            Delete now
          </Button>
        )}
      </div>
    );
  const label = `Actions for ${title}`;
  const readable = chart.status === 'ok';
  return (
    <Menu
      label={label}
      trigger={<Button variant="ghost" icon="overflow" aria-label={label} />}
      sections={[
        {
          id: 'chart',
          items: [
            ...(readable
              ? [
                  { id: 'open', label: 'Open', onAction: () => openLibraryChart(chart) },
                  {
                    id: 'duplicate',
                    label: 'Duplicate',
                    onAction: () => void actions.duplicate(chart.id),
                  },
                  {
                    id: 'rename',
                    label: 'Edit chart title',
                    onAction: () => void actions.showRename(chart),
                  },
                  {
                    id: 'copy-link',
                    label: 'Copy link',
                    onAction: () => void actions.copyLink(chart, title),
                  },
                  {
                    id: 'download',
                    label: 'Download project',
                    onAction: () => void actions.download(chart),
                  },
                ]
              : []),
            { id: 'move', label: 'Move to project', onAction: () => onMove([chart]) },
            {
              id: 'delete',
              label: 'Delete chart',
              onAction: () => void actions.remove(chart),
              isDanger: true,
            },
          ],
        },
      ]}
    />
  );
}

function ChartTitle({ chart, displayTitle, shortId, recent, match, actions }: RowProps) {
  const readable = chart.status === 'ok';
  const text = match && match.field !== 'Title' ? `${match.field}: ${match.text}` : chart.typeLabel;
  const reason =
    chart.statusReason ??
    (chart.status === 'newer'
      ? 'Saved by a newer OpenStudio. Update this install to open it.'
      : "This chart's file is damaged and cannot be opened here.");
  const title = (
    <>
      <span className="truncate">{displayTitle}</span>
      {shortId && <span className="type-data shrink-0 text-muted"> · ID {shortId}</span>}
    </>
  );
  return (
    <div className="min-w-0">
      {readable && chart.deletedAt === undefined ? (
        <a
          href={libraryChartHash(chart)}
          draggable={false}
          className="type-body-strong flex min-w-0 gap-1 text-ink hover:underline focus-visible:focus-ring"
          title={displayTitle}
        >
          {title}
        </a>
      ) : (
        <span title={displayTitle} className="type-body-strong flex min-w-0 gap-1 text-ink">
          {title}
        </span>
      )}
      <div className="type-caption flex items-center gap-2 text-muted">
        {readable ? (
          <span className="truncate" title={text}>
            {text}
          </span>
        ) : (
          <span className="truncate text-danger" title={reason}>
            {reason}
          </span>
        )}
        {recent && <span className="shrink-0 text-ink">{LABELS[recent]}</span>}
        {chart.createdBy && (
          <span className="truncate" title={createdLabel(chart.createdBy) ?? undefined}>
            {createdLabel(chart.createdBy)}
          </span>
        )}
        {!readable &&
          chart.statusReason !== LINKED_FILE_REASON &&
          chart.deletedAt === undefined && (
            <Button
              variant="ghost"
              aria-label="Download raw file"
              onPress={() => void actions.download(chart)}
            >
              Raw file
            </Button>
          )}
      </div>
    </div>
  );
}

function Status({ chart }: { chart: ChartMeta }) {
  const publications = usePublicationContext();
  if (chart.status !== 'ok')
    return (
      <span className="type-caption text-danger">
        {chart.status === 'newer' ? 'Newer version' : 'Damaged'}
      </span>
    );
  if (publications && !chart.pendingData)
    return <PublicationStatus chart={chart} publications={publications} />;
  return (
    <span className="type-caption flex items-center gap-1.5 text-ink-2">
      <span aria-hidden="true" className="size-1.5 shrink-0 border border-ink-2" />
      {chart.pendingData ? 'Waiting for data' : 'Draft'}
    </span>
  );
}

function Edited({ chart }: { chart: ChartMeta }) {
  if (chart.deletedAt === undefined) {
    const label = rowEditedLabel(chart, Date.now());
    return (
      <span className="type-caption line-clamp-2 text-muted" title={label}>
        {label}
      </span>
    );
  }
  const elapsed = Math.floor((Date.now() - chart.deletedAt) / DAY);
  const left = Math.max(0, RETENTION - elapsed);
  return (
    <div className="type-caption text-muted">
      <p>Deleted {editTime(chart.deletedAt, Date.now())}</p>
      <p className={left <= 7 ? 'text-warning' : ''}>
        Removed for good {left === 0 ? 'today' : `in ${left} ${left === 1 ? 'day' : 'days'}`}
      </p>
    </div>
  );
}

/** The heading shares row tracks so its columns stay aligned at narrow widths. */
export const LIVE_TRACKS = 'grid-cols-[20px_64px_minmax(0,1fr)_16%_13%_15%_28px]';
/** Trash makes room for the two recovery actions instead of a status. */
export const TRASH_TRACKS = 'grid-cols-[20px_64px_minmax(0,1fr)_14%_22%_164px]';

/** A draggable result with independent check, open and action targets. */
export function ChartRow(props: RowProps) {
  const { chart, grid, selection, name, index, size, onDrag } = props;
  const shift = useRef(false);
  const checked = selection.ids.has(chart.id);
  const trash = chart.deletedAt !== undefined;
  const start = (event: DragEvent) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', chart.title);
    onDrag(selection.dragRows(chart));
  };
  const layout = grid
    ? 'relative flex flex-col gap-1 pb-5'
    : `grid items-center gap-3 border-b border-line ${trash ? TRASH_TRACKS : LIVE_TRACKS}`;
  const project = (
    <span className="type-caption truncate text-muted" title={name}>
      {name ?? 'No project'}
    </span>
  );
  return (
    <li
      aria-setsize={size}
      aria-posinset={index + 1}
      draggable={!trash}
      onDragStart={start}
      onDragEnd={() => onDrag([])}
      className={`group min-w-0 hover:bg-panel focus-within:bg-panel ${layout} ${checked ? 'bg-panel' : ''}`}
    >
      <div
        className={`${grid ? 'absolute top-2 left-2 bg-canvas px-1' : 'grid place-items-center'} ${selection.selected.length ? '' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100'}`}
        onPointerDownCapture={(event) => {
          shift.current = event.shiftKey;
        }}
        onKeyDownCapture={(event) => {
          shift.current = event.shiftKey;
        }}
      >
        <Checkbox
          hideLabel
          label={`Select ${distinctTitle(props.displayTitle, props.shortId)}`}
          value={checked}
          onChange={(value) => selection.toggle(chart.id, value, shift.current)}
        />
      </div>
      <div
        className={`grid min-h-0 grid-rows-[minmax(0,1fr)] overflow-hidden border border-line bg-canvas text-muted ${grid ? 'mb-1 flex-1 p-2 [&>svg]:size-3/5 [&>svg]:place-self-center' : 'h-10 w-16 p-0.5 [&>svg]:size-full'}`}
      >
        {chart.status === 'ok' && <ChartThumb meta={chart} />}
      </div>
      <ChartTitle {...props} />
      {grid ? (
        <div className="flex items-center justify-between gap-3">
          {project}
          {!trash && <Status chart={chart} />}
        </div>
      ) : (
        <>
          {project}
          {!trash && <Status chart={chart} />}
        </>
      )}
      {grid ? (
        <div className="flex items-center justify-between">
          <Edited chart={chart} />
          <RowActions {...props} />
        </div>
      ) : (
        <>
          <Edited chart={chart} />
          <RowActions {...props} />
        </>
      )}
    </li>
  );
}
