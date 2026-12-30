/**
 * The Choropleth map tile and the geography picker it opens, through the real editor: an author
 * pastes a table, opens Visualize > Chart type and presses the tile. Each screen of the
 * `MapGeography` board is a state here; sentences come from core's data checks, not the board.
 */
import { serializeProject } from '@openstudio/core/project';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { goToStep, goToTab, importData, importTable } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import type { Studio } from '../../../test/visualize-step';
import { statesMap } from '../refine/map/fixtures/match-projects';
import { region, setRow, tableHeader } from './geography-picker.test-support';

const GALLERY_GROUP = 'Tables and maps';
const PICKER_NAME = 'Choose a geography for the map';
const TOO_FEW_COLUMNS = 'A map needs a column of places and a column of values.';

const STATE_TABLE = [
  'State,Rate',
  'Alabama,4.2',
  'Arizona,3.1',
  'Kentucky,5.4',
  'Louisiana,4.6',
  'Alaska,2.9',
].join('\n');
const COUNTRY_TABLE = [
  'Country,GDP',
  'Japan,4.2',
  'Brazil,2.1',
  'India,3.7',
  'Germany,4.5',
  'Canada,2.2',
].join('\n');
const HALF_MATCHED_TABLE = [
  'Place,Rate',
  'Alabama,4.2',
  'Atlantis,3.1',
  'Narnia,5.4',
  'Mordor,4.6',
  'Gondor,2.9',
].join('\n');
const NO_PLACE_TABLE = ['Year,Rate', '2017,4.2', '2018,3.1', '2019,5.4'].join('\n');
const PLACES_IN_HEADERS_TABLE = [
  'Month,Alabama,Alaska,Arizona',
  'Jan,1,2,3',
  'Feb,4,5,6',
  'Mar,7,8,9',
].join('\n');
const ONE_COLUMN_TABLE = ['State', 'Alabama', 'Arizona'].join('\n');
const EUROPE_TABLE = [
  'Country,GDP',
  'Germany,4.5',
  'France,3.1',
  'Italy,2.3',
  'Spain,1.6',
  'Poland,0.9',
].join('\n');

afterEach(() => {
  vi.restoreAllMocks();
});

function tile(studio: Studio, name: string) {
  return studio
    .getByRole('tabpanel')
    .getByRole('grid', { name: GALLERY_GROUP, exact: true })
    .getByRole('row', { name, exact: true });
}

function picker(studio: Studio) {
  return studio.getByRole('dialog', { name: PICKER_NAME, exact: true });
}

function undoButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

/** Pastes `csv`, returns to the table the author started from, and opens the picker from the tile. */
async function openPickerFor(studio: Studio, csv: string) {
  await importTable(studio, csv);
  await goToTab(studio, 'Chart type');
  await tile(studio, 'Choropleth map').click();
  await expect.element(picker(studio)).toBeVisible();
}

describe('the Choropleth map tile', () => {
  test('sits under Tables and maps after Table, open to a table with a place and a value column', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await importTable(studio, STATE_TABLE);
    await goToTab(studio, 'Chart type');
    const rows = studio
      .getByRole('tabpanel')
      .getByRole('grid', { name: GALLERY_GROUP, exact: true })
      .getByRole('row');
    await expect.element(rows.nth(0)).toHaveAccessibleName('Table');
    await expect.element(rows.nth(1)).toHaveAccessibleName('Choropleth map');
    await expect.element(tile(studio, 'Choropleth map')).toHaveAttribute('aria-disabled', 'false');
    await expect.element(tile(studio, 'Choropleth map')).toHaveAttribute('aria-haspopup', 'dialog');
  });

  test('is dimmed with the data check sentence for a one-column table and opens nothing', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await importData(studio, ONE_COLUMN_TABLE);
    await goToTab(studio, 'Chart type');
    const map = tile(studio, 'Choropleth map');
    await expect.element(map).toHaveAttribute('aria-disabled', 'true');
    await expect.element(map).toHaveAccessibleDescription(TOO_FEW_COLUMNS);
    await expect.element(map.getByText(TOO_FEW_COLUMNS, { exact: true })).toBeVisible();
    await map.click({ force: true });
    await expect.element(picker(studio)).not.toBeInTheDocument();
    await expect.element(undoButton(studio)).toBeDisabled();
  });
});

