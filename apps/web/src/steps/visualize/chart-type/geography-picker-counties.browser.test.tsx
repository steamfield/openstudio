/**
 * The geography picker on a county table: US counties ranks first on its County and State pair,
 * Use builds the map on that pair in one undo step, and Change from Refine opens on the map's own
 * County and State columns, so the current set stays selectable and a new State column is one
 * undo step. County names repeat across states (Orange, Washington, Cook), so County alone matches
 * fewer than half the rows.
 */
import { describe, expect, test } from 'vitest';
import { goToTab, importData } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import type { Studio } from '../../../test/visualize-step';

const PICKER_NAME = 'Choose a geography for the map';
const SETS = ['World countries', 'US states', 'US counties', 'Europe countries'] as const;

const COUNTIES = [
  ['Cook', 'Illinois', 'IL', '12.1'],
  ['Los Angeles', 'California', 'CA', '10.4'],
  ['Harris', 'Texas', 'TX', '9.8'],
  ['Maricopa', 'Arizona', 'AZ', '8.7'],
  ['King', 'Washington', 'WA', '6.2'],
  ['Orange', 'California', 'CA', '6.6'],
  ['Orange', 'Florida', 'FL', '7.3'],
  ['Kings', 'New York', 'NY', '11.2'],
  ['Washington', 'Oregon', 'OR', '5.5'],
  ['Miami-Dade', 'Florida', 'FL', '9.1'],
] as const;
// The table the review pasted: postal codes as the state.
const COUNTY_STATE_TABLE = [
  'County,State,Value',
  ...COUNTIES.map(([county, , postal, value]) => `${county},${postal},${value}`),
].join('\n');
// State names and postal codes side by side: either can be the counties' state column.
const COUNTY_TWO_STATES_TABLE = [
  'County,State,Postal,Value',
  ...COUNTIES.map((row) => row.join(',')),
].join('\n');

function picker(studio: Studio) {
  return studio.getByRole('dialog', { name: PICKER_NAME, exact: true });
}

function undoButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

function inspector(studio: Studio) {
  return studio.getByRole('tabpanel', { name: 'Refine' });
}

/** Pastes `csv`, presses the Choropleth map tile and confirms the set the picker preselects. */
async function openPickerFor(studio: Studio, csv: string) {
  // A table this shape opens as a table, with no suggestion to undo.
  await importData(studio, csv);
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('tabpanel')
    .getByRole('grid', { name: 'Tables and maps', exact: true })
    .getByRole('row', { name: 'Choropleth map', exact: true })
    .click();
  await expect.element(picker(studio)).toBeVisible();
}

/** Asserts each set's row reads its name then its count, and that only `selected` is selected. */
async function expectList(
  studio: Studio,
  counts: readonly string[],
  selected: (typeof SETS)[number],
) {
  const options = picker(studio)
    .getByRole('listbox', { name: 'Geographies', exact: true })
    .getByRole('option');
  await expect.element(options).toHaveLength(SETS.length);
  for (const [position, name] of SETS.entries()) {
    const row = options.nth(position);
    await expect
      .element(row)
      .toHaveAccessibleName(new RegExp(`^${name}\\s*${counts[position]}\\s*[A-Z][^\\n]*$`));
    await expect.element(row).toHaveAttribute('aria-selected', String(name === selected));
  }
}

/** Builds the county map the way an author does: the tile, then Use US counties. */
async function countyMap(studio: Studio, csv: string) {
  await openPickerFor(studio, csv);
  await picker(studio).getByRole('button', { name: 'Use US counties', exact: true }).click();
  await expect.element(picker(studio)).not.toBeInTheDocument();
  await goToTab(studio, 'Refine');
  await expect
    .element(inspector(studio).getByText('All 10 places matched.', { exact: true }))
    .toBeVisible();
}

