import { expect, test } from 'vitest';
import { columnButton, downloadProject, goToStep } from '../../test/data-step';
import { renderStudio } from '../../test/studio';

test('Deleting a chart column explains where to remove it and leaves the project unchanged', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const before = await downloadProject(studio);
  await goToStep(studio, 'Data');
  await columnButton(studio.getByRole('region', { name: 'Data editor' }), 'revenue').click();
  await studio.getByRole('menuitem', { name: 'Delete', exact: true }).click();

  const warning = studio.getByRole('region', { name: 'Notification' }).getByRole('status');
  await expect
    .element(warning.getByText('revenue is in the chart.', { exact: true }))
    .toBeVisible();
  await expect
    .element(
      warning.getByText('Take it out in Visualize before deleting or hiding it.', { exact: true }),
    )
    .toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  expect(await downloadProject(studio)).toEqual(before);
});

test('A duplicate heading explains the conflict under the rename field and leaves the project unchanged', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const before = await downloadProject(studio);
  await goToStep(studio, 'Data');
  await columnButton(studio.getByRole('region', { name: 'Data editor' }), 'revenue').click();
  await studio.getByRole('menuitem', { name: /^Rename/ }).click();
  const dialog = studio.getByRole('dialog', { name: 'Rename revenue', exact: true });
  const field = dialog.getByRole('textbox', { name: 'Column name', exact: true });
  await expect.element(field).toHaveFocus();
  await studio.userEvent.keyboard('year');
  await expect.element(field).toHaveValue('year');
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click();

  const message = 'Another column is already called “year”. Choose a different heading.';
  const error = dialog.getByRole('alert');
  await expect.element(error).toHaveTextContent(message);
  await expect.element(field).toHaveAccessibleDescription(message);
  await expect.element(field).toHaveAttribute('aria-invalid', 'true');
  expect(error.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
    field.element().getBoundingClientRect().bottom,
  );
  await expect
    .element(studio.getByRole('region', { name: 'Notification' }))
    .not.toBeInTheDocument();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  expect(await downloadProject(studio)).toEqual(before);
});

test('typing after a duplicate heading clears the refusal and Enter renames the column', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await columnButton(studio.getByRole('region', { name: 'Data editor' }), 'revenue').click();
  await studio.getByRole('menuitem', { name: /^Rename/ }).click();
  const dialog = studio.getByRole('dialog', { name: 'Rename revenue' });
  const field = dialog.getByRole('textbox', { name: 'Column name' });
  await field.fill('year');
  await studio.userEvent.keyboard('{Enter}');
  const error = dialog.getByRole('alert');
  await expect
    .element(error)
    .toHaveTextContent('Another column is already called “year”. Choose a different heading.');
  await field.fill('Sales');
  await expect.element(error).not.toBeInTheDocument();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(columnButton(studio.getByRole('region', { name: 'Data editor' }), 'Sales'))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Rename revenue to Sales');
  expect((await downloadProject(studio)).spec.encoding.y.field).toBe('Sales');
});