describe('the geography picker', () => {
  test('lists the four sets with their match counts and source lines, preselecting US states', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, STATE_TABLE);
    const dialog = picker(studio);
    await expect
      .element(
        dialog.getByText('Counts are places matched from your State column.', { exact: true }),
      )
      .toBeVisible();
    const options = dialog
      .getByRole('listbox', { name: 'Geographies', exact: true })
      .getByRole('option');
    await expect.element(options).toHaveLength(4);
    await expect
      .element(options.nth(0))
      .toHaveAccessibleName(
        /^World countries\s*None match\s*Country names or codes\. Source: Natural Earth$/,
      );
    await expect
      .element(options.nth(1))
      .toHaveAccessibleName(
        /^US states\s*5 of 5 match\s*State names, postal codes or Census codes\. Source: US Census Bureau$/,
      );
    await expect
      .element(options.nth(2))
      .toHaveAccessibleName(
        /^US counties\s*None match\s*Census codes, or county and state names\. Source: US Census Bureau$/,
      );
    await expect
      .element(options.nth(3))
      .toHaveAccessibleName(
        /^Europe countries\s*None match\s*Country names or codes\. Source: Natural Earth$/,
      );
    await expect.element(options.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect.element(dialog.getByRole('option', { selected: true })).toHaveLength(1);
    await expect
      .element(dialog.getByRole('button', { name: 'Use US states', exact: true }))
      .toBeEnabled();
    // A modal keeps focus inside: Shift+Tab from the dialog wraps to its last button.
    await studio.userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    await expect
      .element(dialog.getByRole('button', { name: 'Use US states', exact: true }))
      .toHaveFocus();
  });

  test('preselects the set that matches the most rows, and the primary button is named for it', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, COUNTRY_TABLE);
    await expect
      .element(setRow(studio, 'World countries'))
      .toHaveAttribute('aria-selected', 'true');
    await expect.element(setRow(studio, 'World countries')).toHaveAccessibleName(/5 of 5 match/);
    // Germany alone is one row in five, too few for core to suggest Country for Europe.
    await expect.element(setRow(studio, 'Europe countries')).toHaveAccessibleName(/None match/);
    await expect.element(setRow(studio, 'US states')).toHaveAccessibleName(/None match/);
    await expect
      .element(picker(studio).getByRole('button', { name: 'Use World countries', exact: true }))
      .toBeEnabled();
  });

  test('the search field narrows the list by name', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, STATE_TABLE);
    await picker(studio)
      .getByRole('searchbox', { name: 'Search geographies', exact: true })
      .fill('europe');
    await expect.element(setRow(studio, 'Europe countries')).toBeVisible();
    await expect
      .element(
        picker(studio)
          .getByRole('listbox', { name: 'Geographies', exact: true })
          .getByRole('option'),
      )
      .toHaveLength(1);
    await expect.element(setRow(studio, 'US states')).not.toBeInTheDocument();
  });

  test('pressing a row selects it and renames the primary button', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, EUROPE_TABLE);
    await expect
      .element(picker(studio).getByRole('button', { name: 'Use World countries', exact: true }))
      .toBeVisible();
    await setRow(studio, 'Europe countries').click();
    await expect
      .element(setRow(studio, 'Europe countries'))
      .toHaveAttribute('aria-selected', 'true');
    await expect
      .element(setRow(studio, 'World countries'))
      .toHaveAttribute('aria-selected', 'false');
    await expect
      .element(picker(studio).getByRole('button', { name: 'Use Europe countries', exact: true }))
      .toBeEnabled();
    await expect
      .element(picker(studio).getByRole('button', { name: 'Use World countries', exact: true }))
      .not.toBeInTheDocument();
  });

  test('Use US states runs one chart type change that draws the map, and one Undo returns the table', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, STATE_TABLE);
    await picker(studio).getByRole('button', { name: 'Use US states', exact: true }).click();
    await expect.element(picker(studio)).not.toBeInTheDocument();
    await expect.element(region(studio, 'Alabama: 4.2')).toBeVisible();
    await expect.element(region(studio, 'Arizona: 3.1')).toBeVisible();
    await expect.element(region(studio, 'Ohio: no data')).toBeVisible();
    await expect
      .element(undoButton(studio))
      .toHaveAccessibleDescription('Change chart type to Choropleth map');

    await undoButton(studio).click();
    await expect.element(tableHeader(studio, 'State')).toBeVisible();
    await expect.element(region(studio, 'Alabama: 4.2')).not.toBeInTheDocument();
    await expect.element(undoButton(studio)).toBeDisabled();
  });

  test('Escape closes it with no change and returns focus to the tile', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, STATE_TABLE);
    await studio.userEvent.keyboard('{Escape}');
    await expect.element(picker(studio)).not.toBeInTheDocument();
    await expect.element(tile(studio, 'Choropleth map')).toHaveFocus();
    await expect.element(undoButton(studio)).toBeDisabled();
    await expect.element(tableHeader(studio, 'State')).toBeVisible();
  });

  test('Cancel closes it with no change and returns focus to the tile, opened from the keyboard', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await importTable(studio, STATE_TABLE);
    await goToTab(studio, 'Chart type');
    (await tile(studio, 'Choropleth map').findElement()).focus();
    await studio.userEvent.keyboard('{Enter}');
    await expect.element(picker(studio)).toBeVisible();
    await picker(studio).getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect.element(picker(studio)).not.toBeInTheDocument();
    await expect.element(tile(studio, 'Choropleth map')).toHaveFocus();
    await expect.element(undoButton(studio)).toBeDisabled();
    await expect.element(tableHeader(studio, 'State')).toBeVisible();
  });
});

