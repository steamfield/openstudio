import type { ChartMeta } from '../store/types';

/** The metadata and download action of an unreadable chart. */
export interface DamagedRowProps {
  meta: ChartMeta;
  onDownload(): void;
}

/** Shows the reason a chart cannot open and offers its original file. */
export function DamagedRow(_props: DamagedRowProps) {
  return null;
}
