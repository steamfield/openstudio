import type { ReactNode } from 'react';
import { Button } from './Button';
import { classes } from './classes';
import { Icon } from './Icon';

/**
 * Notice: an inline note between two hairlines, `line-strong` above and `line`
 * below, never a box or a side stripe. Warning and danger color only the title
 * and its warning icon.
 */

/** `info` (default) and `warning` render `role="status"`; `danger` renders `role="alert"`, unless `isLive` is false. */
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
  /** Closes the notice from the right end of its title row. */
  onDismiss?(): void;
  /**
   * Whether the notice is a live region with its tone's role (default true).
   * False renders it with no role, for a caller whose own live region already
   * announces the message, so it is not read twice.
   */
  isLive?: boolean;
}

const ROLE_BY_TONE: Record<NoticeTone, 'status' | 'alert'> = {
  info: 'status',
  warning: 'status',
  danger: 'alert',
};

const TITLE_COLOR_BY_TONE: Record<NoticeTone, string> = {
  info: 'text-ink',
  warning: 'text-warning',
  danger: 'text-danger',
};

/** An inline notice. */
export function Notice({
  tone = 'info',
  title,
  children,
  actions,
  onDismiss,
  isLive = true,
}: NoticeProps) {
  const showsWarningIcon = tone !== 'info';

  return (
    <div
      role={isLive ? ROLE_BY_TONE[tone] : undefined}
      className="flex flex-col gap-2 border-t border-t-line-strong border-b border-b-line py-3 text-ink-2"
    >
      {onDismiss ? (
        <div className="flex items-start gap-2">
          <p
            className={classes(
              'type-body-strong flex min-w-0 flex-1 items-center gap-2 self-center',
              TITLE_COLOR_BY_TONE[tone],
            )}
          >
            {showsWarningIcon && (
              <span role="img" aria-label="Warning" className="inline-flex shrink-0">
                <Icon name="warning" />
              </span>
            )}
            {title}
          </p>
          <span className="shrink-0">
            <Button
              variant="ghost"
              icon="close"
              aria-label="Dismiss notification"
              onPress={onDismiss}
            />
          </span>
        </div>
      ) : (
        <p
          className={classes('type-body-strong flex items-center gap-2', TITLE_COLOR_BY_TONE[tone])}
        >
          {showsWarningIcon && <Icon name="warning" />}
          {title}
        </p>
      )}
      {children && <div className="type-body">{children}</div>}
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
