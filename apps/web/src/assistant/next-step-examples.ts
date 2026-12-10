/** Local chat examples from the current chart; never calls a model. */
import type { ChromeText } from '@opendata-ai/openchart-core';
import { withheldColumns } from '@openstudio/core/assistant/withheld';
import { deriveChartType } from '@openstudio/core/chart-type';
import { readAssignment } from '@openstudio/core/chart-types/assign';
import { fieldType } from '@openstudio/core/document';
import type { StudioProject } from '@openstudio/core/project';
import { NON_MEASURE_NAME, NUMBER_TYPES } from './example-requests';

const TIME_NAME = /(^|_)(year|month|quarter|day|date)(_|$)/i;

function written(value: string | ChromeText | undefined): boolean {
  return Boolean((typeof value === 'string' ? value : value?.text)?.trim());
}

/** Returns requests the current chart still needs and the shared data can support. */
export function nextStepExamples(project: StudioProject, { rows }: { rows: boolean }): string[] {
  const { spec } = project;
  const excluded = withheldColumns(project).rows;
  const columns = [...new Set(spec.data.flatMap(Object.keys))]
    .filter((name) => name.trim() && !excluded.has(name))
    .map((name) => ({
      name,
      label: spec.fields?.[name]?.label ?? name,
      type: fieldType(spec.data, name, spec.fields),
    }));
  const measure = columns.find(
    ({ name, type }) => NUMBER_TYPES.has(type) && !NON_MEASURE_NAME.test(name),
  );
  const time = columns.find(({ name, type }) => type === 'date' || TIME_NAME.test(name));
  const category = columns.find(({ type }) => type === 'text');
  const dimension = time ?? category;
  const assignment = readAssignment(spec, project.recipe);
  const matchesChart =
    deriveChartType(spec) === (time ? 'line' : 'bar') &&
    assignment.labels?.length === 1 &&
    assignment.labels[0] === dimension?.name &&
    assignment.values?.length === 1 &&
    assignment.values[0] === measure?.name &&
    !assignment.groupBy?.length;
  return [
    ...(measure && dimension && !matchesChart
      ? [`Show ${measure.label} by ${dimension.label} as a ${time ? 'line' : 'bar'} chart`]
      : []),
    ...(written(spec.chrome?.title) && written(spec.chrome?.subtitle)
      ? []
      : ['Write a title and description that say what the data shows']),
    ...(rows && measure ? [`Point out the highest ${measure.label}`] : []),
  ];
}
