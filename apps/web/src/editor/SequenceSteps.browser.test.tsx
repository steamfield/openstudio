import { chartProject } from '@openstudio/core/test/generate/charts';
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
  await dialog.getByRole('combobox', { name: 'Point date' }).fill('2024-04-01');
  await studio.getByRole('option', { name: /2024-04-01/ }).click();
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

test('a hold changes only the selected start and collisions name the following step', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: { ...monthlyRates(), sequence: springSequence() },
  });
  await studio.getByRole('button', { name: 'Steps', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  await dialog.getByRole('button', { name: 'Zoom to spring', exact: true }).click();
  const hold = dialog.getByLabelText('Hold before in seconds', { exact: true });
  await expect.element(hold).toHaveValue('1.2');
  await hold.fill('1.7');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(dialog.getByText('7.5–8.5 s', { exact: true })).toBeVisible();
  const start = dialog.getByLabelText('Start in seconds', { exact: true });
  await start.fill('9.5');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent(
      'Finish before “Return to chart” at 10 s. Start by 9 s or move following steps too.',
    );
  await expect.element(start).toHaveValue('7.5');
});

test('duplicate the selected step, move the copy earlier and delete it in one undoable edit', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: { ...monthlyRates(), sequence: springSequence() },
  });
  await studio.getByRole('button', { name: 'Steps', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  const press = (name: string) => dialog.getByRole('button', { name, exact: true }).click();
  await press('Zoom to spring');
  await press('Duplicate');
  await expect.element(dialog.getByText('9.2–10.2 s', { exact: true })).toBeVisible();
  await press('Move earlier');
  await expect.element(dialog.getByText('7–8 s', { exact: true })).toBeVisible();
  const copy = dialog.getByRole('button', { name: 'Zoom to spring copy', exact: true });
  await expect.element(copy).toHaveAttribute('aria-pressed', 'true');
  await press('Delete step');
  await expect.element(copy).not.toBeInTheDocument();
  await press('Undo');
  await expect.element(copy).toBeVisible();
});

