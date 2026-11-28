import type { ChartMeta } from '../store/types';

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
export function ChartRow(_props: ChartRowProps) {
  return null;
}
