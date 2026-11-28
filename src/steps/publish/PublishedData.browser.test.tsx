/** Verifies the published-data sentence and the files handed to the browser. */

import { exportCSV } from '@opendata-ai/openchart-vanilla';
import { expect, test } from 'vitest';
import { filteredPublication } from '../../__tests__/fixtures/phase-3-projects';
import { parseProject, prepareProject } from '../../core/project';
import { shippedData } from '../../core/shipped-data';
import { captureProjectDownload } from '../../editor/document-menu.browser';
import { renderStudio } from '../../test/studio';

test('Checks says exactly which columns and filtered rows leave with the chart', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: filteredPublication() });
  const checks = studio.getByRole('region', { name: 'Checks', exact: true });
  const sentence = checks.getByText(
    'What leaves with the chart: the Year and Rate columns, 2 rows. The Region and Note columns stay in this project.',
    { exact: true },
  );
  await expect.element(sentence).toBeVisible();
});

const labeledData = [
  { Year: '2023', Rate: 0.2, Company: 'Acme', Label: 20 },
  { Year: '2024', Rate: 0.3, Company: 'Beta', Label: 30 },
];
const line = {
  mark: 'line',
  data: labeledData,
  encoding: {
    x: { field: 'Year', type: 'ordinal' },
    y: { field: 'Rate', type: 'quantitative' },
  },
};

test.each([
  {
    name: 'a transform output reuses a source column name',
    spec: { ...line, transform: [{ calculate: { op: 'abs', field: 'Label' }, as: 'Rate' }] },
    expected:
      'the Year and Label columns, 2 rows. The Rate and Company columns stay in this project.',
  },
  {
    name: 'the chart ignores an encoding channel',
    spec: {
      ...line,
      encoding: { ...line.encoding, theta: { field: 'Label', type: 'quantitative' } },
    },
    expected:
      'the Year and Rate columns, 2 rows. The Company and Label columns stay in this project.',
  },
  {
    name: 'the engine ignores a transform entry',
    spec: { ...line, transform: [{}] },
    expected:
      'the Year and Rate columns, 2 rows. The Company and Label columns stay in this project.',
  },
  {
    name: 'endpoint labels read another field',
    spec: {
      ...line,
      encoding: { ...line.encoding, color: { field: 'Company', type: 'nominal' } },
      endpointLabels: { valueField: 'Label' },
    },
    expected: 'the Year, Rate, Company and Label columns, 2 rows.',
  },
  {
    name: 'categorical axis labels read another field',
    spec: {
      ...line,
      mark: 'bar',
      encoding: { x: line.encoding.y, y: { ...line.encoding.x, axis: { labelField: 'Label' } } },
    },
    expected: 'the Year, Rate and Label columns, 2 rows. The Company column stays in this project.',
  },
  {
    name: 'table cells and sort read fields beyond the displayed columns',
    spec: {
      type: 'table',
      data: labeledData.map((row) => ({ ...row, History: [1, 2], Order: 1, Notes: 'draft' })),
      columns: [
        { key: 'Company', heatmap: { palette: 'blues', colorByField: 'Rate' } },
        { key: 'Year', sparkline: { valuesField: 'History' } },
      ],
      sort: { column: 'Order', direction: 'desc' },
    },
    expected:
      'the Year, Rate, Company, History and Order columns, 2 rows. The Label and Notes columns stay in this project.',
  },
])('Checks reports what ships when $name', async ({ spec, expected }) => {
  const project = parseProject(JSON.stringify(spec));
  const studio = await renderStudio({ hash: '#/publish', project });
  const checks = studio.getByRole('region', { name: 'Checks', exact: true });
  await expect
    .element(checks.getByText(`What leaves with the chart: ${expected}`, { exact: true }))
    .toBeVisible();
});

const chartPublication = filteredPublication();
const explicitPublication = prepareProject(
  {
    ...chartPublication,
    source: chartPublication.source.map((row, index) =>
      index === 2 ? { ...row, Detail: 'Confirmed' } : row,
    ),
    published: { columns: ['Detail', 'Rate', 'Year', '_rowId'], getTheData: ['Note'] },
  },
  chartPublication.recipe,
);

test.each([
  {
    policy: 'chart columns',
    project: chartPublication,
    expected: 'Year,Rate\n2023,0.2\n2025,0.3',
  },
  {
    policy: 'an explicit list with a sparse column',
    project: explicitPublication,
    expected: 'Year,Rate,Detail\n2023,0.2,\n2025,0.3,Confirmed',
  },
])('Export CSV downloads exactly what ships with $policy', async ({ project, expected }) => {
  const studio = await renderStudio({ hash: '#/publish', project });
  const csv = studio.getByRole('radio', { name: 'CSV', exact: true });
  (await csv.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(csv).toBeChecked();

  const files = captureProjectDownload();
  await studio
    .getByRole('group', { name: 'Export', exact: true })
    .getByRole('button', { name: 'Export', exact: true })
    .click();
  await expect.poll(() => files.map(({ name }) => name)).toEqual(['openchart.csv']);
  const contents = await files[0].text;
  expect(contents).toBe(expected);
  expect(contents).toBe(exportCSV(shippedData(project).rows));
});
