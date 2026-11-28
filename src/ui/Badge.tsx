import { classes } from './classes';

/** Badge: a status word after a 7px square marker, in `type-caption`. */

/**
 * `neutral` (default) is a hollow `ink-2` marker, as "Draft"; `done` is a
 * filled `ink` marker, as "Saved" or "Published"; `warning` is filled
 * `warning`, as "Unpublished changes"; `danger` is filled `danger`, as "Not saved".
 */
export type BadgeTone = 'neutral' | 'done' | 'warning' | 'danger';

/** Props for {@link Badge}. */
export interface BadgeProps {
  /** The marker and text color. */
  tone?: BadgeTone;
  /** The status word. */
  children: string;
}

const TEXT_COLOR_BY_TONE: Record<BadgeTone, string> = {
  neutral: 'text-ink-2',
  done: 'text-ink',
  warning: 'text-warning',
  danger: 'text-danger',
};

/** Only the neutral marker is hollow; the others fill with the text color. */
const FILLED_MARKER_TONES: readonly BadgeTone[] = ['done', 'warning', 'danger'];

/** A status badge. It sets no role; a live save state wraps it in one. */
export function Badge({ tone = 'neutral', children }: BadgeProps) {
  const isFilled = FILLED_MARKER_TONES.includes(tone);

  return (
    <span
      className={classes(
        'type-caption inline-flex items-center gap-2 whitespace-nowrap',
        TEXT_COLOR_BY_TONE[tone],
      )}
    >
      {/* 7px is off the 4px spacing scale; `size-[7px]` is a length, not a color. */}
      <span
        aria-hidden="true"
        className={classes('size-[7px] border border-current', isFilled && 'bg-current')}
      />
      {children}
    </span>
  );
}
