import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import { expect, test } from 'vitest';
import { renderStudio } from '../test/studio';

test('edit the Zoom window without changing the timing or the April note, then undo', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: { ...monthlyRates(), sequence: springSequence() },
  });
  await studio.getByRole('button', { name: 'Steps', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  await dialog.getByRole('button', { name: 'Zoom to spring', exact: true }).click();
  const edit = dialog.getByRole('button', { name: 'Edit view', exact: true });
  await edit.click();
  const from = dialog.getByRole('textbox', { name: 'From date', exact: true });
  await expect.element(from).toHaveValue('2024-03-01');
  await from.fill('2024-02-01');
  await dialog.getByRole('button', { name: 'Save view', exact: true }).click();
  await expect.element(dialog.getByText('April low', { exact: true }).first()).toBeVisible();
  await expect.element(dialog.getByText('7–8 s', { exact: true })).toBeVisible();
  await edit.click();
  await expect.element(from).toHaveValue('2024-02-01');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await dialog.getByRole('button', { name: 'Undo', exact: true }).click();
  await edit.click();
  await expect.element(from).toHaveValue('2024-03-01');
});
