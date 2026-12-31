/** When the suggested chart types include a map, and what choosing it from each step does. */

import { expect, test } from 'vitest';
import { goToTab, importTable } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import { geographyPicker as picker, type Studio } from '../../../test/visualize-step';
import { region, useButton } from './geography-picker.test-support';

const STATE_RATES = [
  'State,Rate',
  'Alabama,4.1',
  'Alaska,4.6',
  'Arizona,3.9',
  'California,5.3',
  'Colorado,3.4',
  'Ohio,3.7',
].join('\n');

const names = (studio: Studio) =>
  studio
    .getByRole('grid', { name: 'Suggested for your data', exact: true })
    .getByRole('row')
    .elements()
    .map((row) => row.getAttribute('aria-label') ?? row.textContent);

test('a table of states suggests a map on Chart type, and choosing it draws the states', async () => {
  const studio = await renderStudio();
  await importTable(studio, STATE_RATES);
  await goToTab(studio, 'Chart type');
  await expect.poll(() => names(studio)).toEqual(['Bar', 'Choropleth map', 'Column']);
  const map = studio
    .getByRole('grid', { name: 'Suggested for your data', exact: true })
    .getByRole('row', { name: 'Choropleth map', exact: true });
  await expect.element(map).toHaveAttribute('aria-haspopup', 'dialog');
  await map.click();
  await expect.element(picker(studio)).toBeVisible();
  await useButton(studio, 'US states').click();
  await expect.element(region(studio, 'California: 5.3')).toBeInTheDocument();
});

test('the Data step suggests the map too, and making it opens Chart type', async () => {
  const studio = await renderStudio();
  await importTable(studio, STATE_RATES);
  await expect.poll(() => names(studio)).toEqual(['Bar', 'Choropleth map', 'Table']);
  await studio
    .getByRole('grid', { name: 'Suggested for your data', exact: true })
    .getByRole('row', { name: 'Choropleth map', exact: true })
    .click();
  await useButton(studio, 'US states').click();
  await expect
    .element(studio.getByRole('tab', { name: 'Chart type', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(region(studio, 'California: 5.3')).toBeInTheDocument();
});

test('canceling the picker opened from Data stays on Data with the chart unchanged', async () => {
  const studio = await renderStudio();
  await importTable(studio, STATE_RATES);
  await expect.poll(() => names(studio)).toContain('Choropleth map');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  const before = undo.element().getAttribute('aria-describedby');
  await studio
    .getByRole('grid', { name: 'Suggested for your data', exact: true })
    .getByRole('row', { name: 'Choropleth map', exact: true })
    .click();
  await picker(studio).getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.element(picker(studio)).not.toBeInTheDocument();
  expect(location.hash).toMatch(/\/data$/);
  expect(undo.element().getAttribute('aria-describedby')).toBe(before);
});
