import type { JSX } from 'react';
import type { VisualizeTab } from '../../editor/routes';

/** Props for {@link VisualizeStep}. */
export interface VisualizeStepProps {
  /** The selected tab. */
  tab: VisualizeTab;
  /** Called with the tab the author selects. */
  onTabChange: (tab: VisualizeTab) => void;
}

/** The inspector's four tabs, Chart type, Refine, Annotate and Layout, each hosting its panels. */
export function VisualizeStep(_props: VisualizeStepProps): JSX.Element {
  return <div data-stub="VisualizeStep" />;
}
