/** Which parts of a chart a person set since an agent last saved it. */
import type { ChartPart } from '@openstudio/core/changed-parts';

/** A part a person set, and when the store first saw it differ from what the agent left. */
export interface PersonPart {
  part: ChartPart;
  /** Milliseconds since the epoch. */
  at: number;
  /** The chart's revision at that time. */
  revision: number;
}

/**
 * What is known about a person's work on a chart. `none` means no agent has saved it, so nothing
 * is protected. `unreadable` means the record is damaged, so nobody can say.
 */
export type PersonParts =
  { status: 'none' } | { status: 'known'; parts: PersonPart[] } | { status: 'unreadable' };
