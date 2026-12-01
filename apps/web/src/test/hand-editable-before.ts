/** Assertions on the pre-change state for hand-editable transitions. */
import type { OperationName } from '@openstudio/core/operations/types';
import { expect } from 'vitest';
import type { renderStudio } from './studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
/** Verifies the state that each operation is expected to change. */
export async function beforeChange(studio: Studio, operation: OperationName) {
  if (operation === 'table.showColumn' || operation === 'tableColumn.hide') {
    const checkbox = studio.getByRole('checkbox', { name: 'Show Rate', exact: true });
    if (operation === 'table.showColumn') await expect.element(checkbox).not.toBeChecked();
    else await expect.element(checkbox).toBeChecked();
    return;
  }
  if (operation === 'tableColumn.move' || operation === 'tableColumn.moveEarlier') {
    const rows = studio.getByRole('grid', { name: 'Columns', exact: true }).getByRole('row');
    await expect.element(rows.nth(0)).toHaveAccessibleName('Year');
    await expect.element(rows.nth(1)).toHaveAccessibleName('Rate');
    return;
  }
  if (operation === 'axis.swap') {
    await expect
      .element(
        studio.getByText(
          'revenue is across and profit is up. Swapping exchanges X and Y in Columns.',
          { exact: true },
        ),
      )
      .toBeVisible();
    return;
  }
  if (operation === 'sorting.setOrder') {
    const rows = studio
      .getByRole('grid', { name: 'Column order, left first', exact: true })
      .getByRole('row');
    await expect.element(rows.nth(0)).toHaveAccessibleName('Other');
    await expect.element(rows.nth(1)).toHaveAccessibleName('Acme');
    return;
  }
  if (operation === 'annotation.remove') {
    await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
    await expect
      .element(studio.getByRole('button', { name: 'Remove Old note', exact: true }))
      .toBeVisible();
    return;
  }
  if (
    ![
      'data.setColumnHidden',
      'data.clearFilter',
      'data.clearSummary',
      'recipe.clearFilter',
      'recipe.removeStep',
      'recipe.moveStep',
    ].includes(operation)
  )
    return;
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  if (operation === 'data.setColumnHidden')
    await expect
      .element(
        studio.getByRole('button', {
          name: 'Internal note column, Text. Open column menu',
          exact: true,
        }),
      )
      .toBeVisible();
  if (operation === 'data.clearFilter')
    await expect
      .element(studio.getByRole('button', { name: 'North Keep value', exact: true }))
      .toBeVisible();
  if (operation === 'data.clearSummary')
    await expect
      .element(studio.getByRole('button', { name: 'Mean Summary', exact: true }))
      .toBeVisible();
  if (operation.startsWith('recipe.'))
    await expect
      .element(studio.getByText('Filtered: Region = North', { exact: true }))
      .toBeVisible();
  if (operation === 'recipe.moveStep') {
    const steps = studio
      .getByRole('list', { name: 'Recipe steps', exact: true })
      .getByRole('listitem');
    await expect
      .element(steps.nth(0).getByText('Sorted: Rate, largest first', { exact: true }))
      .toBeVisible();
    await expect
      .element(steps.nth(1).getByText('Filtered: Region = North', { exact: true }))
      .toBeVisible();
  }
  await studio.getByRole('link', { name: 'Visualize', exact: true }).click();
}