describe('the picker data checks', () => {
  test('no-place-column names the closest column, offers a place column select and disables the primary with its reason', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, HALF_MATCHED_TABLE);
    await setRow(studio, 'US states').click();
    const dialog = picker(studio);
    await expect
      .element(
        dialog.getByText(
          'No column matches US states. The closest is Place, with 1 of 5 rows matched.',
          {
            exact: true,
          },
        ),
      )
      .toBeVisible();
    const places = dialog.getByRole('button', { name: /Places are in/ });
    await expect.element(places).toBeVisible();
    await expect
      .element(dialog.getByRole('button', { name: 'Use US states', exact: true }))
      .toBeDisabled();
    await expect
      .element(dialog.getByText('Choose the place column first.', { exact: true }))
      .toBeVisible();

    await places.click();
    const columns = studio.getByRole('listbox', { name: /Places are in/ }).getByRole('option');
    await expect.element(columns).toHaveLength(2);
    await expect.element(columns.nth(0)).toHaveAccessibleName('Place');
    await expect.element(columns.nth(1)).toHaveAccessibleName('Rate');
  });

  test('no-place-column with no lead says to choose the column or another map', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, NO_PLACE_TABLE);
    await setRow(studio, 'US states').click();
    await expect
      .element(
        picker(studio).getByText(
          'No column matches US states. Choose the column with your places, or another map.',
          { exact: true },
        ),
      )
      .toBeVisible();
    await expect
      .element(picker(studio).getByRole('button', { name: 'Use US states', exact: true }))
      .toBeDisabled();
  });

  test('other-geography switches the chosen set to the better one', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, COUNTRY_TABLE);
    await setRow(studio, 'US states').click();
    const dialog = picker(studio);
    await expect
      .element(
        dialog.getByText(
          'Country looks like World countries, not US states: 5 of 5 rows match World countries and 0 match US states.',
          { exact: true },
        ),
      )
      .toBeVisible();
    await expect
      .element(dialog.getByRole('button', { name: 'Use US states', exact: true }))
      .toBeDisabled();
    await expect
      .element(dialog.getByText('No place matches US states.', { exact: true }))
      .toBeVisible();

    await dialog.getByRole('button', { name: 'Use World countries', exact: true }).click();
    await expect
      .element(dialog.getByRole('button', { name: 'Use World countries', exact: true }))
      .toHaveFocus();
    await expect
      .element(setRow(studio, 'World countries'))
      .toHaveAttribute('aria-selected', 'true');
    await expect.element(setRow(studio, 'US states')).toHaveAttribute('aria-selected', 'false');
    await expect
      .element(
        dialog.getByText(
          'Country looks like World countries, not US states: 5 of 5 rows match World countries and 0 match US states.',
          { exact: true },
        ),
      )
      .not.toBeInTheDocument();
    await expect
      .element(dialog.getByRole('button', { name: 'Use World countries', exact: true }))
      .toBeEnabled();
  });

  test('places-in-headers preselects the set the headers name and sends the author to Data to stack them', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, PLACES_IN_HEADERS_TABLE);
    const dialog = picker(studio);
    // No row names a place, so the headers decide the set, and their notice is the first thing said.
    await expect.element(setRow(studio, 'US states')).toHaveAttribute('aria-selected', 'true');
    await expect
      .poll(() =>
        dialog
          .getByRole('status')
          .elements()
          .map((notice) => notice.textContent),
      )
      .toEqual([
        '3 column headers are places, like Alabama and Alaska. Stack those columns to give each place a row.Stack the place columns in Data',
      ]);
    await expect
      .element(dialog.getByRole('button', { name: 'Use US states', exact: true }))
      .toBeDisabled();
    await expect
      .element(dialog.getByText('Stack the place columns first.', { exact: true }))
      .toBeVisible();

    await dialog
      .getByRole('button', { name: 'Stack the place columns in Data', exact: true })
      .click();
    await expect.element(picker(studio)).not.toBeInTheDocument();
    await expect
      .element(
        studio
          .getByRole('navigation', { name: 'Steps' })
          .getByRole('link', { name: 'Data', exact: true }),
      )
      .toHaveAttribute('aria-current', 'step');
    await expect.element(undoButton(studio)).toBeDisabled();
  });
});

