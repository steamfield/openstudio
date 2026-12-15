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

test('relink a missing point using a real observation and preview its updated note', async () => {
  const sequence = springSequence();
  if (!sequence.annotations) throw Error('Missing notes');
  sequence.annotations[1] = {
    id: 'low',
    type: 'text',
    text: 'April low',
    point: {
      and: [
        { field: 'Region', equal: 'North' },
        { field: 'Date', equal: '2024-04-02' },
      ],
    },
  };
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: { ...monthlyRates(), sequence },
  });
  await studio.getByRole('button', { name: 'Steps', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent(
      'Zoom to spring needs a matching point. Open Edit view to relink the note or remove it.',
    );
  await dialog.getByRole('button', { name: 'Zoom to spring', exact: true }).click();
  await dialog.getByRole('button', { name: 'Edit view', exact: true }).click();
  await dialog.getByRole('textbox', { name: 'Note text', exact: true }).fill('April reading');
  await dialog.getByRole('combobox', { name: 'Point date', exact: true }).fill('2024-04');
  await studio.getByRole('option', { name: /2024-04-01/ }).click();
  await dialog.getByRole('button', { name: 'Save view', exact: true }).click();
  await expect.element(dialog.getByText('April reading', { exact: true })).toBeVisible();
  await expect.element(dialog.getByRole('alert')).not.toBeInTheDocument();
});

test('copy a shared band for one view without changing the original highlight', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: { ...monthlyRates(), sequence: springSequence() },
  });
  await studio.getByRole('button', { name: 'Steps', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  const press = (name: string) => dialog.getByRole('button', { name, exact: true }).click();
  await press('Zoom to spring');
  await press('Edit view');
  await dialog.getByRole('textbox', { name: 'Range label', exact: true }).fill('Detail only');
  await press('Save view');
  await expect.element(dialog.getByText('Detail only', { exact: true })).toBeVisible();
  await press('Mark spring');
  await expect.element(dialog.getByText('Spring', { exact: true })).toBeVisible();
  await expect.element(dialog.getByText('Detail only', { exact: true })).not.toBeInTheDocument();
});

test('repair a missing Intro point while preserving its view, style and duration, then undo', async () => {
  const sequence = springSequence();
  const opening = sequence.steps[2].spec;
  sequence.intro = { style: 'fade', durationMs: 1200, spec: opening };
  sequence.steps = [];
  if (!sequence.annotations) throw Error('Missing notes');
  sequence.annotations[1] = {
    id: 'low',
    type: 'text',
    text: 'April low',
    point: {
      and: [
        { field: 'Region', equal: 'North' },
        { field: 'Date', equal: '2024-04-02' },
      ],
    },
  };
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: { ...monthlyRates(), sequence },
  });
  await studio.getByRole('button', { name: 'Steps', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  const press = (name: string) => dialog.getByRole('button', { name, exact: true }).click();
  const warning = 'Intro needs a matching point. Open Edit view to relink the note or remove it.';
  await expect.element(dialog.getByRole('alert')).toHaveTextContent(warning);
  await press('Intro');
  await press('Edit view');
  await expect.element(dialog.getByText('Edit view · Intro', { exact: true })).toBeVisible();
  await dialog.getByRole('combobox', { name: 'Point date', exact: true }).fill('2024-04');
  await studio.getByRole('option', { name: /2024-04-01/ }).click();
  await press('Save view');
  await expect
    .element(
      dialog.getByText(
        'North · 2024-03-01 to 2024-06-01 · Y axis 41.2 to 58.8 · Spring · April low',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.element(dialog.getByRole('radio', { name: 'Fade', exact: true })).toBeChecked();
  await expect
    .element(dialog.getByLabelText('Duration in seconds', { exact: true }))
    .toHaveValue('1.2');
  await expect.element(dialog.getByRole('alert')).not.toBeInTheDocument();
  await press('Undo');
  await expect.element(dialog.getByRole('alert')).toHaveTextContent(warning);
});
