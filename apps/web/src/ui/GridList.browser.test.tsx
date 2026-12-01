import { expect, test } from 'vitest';
import { echo, renderSpecimen } from '../test/specimen';

test('rows select by keyboard and click, and their action cell opens a menu', async () => {
  const { studio, block } = await renderSpecimen('GridList');
  const list = block.getByRole('grid', { name: 'Themes' });
  const clarity = list.getByRole('row', { name: 'Clarity' });
  const wire = list.getByRole('row', { name: 'Wire' });
  await expect.element(clarity).toHaveAttribute('aria-selected', 'true');
  (await clarity.findElement()).focus();
  await studio.userEvent.keyboard('{ArrowDown}{Enter}');
  await expect.element(wire).toHaveAttribute('aria-selected', 'true');
  await expect.element(echo(block, 'Theme')).toHaveTextContent('wire');
  await clarity.click();
  await expect.element(clarity).toHaveAttribute('aria-selected', 'true');
  await studio.userEvent.keyboard('{ArrowRight}');
  await expect.element(block.getByRole('button', { name: 'More for Clarity' })).toHaveFocus();
  const button = await block.getByRole('button', { name: 'More for Clarity' }).findElement();
  expect(button.closest('[role=gridcell]')).not.toBeNull();
  await studio.userEvent.keyboard('{Enter}');
  await studio.getByRole('menuitem', { name: 'Edit theme' }).click();
  await expect.element(echo(block, 'Edit theme')).toHaveTextContent('Clarity');
});
