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

/** A status badge. It sets no role; a live save state wraps it in one. */
export function Badge(_props: BadgeProps) {
  return <span data-stub="Badge" />;
}
