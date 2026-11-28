import type { JSX } from 'react';

/**
 * Lane g. The render failure on the paper, from the RenderError mock. The
 * canvas shows it above the (still mounted) chart while `state.renderError` is set.
 *
 * Contract:
 * - A danger Notice titled "The chart could not be drawn", whose body is "The
 *   chart engine stopped after your last change. Your data is unchanged." and
 *   then `message` in `type-data text-muted`.
 * - Its action is a secondary Button "Undo last change" that calls `undo()` from
 *   `useEditor()`. Without `canUndo` the button is disabled and the caption
 *   "There is no earlier change in this session to undo." explains why.
 * - The step footer's Proceed turns secondary meanwhile (`selectProceedVariant`).
 */

/** Props for {@link RenderErrorNotice}. */
export interface RenderErrorNoticeProps {
  /** The chart engine's message. */
  message: string;
}

/** The render failure notice on the paper. */
export function RenderErrorNotice({ message }: RenderErrorNoticeProps): JSX.Element {
  return <div data-stub="RenderErrorNotice" title={message} />;
}
