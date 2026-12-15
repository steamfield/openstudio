import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import { expect, test } from 'vitest';
import { renderStudio } from '../test/studio';
import { select } from '../test/visualize-step';

test('delaying Zoom keeps Return fixed, previews the note and undoes in one edit', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: { ...monthlyRates(), sequence: springSequence() },
  });
  await studio.getByRole('button', { name: 'Steps', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  await dialog.getByRole('button', { name: 'Zoom to spring', exact: true }).click();
  await expect.element(dialog.getByText('April low', { exact: true })).toBeVisible();
  const start = dialog.getByLabelText('Start in seconds', { exact: true });
  await start.fill('7.5');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(dialog.getByText('7.5–8.5 s', { exact: true })).toBeVisible();
  await expect.element(dialog.getByText('10–10.9 s', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(dialog.getByText('7–8 s', { exact: true })).toBeVisible();
});

test('create an intro and add a timed range from Layout, then cancel the next draft', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout', project: monthlyRates() });
  await studio.getByRole('button', { name: 'Create sequence' }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  await dialog.getByRole('button', { name: 'Create', exact: true }).click();
  const add = dialog.getByRole('button', { name: 'Add step', exact: true });
  await add.click();
  await dialog.getByRole('textbox', { name: 'Step name' }).fill('Mark spring');
  await dialog.getByRole('button', { name: /Change$/ }).click();
  await studio.getByRole('option', { name: 'Highlight range' }).click();
  await dialog.getByRole('textbox', { name: 'From date' }).fill('2024-03-01');
  await dialog.getByRole('textbox', { name: 'To date' }).fill('2024-06-01');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect.element(dialog.getByText('3–3.4 s', { exact: true })).toBeVisible();
  await expect.element(dialog.getByText('Mark spring', { exact: true }).first()).toBeVisible();
  await add.click();
  await dialog.getByRole('textbox', { name: 'Step name' }).fill('Discard this');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.element(dialog.getByText('Discard this')).not.toBeInTheDocument();
  await dialog.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(dialog.getByText('Mark spring')).not.toBeInTheDocument();
  await expect.element(dialog.getByText('0–1.2 s', { exact: true })).toBeVisible();
});

test('adding focus, a zoom with a point note and a return uses the previous framing', async () => {
  const sequence = springSequence();
  sequence.steps = sequence.steps.slice(0, 1);
  sequence.annotations = sequence.annotations?.slice(0, 1);
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: { ...monthlyRates(), sequence },
  });
  await studio.getByRole('button', { name: 'Steps', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  const begin = async (title: string) => {
    await dialog.getByRole('button', { name: 'Add step', exact: true }).click();
    await dialog.getByRole('textbox', { name: 'Step name' }).fill(title);
  };
  const add = dialog.getByRole('button', { name: 'Add', exact: true });
  await begin('Only North');
  await select(studio, /Line$/, 'North');
  await add.click();
  await expect.element(dialog.getByText('5–5.8 s')).toBeVisible();
  await begin('Zoom to spring');
  await select(studio, /Change$/, 'Zoom to dates');
  await dialog.getByRole('textbox', { name: 'From date' }).fill('2024-03-01');
  await dialog.getByRole('textbox', { name: 'To date' }).fill('2024-06-01');
  await dialog.getByRole('textbox', { name: 'Point note' }).fill('April low');
  await dialog.getByRole('textbox', { name: 'Point date' }).fill('2024-04-01');
  await add.click();
  await expect.element(dialog.getByText('April low', { exact: true })).toBeVisible();
  await begin('Return to chart');
  await select(studio, /Change$/, 'Return to chart');
  await dialog.getByLabelText('Start in seconds', { exact: true }).fill('10');
  await studio.userEvent.keyboard('{Enter}');
  await add.click();
  await expect.element(dialog.getByText('10–10.9 s')).toBeVisible();
  await expect
    .element(dialog.getByLabelText('South: line with 12 data points', { exact: true }))
    .toBeVisible();
  await expect.element(dialog.getByText('April low', { exact: true })).not.toBeInTheDocument();
});
