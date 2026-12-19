/** A readable chart's thumbnail, link, edit time and actions. */

import type { ChartMeta } from '@openstudio/library/types';
import { Badge, Button, Menu } from '../ui';
import { ChartThumb } from './ChartThumb';
import { createdLabel, libraryChartHash, rowEditedLabel } from './library-list';
import type { LibraryMatch } from './query';
import { distinctTitle } from './title-collisions';

const RECENT_BADGES = { duplicated: 'Just duplicated', imported: 'Just imported' } as const;

/** The metadata and actions of one readable chart. */
export interface ChartRowProps {
  meta: ChartMeta;
  match?: LibraryMatch['match'];
  /** Whether any chart in the library names a person; every row then uses the attribution columns. */
  attributed: boolean;
  /** The short id shown after the title when another chart shows the same title. */
  shortId?: string;
  /** How the author just added this chart, while the library still points it out. */
  recent?: keyof typeof RECENT_BADGES;
  onOpen(): void;
  onDuplicate(): void;
  onRename(): void;
  onCopyLink(): void;
  onDownload(): void;
  onDelete(): void;
}

/** Shows one readable chart and its actions. */
export function ChartRow({
  meta,
  match,
  attributed,
  shortId,
  recent,
  onOpen,
  onDuplicate,
  onRename,
  onCopyLink,
  onDownload,
  onDelete,
}: ChartRowProps) {
  const created = createdLabel(meta.createdBy);
  const label = `Actions for ${distinctTitle(meta.title, shortId)}`;
  return (
    <li
      className={
        attributed
          ? 'grid grid-cols-[auto_minmax(0,1fr)_200px_240px_auto] items-center gap-4 border-b border-line py-2.5'
          : 'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-line py-2.5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-x-4'
      }
    >
      <div
        className={
          attributed
            ? 'grid h-10 w-16 items-center overflow-hidden border border-line bg-canvas text-ink-2'
            : 'row-span-2 grid h-10 w-16 items-center overflow-hidden border border-line bg-canvas text-ink-2 sm:row-span-1'
        }
      >
        <ChartThumb meta={meta} />
      </div>
      <div className="grid min-w-0 gap-0.5">
        <a
          href={libraryChartHash(meta)}
          className="type-body-strong flex min-w-0 gap-1 text-ink hover:underline focus-visible:focus-ring"
          title={meta.title}
        >
          <span className="truncate">{meta.title}</span>
          {shortId && <span className="type-data shrink-0 text-muted"> · ID {shortId}</span>}
        </a>
        <span className="type-caption flex flex-wrap items-center gap-x-3 text-muted">
          {match && match.field !== 'Title' ? `${match.field}: ${match.text}` : meta.typeLabel}
          {meta.pendingData && <Badge>Waiting for data</Badge>}
          {recent && <Badge>{RECENT_BADGES[recent]}</Badge>}
        </span>
      </div>
      {attributed && <span className="type-label min-w-0 wrap-anywhere text-muted">{created}</span>}
      <span
        className={
          attributed
            ? 'type-label min-w-0 wrap-anywhere text-muted'
            : 'type-caption col-start-2 row-start-2 text-muted sm:col-start-auto sm:row-start-auto sm:w-30'
        }
      >
        {rowEditedLabel(meta, Date.now())}
      </span>
      <div
        className={
          attributed
            ? 'shrink-0'
            : 'col-start-3 row-span-2 row-start-1 sm:col-start-auto sm:row-span-1 sm:row-start-auto'
        }
      >
        <Menu
          label={label}
          trigger={<Button variant="ghost" icon="overflow" aria-label={label} />}
          sections={[
            {
              id: 'chart',
              items: [
                { id: 'open', label: 'Open', onAction: onOpen },
                { id: 'duplicate', label: 'Duplicate', onAction: onDuplicate },
                { id: 'rename', label: 'Edit chart title', onAction: onRename },
                { id: 'copy-link', label: 'Copy link', onAction: onCopyLink },
                { id: 'download', label: 'Download project', onAction: onDownload },
                { id: 'delete', label: 'Delete chart', onAction: onDelete, isDanger: true },
              ],
            },
          ]}
        />
      </div>
    </li>
  );
}
