/**
 * One group of the match report, such as "Not matched": a heading with its count at the right on a
 * `line` hairline, then its rows. Each row is a place with its row count and its fix.
 */
import type { JSX, ReactNode } from 'react';
import { classes } from '../../../../../ui';
import { formatCount } from './match-view';

/** Props for {@link MatchGroup}. */
export interface MatchGroupProps {
  /** The group's name from the board, such as "Not matched". */
  title: string;
  /** How many places the group holds. */
  count: number;
  /** The group's rows and actions. */
  children: ReactNode;
}

/** A titled, counted group of places in the Match section. */
export function MatchGroup({ title, count, children }: MatchGroupProps): JSX.Element {
  return (
    <section className="grid gap-2 pt-3">
      <h3 className="type-body-strong flex items-baseline border-b border-line pb-2 text-ink">
        {title}
        <span className="type-caption ml-auto text-muted">{formatCount(count)}</span>
      </h3>
      {children}
    </section>
  );
}

/** Props for {@link PlaceRow}. */
export interface PlaceRowProps {
  /** The place as the report names it. */
  title: string;
  /** A short note at the row's right, such as "1 row" or "4.1 and 4.3". */
  note?: string;
  /** The row's fixes, under its name. */
  children?: ReactNode;
  /** Whether a hairline closes the row; off where the group's own actions follow it. */
  divided?: boolean;
}

/** One place in a group: its name and note, then its fixes, over a hairline. */
export function PlaceRow({ title, note, children, divided = true }: PlaceRowProps): JSX.Element {
  return (
    <div className={classes('grid gap-2', divided && 'border-b border-line pb-3')}>
      <p className="type-body flex items-baseline gap-2 text-ink">
        <span className="min-w-0 break-words">{title}</span>
        {note !== undefined && (
          <span className="type-caption ml-auto shrink-0 text-muted">{note}</span>
        )}
      </p>
      {children}
    </div>
  );
}