describe('the geography picker on a county table', () => {
  test('ranks US counties first on County and State, and Use draws it fully matched in one undo step', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, COUNTY_STATE_TABLE);
    await expectList(
      studio,
      ['None match', '8 of 8 match', '10 of 10 match', 'None match'],
      'US counties',
    );
    const dialog = picker(studio);
    await expect
      .element(
        dialog.getByText('Counts are places matched from your County and State columns.', {
          exact: true,
        }),
      )
      .toBeVisible();
    await expect.element(dialog.getByRole('status')).not.toBeInTheDocument();

    await dialog.getByRole('button', { name: 'Use US counties', exact: true }).click();
    await expect.element(picker(studio)).not.toBeInTheDocument();
    await expect
      .element(undoButton(studio))
      .toHaveAccessibleDescription('Change chart type to Choropleth map');
    await goToTab(studio, 'Refine');
    const refine = inspector(studio);
    await expect.element(refine.getByText('All 10 places matched.', { exact: true })).toBeVisible();
    await expect.element(refine.getByRole('button', { name: 'County County' })).toBeVisible();
    await expect.element(refine.getByRole('button', { name: 'State State' })).toBeVisible();

    await undoButton(studio).click();
    await expect.element(undoButton(studio)).toBeDisabled();
  });

  test('Change on a matched county map opens with County and State filled, and Cancel changes nothing', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await countyMap(studio, COUNTY_TWO_STATES_TABLE);
    await inspector(studio).getByRole('button', { name: 'Change', exact: true }).click();
    const dialog = picker(studio);
    await expect.element(dialog).toBeVisible();
    await expectList(
      studio,
      ['None match', '8 of 8 match', '10 of 10 match', 'None match'],
      'US counties',
    );
    await expect.element(dialog.getByRole('button', { name: 'County County' })).toBeVisible();
    await expect.element(dialog.getByRole('button', { name: 'State State' })).toBeVisible();
    await expect
      .element(dialog.getByRole('button', { name: 'Use US counties', exact: true }))
      .toBeEnabled();

    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect.element(picker(studio)).not.toBeInTheDocument();
    await expect
      .element(undoButton(studio))
      .toHaveAccessibleDescription('Change chart type to Choropleth map');
    await expect
      .element(inspector(studio).getByRole('button', { name: 'State State' }))
      .toBeVisible();
  });

  test('Change on a matched county map with another State column is one undo step', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await countyMap(studio, COUNTY_TWO_STATES_TABLE);
    await inspector(studio).getByRole('button', { name: 'Change', exact: true }).click();
    const dialog = picker(studio);
    await dialog.getByRole('button', { name: 'State State' }).click();
    await studio
      .getByRole('listbox', { name: /State/ })
      .getByRole('option', { name: 'Postal', exact: true })
      .click();
    await expect.element(dialog.getByRole('button', { name: 'Postal State' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Use US counties', exact: true }).click();
    await expect.element(picker(studio)).not.toBeInTheDocument();

    const refine = inspector(studio);
    await expect
      .element(undoButton(studio))
      .toHaveAccessibleDescription('Match map places by County and Postal');
    await expect.element(refine.getByRole('button', { name: 'Postal State' })).toBeVisible();
    await expect.element(refine.getByText('All 10 places matched.', { exact: true })).toBeVisible();

    await undoButton(studio).click();
    await expect.element(refine.getByRole('button', { name: 'State State' })).toBeVisible();
    await expect
      .element(undoButton(studio))
      .toHaveAccessibleDescription('Change chart type to Choropleth map');
  });

  test('a County column with no State column says why US counties matches none', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    const csv = ['County,Value', ...COUNTIES.map(([county, , , value]) => `${county},${value}`)];
    await openPickerFor(studio, csv.join('\n'));
    await picker(studio)
      .getByRole('listbox', { name: 'Geographies', exact: true })
      .getByRole('option', { name: /^US counties/ })
      .click();
    await expect
      .poll(() =>
        picker(studio)
          .getByRole('status')
          .elements()
          .map((notice) => notice.textContent),
      )
      .toEqual([
        'Counties like “Washington” are in 31 states. Add a state column, or use 5-digit county codes (FIPS).',
      ]);
    await expect
      .element(
        picker(studio)
          .getByRole('listbox', { name: 'Geographies', exact: true })
          .getByRole('option', { name: /^US counties/ }),
      )
      .toHaveAccessibleName(/^US counties\s*None match\s/);
  });
});
