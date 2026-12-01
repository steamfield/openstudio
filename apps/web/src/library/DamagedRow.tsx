/** A chart that can be recovered by downloading its raw file. */

import type { ChartMeta } from '@openstudio/library/types';
import { Button } from '../ui';
import { editedLabel } from './library-list';

const DAMAGE_REASON = "This chart's file is damaged and cannot be opened here.";
const NEWER_REASON = 'Saved by a newer OpenStudio. Update this install to open it.';

/** The metadata and download action of an unreadable chart. */
export interface DamagedRowProps {
  meta: ChartMeta;
  onDownload(): void;
}

/** Shows the reason a chart cannot open and offers its original file. */
export function DamagedRow({ meta, onDownload }: DamagedRowProps) {
  const reason = meta.statusReason ?? (meta.status === 'newer' ? NEWER_REASON : DAMAGE_REASON);
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-line py-2.5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-x-4">
      <span aria-hidden="true" className="h-10 w-16 border border-dashed border-line-strong" />
      <div className="col-span-2 grid min-w-0 gap-0.5 wrap-anywhere sm:col-span-1">
        <span className="type-body-strong text-ink">{meta.title}</span>
        <span className="type-caption text-danger">{reason}</span>
      </div>
      <span className="type-caption col-span-2 text-muted sm:col-span-1 sm:w-30">
        {editedLabel(meta.updatedAt, Date.now())}
      </span>
      <Button onPress={onDownload}>Download raw file</Button>
    </li>
  );
}
