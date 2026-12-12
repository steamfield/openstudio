import { tableColumnRow as listRow } from '../../../test/fixtures/editor-controls';
import type { Studio } from '../../../test/visualize-step';

/** Opens a column's refine panel from the Columns grid. */
export async function openColumn(studio: Studio, heading: string) {
  await listRow(studio, heading).getByRole('button', { name: heading, exact: true }).click();
}

export { listRow };

export async function dragAbove(studio: Studio, heading: string, above: string) {
  await studio.userEvent.dragAndDrop(listRow(studio, heading), listRow(studio, above), {
    sourcePosition: { x: 20, y: 12 },
    targetPosition: { x: 20, y: 2 },
  });
}
