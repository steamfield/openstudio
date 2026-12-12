/**
 * The geography picker's counts: distinct places, as Match counts them, so a second row for one
 * state is one place and the picker and Match say the same numbers; and digits grouped, as Match's
 * are ("1,200 of 1,200 match", not "1200 of 1200 match").
 */
import { loadNamesIndex } from '@openstudio/geography/names-index';
import { expect, test } from 'vitest';
import { goToTab, importCsvFile, importData, openImport } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import { geographyPicker, type Studio } from '../../../test/visualize-step';
import { mapTile, setRow } from './geography-picker.test-support';

/** Presses the Choropleth map tile on the Chart type tab and returns the picker. */
async function openPicker(studio: Studio) {
  await goToTab(studio, 'Chart type');
  await mapTile(studio).click();
  return geographyPicker(studio);
}

/** The large table starts on Table. Choosing Bar then undoing leaves the imported rows intact. */
async function importCsvTable(studio: Studio, csv: string) {
  await importCsvFile(await openImport(studio), csv, 'counties.csv');
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('grid', { name: 'Bars', exact: true })
    .getByRole('row', { name: 'Bar', exact: true })
    .click();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription(/^Change chart type to /);
  await undo.click();
  await expect.element(undo).toBeDisabled();
}

test('the picker counts a long table’s matched places with grouped digits', async () => {
  // 1,200 counties by their five-digit Census codes, one row each.
  const counties = (await loadNamesIndex('us-counties')).features.slice(0, 1200);
  const table = ['FIPS,Rate', ...counties.map(({ id }, row) => `${id},${row % 10}`)].join('\n');
  const studio = await renderStudio({ hash: '#/data' });
  await importCsvTable(studio, table);
  await openPicker(studio);
  await expect
    .element(setRow(studio, 'US counties'))
    .toHaveAccessibleName(/^US counties\s*1,200 of 1,200 match\s/);
});

test('the picker and Match count a repeated state once and agree on 50 of 53 places', async () => {
  // 51 states with Pennsylvania misspelled, then a second Texas row, a national total and a place
  // no set has: 54 rows, 53 distinct places, 50 of them states that match.
  const states = (await loadNamesIndex('us-states')).features
    .filter(({ id }) => Number(id) <= 56)
    .map(({ name }) => (name === 'Pennsylvania' ? 'Pennsylvnia' : name));
  const table = [
    'State,Rate',
    ...states.map((state, row) => `${state},${(3 + (row % 20) / 10).toFixed(1)}`),
    'Texas,4.6',
    'United States,4.3',
    'Atlantis,1.0',
  ].join('\n');
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, table);
  const picker = await openPicker(studio);
  await expect
    .element(setRow(studio, 'US states'))
    .toHaveAccessibleName(/^US states\s*50 of 53 match\s/);
  await picker.getByRole('button', { name: 'Use US states', exact: true }).click();
  await expect.element(picker).not.toBeInTheDocument();
  await goToTab(studio, 'Refine');
  await expect
    .element(
      studio
        .getByRole('tabpanel', { name: 'Refine' })
        .getByText('50 of 53 places matched.', { exact: true }),
    )
    .toBeVisible();
});
