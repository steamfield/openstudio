/** A readable chart's sketch, link, edit time and actions. */

import { CHART_TYPE_LABELS } from '../core/chart-type';
import { chartHash, DEFAULT_ROUTE } from '../editor/routes';
import { ChartThumbnail, type ThumbnailKind } from '../steps/ChartThumbnail';
import type { ChartMeta } from '../store/types';
import { Button, Menu } from '../ui';
import { editedLabel } from './library-list';

function sketchFor(typeLabel: string): ThumbnailKind {
  const kind = Object.entries(CHART_TYPE_LABELS).find(([, label]) => label === typeLabel)?.[0];
  switch (kind) {
    case 'bar':
    case 'line':
    case 'area':
    case 'point':
    case 'lollipop':
    case 'range':
    case 'histogram':
    case 'table':
    case 'map':
      return kind;
    default:
      return 'arc';
  }
}

/** The metadata and actions of one readable chart. */
export interface ChartRowProps {
  meta: ChartMeta;
  onOpen(): void;
  onDuplicate(): void;
  onRename(): void;
  onDownload(): void;
  onDelete(): void;
}

/** Shows one readable chart and its actions. */
export function ChartRow({
  meta,
  onOpen,
  onDuplicate,
  onRename,
  onDownload,
  onDelete,
}: ChartRowProps) {
  const label = `Actions for ${meta.title}`;
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-line py-2.5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-x-4">
      <div className="row-span-2 grid h-10 w-16 items-center border border-line bg-canvas text-ink-2 sm:row-span-1">
        <ChartThumbnail kind={sketchFor(meta.typeLabel)} />
      </div>
      <div className="grid min-w-0 gap-0.5">
        <a
          href={chartHash(meta.id, DEFAULT_ROUTE)}
          className="type-body-strong truncate text-ink hover:underline focus-visible:focus-ring"
          title={meta.title}
        >
          {meta.title}
        </a>
        <span className="type-caption text-muted">{meta.typeLabel}</span>
      </div>
      <span className="type-caption col-start-2 row-start-2 text-muted sm:col-start-auto sm:row-start-auto sm:w-30">
        {editedLabel(meta.updatedAt, Date.now())}
      </span>
      <div className="col-start-3 row-span-2 row-start-1 sm:col-start-auto sm:row-span-1 sm:row-start-auto">
        <Menu
          label={label}
          trigger={<Button variant="ghost" icon="overflow" aria-label={label} />}
          sections={[
            {
              id: 'chart',
              items: [
                { id: 'open', label: 'Open', onAction: onOpen },
                { id: 'duplicate', label: 'Duplicate', onAction: onDuplicate },
                { id: 'rename', label: 'Rename', onAction: onRename },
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
