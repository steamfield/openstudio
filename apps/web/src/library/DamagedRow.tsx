/** An unreadable chart, with raw download available only for regular files. */

import { LINKED_FILE_REASON } from '@openstudio/library/chart-record';
import type { ChartMeta } from '@openstudio/library/types';
import { Button } from '../ui';
import { createdLabel, rowEditedLabel } from './library-list';

const DAMAGE_REASON = "This chart's file is damaged and cannot be opened here.";
const NEWER_REASON = 'Saved by a newer OpenStudio. Update this install to open it.';

/** The metadata and download action of an unreadable chart. */
export interface DamagedRowProps {
  meta: ChartMeta;
  /** Whether any chart in the library names a person; every row then uses the attribution columns. */
  attributed: boolean;
  onDownload(): void;
}

/** Shows why the chart cannot open; linked rows reserve the raw-download space. */
export function DamagedRow({ meta, attributed, onDownload }: DamagedRowProps) {
  const created = createdLabel(meta.createdBy);
  const linked = meta.statusReason === LINKED_FILE_REASON;
  const reason = meta.statusReason ?? (meta.status === 'newer' ? NEWER_REASON : DAMAGE_REASON);
  return (
    <li
      className={
        attributed
          ? 'grid grid-cols-[auto_minmax(0,1fr)_200px_240px_auto] items-center gap-4 border-b border-line py-2.5'
          : 'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-line py-2.5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-x-4'
      }
    >
      <span aria-hidden="true" className="h-10 w-16 border border-dashed border-line-strong" />
      <div
        className={
          attributed
            ? 'grid min-w-0 gap-0.5 wrap-anywhere'
            : 'col-span-2 grid min-w-0 gap-0.5 wrap-anywhere sm:col-span-1'
        }
      >
        <span className="type-body-strong text-ink">{meta.title}</span>
        <span className="type-caption text-danger">{reason}</span>
      </div>
      {attributed && <span className="type-label min-w-0 wrap-anywhere text-muted">{created}</span>}
      <span
        className={
          attributed
            ? 'type-label min-w-0 wrap-anywhere text-muted'
            : 'type-caption col-span-2 text-muted sm:col-span-1 sm:w-30'
        }
      >
        {rowEditedLabel(meta, Date.now())}
      </span>
      {linked ? (
        <span aria-hidden="true" className="w-33" />
      ) : (
        <div className="grid w-33">
          <Button onPress={onDownload}>Download raw file</Button>
        </div>
      )}
    </li>
  );
}