test('create from the canvas and keep instant navigation when the phone disables motion', async () => {
  const base = monthlyRates();
  const studio = await renderStudio({
    hash: '#/visualize/refine',
    project: {
      ...base,
      spec: { ...base.spec, animation: true, overrides: { compact: { animation: false } } },
    },
  });
  await studio.getByRole('button', { name: 'Animate', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  await dialog.getByRole('button', { name: 'Create', exact: true }).click();
  const play = dialog.getByRole('button', { name: 'Play', exact: true });
  await expect.element(play).toBeVisible();
  await dialog
    .getByRole('radiogroup', { name: 'Chart width' })
    .getByText('Phone', { exact: true })
    .click();
  await expect.element(play).not.toBeInTheDocument();
  await expect
    .element(dialog.getByText('Motion is off. Choose a step to see its settled view.'))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Next step', exact: true }).click();
  await expect
    .element(dialog.getByRole('button', { name: 'Intro', exact: true }))
    .toHaveAttribute('aria-pressed', 'true');
});

test('start without an intro and save the first step as a single edit', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout', project: monthlyRates() });
  await studio.getByRole('button', { name: 'Animate', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  await dialog.getByText('None', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Add first step', exact: true }).click();
  await dialog.getByRole('textbox', { name: 'Step name' }).fill('Only North');
  await select(studio, /Line$/, 'North');
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect.element(dialog.getByText('0–0 s', { exact: true })).toBeVisible();
  await expect.element(dialog.getByText('3–3.8 s', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .element(dialog.getByRole('button', { name: 'Add first step', exact: true }))
    .toBeVisible();
});

test('preview a draft on the chart and cancel it without committing a step', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: { ...monthlyRates(), sequence: springSequence() },
  });
  await studio.getByRole('button', { name: 'Steps', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  const press = (name: string) => dialog.getByRole('button', { name, exact: true }).click();
  await press('Zoom to spring');
  await press('Add step');
  await dialog.getByRole('textbox', { name: 'Step name' }).fill('Temporary focus');
  await select(studio, /Line$/, 'North');
  await press('Preview step');
  await expect
    .element(dialog.getByText('North · Y axis 41.2 to 58.8', { exact: true }))
    .toBeVisible();
  await expect.element(dialog.getByText('12.8 s', { exact: true })).toBeVisible();
  await press('Cancel');
  await expect.element(dialog.getByText('April low', { exact: true })).toBeVisible();
  await expect.element(dialog.getByText('10.9 s', { exact: true }).first()).toBeVisible();
  await expect.element(dialog.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('removing a sequence names the temporary notes and waits for confirmation', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: { ...monthlyRates(), sequence: springSequence() },
  });
  await studio.getByRole('button', { name: 'Steps', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  const press = (name: string) => dialog.getByRole('button', { name, exact: true }).click();
  await press('Remove sequence');
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent(
      'Remove all steps and these temporary annotations? Spring, April low. The base chart stays unchanged.',
    );
  await press('Keep sequence');
  await press('Zoom to spring');
  await expect.element(dialog.getByText('April low', { exact: true })).toBeVisible();
  await press('Remove sequence');
  await press('Confirm removal');
  await expect.element(studio.getByRole('button', { name: 'Animate', exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await studio.getByRole('button', { name: 'Steps', exact: true }).click();
  await press('Zoom to spring');
  await expect.element(dialog.getByText('April low', { exact: true })).toBeVisible();
});

test('a saved sequence on a chart that can no longer play opens Steps and explains why', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: { ...chartProject('bar', { refine: 0 }), sequence: springSequence() },
  });
  await studio.getByRole('button', { name: 'Edit steps', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent(
      'Sequence · Only single-panel line charts support sequences. Use a line mark without layers.',
    );
  await expect
    .element(dialog.getByRole('button', { name: 'Zoom to spring', exact: true }))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Remove sequence', exact: true }).click();
  await dialog.getByRole('button', { name: 'Confirm removal', exact: true }).click();
  await expect
    .element(
      studio.getByText(
        'Sequences need a single-panel line chart without layers. For an entrance effect, choose Motion in Layout.',
      ),
    )
    .toBeVisible();
});

test.each(['without a preview', 'after a preview'])(
  'cancel Add step restores a scrubbed frame %s',
  async (mode) => {
    const studio = await renderStudio({
      hash: '#/visualize/layout',
      project: { ...monthlyRates(), sequence: springSequence() },
    });
    await studio.getByRole('button', { name: 'Steps', exact: true }).click();
    const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
    const press = (name: string) => dialog.getByRole('button', { name, exact: true }).click();
    const time = dialog.getByLabelText('Sequence time value', { exact: true });
    await press('Zoom to spring');
    await expect.element(time).toHaveValue('8');
    await time.fill('7.5');
    await studio.userEvent.keyboard('{Enter}');
    await expect.element(time).toHaveValue('7.5');
    await press('Add step');
    await expect.element(time).toHaveValue('10.9');
    if (mode === 'after a preview') {
      await press('Preview step');
      await expect.element(time).toHaveValue('12.8');
    }
    await press('Cancel');
    await expect.element(time).toHaveValue('7.5');
    await expect
      .element(dialog.getByRole('button', { name: 'Zoom to spring', exact: true }))
      .toHaveAttribute('aria-pressed', 'true');
    await expect.element(dialog.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    await expect.element(dialog.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  },
);

test('cancel Add step keeps a pinned Zoom when an instant Return shares its endpoint', async () => {
  const sequence = springSequence();
  sequence.steps[3].atMs = 8000;
  sequence.steps[3].durationMs = 0;
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: { ...monthlyRates(), sequence },
  });
  await studio.getByRole('button', { name: 'Steps', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  const press = (name: string) => dialog.getByRole('button', { name, exact: true }).click();
  const note = dialog.getByText('April low', { exact: true });
  await press('Zoom to spring');
  await expect.element(note).toBeVisible();
  await press('Add step');
  await expect.element(note).not.toBeInTheDocument();
  await press('Cancel');
  await expect.element(note).toBeVisible();
  await expect
    .element(dialog.getByLabelText('Sequence time value', { exact: true }))
    .toHaveValue('8');
});

test('cancel a preview from the base chart restores the base before Intro', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: { ...monthlyRates(), sequence: springSequence() },
  });
  await studio.getByRole('button', { name: 'Steps', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  const press = (name: string) => dialog.getByRole('button', { name, exact: true }).click();
  const time = dialog.getByLabelText('Sequence time value', { exact: true });
  await press('Intro');
  await expect.element(time).toHaveValue('1.2');
  await press('Base chart');
  await expect.element(time).toHaveValue('0');
  await press('Add step');
  await press('Preview step');
  await expect.element(time).toHaveValue('12.8');
  await press('Cancel');
  await expect.element(time).toHaveValue('0');
  await press('Next step');
  await expect.element(time).toHaveValue('1.2');
  await expect
    .element(dialog.getByRole('button', { name: 'Intro', exact: true }))
    .toHaveAttribute('aria-pressed', 'true');
});
