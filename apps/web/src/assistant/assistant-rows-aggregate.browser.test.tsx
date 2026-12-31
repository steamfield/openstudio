/** Follows a blocked grouped calculation through one-time sharing in the editor. */
import { newProject } from '@openstudio/core/project';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { expect, it } from 'vitest';
import { findDataKeys } from '../test/find-data';
import { modelText, modelTools, stubCustomModel } from '../test/network/models';
import { renderStudio } from '../test/studio';
import { send } from './organization.test-support';

it('offers sharing instead of the overall mean and answers by region after approval', async () => {
  await findDataKeys({ openData: false });
  const project = newProject(
    tableSpec([
      { Region: 'North', 2023: 80, 2024: 100 },
      { Region: 'South', 2023: 100, 2024: 90 },
      { Region: 'East', 2023: 40, 2024: 60 },
      { Region: 'West', 2023: 0, 2024: 12 },
    ]),
  );
  const aggregate = [{ op: 'mean', field: '2023', as: 'Sales' }];
  const mean = (groupby: string[]) =>
    modelTools([{ name: 'compute_rows', input: { transforms: [{ aggregate, groupby }] } }]);
  const answer = 'North averaged 80, South 100, East 40 and West 0.';
  const { bodies } = stubCustomModel([
    () => mean(['Region']),
    () => mean([]),
    () => modelText('The overall mean is 55.'),
    () => mean(['Region']),
    () => modelText(answer),
  ]);
  const studio = await renderStudio({ project });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await send(studio, 'List mean 2023 sales by Region. Do not edit the chart.');
  const log = studio.getByRole('log', { name: 'Conversation' });
  await expect
    .element(log.getByText('This needs individual chart rows. They are off.', { exact: true }))
    .toBeVisible();
  expect(log.element().textContent).not.toContain('55');
  await expect.element(log.getByRole('button', { name: 'Keep rows off' })).toBeVisible();
  await log.getByRole('button', { name: 'Share once and retry' }).click();
  await expect.element(log.getByText(answer, { exact: true })).toBeVisible();
  expect(JSON.parse(String(bodies[4].messages.at(-1)?.content))).toEqual({
    columns: ['Region', 'Sales'],
    rows: [
      { Region: 'North', Sales: 80 },
      { Region: 'South', Sales: 100 },
      { Region: 'East', Sales: 40 },
      { Region: 'West', Sales: 0 },
    ],
    totalRows: 4,
    truncated: false,
    sources: { Sales: '2023' },
  });
  await expect
    .element(studio.getByRole('button', { name: 'What is sent: Rows off', exact: true }))
    .toBeVisible();
});
