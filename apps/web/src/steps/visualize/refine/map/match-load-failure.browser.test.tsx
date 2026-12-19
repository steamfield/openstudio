/**
 * Refine's Geography and Match sections for a map whose boundaries will not load. Every case
 * here fails the world boundaries' module; a failed module import stays failed for the file, so
 * these cases live apart from the ones that load it.
 */
import { expect, test, vi } from 'vitest';
import { renderStudio } from '../../../../test/studio';
import type { Studio } from '../../../../test/visualize-step';
import { savedWorldMap } from './fixtures/match-projects';

const WORLD_NOT_LOADED =
  'The World countries boundaries could not be loaded. Check the connection and try again.';
const NOT_LOADED_LINE = 'The match report appears once the boundaries load.';

vi.doMock('world-atlas/countries-50m.json', () => {
  throw new Error('Failed to fetch dynamically imported module.');
});

function inspector(studio: Studio) {
  return studio.getByRole('tabpanel');
}

function button(studio: Studio, name: string) {
  return studio.getByRole('button', { name, exact: true });
}

/** Chooses `column` as the map's place column, a change that needs the boundaries. */
async function choosePlaces(studio: Studio, column: string) {
  await inspector(studio)
    .getByRole('button', { name: /^\w+ Places$/ })
    .click();
  await studio.getByRole('listbox').getByRole('option', { name: column, exact: true }).click();
}

test('A map whose set will not load says the report waits for it, leaving the sentence and Try again to the canvas', async () => {
  const studio = await renderStudio({ project: savedWorldMap() });
  const refine = inspector(studio);
  const canvas = studio.getByRole('main', { name: 'Canvas', exact: true });
  await expect.element(canvas.getByText(WORLD_NOT_LOADED, { exact: true })).toBeVisible();
  await expect
    .element(canvas.getByRole('button', { name: 'Try again', exact: true }))
    .toBeVisible();
  await expect
    .element(refine.getByRole('heading', { name: /^Match/ }))
    .toHaveTextContent('MatchNot loaded');
  await expect.element(refine.getByText(NOT_LOADED_LINE, { exact: true })).toBeVisible();
  await expect.element(refine.getByText(WORLD_NOT_LOADED, { exact: true })).not.toBeInTheDocument();
  await expect
    .element(refine.getByRole('button', { name: 'Try again', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(refine.getByText(/places matched/)).not.toBeInTheDocument();
  await expect
    .element(refine.getByRole('heading', { name: /^Not matched/ }))
    .not.toBeInTheDocument();
  await expect.element(refine.getByRole('combobox')).not.toBeInTheDocument();
});

test('A place column change that needs boundaries that will not load says so under Places', async () => {
  const studio = await renderStudio({ project: savedWorldMap() });
  const refine = inspector(studio);
  await expect.element(refine.getByText(NOT_LOADED_LINE, { exact: true })).toBeVisible();
  await expect
    .element(refine.getByRole('heading', { name: /^Match/ }))
    .toHaveTextContent('MatchNot loaded');
  await expect.element(refine.getByText(WORLD_NOT_LOADED, { exact: true })).not.toBeInTheDocument();

  await choosePlaces(studio, 'Rate');

  await expect
    .element(refine.getByRole('alert').filter({ hasText: WORLD_NOT_LOADED }))
    .toBeVisible();
  await expect.element(button(studio, 'Undo')).toBeDisabled();
});

test('The sentence under Places goes once the chart changes, as a refused break does', async () => {
  const studio = await renderStudio({ project: savedWorldMap() });
  const refine = inspector(studio);
  await choosePlaces(studio, 'Rate');
  const refusal = refine.getByRole('alert').filter({ hasText: WORLD_NOT_LOADED });
  await expect.element(refusal).toBeVisible();

  await refine
    .getByRole('radiogroup', { name: 'Scale' })
    .getByText('Continuous', { exact: true })
    .click();

  await expect.element(button(studio, 'Undo')).toBeEnabled();
  await expect.element(refusal).not.toBeInTheDocument();
});

test('Publish marks the map check incomplete without the world boundaries', async () => {
  const studio = await renderStudio({ project: savedWorldMap(), hash: '#/publish' });
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  const checks = studio.getByRole('region', { name: 'Checks', exact: true });
  await expect
    .element(
      checks.getByText('Map checks need the boundaries. Use Try again on the map.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(checks.getByRole('button', { name: 'Checks Incomplete' })).toBeVisible();
});
