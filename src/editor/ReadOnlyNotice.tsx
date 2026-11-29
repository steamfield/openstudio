/** Inline notice shown while another tab owns the open chart. */

import type { JSX } from 'react';

/** Props for {@link ReadOnlyNotice}. */
export interface ReadOnlyNoticeProps {
  /** Called when the author presses Take over. */
  onTakeOver?: () => void;
}

/** Announces that another tab owns this chart and offers Take over as the primary action. */
export function ReadOnlyNotice(_props: ReadOnlyNoticeProps): JSX.Element | null {
  return null;
}
