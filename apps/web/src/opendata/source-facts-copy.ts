/** Formats the evidence behind an OpenData preview or a saved chart. */
import { profileColumns, readAssignment } from '@openstudio/core/chart-types/assign';
import { pointColorChannel } from '@openstudio/core/geography/predicates';
import { timeField } from '@openstudio/core/opendata/source-coverage';
import type { Coverage, PeriodFact, SourceFacts } from '@openstudio/core/opendata/source-facts';
import { preparationProblem } from '@openstudio/core/preparation';
import type { StudioProject } from '@openstudio/core/project';
import { axisConfigOf, labelAffixesOf } from '@openstudio/core/refine/readers';
import { chartOf, mapOf, tableOf } from '@openstudio/core/spec-kind';

const unavailable = 'Not available from this query';

function rangeCopy({ from, to, bounds }: Extract<Coverage, { kind: 'range' }>) {
  if (bounds === '[]') return `Filtered to ${from}–${to}`;
  const start = bounds[0] === '[' ? 'from' : 'after';
  const end = bounds[1] === ']' ? 'through' : 'to before';
  return `Filtered ${start} ${from} ${end} ${to}`;
}

function filterCopy(filter: PeriodFact) {
  if (filter.kind === 'unavailable') return unavailable;
  const { coverage } = filter;
  const suffix = filter.kind === 'unverified' ? ' (unverified filter)' : '';
  if (coverage.kind === 'range') return rangeCopy(coverage) + suffix;
  const noun = coverage.values[0].length === 4 ? 'Year' : 'Date';
  const label = coverage.values.length === 1 ? noun : `${noun}s`;
  return `${label}: ${coverage.values.join(', ')}${suffix}`;
}

/** Keeps visible coverage separate when it adds evidence or contradicts the filter. */
export function periodCopy({ filter, observed, conflict }: SourceFacts): string[] {
  const lines = [filterCopy(filter)];
  if (filter.kind === 'unavailable' && filter.reason === 'conflicting')
    lines.push('The period filters conflict.');
  if (observed.kind === 'verified') {
    const coverage = observed.coverage;
    const rows =
      coverage.kind === 'values' ? coverage.values.join(', ') : `${coverage.from}–${coverage.to}`;
    const same =
      filter.kind === 'verified' &&
      filter.coverage.kind === 'values' &&
      filter.coverage.values.join(', ') === rows;
    if (!same || conflict) lines.push(`Visible rows: ${rows}`);
  }
  if (conflict) lines.push('The source rows conflict with the filter.');
  return lines;
}

/** Shows retrieval in UTC independently of the author's time zone. */
export function retrievedCopy(retrievedAt: string): string {
  const date = new Date(retrievedAt);
  if (Number.isNaN(date.getTime())) return unavailable;
  const when = date.toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
    hour12: false,
  });
  return `${when} UTC`;
}

function measureFields({ spec, recipe }: StudioProject): string[] {
  if (tableOf(spec)) {
    const numbers = profileColumns(spec).columns.filter(
      ({ field, type }) => type === 'number' && !timeField(field),
    );
    return numbers.length === 1 ? [numbers[0].field] : [];
  }
  const map = mapOf(spec);
  if (map) {
    const field =
      map.points?.size?.field ?? pointColorChannel(map.points)?.field ?? map.encoding.color?.field;
    return field ? [field] : [];
  }
  const { values, y, end } = readAssignment(spec, recipe);
  return [...(values ?? y ?? []), ...(end ?? [])];
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function unitOf(project: StudioProject, field: string) {
  const { spec, sourceFields, columns } = project;
  const column = columns?.[field];
  const unit =
    text(spec.fields?.[field]?.unit) || text(sourceFields?.[field]?.unit) || text(column?.unit);
  if (unit) return unit;
  const chart = chartOf(spec);
  if (chart) {
    const { x, y } = chart.encoding;
    const channel = [x, y].find((item) => item?.field === field);
    const axis = axisConfigOf(channel);
    const labels = labelAffixesOf(chart);
    const affix =
      text(axis.labelPrefix) ||
      text(axis.labelSuffix) ||
      text(labels.prefix) ||
      text(labels.suffix);
    if (affix) return affix;
  }
  const format = column?.format;
  return format?.type === 'number' ? text(format.number.prefix) || text(format.number.suffix) : '';
}

function measureLabel(project: StudioProject, field: string) {
  const { spec, sourceFields } = project;
  const heading = tableOf(spec)?.columns.find(({ key }) => key === field)?.label;
  const label =
    text(spec.fields?.[field]?.label) || text(sourceFields?.[field]?.label) || text(heading);
  const words = field.replace(/[_-]+/g, ' ').trim();
  const name =
    label && label !== field
      ? label
      : words === field
        ? field
        : words.charAt(0).toUpperCase() + words.slice(1);
  const unit = unitOf(project, field);
  return unit && !name.endsWith(`(${unit})`) ? `${name} (${unit})` : name;
}

/** Names the mapped values, or the single numeric measure in a proposed table. */
export function measureCopy(project: StudioProject): string {
  if (preparationProblem(project)) return unavailable;
  return (
    measureFields(project)
      .map((field) => measureLabel(project, field))
      .join(', ') || unavailable
  );
}
