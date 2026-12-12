import type { Studio } from '../../../test/visualize-step';

/** Opens a column's refine panel from the Columns grid. */
export async function openColumn(studio: Studio, heading: string) {
  await studio
    .getByRole('grid', { name: 'Columns', exact: true })
    .getByRole('row', { name: heading, exact: true })
    .getByRole('button', { name: heading, exact: true })
    .click();
}
