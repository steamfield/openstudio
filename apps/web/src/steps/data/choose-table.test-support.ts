import { expect } from 'vitest';
import { goToStep, goToTab, type Studio } from '../../test/data-step';

/** Picks the Table chart type, then returns to the Data step. */
export async function chooseTable(studio: Studio) {
  await goToTab(studio, 'Chart type');
  const table = studio
    .getByRole('grid', { name: 'Tables and maps', exact: true })
    .getByRole('row', { name: 'Table', exact: true });
  await table.click();
  await expect.element(table).toHaveAttribute('aria-selected', 'true');
  await goToStep(studio, 'Data');
}
