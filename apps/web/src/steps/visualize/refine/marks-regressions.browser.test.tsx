/** Label examples, keyboard commits and ungrouped area guidance. */

import { applyOperation } from '@openstudio/core/operations/apply';
import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { refineProject, singleLineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, test } from 'vitest';
import { expectUndo, pressChoice, readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { chooseSample, preview, sectionHead, select } from '../../../test/visualize-step';

test('A donut summary uses its value channel and clears with Automatic', async () => {
  const studio = await renderStudio({ project: refineProject('donut') });
  const before = await readChartDocument(studio);
  await select(studio, /Label format$/, 'Percent (fraction times 100)');
  await expect.element(sectionHead(studio, 'Labels Values, 2000.0%')).toBeVisible();
  await expect.element(preview(studio).getByText('Acme 2000.0%', { exact: true })).toBeVisible();
  await select(studio, /Label format$/, 'Automatic');
  expect((await readChartDocument(studio)).labels).toEqual(before.labels);
  await expect.element(sectionHead(studio, 'Labels Values')).toBeVisible();
  await expectUndo(studio, 'Clear the label format');
});

test('Enter commits an affix once and Undo restores its field and example', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  const before = await readChartDocument(studio);
  const prefix = studio.getByRole('textbox', { name: 'Prefix', exact: true });
  await prefix.fill('$');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Set label prefix to “$”');
  await expect.element(preview(studio).getByText('$1.46B', { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await readChartDocument(studio)).toEqual(before);
  await expect.element(prefix).toHaveValue('');
  await expect.element(preview(studio).getByText('1.46B', { exact: true })).toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('An area without Group by explains its disabled stack choices', async () => {
  const built = applyOperation(
    singleLineProject(),
    {
      name: 'chartType.choose',
      input: { type: 'area', assignment: { labels: ['year'], values: ['revenue'] } },
    },
    { now: () => 0, newId: () => 'area-id' },
  );
  if (!built.ok) throw new Error(built.message);
  const studio = await renderStudio({ project: built.project });
  const group = studio.getByRole('radiogroup', { name: 'Stack mode', exact: true });
  await expect
    .element(group)
    .toHaveAccessibleDescription('Choose a Group by column in Chart type first.');
  for (const name of ['Overlapping', 'Stacked', 'Percent'])
    await expect.element(group.getByRole('radio', { name, exact: true })).toBeDisabled();
});

test('Percent label examples match the first part of its category total', async () => {
  const project = refineProject(
    'stacked-bar',
    'year,company,revenue,region\n2023-01-01,Acme,23,North\n2023-01-01,Beta,27,South\n2024-01-01,Acme,25,North\n2024-01-01,Beta,35,South',
  );
  const studio = await renderStudio({ project });
  await pressChoice(studio, 'Stack mode', 'Percent');
  await expect
    .element(
      studio.getByText(
        'Prefix and suffix. Labels read 46%. Automatic puts a label inside each part tall enough to hold it.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.element(preview(studio).getByText('46%', { exact: true })).toBeVisible();
});

test('Label examples inherit the value channel format', async () => {
  const project = authored(
    'bar',
    (chart) => {
      if (chart.encoding.x) chart.encoding.x.format = '$,.0f';
    },
    'company,region,revenue,profit\nAcme,North,23,5\nBeta,South,30,8\nCore,North,40,12',
  );
  const studio = await renderStudio({ project });
  await expect
    .element(
      studio.getByText(
        'Prefix and suffix. Labels read $23. Automatic puts a label inside each part tall enough to hold it.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.element(preview(studio).getByText('$23', { exact: true })).toBeVisible();
});

test('Label examples use automatic formatting when neither format is authored', async () => {
  const project = refineProject(
    'bar',
    'company,region,revenue,profit\nAcme,North,1234567,5\nBeta,South,2345678,8\nCore,North,3456789,12',
  );
  const studio = await renderStudio({ project });
  await expect
    .element(
      studio.getByText(
        'Prefix and suffix. Labels read 1.2M. Automatic puts a label inside each part tall enough to hold it.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.element(preview(studio).getByText('1.2M', { exact: true })).toBeVisible();
});
