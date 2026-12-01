/** Complete ordering and route assertions after hand-editable changes. */
import type { OperationName } from '@openstudio/core/operations/types';
import { expect } from 'vitest';
import type { renderStudio } from './studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
/** Verifies route and whole row-order transitions. */
export async function afterChange(studio: Studio, operation: OperationName) {
  if (operation.startsWith('data.') || operation.startsWith('recipe.')) {
    const data = studio.getByRole('region', { name: 'Data', exact: true });
    await expect.poll(() => data.elements().length).toBe(1);
    await expect.element(data).toBeVisible();
  }
  if (operation === 'tableColumn.move' || operation === 'tableColumn.moveEarlier') {
    const grid = studio.getByRole('grid', { name: 'Columns', exact: true });
    await expect.poll(() => grid.elements().length).toBe(1);
    const rows = grid.getByRole('row');
    await expect.element(rows.nth(0)).toHaveAccessibleName('Rate');
    await expect.element(rows.nth(1)).toHaveAccessibleName('Year');
  }
  if (operation === 'sorting.setOrder') {
    const grid = studio.getByRole('grid', { name: 'Column order, left first', exact: true });
    await expect.poll(() => grid.elements().length).toBe(1);
    const rows = grid.getByRole('row');
    await expect.element(rows.nth(0)).toHaveAccessibleName('Acme');
    await expect.element(rows.nth(1)).toHaveAccessibleName('Other');
  }
  if (operation === 'recipe.moveStep') {
    const steps = studio
      .getByRole('list', { name: 'Recipe steps', exact: true })
      .getByRole('listitem');
    await expect
      .element(steps.nth(0).getByText('Filtered: Region = North', { exact: true }))
      .toBeVisible();
    await expect
      .element(steps.nth(1).getByText('Sorted: Rate, largest first', { exact: true }))
      .toBeVisible();
  }
}
