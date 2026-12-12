/** Tool schema walkers and fixtures shared by the schema lowering tests. */
import { CANDIDATE_TOOL } from '@openstudio/core/assistant/candidate';
import { COMPUTE_TOOL } from '@openstudio/core/assistant/compute';
import { SUGGEST_TOOL } from '@openstudio/core/assistant/suggest';
import { assistantTools } from '@openstudio/core/assistant/tools';

export const roots = [
  'data_setColumnType',
  'sorting_setOrder',
  'labels_setFormat',
  'lines_setSeriesStyle',
  'table_setSort',
];

export const tools = () => [
  ...assistantTools().map(({ name, description, input }) => ({ name, description, input })),
  COMPUTE_TOOL,
  SUGGEST_TOOL,
  CANDIDATE_TOOL,
];

export const auxiliaryExamples: Record<string, readonly unknown[]> = {
  compute_rows: [{ transforms: [] }],
  suggest_text: [{ field: 'title', options: ['Annual revenue'] }],
  start_candidate: [{ title: 'Revenue by company', caption: 'Compares each company' }],
};
