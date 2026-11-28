import type { JSX } from 'react';

/** Props for {@link Canvas}. */
export interface CanvasProps {
  /** Hides the canvas without unmounting the chart, so its geometry and state survive. */
  isHidden: boolean;
}

/** The desk with its toolbar, the paper holding the chart, and the observation details. */
export function Canvas(_props: CanvasProps): JSX.Element {
  return <div data-stub="Canvas" />;
}
