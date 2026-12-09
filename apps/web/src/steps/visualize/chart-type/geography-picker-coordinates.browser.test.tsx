/**
 * The geography picker on tables of latitude and longitude, through the real editor: a choropleth
 * opened on coordinates with no place column points at a symbol map and switches to it in the same
 * dialog, a notice never recommends a set the list counts as matching nothing, and the symbol
 * picker counts a row with no coordinates as inside no set.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { mapOf } from '@openstudio/core/spec-kind';
import { expect, test } from 'vitest';
import { goToTab, importTable } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import { readDocument, type Studio } from '../../../test/visualize-step';
import { cityTable } from '../refine/map/fixtures/symbol-map-project';

const CHOROPLETH_PICKER = 'Choose a geography for the map';
const SYMBOL_PICKER = 'Choose a map for the symbols';
const NO_PLACES =
  'This table has latitude and longitude but no column of places. A Symbol map places each row by its coordinates.';

const tile = (studio: Studio, name: 'Choropleth map' | 'Symbol map') =>
  studio
    .getByRole('tabpanel')
    .getByRole('grid', { name: 'Tables and maps', exact: true })
    .getByRole('row', { name, exact: true });
const dialog = (studio: Studio) => studio.getByRole('dialog');
const setRows = (studio: Studio) =>
  dialog(studio).getByRole('listbox', { name: 'Geographies', exact: true }).getByRole('option');
const rowTexts = (studio: Studio) =>
  setRows(studio)
    .elements()
    .map((row) => row.textContent);
const notices = (studio: Studio) =>
  dialog(studio)
    .getByRole('status')
    .elements()
    .map((notice) => notice.textContent);
const undo = (studio: Studio) => studio.getByRole('button', { name: 'Undo', exact: true });

async function openPicker(studio: Studio, csv: string, type: 'Choropleth map' | 'Symbol map') {
  await importTable(studio, csv);
  await goToTab(studio, 'Chart type');
  await tile(studio, type).click();
  await expect.element(dialog(studio)).toBeVisible();
}

test('A choropleth on cities with coordinates points at a symbol map and switches to it in the dialog', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openPicker(studio, cityTable({ noState: true }), 'Choropleth map');
  await expect.element(dialog(studio)).toHaveAccessibleName(CHOROPLETH_PICKER);
  await expect.poll(() => notices(studio)).toEqual([`${NO_PLACES}Make a symbol map`]);
  // The list counts nothing, so no notice can name a set it shows as matching.
  await expect
    .poll(() => rowTexts(studio))
    .toEqual([
      'World countriesCountry names or codes. Source: Natural Earth',
      'US statesState names, postal codes or Census codes. Source: US Census Bureau',
      'US countiesCensus codes, or county and state names. Source: US Census Bureau',
      'Europe countriesCountry names or codes. Source: Natural Earth',
    ]);
  await expect
    .element(dialog(studio).getByText('Choose the place column first.', { exact: true }))
    .toBeVisible();
  await expect
    .element(dialog(studio).getByRole('button', { name: 'Use World countries', exact: true }))
    .toBeDisabled();

  await dialog(studio).getByRole('button', { name: 'Make a symbol map', exact: true }).click();
  await expect.element(dialog(studio)).toHaveAccessibleName(SYMBOL_PICKER);
  await expect
    .element(
      dialog(studio).getByText(
        'Your Lat and Lon columns place each row. Choose the map to draw them on.',
      ),
    )
    .toBeVisible();
  await expect.poll(() => notices(studio)).toEqual([]);
  await expect
    .poll(() => rowTexts(studio))
    .toEqual([
      'World countriesAll 30 rows insideCountry names or codes. Source: Natural Earth',
      'US statesAll 30 rows insideState names, postal codes or Census codes. Source: US Census Bureau',
      'US countiesAll 30 rows insideCensus codes, or county and state names. Source: US Census Bureau',
      'Europe countriesNo rows insideCountry names or codes. Source: Natural Earth',
    ]);
  await expect.element(setRows(studio).nth(1)).toHaveAttribute('aria-selected', 'true');
  await dialog(studio).getByRole('button', { name: 'Use US states', exact: true }).click();
  await expect.element(dialog(studio)).not.toBeInTheDocument();
  await expect.element(undo(studio)).toHaveAccessibleDescription('Change chart type to Symbol map');
});

test('Two cities, one named like a county, get no notice for a set the list says matches none', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const csv = ['City,Lat,Lon,Visits', 'Houston,29.76,-95.37,120', 'Columbus,39.96,-83,80'];
  await openPicker(studio, csv.join('\n'), 'Choropleth map');
  await expect.poll(() => notices(studio)).toEqual([`${NO_PLACES}Make a symbol map`]);
  await expect
    .poll(() => rowTexts(studio))
    .toEqual([
      'World countriesCountry names or codes. Source: Natural Earth',
      'US statesState names, postal codes or Census codes. Source: US Census Bureau',
      'US countiesCensus codes, or county and state names. Source: US Census Bureau',
      'Europe countriesCountry names or codes. Source: Natural Earth',
    ]);
});

test('Cities that happen to name counties still get the symbol map offered as an alternative', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  // Austin, Columbus and Denver are also county names (in Texas, North Carolina and Colorado).
  const csv = [
    'City,Lat,Lon,Visits',
    'Austin,30.27,-97.74,120',
    'Columbus,39.96,-83,80',
    'Denver,39.74,-104.99,95',
    'Seattle,47.61,-122.33,60',
  ];
  await openPicker(studio, csv.join('\n'), 'Choropleth map');
  await expect
    .element(setRows(studio).nth(2))
    .toHaveAccessibleName(/^US counties\s*3 of 4 match\s/);
  await expect
    .poll(() => notices(studio))
    .toEqual([
      'This table also has latitude and longitude. A Symbol map places each row by its coordinates.Make a symbol map',
    ]);
  await expect
    .element(dialog(studio).getByRole('button', { name: 'Use US counties', exact: true }))
    .toBeEnabled();
  await dialog(studio).getByRole('button', { name: 'Make a symbol map', exact: true }).click();
  await expect.element(dialog(studio)).toHaveAccessibleName(SYMBOL_PICKER);
});

test('The symbol picker says swapped coordinates look swapped and swaps them in the dialog', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const everyRow = Array.from({ length: 30 }, (_, row) => row);
  await openPicker(studio, cityTable({ noState: true, swapped: everyRow }), 'Symbol map');
  await expect
    .poll(() => notices(studio))
    .toEqual([
      'Lat and Lon look swapped: 17 of 30 rows have a Lat beyond ±90. Swap them to place the symbols.Swap latitude and longitude',
    ]);
  await expect
    .element(dialog(studio).getByText('Swap the coordinates first.', { exact: true }))
    .toBeVisible();

  await dialog(studio)
    .getByRole('button', { name: 'Swap latitude and longitude', exact: true })
    .click();
  await expect.poll(() => notices(studio)).toEqual([]);
  await expect
    .element(
      dialog(studio).getByText(
        'Your Lon and Lat columns place each row. Choose the map to draw them on.',
      ),
    )
    .toBeVisible();
  await expect
    .poll(() => rowTexts(studio))
    .toEqual([
      'World countriesAll 30 rows insideCountry names or codes. Source: Natural Earth',
      'US statesAll 30 rows insideState names, postal codes or Census codes. Source: US Census Bureau',
      'US countiesAll 30 rows insideCensus codes, or county and state names. Source: US Census Bureau',
      'Europe countriesNo rows insideCountry names or codes. Source: Natural Earth',
    ]);
  await dialog(studio).getByRole('button', { name: 'Use US states', exact: true }).click();
  await expect.element(dialog(studio)).not.toBeInTheDocument();
  await expect.element(undo(studio)).toHaveAccessibleDescription('Change chart type to Symbol map');
  const points = (mapOf(await readDocument(studio)) as GeoMapSpec).points;
  expect([points?.latitude?.field, points?.longitude?.field]).toEqual(['Lon', 'Lat']);
});

test('The symbol picker counts rows with no latitude as inside no set and says how many', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openPicker(studio, cityTable({ noState: true, blankLat: [3, 7] }), 'Symbol map');
  await expect
    .poll(() => rowTexts(studio))
    .toEqual([
      'World countries28 of 30 rows insideCountry names or codes. Source: Natural Earth',
      'US states28 of 30 rows insideState names, postal codes or Census codes. Source: US Census Bureau',
      'US counties28 of 30 rows insideCensus codes, or county and state names. Source: US Census Bureau',
      'Europe countriesNo rows insideCountry names or codes. Source: Natural Earth',
    ]);
  await expect
    .element(
      dialog(studio).getByText(
        'Your Lat and Lon columns place each row. Choose the map to draw them on.',
        { exact: false },
      ),
    )
    .toHaveTextContent(
      'Your Lat and Lon columns place each row. Choose the map to draw them on. 2 rows have no coordinates.',
    );
  await expect
    .element(dialog(studio).getByRole('button', { name: 'Use US states', exact: true }))
    .toBeEnabled();
});

test('The symbol picker names one row with no coordinates in the singular', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openPicker(studio, cityTable({ noState: true, blankLat: [3] }), 'Symbol map');
  await expect
    .element(dialog(studio).getByText('Your Lat and Lon columns', { exact: false }))
    .toHaveTextContent(
      'Your Lat and Lon columns place each row. Choose the map to draw them on. 1 row has no coordinates.',
    );
});
