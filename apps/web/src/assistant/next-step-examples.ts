/** Local chat examples from the current chart and its usable observations. */
import type { ChromeText, DataRow } from '@opendata-ai/openchart-core';
import { withheldColumns } from '@openstudio/core/assistant/withheld';
import { deriveChartType } from '@openstudio/core/chart-type';
import { readAssignment } from '@openstudio/core/chart-types/assign';
import { type FieldType, fieldType } from '@openstudio/core/document';
import { calendar, timeField } from '@openstudio/core/opendata/source-coverage';
import type { StudioProject } from '@openstudio/core/project';
import { fieldLabel, NON_MEASURE_NAME } from './example-requests';

function written(value: string | ChromeText | undefined): boolean {
  return Boolean((typeof value === 'string' ? value : value?.text)?.trim());
}

/** Identifies separate measures, groups and periods for suggestions and import review. */
export function exampleFields(
  fields: Record<string, FieldType>,
  preferred: { group?: string; measure?: string } = {},
) {
  const columns = Object.keys(fields);
  const isTime = (name: string) =>
    fields[name] === 'date' ||
    timeField(name) ||
    /(^|_)(year|month|quarter|day|date)(_|$)/i.test(name);
  const groups = columns.filter((name) => fields[name] === 'text' && !isTime(name));
  const measures = columns.filter(
    (name) => fields[name] === 'number' && !isTime(name) && !NON_MEASURE_NAME.test(name),
  );
  return {
    time: columns.find(isTime),
    group: groups.find((name) => name === preferred.group) ?? groups[0],
    measure: measures.find((name) => name === preferred.measure) ?? measures[0],
  };
}

/** Uses the chart's visible fields, including a mapped series ahead of unrelated text. */
export function chartFields(project: StudioProject, purpose: 'comparison' | 'revision') {
  const { spec } = project;
  const excluded = withheldColumns(project).rows;
  const names = [...new Set(spec.data.flatMap(Object.keys))].filter(
    (name) => name.trim() && !excluded.has(name),
  );
  const assignment = readAssignment(spec, project.recipe);
  return exampleFields(
    Object.fromEntries(names.map((name) => [name, fieldType(spec.data, name, spec.fields)])),
    {
      group:
        assignment.groupBy?.[0] ?? assignment.labels?.[0] ?? project.geography?.match?.columns[0],
      measure: purpose === 'revision' ? assignment.values?.[0] : undefined,
    },
  );
}

/** Counts a period once per named series, and keeps incomplete rows visible for review. */
export function observations(
  rows: DataRow[],
  { time, group, measure }: ReturnType<typeof exampleFields>,
) {
  const periods = new Set<string>();
  const series = new Map<string, Set<string>>();
  let incomplete = 0;
  for (const row of rows) {
    const name = group ? row[group] : '';
    const key = typeof name === 'string' ? name.trim() : '';
    const period = time && calendar(row[time]);
    if (period) periods.add(period);
    if (group && !key) {
      incomplete++;
      continue;
    }
    const values = series.get(key) ?? new Set<string>();
    series.set(key, values);
    const value = measure && row[measure];
    if ((time && !period) || (measure && !hasNumber(value))) incomplete++;
    else if (period) values.add(period);
  }
  return { periods, series, incomplete };
}

function hasNumber(value: unknown) {
  return typeof value === 'number'
    ? Number.isFinite(value)
    : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value));
}

function comparison(project: StudioProject, fields: ReturnType<typeof exampleFields>) {
  const { spec } = project;
  const { time, group, measure } = fields;
  if (!measure || spec.data.length < 2) return;
  const { series } = observations(spec.data, fields);
  const trend = time && [...series.values()].some((times) => times.size >= 2);
  const dimension = trend ? time : series.size >= 2 && group;
  if (!dimension) return;
  const kind = trend ? 'line' : 'bar';
  const split = trend && series.size > 1 && group;
  const assignment = readAssignment(spec, project.recipe);
  if (
    deriveChartType(spec) === kind &&
    assignment.labels?.length === 1 &&
    assignment.labels[0] === dimension &&
    assignment.values?.length === 1 &&
    assignment.values[0] === measure &&
    (!split || assignment.groupBy?.[0] === split)
  )
    return;
  const label = (name: string) => fieldLabel(name, spec.fields?.[name]?.label);
  const grouping = split ? `, one line per ${label(split)}` : '';
  return `Show ${label(measure)} by ${label(dimension)} as a ${kind} chart${grouping}`;
}

/** Returns requests the current chart still needs and the shared data can support. */
export function nextStepExamples(project: StudioProject, { rows }: { rows: boolean }): string[] {
  const { spec } = project;
  const fields = chartFields(project, 'comparison');
  const chart = comparison(project, fields);
  const { measure } = fields;
  return [
    ...(chart ? [chart] : []),
    ...(written(spec.chrome?.title) && written(spec.chrome?.subtitle)
      ? []
      : ['Write a title and description that say what the data shows']),
    ...(rows && measure
      ? [`Point out the highest ${fieldLabel(measure, spec.fields?.[measure]?.label)}`]
      : []),
  ];
}
