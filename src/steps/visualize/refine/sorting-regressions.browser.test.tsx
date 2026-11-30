/** Sorting lists only categories that the chart can draw. */
import { expect, test } from 'vitest';
import { newProject } from '../../../core/project';
import { expectUndo, pressChoice, readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';

test('missing categories do not add a blank row or prevent a manual order', async () => {
  const studio = await renderStudio({
    project: newProject({
      mark: 'bar',
      data: [
        { category: 'A', value: 4 },
        { category: null, value: 8 },
        { value: 3 },
        { category: 'B', value: 10 },
      ],
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'category', type: 'nominal' },
      },
    }),
  });
  const rows = studio
    .getByRole('grid', { name: 'Bar order, top first', exact: true })
    .getByRole('row');
  await expect.element(rows).toHaveLength(2);
  await expect.element(rows.nth(0)).toHaveAccessibleName('A');
  await expect.element(rows.nth(1)).toHaveAccessibleName('B');
  await pressChoice(studio, 'Bar order', 'By hand');
  expect((await readChartDocument(studio)).encoding.y?.sort).toEqual(['A', 'B']);
  await expectUndo(studio, 'Put the bars in a hand-set order');
  await expect.element(rows).toHaveLength(2);
  await expect.element(rows.nth(0)).toHaveAccessibleName('A');
  await expect.element(rows.nth(1)).toHaveAccessibleName('B');
});
