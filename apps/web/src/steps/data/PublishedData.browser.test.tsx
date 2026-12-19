/** Verifies the published-data sentence and the files handed to the browser. */

import { exportCSV } from '@opendata-ai/openchart-vanilla';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, prepareProject } from '@openstudio/core/project';
import { populationByCountry } from '@openstudio/core/samples/data/index';
import { shippedData } from '@openstudio/core/shipped-data';
import { filteredPublication } from '@openstudio/core/test/fixtures/phase-3-projects';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { csvParseRows } from 'd3-dsv';
import { expect, test } from 'vitest';
import { openPublishedData } from '../../test/data-step';
import { captureProjectDownload } from '../../test/document-menu';
import { renderStudio } from '../../test/studio';
import { openSample } from '../../test/visualize-step';

test('Data says exactly which columns and filtered rows leave with the chart', async () => {
  const studio = await renderStudio({ hash: '#/data', project: filteredPublication() });
  await openPublishedData(studio);
  const checks = studio.getByRole('group', { name: 'Published data', exact: true });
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
// Authored encodings and transforms are the dependency-discovery inputs under test.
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
    name: 'a filter reads an already plotted field',
    spec: { ...line, transform: [{ filter: { field: 'Year', valid: true } }] },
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
    spec: tableSpec(
      labeledData.map((row) => ({ ...row, History: [1, 2], Order: 1, Notes: 'draft' })),
      {
        columns: [
          { key: 'Company', heatmap: { palette: 'blues', colorByField: 'Rate' } },
          { key: 'Year', sparkline: { valuesField: 'History' } },
        ],
        sort: { column: 'Order', direction: 'desc' },
      },
    ),
    expected:
      'the Year, Rate, Company, History and Order columns, 2 rows. The Label and Notes columns stay in this project.',
  },
])('Data reports what ships when $name', async ({ spec, expected }) => {
  const project = parseProject(JSON.stringify(spec));
  const studio = await renderStudio({ hash: '#/data', project });
  await openPublishedData(studio);
  const checks = studio.getByRole('group', { name: 'Published data', exact: true });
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

async function downloadCsv(
  studio: Awaited<ReturnType<typeof renderStudio>>,
  name = 'chart.csv',
): Promise<string> {
  const files = captureProjectDownload();
  await studio.getByRole('button', { name: 'Download data', exact: true }).click();
  await expect.poll(() => files.map(({ name }) => name)).toEqual([name]);
  return files[0].text;
}

test('the ranking sample publishes its country labels with every population', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openSample(studio, 'A clear comparison');
  await openPublishedData(studio);

  const sentence = studio
    .getByRole('group', { name: 'Published data', exact: true })
    .getByText('What leaves with the chart: the country and population columns, 10 rows.', {
      exact: true,
    });
  await expect.element(sentence).toBeVisible();
  expect(
    csvParseRows(await downloadCsv(studio, 'two-countries-more-than-a-billion-people-each.csv')),
  ).toEqual([
    ['country', 'population'],
    ...populationByCountry.data.map(({ country, population }) => [country, String(population)]),
  ]);
});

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
  const studio = await renderStudio({ hash: '#/data', project });
  await openPublishedData(studio);
  const contents = await downloadCsv(studio);
  expect(contents).toBe(expected);
  expect(contents).toBe(exportCSV(shippedData(project).rows));
});

const publicRows = [
  { Year: '2023', Rate: 0.2 },
  { Year: '2024', Rate: 0.3 },
];
const publicCsv = 'Year,Rate\n2023,0.2\n2024,0.3';

test.each([
  {
    name: 'a filter reads the identity key',
    spec: {
      ...line,
      data: publicRows.map((row, index) => ({ ...row, AccountId: `account-${index + 1}` })),
      encoding: { ...line.encoding, key: { field: 'AccountId', type: 'nominal' } },
      transform: [{ filter: { field: 'AccountId', valid: true } }],
    },
    sentence: 'the Year and Rate columns, 2 rows.',
    csv: publicCsv,
  },
  {
    name: 'a line chart has a text channel',
    spec: {
      ...line,
      data: publicRows.map((row) => ({ ...row, InternalNote: 'draft' })),
      encoding: { ...line.encoding, text: { field: 'InternalNote', type: 'nominal' } },
    },
    sentence: 'the Year and Rate columns, 2 rows. The InternalNote column stays in this project.',
    csv: publicCsv,
  },
  {
    name: 'a fixed color has no source column',
    spec: {
      ...line,
      data: publicRows,
      encoding: { ...line.encoding, color: { value: '#345678' } },
    },
    sentence: 'the Year and Rate columns, 2 rows.',
    csv: publicCsv,
  },
  {
    // Leave the axis type implicit to exercise dependency discovery on an inferred channel.
    name: 'OpenChart infers a categorical axis with a secondary label',
    spec: {
      mark: 'bar',
      data: [
        { Category: 'Acme', Count: 20, Subtitle: 'North office' },
        { Category: 'Beta', Count: 30, Subtitle: 'South office' },
      ],
      encoding: {
        x: { field: 'Count', type: 'quantitative' },
        y: { field: 'Category', axis: { labelField: 'Subtitle' } },
      },
    },
    sentence: 'the Category, Count and Subtitle columns, 2 rows.',
    csv: 'Category,Count,Subtitle\nAcme,20,North office\nBeta,30,South office',
  },
])('Published columns and CSV agree when $name', async ({ spec, sentence, csv }) => {
  const project = parseProject(JSON.stringify(spec));
  const studio = await renderStudio({ hash: '#/data', project });
  await openPublishedData(studio);
  const checks = studio.getByRole('group', { name: 'Published data', exact: true });
  await expect
    .element(checks.getByText(`What leaves with the chart: ${sentence}`, { exact: true }))
    .toBeVisible();
  expect(await downloadCsv(studio)).toBe(csv);
});

test('a current check fix reports the missing title it tried to remove', () => {
  const project = parseProject(JSON.stringify({ ...line, chrome: { subtitle: 'Draft' } }));
  const patch = {
    label: 'Remove title',
    precondition: JSON.stringify(project.spec),
    changes: [{ op: 'remove', path: '/chrome/title' }],
  };
  expect(
    applyOperation(
      project,
      { name: 'publish.applyFix', input: { patch } },
      {
        now: () => 0,
        newId: () => 'unused',
      },
    ),
  ).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Patch operation 0 at "/chrome/title" failed: Edit target no longer exists.',
  });
});

test('Data distinguishes the CSV from the symbol rows that match regions', async () => {
  const { pastedTable, symbolMapOf, STATE_VISITS } = await import(
    '@openstudio/core/test/fixtures/symbol-map-tables'
  );
  const map = symbolMapOf(pastedTable([...STATE_VISITS, { State: 'Atlantis', Visits: 33 }]));
  const studio = await renderStudio({
    hash: '#/data',
    project: { ...map, geography: { ...map.geography, source: { kind: 'embedded' } } },
  });
  await openPublishedData(studio);
  const data = studio.getByRole('group', { name: 'Published data' });
  await expect
    .element(data.getByText('Publish CSV: State and Visits columns, 5 rows.', { exact: true }))
    .toBeVisible();
  await expect
    .element(data.getByText('Embed points: Visits and State columns, 4 rows.', { exact: true }))
    .toBeVisible();
});
