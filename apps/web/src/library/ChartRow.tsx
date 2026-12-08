/** A readable chart's thumbnail, link, edit time and actions. */

import type { ChartMeta } from '@openstudio/library/types';
import { chartHash, DEFAULT_ROUTE } from '../app/routes';
import { Button, Menu } from '../ui';
import { ChartThumb } from './ChartThumb';
import { createdLabel, rowEditedLabel } from './library-list';

/** The metadata and actions of one readable chart. */
export interface ChartRowProps {
  meta: ChartMeta;
  /** Whether any chart in the library names a person; every row then uses the attribution columns. */
  attributed: boolean;
  onOpen(): void;
  onDuplicate(): void;
  onRename(): void;
  onDownload(): void;
  onDelete(): void;
}

/** Shows one readable chart and its actions. */
export function ChartRow({
  meta,
  attributed,
  onOpen,
  onDuplicate,
  onRename,
  onDownload,
  onDelete,
}: ChartRowProps) {
  const created = createdLabel(meta.createdBy);
  const label = `Actions for ${meta.title}`;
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
          href={chartHash(meta.id, DEFAULT_ROUTE)}
          className="type-body-strong truncate text-ink hover:underline focus-visible:focus-ring"
          title={meta.title}
        >
          {meta.title}
        </a>
        <span className="type-caption text-muted">{meta.typeLabel}</span>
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
