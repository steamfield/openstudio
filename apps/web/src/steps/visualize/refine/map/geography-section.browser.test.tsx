/**
 * Refine's Geography section on a symbol map and on uploaded boundaries: symbols placed by
 * latitude and longitude show a line instead of Places, and Change opens the symbols picker
 * counting the rows inside each set by the map's own coordinate columns; on an uploaded map,
 * Change lists the bundled sets at once while their names load, keeps the upload selected and
 * recommends no bundled set.
 */
import { expect, test } from 'vitest';
import { goToTab, importTable } from '../../../../test/data-step';
import { renderStudio } from '../../../../test/studio';
import { chooseFile, openUpload, useBoundaries } from '../../../../test/upload-boundaries';
import { type Studio, sectionHead } from '../../../../test/visualize-step';
import { cityTable, symbolMapFrom, symbolMapProject } from './fixtures/symbol-map-project';

const BY_COORDINATES = 'Symbols are placed by latitude and longitude.';
const UPLOAD_SELECTED = 'Your boundaries are in use. Choose a set to replace them.';
const inspector = (studio: Studio) => studio.getByRole('tabpanel');
const geographyBody = (studio: Studio) => inspector(studio).getByLabelText(/^Geography/);
const placesSelect = (studio: Studio) =>
  geographyBody(studio).getByRole('button', { name: /^(.*\s)?Places$/ });
const symbolsPicker = (studio: Studio) =>
  studio.getByRole('dialog', { name: 'Choose a map for the symbols', exact: true });
const rowsOf = (dialog: ReturnType<typeof symbolsPicker>) =>
  dialog
    .getByRole('listbox', { name: 'Geographies', exact: true })
    .getByRole('option')
    .elements()
    .map((row) => row.textContent);

const ALL_INSIDE = [
  'World countriesAll 30 rows insideCountry names or codes. Source: Natural Earth',
  'US statesAll 30 rows insideState names, postal codes or Census codes. Source: US Census Bureau',
  'US countiesAll 30 rows insideCensus codes, or county and state names. Source: US Census Bureau',
  'Europe countriesNo rows insideCountry names or codes. Source: Natural Earth',
];

async function openMap(project: Awaited<ReturnType<typeof symbolMapProject>>) {
  const studio = await renderStudio({ project });
  await expect.element(sectionHead(studio, /^Geography/)).toBeVisible();
  return studio;
}

test('A symbol map by coordinates says so in place of Places, and Change counts the rows inside each set', async () => {
  const studio = await openMap(await symbolMapProject());
  await expect.element(geographyBody(studio).getByText(BY_COORDINATES)).toBeVisible();
  await expect.element(placesSelect(studio)).not.toBeInTheDocument();

  await geographyBody(studio).getByRole('button', { name: 'Change', exact: true }).click();
  await expect.element(symbolsPicker(studio)).toBeVisible();
  await expect.poll(() => rowsOf(symbolsPicker(studio))).toEqual(ALL_INSIDE);
  await expect
    .element(symbolsPicker(studio).getByRole('option', { name: /^US states/ }))
    .toHaveAttribute('aria-selected', 'true');
});

test('Change on a map placed by Y and X counts by those columns without asking for them', async () => {
  const studio = await openMap(
    await symbolMapFrom(
      cityTable(),
      { name: 'data.renameColumn', input: { column: 'Lat', name: 'Y' } },
      { name: 'data.renameColumn', input: { column: 'Lon', name: 'X' } },
    ),
  );
  await geographyBody(studio).getByRole('button', { name: 'Change', exact: true }).click();
  await expect.poll(() => rowsOf(symbolsPicker(studio))).toEqual(ALL_INSIDE);
  await expect
    .element(symbolsPicker(studio).getByRole('button', { name: /^(.*\s)?Latitude$/ }))
    .not.toBeInTheDocument();
});

test('A symbol map at region centers keeps its Places select', async () => {
  const studio = await openMap(
    await symbolMapProject({ name: 'map.setSymbols', input: { place: 'regions' } }),
  );
  await expect.element(placesSelect(studio)).toHaveTextContent('State');
  await expect.element(geographyBody(studio).getByText(BY_COORDINATES)).not.toBeInTheDocument();
});

test('Change on an uploaded map lists the bundled sets at once', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(studio, 'Ward,Rate\nRiverside,4.1\nNorthgate,5.2\nOld Town,3.3');
  await openUpload(studio);
  await chooseFile(studio, 'wards.geojson');
  await useBoundaries(studio);
  await goToTab(studio, 'Refine');

  await geographyBody(studio).getByRole('button', { name: 'Change', exact: true }).click();
  const picker = studio.getByRole('dialog', { name: 'Choose a geography for the map' });
  await expect.element(picker).toBeVisible();
  // Read at once, before the name tables have had time to load: one row per set.
  const sets = ['World countries', 'US states', 'US counties', 'Europe countries'];
  expect(
    sets.map(
      (set) => picker.getByRole('option', { name: new RegExp(`^${set}`) }).elements().length,
    ),
  ).toEqual([1, 1, 1, 1]);
});

test('Change on an uploaded map keeps the upload selected, recommends no bundled set, and asks for one to replace it', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(studio, 'Ward,Rate\nRiverside,4.1\nNorthgate,5.2\nOld Town,3.3\nHarbour,2.5');
  await openUpload(studio);
  await chooseFile(studio, 'wards.geojson');
  await useBoundaries(studio);
  await goToTab(studio, 'Refine');

  await geographyBody(studio).getByRole('button', { name: 'Change', exact: true }).click();
  const picker = studio.getByRole('dialog', { name: 'Choose a geography for the map' });
  // Wait for the counts, which load with the sets' names.
  await expect
    .poll(() => picker.getByRole('option', { name: /^World countries/ }).element().textContent)
    .toContain('None match');
  expect(picker.getByRole('option', { selected: true }).elements()).toEqual([]);
  await expect
    .element(picker.getByRole('region', { name: 'In this chart' }))
    .toHaveTextContent(
      'These boundaries are your ownChoosing a bundled set removes the uploaded boundaries and the places matched by hand. Undo brings both back.wardsIn use (selected)Saved in this chart. Source: your file',
    );
  expect(picker.getByRole('alert').elements()).toEqual([]);
  await expect.element(picker.getByText(/looks like/)).not.toBeInTheDocument();
  await expect.element(picker.getByText(UPLOAD_SELECTED, { exact: true })).toBeVisible();
  await expect
    .element(picker.getByRole('button', { name: 'Use a geography', exact: true }))
    .toBeDisabled();

  await picker.getByRole('option', { name: /^US states/ }).click();
  await expect
    .element(picker.getByRole('option', { name: /^US states/ }))
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(picker.getByRole('region', { name: 'In this chart' }))
    .toHaveTextContent(
      'These boundaries are your ownChoosing a bundled set removes the uploaded boundaries and the places matched by hand. Undo brings both back.wardsIn useSaved in this chart. Source: your file',
    );
});
