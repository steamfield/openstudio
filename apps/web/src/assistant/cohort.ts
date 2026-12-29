/** Builds public trend requests and checks the scope of proposed replacement rows. */
import type { DataRow } from '@opendata-ai/openchart-core';
import type { ImportedData } from '@openstudio/core/document';
import {
  type AcceptedPublicSource,
  matchesAcceptedSource,
} from '@openstudio/core/opendata/accepted-source';
import { sourceFacts } from '@openstudio/core/opendata/source-facts';
import { isPendingData } from '@openstudio/core/pending-data';
import type { StudioProject } from '@openstudio/core/project';
import type { FixedCohort } from '../opendata/request';
import { fieldLabel } from './example-requests';
import { chartFields, exampleFields, observations } from './next-step-examples';

const MAX_NAMES = 20;
const MAX_GAPS = 5;

/** A scope the author can put in the composer without sending a request. */
export interface TrendChoice {
  label: string;
  question: string;
  cohort?: FixedCohort;
}

/** Names the population without assuming every category is a state. */
export function groupNoun(field: string) {
  return /^state([ _-]?name)?$/i.test(field) ? 'states' : 'groups';
}

function groupNames(rows: DataRow[], field: string) {
  return rows.map((row) => {
    const value = row[field];
    return typeof value === 'string' ? value.trim() : '';
  });
}

function validNames(names: string[]) {
  return (
    names.length >= 2 &&
    names.length <= MAX_NAMES &&
    names.every(Boolean) &&
    new Set(names).size === names.length
  );
}

function singlePeriod(project: StudioProject, fields: ReturnType<typeof chartFields>) {
  const facts = sourceFacts(project, { accepted: true });
  if (!facts || facts.conflict) return false;
  if (fields.time) return observations(project.spec.data, fields).periods.size === 1;
  const { filter } = facts;
  return (
    filter.kind === 'verified' &&
    filter.coverage.kind === 'values' &&
    filter.coverage.values.length === 1
  );
}

/**
 * Offers a draft only for an accepted public snapshot.
 * @returns Undefined without a snapshot, or an empty list when the author must describe the scope.
 */
export function trendChoices(
  project: StudioProject,
  accepted?: AcceptedPublicSource,
): TrendChoice[] | undefined {
  if (!matchesAcceptedSource(project, accepted)) return;
  const fields = chartFields(project, 'revision');
  const { group, measure } = fields;
  if (!measure || !singlePeriod(project, fields)) return;
  if (!group) return [];
  const names = groupNames(project.spec.data, group);
  if (!validNames(names)) return [];
  // Only put names from the accepted source in a draft, never values from a derived column.
  const source = new Set(groupNames(project.source, group));
  if (!names.every((name) => source.has(name))) return [];
  const noun = groupNoun(group);
  const count = `${names.length} ${noun}`;
  const label = fieldLabel(measure, project.spec.fields?.[measure]?.label);
  const ask = (scope: string) =>
    `Show ${label} over time for ${scope}. Keep the current measure and units.`;
  return [
    {
      label: `These same ${count}`,
      question: ask(`only these ${count} in every year: ${names.join(', ')}`),
      cohort: { field: group, names },
    },
    {
      label: `Each year's top ${count}`,
      question: ask(`each year's top ${count}. The ${noun} can change each year`),
    },
    { label: `All available ${noun}`, question: ask(`all available ${noun}`) },
  ];
}

/** Why the result can't be accepted for this cohort, or undefined when its groups match. */
export function cohortProblem(
  project: StudioProject,
  imported: ImportedData,
  cohort: FixedCohort | undefined,
): string | undefined {
  if (!cohort) return;
  const { field } = cohort;
  const names = cohort.names.map((name) => name.trim());
  if (!field.trim() || !validNames(names))
    return 'Choose 2 to 20 distinct groups with nonblank names.';
  const noun = groupNoun(field);
  if (!Object.hasOwn(imported.fields, field))
    return `This result has no “${field}” column to check the chosen ${noun}.`;
  const source = new Set(groupNames(project.source, field));
  const received = new Set(groupNames(imported.rows, field));
  if (
    received.size !== names.length ||
    !names.every((name) => source.has(name) && received.has(name))
  )
    return `This result does not keep the same ${names.length} ${noun}.`;
}

/** A review fact and whether to emphasize a changed grouping, measure or unit. */
export interface ScopeNote {
  kind: 'groups' | 'rows' | 'dates' | 'measure' | 'units' | 'gap';
  text: string;
  changed?: true;
}

type Coverage = ReturnType<typeof observations>;

function dates({ periods }: Coverage) {
  const ordered = [...periods].sort();
  if (!ordered.length) return 'No dates';
  return ordered.length === 1 ? ordered[0] : `${ordered[0]}–${ordered.at(-1)}`;
}

