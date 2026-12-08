/** W9's sample is imported and charted through the same core operations as the editor. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { readPastedTable } from '../../../lib/studio-data';
import type { OperationCall, StudioProject } from '../../../lib/studio-demo';
import { demoContext, runOperation } from '../../../lib/studio-demo-operations';
import { SAMPLE } from './axes-labels-sorting';

export function start(): StudioProject {
  const reading = readPastedTable(SAMPLE);
  if (!reading.ok) throw new Error(`W9 sample refused: ${reading.message}`);
  let project = reading.project;
  for (const call of [
    { name: 'chartType.choose', input: { type: 'bar' } },
    { name: 'labels.setDataLabels', input: { choice: 'none' } },
  ] satisfies OperationCall[]) {
    const result = runOperation(
      project,
      call,
      demoContext('axes-start', () => 1000),
    );
    if (!result.ok) throw new Error(`W9 setup ${call.name} refused: ${result.message}`);
    project = result.project;
  }
  return project;
}
export function chartOf(project: StudioProject): ChartSpec {
  return project.spec as ChartSpec;
}
export function axisTitle(project: StudioProject, axis: 'x' | 'y'): string {
  const config = chartOf(project).encoding[axis]?.axis;
  return typeof config === 'object' && config ? (config.title ?? '') : '';
}
export function fieldCall(
  _project: StudioProject,
  key: string,
  title: string,
): OperationCall | null {
  return key === 'x' || key === 'y' ? { name: 'axis.setTitle', input: { axis: key, title } } : null;
}
export function fieldValue(project: StudioProject, key: string): string | undefined {
  return key === 'x' || key === 'y' ? axisTitle(project, key) : undefined;
}
export function valuesOf(project: StudioProject) {
  const chart = chartOf(project);
  const vertical = chart.encoding.x?.type !== 'quantitative';
  const categoryAxis = vertical ? 'x' : 'y';
  const valueAxis = vertical ? 'y' : 'x';
  const sort = chart.encoding[categoryAxis]?.sort;
  const by = Array.isArray(sort)
    ? 'manual'
    : sort === '-x' || sort === '-y' || sort === 'x' || sort === 'y'
      ? 'value'
      : sort === 'ascending' || sort === 'descending'
        ? 'name'
        : 'data';
  const rows = [...project.source];
  if (by === 'value')
    rows.sort(
      (a, b) => (Number(b.Journeys) - Number(a.Journeys)) * (String(sort).startsWith('-') ? 1 : -1),
    );
  if (by === 'name')
    rows.sort(
      (a, b) => String(a.Route).localeCompare(String(b.Route)) * (sort === 'descending' ? -1 : 1),
    );
  const order = Array.isArray(sort) ? sort.map(String) : rows.map((row) => String(row.Route));
  const zero = chart.encoding[valueAxis]?.scale?.zero;
  return {
    vertical,
    categoryAxis,
    valueAxis,
    by,
    order,
    shown:
      chart.labels !== false &&
      (typeof chart.labels !== 'object' || chart.labels.density !== 'none'),
    zero: zero === undefined ? 'auto' : zero ? 'true' : 'false',
  } as const;
}
export function chartDescription(project: StudioProject): string {
  const value = valuesOf(project);
  return `${value.vertical ? 'Column' : 'Bar'} chart of illustrative weekly journeys; axis title: ${axisTitle(project, value.valueAxis) || 'none'}; baseline: ${value.zero}; values: ${value.shown ? 'shown' : 'hidden'}; order: ${value.order.join(', ')}`;
}
