/**
 * The Symbol map tile and the picker it opens, through the real editor: an author pastes a table,
 * opens Visualize > Chart type and presses the tile. A table with Lat and Lon columns is counted
 * by the rows inside each set and asks for no place column; a table of places lands on regions.
 */
import { expect, test } from 'vitest';
import { goToTab, importData, importTable } from '../../../test/data-step';
import { pressChoice } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { type Studio, sectionHead } from '../../../test/visualize-step';
import { choroplethFrom } from '../refine/map/fixtures/color-map-project';
import { cityTable } from '../refine/map/fixtures/symbol-map-project';

const PICKER_NAME = 'Choose a map for the symbols';
const NO_COORDINATES =
  'A symbol map needs two number columns to read as latitude and longitude, or a column of places.';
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

test('The Symbol map tile is dimmed with core’s sentence for a table of one number column', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, ['Rate', '4.2', '3.1'].join('\n'));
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
  await expect
    .element(studio.getByText('Symbols are placed by latitude and longitude.'))
    .toBeVisible();
  await expect.element(places).not.toBeInTheDocument();
  // The kept match is what Region centers reads.
  await pressChoice(studio, 'Place symbols at', 'Region centers');
  await expect.element(places).toHaveTextContent('City');
  await undo(studio).click();

  await undo(studio).click();
  await expect.element(undo(studio)).toBeDisabled();
});

/** Opens the picker's select labelled `label` and picks `option`. */
async function chooseColumn(studio: Studio, label: string, option: string) {
  await picker(studio)
    .getByRole('button', { name: new RegExp(`^(.*\\s)?${label}$`) })
    .click();
  const list = studio.getByRole('listbox', { name: label });
  await list.getByRole('option', { name: option, exact: true }).click();
  await expect.element(list).not.toBeInTheDocument();
}

test('A table of Y and X asks for the coordinate columns, then counts the rows inside and places by them', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openPickerFor(studio, cityTable({ noState: true }).replace('Lat,Lon', 'Y,X'));
  const use = picker(studio).getByRole('button', { name: /^Use / });
  await expect
    .element(picker(studio).getByText('Choose the coordinate columns first.'))
    .toBeVisible();
  await expect.element(use).toBeDisabled();

  await chooseColumn(studio, 'Latitude', 'Y');
  await expect.element(use).toBeDisabled();
  await chooseColumn(studio, 'Longitude', 'X');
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
  await expect
    .element(picker(studio).getByText('Choose the coordinate columns first.'))
    .not.toBeInTheDocument();

  await picker(studio).getByRole('button', { name: 'Use US states', exact: true }).click();
  await expect.element(picker(studio)).not.toBeInTheDocument();
  await expect.element(undo(studio)).toHaveAccessibleDescription('Change chart type to Symbol map');
  await goToTab(studio, 'Refine');
  const panel = studio.getByRole('tabpanel');
  await expect
    .element(panel.getByRole('button', { name: /^(.*\s)?Latitude$/ }))
    .toHaveTextContent('Y');
  await expect
    .element(panel.getByRole('button', { name: /^(.*\s)?Longitude$/ }))
    .toHaveTextContent('X');
});

test('Text in Lat blocks the picker with its rows and Go to Data, and never offers region centers', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openPickerFor(studio, cityTable({ textLat: [0] }));
  const notice = picker(studio).getByRole('status').filter({ hasText: 'has text where' });
  await expect
    .element(notice)
    .toHaveTextContent(
      'Lat has text where a number belongs in 1 row: row 1. Fix those cells in Data to place the symbols.Go to Data',
    );
  await expect
    .element(picker(studio).getByText('Fix the coordinates in Data first.', { exact: true }))
    .toBeVisible();
  await expect.element(picker(studio).getByRole('button', { name: /^Use / })).toBeDisabled();
  await notice.getByRole('button', { name: 'Go to Data', exact: true }).click();
  await expect.element(picker(studio)).not.toBeInTheDocument();
  await expect
    .element(
      studio
        .getByRole('navigation', { name: 'Steps', exact: true })
        .getByRole('link', { name: 'Data', exact: true }),
    )
    .toHaveAttribute('aria-current', 'step');
});
