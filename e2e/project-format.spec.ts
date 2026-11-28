import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { downloadProject } from './support/documentMenu';
import { throttle } from './support/fixtures';
import { importProjectFile, importRefusal } from './support/project-format';
import { openEditor } from './support/shell';

/** Project files at version 2: what a download holds, version 1 files opening, newer files refused. */

const ROOT = path.join(import.meta.dirname, '..');
const APP_VERSION = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

/** The text of the version 1 fixture `name`, as cd70c7e saved it. */
function v1File(name: string): string {
  return readFileSync(path.join(ROOT, 'src/__tests__/fixtures/v1', `${name}.studio.json`), 'utf8');
}

const FILTER_STEP = {
  id: 'v1-filter',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'company', op: 'equals', value: 'Amazon' }],
};
const SUMMARY_STEP = {
  id: 'v1-summary',
  owner: 'data',
  kind: 'summarize',
  groupby: ['place'],
  field: 'value',
  op: 'sum',
};

/** Each fixture with the chart type and recipe it opens with. */
const FIXTURES: readonly [string, string, unknown[]][] = [
  ['line', 'line', []],
  ['ranking', 'bar', []],
  ['composition', 'area', []],
  ['distribution', 'point', []],
  ['change', 'range', []],
  ['map', 'map', []],
  ['table', 'table', []],
  ['narrative', 'line', []],
  ['filtered', 'line', [FILTER_STEP]],
  ['summarized', 'table', [SUMMARY_STEP]],
];

test.beforeEach(async ({ page }, info) => {
  await throttle(page, info);
  await openEditor(page);
});

test('project format: a download is version 2 with a chart type and a recipe', async ({ page }) => {
  const project = await downloadProject(page);
  expect(project).toMatchObject({
    format: 'openchart-studio',
    version: 2,
    writtenBy: APP_VERSION,
    chartType: 'line',
    recipe: [],
  });
  expect(project).not.toHaveProperty('preparation');
});

for (const [name, chartType, recipe] of FIXTURES)
  test(`project format: the version 1 ${name} file opens upgraded`, async ({ page }) => {
    const text = v1File(name);
    await importProjectFile(page, `${name}.studio.json`, text);
    const project = await downloadProject(page);
    expect(project).toMatchObject({ version: 2, writtenBy: APP_VERSION, chartType, recipe });
    expect(project.spec).toEqual(JSON.parse(text).spec);
    expect(project.source).toEqual(JSON.parse(text).source);
  });

test('project format: a plain OpenChart spec opens with a derived chart type and annotation ids', async ({
  page,
}) => {
  const spec = {
    ...JSON.parse(v1File('line')).spec,
    annotations: [
      { type: 'text', x: '2021-01-01', y: 300, text: 'Peak' },
      { type: 'text', x: '2022-01-01', y: 400, text: 'Kept', id: 'note-a' },
    ],
  };
  await importProjectFile(page, 'plain.json', JSON.stringify(spec));
  const project = await downloadProject(page);
  expect(project).toMatchObject({ version: 2, chartType: 'line', recipe: [] });
  expect(project.spec.annotations).toEqual([
    { ...spec.annotations[0], id: 'annotation-1' },
    spec.annotations[1],
  ]);
});

test.describe('project format: newer files', () => {
  const v3 = (writtenBy?: string) =>
    JSON.stringify({
      ...JSON.parse(v1File('line')),
      version: 3,
      chartType: 'line',
      recipe: [],
      ...(writtenBy ? { writtenBy } : {}),
    });

  test('a version 3 file shows the refusal with its writer and changes nothing', async ({
    page,
  }) => {
    const before = await downloadProject(page);
    expect(await importRefusal(page, 'newer.studio.json', v3('0.4.0'))).toBe(
      'Saved by OpenStudio 0.4.0. Update this install to open it.',
    );
    expect(await downloadProject(page)).toEqual(before);
  });

  test('a version 3 file without a writer is from a newer OpenStudio', async ({ page }) => {
    const before = await downloadProject(page);
    expect(await importRefusal(page, 'newer.studio.json', v3())).toBe(
      'Saved by a newer OpenStudio. Update this install to open it.',
    );
    expect(await downloadProject(page)).toEqual(before);
  });
});