describe('an imported bundled map', () => {
  test('draws on Visualize without a further press', async () => {
    const project = await statesMap(
      dataTable([
        { State: 'Alabama', Rate: 4.2 },
        { State: 'Arizona', Rate: 3.1 },
      ]).csv,
      [{ name: 'text.set', input: { key: 'title', text: 'Rates by state' } }],
    );
    const studio = await renderStudio({ hash: '#/data' });
    await importData(studio, serializeProject(project));
    await goToStep(studio, 'Visualize');
    await expect.element(region(studio, 'Alabama: 4.2')).toBeVisible();
    await expect.element(region(studio, 'Ohio: no data')).toBeVisible();
  });
});

test('a single country in state data counts once and the suggested states map takes Enter', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openPickerFor(studio, `${STATE_TABLE}\nGeorgia,4.3`);
  const dialog = picker(studio);
  await setRow(studio, 'World countries').click();
  await expect
    .element(
      dialog.getByText(
        'State looks like US states, not World countries: 6 of 6 rows match US states and 1 matches World countries.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(setRow(studio, 'World countries'))
    .toHaveAccessibleName(/^World countries\s*1 of 6 matches/);
  await expect
    .element(dialog.getByText('Choose the place column first.', { exact: true }))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Use US states', exact: true }).click();
  await expect
    .element(dialog.getByRole('button', { name: 'Use US states', exact: true }))
    .toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(region(studio, 'Georgia: 4.3')).toBeVisible();
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Change chart type to Choropleth map');
});

test('Enter selects the geography found by search and a second Enter draws it', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openPickerFor(studio, EUROPE_TABLE);
  const dialog = picker(studio);
  const search = dialog.getByRole('searchbox', { name: 'Search geographies' });
  await search.fill('euro');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(setRow(studio, 'Europe countries')).toHaveAttribute('aria-selected', 'true');
  await expect.element(dialog.getByRole('button', { name: 'Use Europe countries' })).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(region(studio, 'France: 3.1')).toBeVisible();
  await expect
    .element(undoButton(studio))
    .toHaveAccessibleDescription('Change chart type to Choropleth map');
});

test('the geography warning and the list count repeated places once', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, `${STATE_TABLE}\nGeorgia,4.3\nGeorgia,4.7`);
  await goToTab(studio, 'Chart type');
  await tile(studio, 'Choropleth map').click();
  await setRow(studio, 'World countries').click();
  await expect
    .element(
      picker(studio).getByText(
        'State looks like US states, not World countries: 6 of 6 places match US states and 1 matches World countries.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(setRow(studio, 'World countries'))
    .toHaveAccessibleName(/^World countries\s*1 of 6 matches/);
  await expect
    .element(setRow(studio, 'US states'))
    .toHaveAccessibleName(/^US states\s*6 of 6 match/);
});
