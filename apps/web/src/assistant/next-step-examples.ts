/** Browser-only chat examples from the source columns; never calls a model. */
import { withheldColumns } from '@openstudio/core/assistant/withheld';
import { fieldType } from '@openstudio/core/document';
import type { StudioProject } from '@openstudio/core/project';
import { NON_MEASURE_NAME, NUMBER_TYPES } from './example-requests';

const TIME_NAME = /(^|_)(year|month|quarter|day|date)(_|$)/i;

/** Returns chart, title and emphasis requests when the source can support them. */
export function nextStepExamples(project: StudioProject): string[] {
  const excluded = withheldColumns(project).rows;
  const columns = [...new Set(project.source.flatMap(Object.keys))]
    .filter((name) => name.trim() && !excluded.has(name))
    .map((name) => ({ name, type: fieldType(project.source, name, project.sourceFields) }));
  const measure = columns.find(
    ({ name, type }) => NUMBER_TYPES.has(type) && !NON_MEASURE_NAME.test(name),
  );
  const time = columns.find(({ name, type }) => type === 'date' || TIME_NAME.test(name));
  const category = columns.find(({ type }) => type === 'text');
  const dimension = time ?? category;
  return [
    ...(measure && dimension
      ? [`Show ${measure.name} by ${dimension.name} as a ${time ? 'line' : 'bar'} chart`]
      : []),
    'Write a title and description that say what the data shows',
    ...(measure ? [`Point out the highest ${measure.name}`] : []),
  ];
}
