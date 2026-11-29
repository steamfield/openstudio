/** ReorderList on the specimen page: pointer and keyboard reorder, rows that cannot move, its name. */

import { expect, test } from 'vitest';
import type { Locator } from 'vitest/browser';
import { echo, renderSpecimen } from '../test/specimen';

const startOrder = 'Ticker, Company, Price, Region';

/** The specimen list, its readouts and the row for `name`. */
async function openList() {
  const { studio, block } = await renderSpecimen('ReorderList');
  const list = block.getByRole('grid', { name: 'Columns', exact: true });
  const row = (name: string) => list.getByRole('row', { name, exact: true });
  const handle = (name: string) => row(name).getByRole('button', { name: /^Drag\b/ });
  return { studio, block, list, row, handle };
}

/** The readouts after a reorder: the full row order and every `onReorder` call. */
async function expectReadouts(block: Locator, order: string, moves: string) {
  await expect.element(echo(block, 'Column order')).toHaveTextContent(order);
  await expect.element(echo(block, 'Moves')).toHaveTextContent(moves);
}

test('the list has the accessible name it was given', async () => {
  const { list, row } = await openList();
  await expect.element(list).toBeVisible();
  await expect.element(list.getByRole('row')).toHaveLength(4);
  await expect.element(row('Price')).toBeVisible();
});

test('a pointer drag of Price above Company reports one move from 2 to 1', async () => {
  const { studio, block, row } = await openList();
  await expectReadouts(block, startOrder, 'none');
  await studio.userEvent.dragAndDrop(row('Price'), row('Company'), {
    targetPosition: { x: 40, y: 2 },
  });
  await expectReadouts(block, 'Ticker, Price, Company, Region', '2 to 1');
});

test('a keyboard drag of Price up one place reports one move from 2 to 1', async () => {
  const { studio, block, handle } = await openList();
  await expectReadouts(block, startOrder, 'none');
  (await handle('Price').findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
  // A keyboard drag starts on the gap after Price; the first ArrowUp reaches the gap above it,
  // which is where Price already is, so moving up one place takes two.
  await studio.userEvent.keyboard('{ArrowUp}{ArrowUp}');
  await studio.userEvent.keyboard('{Enter}');
  await expectReadouts(block, 'Ticker, Price, Company, Region', '2 to 1');
});

test('a row marked not draggable cannot be moved', async () => {
  const { studio, block, row, handle } = await openList();
  await expect.element(handle('Region')).toBeDisabled();
  await studio.userEvent.dragAndDrop(row('Region'), row('Ticker'), {
    targetPosition: { x: 40, y: 2 },
  });
  await expectReadouts(block, startOrder, 'none');
});

test('nothing drops below a row marked not draggable', async () => {
  const { studio, block, row } = await openList();
  const region = await row('Region').findElement();
  await studio.userEvent.dragAndDrop(row('Ticker'), row('Region'), {
    targetPosition: { x: 40, y: region.getBoundingClientRect().height - 2 },
  });
  await expectReadouts(block, startOrder, 'none');
});
