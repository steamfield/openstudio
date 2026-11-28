import type { ReactNode } from 'react';

/**
 * Notice: an inline note between two hairlines, `line-strong` above and `line`
 * below, never a box or a side stripe. Warning and danger color only the title
 * and its warning icon.
 */

/** `info` (default) and `warning` render `role="status"`; `danger` renders `role="alert"`. */
export type NoticeTone = 'info' | 'warning' | 'danger';

/** Props for {@link Notice}. */
export interface NoticeProps {
  /** The tone, which sets the role and the title's color. */
  tone?: NoticeTone;
  /** What happened, in `type-body-strong`, such as "The chart could not be drawn". */
  title: string;
  /** What it means and what to do, in `ink-2`. */
  children?: ReactNode;
  /** Buttons that fix it, set in a row beside or under the text. */
  actions?: ReactNode;
}

/** An inline notice. */
export function Notice(_props: NoticeProps) {
  return <span data-stub="Notice" />;
}
