/** Derives what a project's OpenData query and rows establish about its source and period. */
import type { StudioProject } from '../project';

/** Dates or years a fact covers, as `YYYY` or ISO dates. */
export type Coverage =
  | { kind: 'values'; values: string[] }
  | { kind: 'range'; from: string; to: string; bounds: '[]' | '[)' | '(]' | '()' };

/** A period and how far it can be trusted. Only `verified` may support a claim in chart text. */
export type PeriodFact =
  | { kind: 'verified' | 'unverified'; field: string; coverage: Coverage }
  | { kind: 'unavailable'; reason: 'notStated' | 'ambiguous' | 'conflicting' };

/** Source facts that are safe to show and to send: never SQL, parameters or arbitrary filters. */
export interface SourceFacts {
  title: string;
  datasets: string[];
  retrievedAt: string;
  /** The period the saved query filters to. Unverified unless this member accepted these rows. */
  filter: PeriodFact;
  /** The period the prepared rows contain. */
  observed: PeriodFact;
  /** The filter and the source rows contradict each other, so neither supports a combined claim. */
  conflict: boolean;
}

/**
 * Reads the source facts of a project, or undefined when it has no OpenData origin.
 *
 * @param options.accepted - Whether the member's record matches `acceptedSource(project)`.
 */
export function sourceFacts(
  _project: StudioProject,
  _options: { accepted: boolean },
): SourceFacts | undefined {
  throw new Error('not implemented');
}

/**
 * The calendar years verified facts name. A range names only its two inclusive end years, and a
 * list only its members, so a gap is never filled.
 */
export function periodYears(_facts: SourceFacts): string[] {
  throw new Error('not implemented');
}
