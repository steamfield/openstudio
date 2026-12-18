import { chartProject } from '@openstudio/core/test/generate/charts';
import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import { expect, test } from 'vitest';
import { renderStudio } from '../test/studio';

const REQUIREMENT =
  'Sequences need a single-panel line chart without layers. For an entrance effect, choose Motion in Layout.';

test('a supported line offers direct creation in Layout and the toolbar', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout', project: monthlyRates() });
  const panel = studio.getByRole('tabpanel');
  await expect.element(panel.getByRole('button', { name: 'Create sequence' })).toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Animate', exact: true })).toBeVisible();
  await expect.element(studio.getByText(REQUIREMENT)).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Sequence info', exact: true }))
    .not.toBeInTheDocument();
});

test('an ineligible bar explains the requirement in Layout and offers no creation', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: chartProject('bar', { refine: 0 }),
  });
  const panel = studio.getByRole('tabpanel');
  await expect.element(panel.getByText(REQUIREMENT, { exact: true })).toBeVisible();
  await expect
    .element(panel.getByRole('button', { name: 'Create sequence' }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Animate', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Steps', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('changing Motion stays the entrance path on an ineligible chart', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: chartProject('bar', { refine: 0 }),
  });
  await studio.getByRole('button', { name: /\bMotion$/ }).click();
  const listbox = studio.getByRole('listbox');
  await listbox.getByRole('option', { name: 'Subtle · quick and quiet', exact: true }).click();
  await expect.element(listbox).not.toBeInTheDocument();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Set motion to subtle');
  await expect
    .element(studio.getByRole('dialog', { name: 'Sequence steps' }))
    .not.toBeInTheDocument();
});

test('the toolbar Sequence info popover opens from the keyboard and returns focus', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/refine',
    project: chartProject('bar', { refine: 0 }),
  });
  const info = studio.getByRole('button', { name: 'Sequence info', exact: true });
  (await info.findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
  const explanation = studio.getByRole('dialog', { name: 'Sequence requirements' });
  await expect.element(explanation).toHaveTextContent(REQUIREMENT);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(info).toHaveFocus();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('a saved sequence keeps its editing path after the base can no longer play', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: { ...chartProject('bar', { refine: 0 }), sequence: springSequence() },
  });
  const panel = studio.getByRole('tabpanel');
  await expect
    .element(panel.getByRole('button', { name: 'Edit steps', exact: true }))
    .toBeVisible();
  await expect.element(panel.getByText(REQUIREMENT)).not.toBeInTheDocument();
  await expect.element(studio.getByRole('button', { name: 'Steps', exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Sequence info', exact: true }))
    .not.toBeInTheDocument();
});

test('a faceted line explains why the line alone is not enough', async () => {
  const project = monthlyRates();
  if ('type' in project.spec) throw new Error('Expected a chart');
  project.spec.encoding.facet = { field: 'Region', type: 'nominal' };
  const studio = await renderStudio({ hash: '#/visualize/layout', project });
  await expect
    .element(
      studio
        .getByRole('tabpanel')
        .getByText(
          'A sequence requires one panel and one clock. Remove encoding.facet. For an entrance effect, choose Motion in Layout.',
          { exact: true },
        ),
    )
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Animate', exact: true }))
    .not.toBeInTheDocument();
});

test('a saved sequence on an imported table still opens for removal', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: { ...chartProject('table'), sequence: springSequence() },
  });
  await studio.getByRole('button', { name: 'Steps', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
  await expect.element(dialog.getByRole('button', { name: 'Remove sequence' })).toBeEnabled();
});

test('an unsupported scale gives the engine remedy for that scale', async () => {
  const project = monthlyRates();
  if ('type' in project.spec || !project.spec.encoding.y) throw new Error('Expected a line');
  project.spec.encoding.y.scale = { type: 'log' };
  const studio = await renderStudio({ hash: '#/visualize/layout', project });
  await expect
    .element(
      studio
        .getByRole('tabpanel')
        .getByText(
          'Sequences require time x and linear y scales. Choose a time scale and a linear scale. For an entrance effect, choose Motion in Layout.',
          { exact: true },
        ),
    )
    .toBeVisible();
});
