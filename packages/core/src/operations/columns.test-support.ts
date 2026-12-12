/** Helpers and fixtures shared by the Columns operations tests beside it. */
import { run } from '../../test/fixtures/operation-assertions';
import { dataTable } from '../../test/generate/tables-custom';
import { newChartFromText } from '../new-chart';
import type { StudioProject } from '../project';
import { chartOf } from '../spec-kind';

export const line = { labels: ['Year'], values: ['Rate'], groupBy: ['Company'] };

export const companies = ['Apple', 'Microsoft', 'Alphabet', 'Amazon', 'Meta'];

export const wideCsv = dataTable([
  {
    Year: '2023',
    Apple: '1',
    Microsoft: '2',
    Alphabet: '3',
    Amazon: '4',
    Meta: '5',
    Region: 'West',
  },
  {
    Year: '2024',
    Apple: '2',
    Microsoft: '3',
    Alphabet: '4',
    Amazon: '5',
    Meta: '6',
    Region: 'East',
  },
]).csv;

export function wideLine(csv = wideCsv): StudioProject {
  const table = newChartFromText(csv);
  const result = run(table, 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['Year'], values: ['Apple'] },
  });
  if (!result.ok) throw new Error(`Line fixture: ${result.message}`);
  return result.project;
}

export function stackedLine(): StudioProject {
  const result = run(wideLine(), 'columns.set', { role: 'values', columns: companies });
  if (!result.ok) throw new Error(`Stack fixture: ${result.message}`);
  return result.project;
}

export function stackedPie(): StudioProject {
  const table = newChartFromText(wideCsv);
  const pie = run(table, 'chartType.choose', {
    type: 'pie',
    assignment: { labels: ['Region'], values: ['Apple'] },
  });
  if (!pie.ok) throw new Error(`Pie fixture: ${pie.message}`);
  const result = run(pie.project, 'columns.set', { role: 'values', columns: companies });
  if (!result.ok) throw new Error(`Stack fixture: ${result.message}`);
  return result.project;
}

export function encoding(project: StudioProject) {
  const chart = chartOf(project.spec);
  if (!chart) throw new Error('Expected a chart');
  return chart.encoding;
}
