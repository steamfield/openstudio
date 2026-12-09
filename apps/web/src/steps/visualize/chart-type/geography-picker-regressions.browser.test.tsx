/**
 * The geography picker beyond the board's screens: a second press while a set loads, the tile on a
 * map that already has a geography, the place column chosen in the dialog as part of the one undo
 * step, a table with no place
 * column, which check gives way to which, and Try again after a failed load.
 *
 * A loaded set stays loaded for the rest of the file and a failed one stays failed, so only the
 * last test loads World countries (or Europe, from the same boundary file), and it fails it.
 */
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { goToTab, importTable } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import type { Studio } from '../../../test/visualize-step';

const PICKER_NAME = 'Choose a geography for the map';
const LOAD_FAILED =
  'The World countries boundaries could not be loaded. Check the connection and try again.';

const STATE_TABLE = ['State,Rate', 'Alabama,4.2', 'Arizona,3.1', 'Kentucky,5.4'].join('\n');
const COUNTY_STATE_TABLE = [
  'County,State,Rate',
  'Autauga,Alabama,4.2',
  'Maricopa,Arizona,3.1',
  'Los Angeles,California,5.4',
].join('\n');
const COUNTRY_TABLE = ['Country,GDP', 'Japan,4.2', 'Brazil,2.1', 'India,3.7'].join('\n');
// Name comes first, so the place column the author chooses is not the one the map would guess.
const HALF_STATE_TABLE = [
  'Name,Place,Rate',
  'Ann Lee,Alabama,4.2',
  'Bo Diaz,Atlantis,3.1',
  'Cy Park,Narnia,5.4',
  'Di Moss,Mordor,4.6',
  'Ed Fox,Gondor,2.9',
].join('\n');
const NUMBERS_TABLE = ['Score,Rate', '0.5,4.2', '0.7,3.1', '0.9,5.4'].join('\n');

afterEach(() => {
  vi.restoreAllMocks();
});

function mapTile(studio: Studio) {
  return studio
    .getByRole('tabpanel')
    .getByRole('grid', { name: 'Tables and maps', exact: true })
    .getByRole('row', { name: 'Choropleth map', exact: true });
}

function picker(studio: Studio) {
  return studio.getByRole('dialog', { name: PICKER_NAME, exact: true });
}

function setRow(studio: Studio, name: string) {
  return picker(studio)
    .getByRole('listbox', { name: 'Geographies', exact: true })
    .getByRole('option', { name: new RegExp(`^${name}`) });
}

function useButton(studio: Studio, name: string) {
  return picker(studio).getByRole('button', { name: `Use ${name}`, exact: true });
}

function undoButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

function region(studio: Studio, name: string) {
  return studio
    .getByRole('region', { name: 'Chart preview', exact: true })
    .getByRole('listitem', { name, exact: true });
}

function tableHeader(studio: Studio, column: string) {
  return studio
    .getByRole('region', { name: 'Chart preview', exact: true })
    .getByRole('columnheader', { name: new RegExp(`^${column}`) });
}

async function openPickerFor(studio: Studio, csv: string) {
  await importTable(studio, csv);
  await goToTab(studio, 'Chart type');
  await mapTile(studio).click();
  await expect.element(picker(studio)).toBeVisible();
}

