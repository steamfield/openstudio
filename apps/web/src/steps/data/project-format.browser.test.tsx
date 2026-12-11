import change from '@openstudio/core/test/fixtures/v1/change.studio.json?raw';
import composition from '@openstudio/core/test/fixtures/v1/composition.studio.json?raw';
import distribution from '@openstudio/core/test/fixtures/v1/distribution.studio.json?raw';
import filtered from '@openstudio/core/test/fixtures/v1/filtered.studio.json?raw';
import line from '@openstudio/core/test/fixtures/v1/line.studio.json?raw';
import map from '@openstudio/core/test/fixtures/v1/map.studio.json?raw';
import narrative from '@openstudio/core/test/fixtures/v1/narrative.studio.json?raw';
import ranking from '@openstudio/core/test/fixtures/v1/ranking.studio.json?raw';
import summarized from '@openstudio/core/test/fixtures/v1/summarized.studio.json?raw';
import table from '@openstudio/core/test/fixtures/v1/table.studio.json?raw';
import { expect, test, vi } from 'vitest';
import { version } from '../../../package.json';
import { downloadProject, openImport, type Studio } from '../../test/data-step';
import { renderStudio } from '../../test/studio';

const fixtures = [
  { name: 'line', contents: line, chartType: 'line', recipe: [] },
  { name: 'ranking', contents: ranking, chartType: 'bar', recipe: [] },
  { name: 'composition', contents: composition, chartType: 'stacked-area', recipe: [] },
  { name: 'distribution', contents: distribution, chartType: 'dot', recipe: [] },
  { name: 'change', contents: change, chartType: 'range', recipe: [] },
  { name: 'map', contents: map, chartType: 'map', recipe: [] },
  { name: 'table', contents: table, chartType: 'table', recipe: [] },
  { name: 'narrative', contents: narrative, chartType: 'line', recipe: [] },
  {
    name: 'filtered',
    contents: filtered,
    chartType: 'line',
    recipe: [
      {
        id: 'v1-filter',
        owner: 'data',
        kind: 'filter',
        match: 'all',
        conditions: [{ column: 'company', op: 'equals', value: 'Amazon' }],
      },
    ],
  },
  {
    name: 'summarized',
    contents: summarized,
    chartType: 'table',
    recipe: [
      {
        id: 'v1-summary',
        owner: 'data',
        kind: 'summarize',
        groupby: ['place'],
        field: 'value',
        op: 'sum',
      },
    ],
  },
];

async function submitFile(studio: Studio, name: string, contents: string) {
  const dialog = await openImport(studio);
  const input = (await dialog.findElement()).querySelector('input[type=file]');
  if (!input) throw new Error('The import dialog is missing its file input.');
  // Verify that the button opens this input, then supply the file without the OS picker.
  const activate = vi.fn((event: Event) => event.preventDefault());
  input.addEventListener('click', activate, { once: true });
  await dialog.getByRole('button', { name: 'Choose a local file', exact: true }).click();
  expect(activate).toHaveBeenCalledOnce();
  await studio.userEvent.upload(input, new File([contents], name, { type: 'application/json' }));
  await expect
    .element(dialog.getByRole('textbox', { name: 'Or paste data' }))
    .toHaveValue(contents);
  await dialog.getByRole('button', { name: 'Preview your data' }).click();
  return dialog;
}

test.each(fixtures)('the version 1 $name file opens upgraded', async ({
  name,
  contents,
  chartType,
  recipe,
}) => {
  const studio = await renderStudio();
  const dialog = await submitFile(studio, `${name}.studio.json`, contents);
  await expect.element(dialog).not.toBeInTheDocument();
  const project = await downloadProject(studio);
  const original = JSON.parse(contents);
  expect(project).toMatchObject({ version: 2, writtenBy: version, chartType, recipe });
  expect(project.spec).toEqual(original.spec);
  expect(project.source).toEqual(original.source);
});

test('a fresh chart downloads version 2 with its writer, chart type and recipe', async () => {
  const studio = await renderStudio();
  const project = await downloadProject(studio);
  expect(project).toMatchObject({
    format: 'openchart-studio',
    version: 2,
    writtenBy: version,
    chartType: 'line',
    recipe: [],
  });
  expect(project).not.toHaveProperty('preparation');
});

test('a plain OpenChart spec opens with a derived chart type and annotation ids', async () => {
  const studio = await renderStudio();
  const annotations = [
    { type: 'text', x: '2021-01-01', y: 300, text: 'Peak' },
    { type: 'text', x: '2022-01-01', y: 400, text: 'Kept', id: 'note-a' },
  ];
  const dialog = await submitFile(
    studio,
    'plain.json',
    JSON.stringify({ ...JSON.parse(line).spec, annotations }),
  );
  await expect.element(dialog).not.toBeInTheDocument();
  const project = await downloadProject(studio);
  expect(project).toMatchObject({ version: 2, chartType: 'line', recipe: [] });
  expect(project.spec.annotations).toEqual([
    { ...annotations[0], id: 'annotation-1' },
    annotations[1],
  ]);
});

test.each([
  {
    name: 'with a writer',
    writer: { writtenBy: '0.4.0' },
    message: 'Saved by OpenStudio 0.4.0. Update this install to open it.',
  },
  {
    name: 'without a writer',
    writer: {},
    message: 'Saved by a newer OpenStudio. Update this install to open it.',
  },
])('a version 4 file $name explains the refusal and leaves the document unchanged', async ({
  writer,
  message,
}) => {
  const studio = await renderStudio();
  const before = await downloadProject(studio);
  const contents = JSON.stringify({
    ...JSON.parse(line),
    version: 4,
    chartType: 'line',
    recipe: [],
    ...writer,
  });
  const dialog = await submitFile(studio, 'newer.studio.json', contents);
  await expect.element(dialog.getByRole('alert')).toHaveTextContent(message);
  await dialog.getByRole('button', { name: 'Close Start with your data' }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(await downloadProject(studio)).toEqual(before);
});
