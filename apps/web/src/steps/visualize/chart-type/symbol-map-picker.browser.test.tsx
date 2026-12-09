/**
 * The Symbol map tile and the picker it opens, through the real editor: an author pastes a table,
 * opens Visualize > Chart type and presses the tile. A table with Lat and Lon columns is counted
 * by the rows inside each set and asks for no place column; a table of places lands on regions.
 */
import { expect, test } from 'vitest';
import { goToTab, importData, importTable } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import { type Studio, sectionHead } from '../../../test/visualize-step';
import { choroplethFrom } from '../refine/map/fixtures/color-map-project';
import { cityTable } from '../refine/map/fixtures/symbol-map-project';

const PICKER_NAME = 'Choose a map for the symbols';
const NO_COORDINATES =
  'A symbol map needs columns named Latitude and Longitude (or Lat and Lon), or a column of places.';
const STATE_VISITS = ['State,Visits', 'Texas,120', 'Ohio,80', 'Kentucky,45', 'Oregon,30'].join(
  '\n',
);

const tile = (studio: Studio) =>
  studio
    .getByRole('tabpanel')
    .getByRole('grid', { name: 'Tables and maps', exact: true })
    .getByRole('row', { name: 'Symbol map', exact: true });
const picker = (studio: Studio) => studio.getByRole('dialog', { name: PICKER_NAME, exact: true });
const undo = (studio: Studio) => studio.getByRole('button', { name: 'Undo', exact: true });
const setRows = (studio: Studio) =>
  picker(studio).getByRole('listbox', { name: 'Geographies', exact: true }).getByRole('option');

/** Pastes `csv`, returns to the chart it started as, and opens the picker from the tile. */
async function openPickerFor(studio: Studio, csv: string) {
  await importTable(studio, csv);
  await goToTab(studio, 'Chart type');
  await tile(studio).click();
  await expect.element(picker(studio)).toBeVisible();
}

test('The Symbol map tile is dimmed with core’s sentence for a table of numbers only', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, ['Rate,Share', '4.2,10', '3.1,12'].join('\n'));
  await goToTab(studio, 'Chart type');
  await expect.element(tile(studio)).toHaveAttribute('aria-disabled', 'true');
  await expect.element(tile(studio)).toHaveAccessibleDescription(NO_COORDINATES);
});

test('A Lat and Lon table with no place column counts the rows inside each set and preselects US states', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openPickerFor(studio, cityTable({ noState: true }));
  await expect
    .element(
      picker(studio).getByText(
        'Your Lat and Lon columns place each row. Choose the map to draw them on.',
      ),
    )
    .toBeVisible();
  await expect
    .poll(() =>
      setRows(studio)
        .elements()
        .map((row) => row.textContent),
    )
    .toEqual([
      'World countriesAll 30 rows insideCountry names or codes. Source: Natural Earth',
      'US statesAll 30 rows insideState names, postal codes or Census codes. Source: US Census Bureau',
      'US countiesAll 30 rows insideCensus codes, or county and state names. Source: US Census Bureau',
      'Europe countriesNo rows insideCountry names or codes. Source: Natural Earth',
    ]);
  await expect.element(setRows(studio).nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect
    .element(picker(studio).getByText(/^Counts are places matched/))
    .not.toBeInTheDocument();
  await expect
    .element(picker(studio).getByRole('button', { name: /Places$/ }))
    .not.toBeInTheDocument();
});

test('Use US states runs one chart type change placed by coordinates, and one Undo returns the chart', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openPickerFor(studio, cityTable());
  await picker(studio).getByRole('button', { name: 'Use US states', exact: true }).click();
  await expect.element(picker(studio)).not.toBeInTheDocument();
  await expect.element(undo(studio)).toHaveAccessibleDescription('Change chart type to Symbol map');

  await goToTab(studio, 'Refine');
  await expect
    .poll(() => sectionHead(studio, /^Symbols/).element().textContent)
    .toBe('SymbolsBy coordinates');
  await expect.element(sectionHead(studio, /^Match/)).not.toBeInTheDocument();

  await undo(studio).click();
  await expect.element(undo(studio)).toBeDisabled();
  await expect.element(sectionHead(studio, /^Symbols/)).not.toBeInTheDocument();
});

test('A State and Visits table lands with symbols at region centers', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openPickerFor(studio, STATE_VISITS);
  await expect
    .element(picker(studio).getByText('Counts are places matched from your', { exact: false }))
    .toHaveTextContent('Counts are places matched from your State column.');
  await expect.element(picker(studio).getByText(/place each row/)).not.toBeInTheDocument();
  await picker(studio).getByRole('button', { name: 'Use US states', exact: true }).click();
  await expect.element(undo(studio)).toHaveAccessibleDescription('Change chart type to Symbol map');
  await goToTab(studio, 'Refine');
  await expect
    .poll(() => sectionHead(studio, /^Symbols/).element().textContent)
    .toBe('SymbolsAt region centers');
});

test('A choropleth matched on City becomes a coordinates symbol map in one step that keeps its match', async () => {
  const project = await choroplethFrom(cityTable(), {
    name: 'map.setMatchColumns',
    input: { columns: ['City'] },
  });
  const studio = await renderStudio({ project });
  await goToTab(studio, 'Chart type');
  await tile(studio).click();
  await expect
    .element(setRows(studio).nth(1))
    .toHaveTextContent(
      'US statesAll 30 rows insideState names, postal codes or Census codes. Source: US Census Bureau',
    );
  await expect
    .element(picker(studio).getByRole('button', { name: /Places$/ }))
    .not.toBeInTheDocument();
  await picker(studio).getByRole('button', { name: 'Use US states', exact: true }).click();
  await expect.element(picker(studio)).not.toBeInTheDocument();
  await expect.element(undo(studio)).toHaveAccessibleDescription('Change chart type to Symbol map');
  await goToTab(studio, 'Refine');
  const places = studio.getByRole('tabpanel').getByRole('button', { name: /Places$/ });
  await expect.element(places).toHaveTextContent('City');

  await undo(studio).click();
  await expect.element(undo(studio)).toBeDisabled();
});
