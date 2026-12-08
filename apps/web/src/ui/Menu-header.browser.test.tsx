/** Verifies the specimen's read-only menu header and keyboard action list. */
import { expect, test } from 'vitest';
import { renderSpecimen } from '../test/specimen';

test('Menu shows account details above its keyboard actions in the specimen', async () => {
  const { studio, block } = await renderSpecimen('Menu');
  const trigger = block.getByRole('button', { name: 'Unemployment rate, document menu' });
  await trigger.click();
  await expect.element(studio.getByText('Ada', { exact: true })).toBeVisible();
  await expect.element(studio.getByText('ada@example.org', { exact: true })).toBeVisible();
  await expect.element(studio.getByText('Admin of Metro Desk', { exact: true })).toBeVisible();
  await studio.getByText('ada@example.org', { exact: true }).click();
  const menu = studio.getByRole('menu', { name: 'Unemployment rate', exact: true });
  expect(
    menu
      .getByRole('menuitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['Duplicate', 'Download project.studio.json', 'Back to all charts', 'Delete chart']);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(menu).not.toBeInTheDocument();
  await expect
    .element(studio.getByText('ada@example.org', { exact: true }))
    .not.toBeInTheDocument();
  await expect.element(trigger).toHaveFocus();
});