function gapNotes({ periods, series, incomplete }: Coverage, where: string) {
  const notes: string[] = [];
  if (incomplete)
    notes.push(
      `${incomplete} ${incomplete === 1 ? 'row' : 'rows'} ${where} ${incomplete === 1 ? 'has' : 'have'} a missing group, period or value.`,
    );
  const dates = [...periods].sort();
  if (!dates.length) return notes;
  const annual = dates.every((date) => date.length === 4);
  const expected = annual
    ? Array.from({ length: Number(dates.at(-1)) - Number(dates[0]) + 1 }, (_, i) =>
        String(Number(dates[0]) + i),
      )
    : dates;
  let remaining = 0;
  for (const [name, values] of series) {
    const count = expected.length - values.size;
    if (!count) continue;
    if (notes.length >= MAX_GAPS) {
      remaining += count;
      continue;
    }
    const missing = expected.filter((date) => !values.has(date)).slice(0, MAX_GAPS);
    const more = count > missing.length ? ` and ${count - missing.length} more` : '';
    notes.push(`${name || 'The series'} is missing ${missing.join(', ')}${more}.`);
  }
  if (remaining) notes.push(`${remaining} more observations are missing.`);
  return notes;
}

function unit(columns: ImportedData['columns'], measure?: string) {
  if (!measure) return;
  const column = columns?.[measure];
  if (typeof column?.unit === 'string' && column.unit.trim()) return column.unit.trim();
  const format = column?.format;
  if (format?.type === 'number') return format.number.prefix.trim() || format.number.suffix.trim();
}

function measureNotes(
  project: StudioProject,
  imported: ImportedData,
  current?: string,
  next?: string,
): ScopeNote[] {
  const notes: ScopeNote[] = [];
  if (current && current === next) {
    notes.push({
      kind: 'measure',
      text: fieldLabel(current, project.spec.fields?.[current]?.label),
    });
  } else if (current || next) {
    notes.push({
      kind: 'measure',
      text: `Measure changed from ${current ?? 'none'} to ${next ?? 'none'}.`,
      changed: true,
    });
  }
  const metadata =
    current && (project.spec.fields?.[current]?.unit ?? project.sourceFields?.[current]?.unit);
  const before =
    (typeof metadata === 'string' && metadata.trim()) || unit(project.columns, current);
  const after = unit(imported.columns, next);
  const units =
    before && after
      ? before === after
        ? `Units: ${before}.`
        : `Units changed from ${before} to ${after}.`
      : 'Units not reported.';
  if (before && !after) notes.push({ kind: 'units', text: `Current units: ${before}.` });
  if (after && !before) notes.push({ kind: 'units', text: `Result units: ${after}.` });
  notes.push({
    kind: 'units',
    text: units,
    ...(before && after && before !== after && { changed: true }),
  });
  return notes;
}

function count(n: number, plural: string) {
  return `${n} ${n === 1 ? plural.slice(0, -1) : plural}`;
}

/** Compares the scope of a replacement with the current chart, ahead of the preview. */
export function scopeNotes(project: StudioProject, imported: ImportedData): ScopeNote[] {
  if (isPendingData(project)) return [];
  const fields = chartFields(project, 'revision');
  const next = exampleFields(imported.fields, fields);
  const current = observations(project.spec.data, fields);
  const proposed = observations(imported.rows, next);
  const notes: ScopeNote[] = [];
  if (fields.group && fields.group === next.group) {
    const noun = groupNoun(fields.group);
    notes.push({
      kind: 'groups',
      text: `${count(current.series.size, noun)} now, ${proposed.series.size} in this result.`,
    });
    if (
      current.series.size === proposed.series.size &&
      [...current.series.keys()].some((name) => !proposed.series.has(name))
    )
      notes.push({ kind: 'groups', text: 'The group names changed.' });
  } else if (fields.group || next.group) {
    notes.push({
      kind: 'groups',
      text: `Grouping changed from ${fields.group ?? 'none'} to ${next.group ?? 'none'}.`,
      changed: true,
    });
  }
  notes.push({
    kind: 'rows',
    text: `${count(project.spec.data.length, 'rows')} now, ${imported.rows.length} in this result.`,
  });
  if (fields.time || next.time)
    notes.push({
      kind: 'dates',
      text: `${dates(current)} now, ${dates(proposed)} in this result.`,
    });
  return [
    ...notes,
    ...measureNotes(project, imported, fields.measure, next.measure),
    ...gapNotes(current, 'now').map(
      (note): ScopeNote => ({ kind: 'gap', text: `Current chart: ${note}` }),
    ),
    ...gapNotes(proposed, 'in this result').map((text): ScopeNote => ({ kind: 'gap', text })),
  ];
}