describe('the geography picker', () => {
  test('a second press on Use while the set loads applies one change', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, STATE_TABLE);
    await expect.element(useButton(studio, 'US states')).toBeEnabled();
    (await useButton(studio, 'US states').findElement()).focus();
    await studio.userEvent.keyboard('{Enter}{Enter}');
    await expect.element(picker(studio)).not.toBeInTheDocument();
    await expect.element(region(studio, 'Alabama: 4.20')).toBeVisible();
    await expect
      .element(undoButton(studio))
      .toHaveAccessibleDescription('Change chart type to Choropleth map');
    await undoButton(studio).click();
    await expect.element(tableHeader(studio, 'State')).toBeVisible();
    await expect.element(undoButton(studio)).toBeDisabled();
  });

  test('the tile on a choropleth opens the picker on its set, and Use moves the map', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, COUNTY_STATE_TABLE);
    await expect.element(setRow(studio, 'US counties')).toHaveAttribute('aria-selected', 'true');
    await useButton(studio, 'US counties').click();
    await expect.element(picker(studio)).not.toBeInTheDocument();
    await expect.element(mapTile(studio)).toHaveAttribute('aria-selected', 'true');

    await mapTile(studio).click();
    await expect.element(setRow(studio, 'US counties')).toHaveAttribute('aria-selected', 'true');
    await setRow(studio, 'US states').click();
    await useButton(studio, 'US states').click();
    await expect.element(picker(studio)).not.toBeInTheDocument();
    await expect.element(region(studio, 'Alabama: 4.20')).toBeVisible();
    await expect
      .element(undoButton(studio))
      .toHaveAccessibleDescription('Change the map to US states');

    await mapTile(studio).click();
    await expect.element(setRow(studio, 'US states')).toHaveAttribute('aria-selected', 'true');
    await useButton(studio, 'US states').click();
    await expect.element(picker(studio)).not.toBeInTheDocument();
    await expect
      .element(undoButton(studio))
      .toHaveAccessibleDescription('Change the map to US states');
    await undoButton(studio).click();
    await expect
      .element(undoButton(studio))
      .toHaveAccessibleDescription('Change chart type to Choropleth map');
  });

  test('choosing the place column turns Use on and draws the map from it in one undo step', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, HALF_STATE_TABLE);
    // No set matches more than half the rows, so none is preselected over World countries.
    await setRow(studio, 'US states').click();
    const noPlace = picker(studio).getByText(
      'No column matches US states. The closest is Place, with 1 of 5 rows matched.',
      { exact: true },
    );
    await expect.element(noPlace).toBeVisible();
    await expect.element(useButton(studio, 'US states')).toBeDisabled();

    await picker(studio)
      .getByRole('button', { name: /Places are in/ })
      .click();
    await studio
      .getByRole('listbox', { name: /Places are in/ })
      .getByRole('option', { name: 'Place', exact: true })
      .click();
    await expect.element(noPlace).not.toBeInTheDocument();
    await expect
      .element(picker(studio).getByText('Choose the place column first.', { exact: true }))
      .not.toBeInTheDocument();
    await useButton(studio, 'US states').click();
    await expect.element(picker(studio)).not.toBeInTheDocument();
    await expect.element(region(studio, 'Alabama: 4.20')).toBeVisible();
    await expect
      .element(undoButton(studio))
      .toHaveAccessibleDescription('Change chart type to Choropleth map');
    await undoButton(studio).click();
    await expect.element(tableHeader(studio, 'Name')).toBeVisible();
    await expect.element(undoButton(studio)).toBeDisabled();
  });

  test('a table of two number columns finds no place column and keeps Use off with its reason', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, NUMBERS_TABLE);
    const dialog = picker(studio);
    await expect
      .element(setRow(studio, 'World countries'))
      .toHaveAccessibleName(/^World countries\s*Country names or codes\. Source: Natural Earth$/);
    await expect
      .element(
        dialog.getByText(
          'No column matches World countries. Choose the column with your places, or another map.',
          { exact: true },
        ),
      )
      .toBeVisible();
    await expect.element(dialog.getByText(/^Counts are places matched/)).not.toBeInTheDocument();
    await expect.element(useButton(studio, 'World countries')).toBeDisabled();
    await expect
      .element(dialog.getByText('Choose the place column first.', { exact: true }))
      .toBeVisible();
  });

  test('a better set hides the no-place-column notice beside it', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, COUNTRY_TABLE);
    await setRow(studio, 'US states').click();
    const dialog = picker(studio);
    await expect
      .element(
        dialog.getByText(
          'Country looks like World countries, not US states: 3 of 3 rows match World countries and 0 match US states.',
          { exact: true },
        ),
      )
      .toBeVisible();
    await expect.element(dialog.getByText(/^No column matches US states/)).not.toBeInTheDocument();
    // The place column is still asked for, so an author who means US states can keep it.
    await expect.element(dialog.getByRole('button', { name: /Places are in/ })).toBeVisible();
  });
});

// The World countries boundaries stay failed for the rest of the file, so this runs last.
describe('a set that fails to load', () => {
  test('Try again loads the set again and keeps the notice while it still fails', async () => {
    vi.doMock('world-atlas/countries-50m.json', () => {
      throw new Error('Failed to fetch dynamically imported module.');
    });
    onTestFinished(() => vi.doUnmock('world-atlas/countries-50m.json'));
    const warnings = vi.spyOn(console, 'warn');
    const loadWarnings = () =>
      warnings.mock.calls.filter(([message]) =>
        String(message).startsWith('Could not load the World countries boundaries'),
      ).length;
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, COUNTRY_TABLE);
    await useButton(studio, 'World countries').click();
    const notice = picker(studio).getByRole('alert');
    await expect.element(notice.getByText(LOAD_FAILED, { exact: true })).toBeVisible();
    expect(loadWarnings()).toBe(1);

    await notice.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect.poll(loadWarnings).toBe(2);
    await expect
      .element(picker(studio).getByRole('alert').getByText(LOAD_FAILED, { exact: true }))
      .toBeVisible();
    await expect.element(useButton(studio, 'World countries')).toBeEnabled();
    await expect.element(undoButton(studio)).toBeDisabled();
  });
});
