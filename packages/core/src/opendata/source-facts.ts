/** Derives what a project's OpenData query and rows establish about its source and period. */
import { withheldColumns } from '../assistant/withheld';
import { pointsShareMapRows } from '../geography/predicates';
import { preparationProblem } from '../preparation';
import type { StudioProject } from '../project';
import { mapOf } from '../spec-kind';
import { calendar, covers, observedPeriod } from './source-coverage';
import { filterPeriod } from './source-filter';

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
  project: StudioProject,
  options: { accepted: boolean },
): SourceFacts | undefined {
  if (!project.dataOrigin) return;
  const { title, datasets, retrievedAt } = project.dataOrigin;
  const filter = filterPeriod(project.dataOrigin, options.accepted);
  const observed = projectPeriod(project);
  return {
    title,
    datasets: [...datasets],
    retrievedAt,
    filter,
    observed,
    conflict: contradicts(project, filter),
  };
}

/** Reads visible dates once for shared rows and separately for independent point data. */
export function projectPeriod(project: StudioProject): PeriodFact {
  if (preparationProblem(project)) return { kind: 'unavailable', reason: 'ambiguous' };
  const { spec } = project;
  const withheld = withheldColumns(project);
  const rows = observedPeriod(spec.data, spec.fields, withheld.rows);
  const points = mapOf(spec)?.points;
  if (!points || pointsShareMapRows(spec, project.geography)) return rows;
  const symbols = observedPeriod(points.data, spec.fields, withheld.points);
  if (symbols.kind === 'unavailable' && symbols.reason === 'notStated') return rows;
  if (rows.kind === 'unavailable' && rows.reason === 'notStated') return symbols;
  return { kind: 'unavailable', reason: 'ambiguous' };
}

/**
 * The calendar years verified facts name. A range names only its two inclusive end years, and a
 * list only its members, so a gap is never filled.
 */
export function periodYears(facts: SourceFacts): string[] {
  if (facts.conflict) return [];
  return [...new Set([facts.filter, facts.observed].flatMap(verifiedYears))].sort();
}

/** Calendar years explicitly supported by one observation or filter. */
export function verifiedYears(period: PeriodFact): string[] {
  if (period.kind !== 'verified') return [];
  const { coverage } = period;
  if (coverage.kind === 'values') return coverage.values.map((value) => value.slice(0, 4));
  return [
    ...(coverage.bounds[0] === '[' ? [coverage.from.slice(0, 4)] : []),
    ...(coverage.bounds[1] === ']' ? [coverage.to.slice(0, 4)] : []),
  ];
}

function contradicts(project: StudioProject, filter: PeriodFact) {
  if (filter.kind !== 'verified') return false;
  const { coverage, field } = filter;
  const precision = coverage.kind === 'values' ? coverage.values[0].length : coverage.from.length;
  const names = new Set(project.source.flatMap(Object.keys));
  for (const name of names) {
    if (name.toLowerCase() !== field.toLowerCase()) continue;
    for (const row of project.source) {
      const date = calendar(row[name]);
      if (!date || date.length < precision || !covers(coverage, date.slice(0, precision)))
        return true;
    }
  }
  return false;
}

function rangeCopy({ from, to, bounds }: Extract<Coverage, { kind: 'range' }>) {
  if (bounds === '[]') return `Filtered to ${from}–${to}`;
  const start = bounds[0] === '[' ? 'from' : 'after';
  const end = bounds[1] === ']' ? 'through' : 'to before';
  return `Filtered ${start} ${from} ${end} ${to}`;
}

/** Describes a query period without losing dates, gaps or exclusive bounds. */
export function filterCopy(filter: PeriodFact) {
  if (filter.kind === 'unavailable') return 'Not available from this query';
  const { coverage } = filter;
  const suffix = filter.kind === 'unverified' ? ' (unverified filter)' : '';
  if (coverage.kind === 'range') return rangeCopy(coverage) + suffix;
  const noun = coverage.values[0].length === 4 ? 'Year' : 'Date';
  const label = coverage.values.length === 1 ? noun : `${noun}s`;
  return `${label}: ${coverage.values.join(', ')}${suffix}`;
}
