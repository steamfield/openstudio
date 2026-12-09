/**
 * How the geography picker ranks the sets for tables an author really pastes: each set counts the
 * rows it matches on the place columns core suggests for it, so a column of values is never read
 * as places. Each case asserts the whole list (every row's count and which one is selected), the
 * columns the intro names and the primary button.
 */
import { describe, expect, test } from 'vitest';
import { goToTab, importTable } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import type { Studio } from '../../../test/visualize-step';

const PICKER_NAME = 'Choose a geography for the map';
const SETS = ['World countries', 'US states', 'US counties', 'Europe countries'] as const;

// Whole-number values: 3, 4, 5, 6, 8, 9, 11 and 12 are state FIPS codes, so Value matched US
// states 10 times before the picker read core's suggestion.
const COUNTRY_VALUE_TABLE = [
  'Country,Value',
  'Brazil,12',
  'India,40',
  'China,33',
  'Nigeria,21',
  'Germany,8',
  'France,7',
  'Georgia,5',
  "Côte d'Ivoire,9",
  'Congo,4',
  'Korea,6',
  'Nambia,3',
  'Austrlia,11',
  'Total,159',
].join('\n');
const STATE_RATE_TABLE = [
  'State,Rate',
  'Alabama,4.1',
  'Alaska,4.6',
  'Arizona,3.9',
  'California,5.3',
  'Colorado,3.4',
  'Pennsylvnia,3.7',
].join('\n');
const COMPANY_TABLE = [
  'Company,Rank,Revenue',
  'Acme,1,120',
  'Globex,2,95',
  'Initech,3,80',
  'Umbrella,4,61',
  'Hooli,5,44',
].join('\n');
const NUMBERS_TABLE = ['Score,Rate', '0.5,4.2', '0.7,3.1', '0.9,5.4'].join('\n');

function picker(studio: Studio) {
  return studio.getByRole('dialog', { name: PICKER_NAME, exact: true });
}

async function openPickerFor(studio: Studio, csv: string) {
  await importTable(studio, csv);
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('tabpanel')
    .getByRole('grid', { name: 'Tables and maps', exact: true })
    .getByRole('row', { name: 'Choropleth map', exact: true })
    .click();
  await expect.element(picker(studio)).toBeVisible();
}

/**
 * Asserts each set's row, in catalog order, reads its name then `counts[i]` (or nothing when
 * undefined), and that only `selected` is selected.
 */
async function expectList(
  studio: Studio,
  counts: readonly (string | undefined)[],
  selected: (typeof SETS)[number],
) {
  const options = picker(studio)
    .getByRole('listbox', { name: 'Geographies', exact: true })
    .getByRole('option');
  await expect.element(options).toHaveLength(SETS.length);
  for (const [position, name] of SETS.entries()) {
    const count = counts[position];
    const row = options.nth(position);
    await expect
      .element(row)
      .toHaveAccessibleName(
        new RegExp(`^${name}\\s*${count === undefined ? '' : `${count}\\s*`}[A-Z][^\\n]*$`),
      );
    await expect.element(row).toHaveAttribute('aria-selected', String(name === selected));
  }
}

describe('the geography picker ranks each set on the place columns core suggests', () => {
  test('Country,Value with whole-number values preselects World countries from Country', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, COUNTRY_VALUE_TABLE);
    await expectList(
      studio,
      // Germany and France are 2 rows in 13, too few for core to suggest Country for Europe.
      ['9 of 13 match', 'None match', 'None match', 'None match'],
      'World countries',
    );
    await expect
      .element(
        picker(studio).getByText('Counts are places matched from your Country column.', {
          exact: true,
        }),
      )
      .toBeVisible();
    await expect.element(picker(studio).getByRole('status')).not.toBeInTheDocument();
    await expect
      .element(picker(studio).getByRole('button', { name: 'Use World countries', exact: true }))
      .toBeEnabled();
  });

  test('State,Rate preselects US states from State', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, STATE_RATE_TABLE);
    await expectList(
      studio,
      ['None match', '5 of 6 match', 'None match', 'None match'],
      'US states',
    );
    await expect
      .element(
        picker(studio).getByText('Counts are places matched from your State column.', {
          exact: true,
        }),
      )
      .toBeVisible();
    await expect.element(picker(studio).getByRole('status')).not.toBeInTheDocument();
    await expect
      .element(picker(studio).getByRole('button', { name: 'Use US states', exact: true }))
      .toBeEnabled();
  });

  test('Company,Rank,Revenue matches no set: the no-place-column state, with no Rank as places', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, COMPANY_TABLE);
    await expectList(studio, [undefined, undefined, undefined, undefined], 'World countries');
    const dialog = picker(studio);
    await expect.element(dialog.getByText(/^Counts are places matched/)).not.toBeInTheDocument();
    await expect
      .element(
        dialog
          .getByRole('status')
          .getByText(
            'No column matches World countries. Choose the column with your places, or another map.',
            { exact: true },
          ),
      )
      .toBeVisible();
    await expect
      .element(dialog.getByRole('button', { name: 'Choose a column Places are in' }))
      .toBeVisible();
    await expect
      .element(dialog.getByRole('button', { name: 'Use World countries', exact: true }))
      .toBeDisabled();
    await expect
      .element(dialog.getByText('Choose the place column first.', { exact: true }))
      .toBeVisible();
  });

  test('a table of only numbers matches no set and names no column', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, NUMBERS_TABLE);
    await expectList(studio, [undefined, undefined, undefined, undefined], 'World countries');
    const dialog = picker(studio);
    await expect.element(dialog.getByText(/^Counts are places matched/)).not.toBeInTheDocument();
    await expect
      .element(
        dialog
          .getByRole('status')
          .getByText(
            'No column matches World countries. Choose the column with your places, or another map.',
            { exact: true },
          ),
      )
      .toBeVisible();
    await expect
      .element(dialog.getByRole('button', { name: 'Use World countries', exact: true }))
      .toBeDisabled();
  });
});
