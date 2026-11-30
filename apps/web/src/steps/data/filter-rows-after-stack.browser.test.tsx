/**
 * "Filter rows" on a recipe that already has a filter before a stack: the dialog adds a filter
 * after the stack, so it can read the stacked columns, instead of reopening the earlier one.
 */

import { expect, test } from 'vitest';
import {
  applyButton,
  choose,
  downloadProject,
  filterRows,
  importTable,
  recipe,
} from '../../test/data-step';
import { stackColumns } from '../../test/recipe-controls';
import { renderStudio } from '../../test/studio';

const WIDE = ['region,Apple,Meta,Microsoft', 'North,260,71,126', 'South,274,86,143'].join('\n');

test('filtering stacked companies keeps the earlier region filter and adds one after the stack', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(studio, WIDE);
  const panel = recipe(studio);
  await choose(studio, 'Filter field', 'region', panel);
  await choose(studio, 'Keep value', 'North', panel);
  await applyButton(studio).click();
  await stackColumns(studio, ['Apple', 'Meta', 'Microsoft'], 'company', 'revenue');

  await filterRows(studio, [{ column: 'company', op: 'oneOf', values: ['Apple', 'Meta'] }]);

  const saved = await downloadProject(studio);
  expect(saved.recipe).toEqual([
    {
      id: expect.any(String),
      owner: 'data',
      kind: 'filter',
      match: 'all',
      conditions: [{ column: 'region', op: 'equals', value: 'North' }],
    },
    {
      id: expect.any(String),
      owner: 'data',
      kind: 'stack',
      columns: ['Apple', 'Meta', 'Microsoft'],
      key: 'company',
      value: 'revenue',
    },
    {
      id: expect.any(String),
      owner: 'data',
      kind: 'filter',
      match: 'all',
      conditions: [{ column: 'company', op: 'oneOf', values: ['Apple', 'Meta'] }],
    },
  ]);
  expect(
    saved.spec.data.map((row: Record<string, unknown>) => [row.region, row.company, row.revenue]),
  ).toEqual([
    ['North', 'Apple', 260],
    ['North', 'Meta', 71],
  ]);
});
