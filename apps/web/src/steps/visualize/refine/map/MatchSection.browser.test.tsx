/**
 * Refine's Geography and Match sections for a choropleth, in the rendered editor: the set and its
 * place columns, then the match report with a fix for each place that did not match. Maps are built
 * the way the product builds them (see `fixtures/match-projects.ts`) and seeded through
 * `renderStudio`; the Choropleth tile and the picker have their own tests.
 *
 * Wording comes from core where core writes it (`data-checks/place-checks.ts`,
 * `operations/map-refusals.test.ts`) and from `plans/design/mocks/MapMatch.dc.html` otherwise.
 * A map whose boundaries will not load is in `match-load-failure.browser.test.tsx`.
 */
import { GEOGRAPHIES } from '@openstudio/geography/catalog';
import { beforeEach, expect, test } from 'vitest';
import type { Locator } from 'vitest/browser';
import { importData, showData } from '../../../../test/data-step';
import { editCell } from '../../../../test/grid';
import { notification } from '../../../../test/recipe-controls';
import { emulateReducedMotion } from '../../../../test/reduced-motion';
import { expectUndo } from '../../../../test/refine-controls';
import { renderStudio } from '../../../../test/studio';
import { goToStep, preview, type Studio } from '../../../../test/visualize-step';
import {
  countiesMap,
  leaveOff,
  statesMap,
  TABLES,
  tableWithUnmatched,
} from './fixtures/match-projects';

// These cases exercise matching and undo. Drawing every US county can consume most
// of the mount deadline on a shared CPU, so keep the logo's exit out of that budget.
beforeEach(emulateReducedMotion);

const STATES_SOURCE = `Source: ${GEOGRAPHIES.find(({ id }) => id === 'us-states')?.source}`;
const PARTLY_BODY = 'Choose a region for each unmatched place, or leave it off the map.';
const COUNTY_NEEDS_STATE =
  'Counties like “Washington County” are in 30 states. Add a state column, or use 5-digit county codes (FIPS).';
const TEXT_RATES =
  'Rate is read as text, with cells like “312*”. Read it as a number to color by it.';

/** Refine's inspector, where the Geography and Match sections are. */
function inspector(studio: Studio) {
  return studio.getByRole('tabpanel');
}

/** A select in Refine by its label, not the fix buttons whose names end the same way. */
function placeSelect(scope: Pick<Studio, 'getByRole'>, label: string) {
  return scope.getByRole('button', { name: new RegExp(`^(?!Match by )(.*\\s)?${label}$`) });
}

/** Opens the select named `label` and picks `option`, waiting for its list to close. */
async function choose(studio: Studio, label: string, option: string) {
  await placeSelect(inspector(studio), label).click();
  const list = studio.getByRole('listbox');
  await list.getByRole('option', { name: option, exact: true }).click();
  await expect.element(list).not.toBeInTheDocument();
}

/** A match group's heading with its count, such as "Not matched" and "3". */
function group(scope: Pick<Studio, 'getByRole'>, name: string, count: string) {
  return scope.getByRole('heading', { name: new RegExp(`^${name}\\s*${count}$`) });
}

/** The region the map draws under `name`, as OpenChart labels it: "Texas: 4.2" or "Texas: no data". */
function region(studio: Studio, name: string) {
  return preview(studio).getByRole('listitem', { name, exact: true });
}

/** The combobox that picks a region for `place`. */
function regionFor(scope: Pick<Studio, 'getByRole'>, place: string) {
  return scope.getByRole('combobox', { name: `Region for ${place}`, exact: true });
}

/** Presses Undo once. */
async function undo(studio: Studio) {
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
}

/** Opens Refine on the chart's Visualize step, from another step. */
async function openRefine(studio: Studio) {
  await goToStep(studio, 'Visualize');
  await studio.getByRole('tab', { name: 'Refine', exact: true }).click();
}

/** True when the two boxes share any area. */
function overlap(a: DOMRect, b: DOMRect): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function boxOf(locator: Locator): DOMRect {
  return locator.element().getBoundingClientRect();
}

test('Geography names the set, its source and the place column', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.matched) });
  const refine = inspector(studio);
  await expect.element(refine.getByText('Map of', { exact: true })).toBeVisible();
  await expect.element(refine.getByRole('button', { name: 'Change', exact: true })).toBeVisible();
  await expect.element(refine.getByText(STATES_SOURCE, { exact: true })).toBeVisible();
  await expect.element(refine.getByText('Places', { exact: true })).toBeVisible();
  await expect.element(placeSelect(refine, 'Places')).toHaveTextContent('State');
});

test('Choosing another place column matches the places again, and Undo matches them as before', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.twoPlaceColumns) });
  const refine = inspector(studio);
  await expect.element(placeSelect(refine, 'Places')).toHaveTextContent('Code');
  await expect.element(refine.getByText('All 3 places matched.', { exact: true })).toBeVisible();
  await expect.element(region(studio, 'California: 5.4')).toBeVisible();

  await choose(studio, 'Places', 'Name');

  await expectUndo(studio, 'Match map places by Name');
  await expect.element(placeSelect(refine, 'Places')).toHaveTextContent('Name');
  await expect.element(refine.getByText('2 of 3 places matched.', { exact: true })).toBeVisible();
  await expect.element(group(refine, 'Not matched', '1')).toBeVisible();
  await expect.element(refine.getByText('Calfornia', { exact: true })).toBeVisible();
  await expect.element(region(studio, 'California: no data')).toBeVisible();

  await undo(studio);
  await expect.element(placeSelect(refine, 'Places')).toHaveTextContent('Code');
  await expect.element(refine.getByText('All 3 places matched.', { exact: true })).toBeVisible();
  await expect.element(region(studio, 'California: 5.4')).toBeVisible();
});

test('Returning to US states restores skipped places and hand matches after looking at countries', async () => {
  const table =
    'State,Country,Rate\nTexas,France,4.2\nPennsylvnia,Germany,3.8\nNarnia,Japan,2\nOhio,Spain,3.1';
  const studio = await renderStudio({
    project: await statesMap(table, [
      { name: 'map.setMatchColumns', input: { columns: ['State'] } },
      { name: 'map.assignRegion', input: { place: 'Pennsylvnia', featureId: '42' } },
      leaveOff('Narnia'),
    ]),
  });
  const refine = inspector(studio);
  await expect.element(region(studio, 'Pennsylvania: 3.8')).toBeVisible();
  for (const name of ['World countries', 'US states']) {
    await refine.getByRole('button', { name: 'Change', exact: true }).click();
    const picker = studio.getByRole('dialog', { name: 'Choose a geography for the map' });
    await picker.getByRole('option', { name: new RegExp(`^${name}`) }).click();
    if (name === 'US states') {
      await expect
        .element(picker.getByRole('option', { name: /^US states/ }))
        .toHaveAccessibleName(/^US states\s*3 of 3 match/);
      await picker.getByRole('button', { name: /Places are in/ }).click();
      await studio
        .getByRole('listbox', { name: /Places are in/ })
        .getByRole('option', { name: 'State', exact: true })
        .click();
    }
    await picker.getByRole('button', { name: `Use ${name}`, exact: true }).click();
    await expectUndo(studio, `Change the map to ${name}`);
  }
  await expect.element(region(studio, 'Pennsylvania: 3.8')).toBeVisible();
  await refine.getByRole('button', { name: /^Left off the map/ }).click();
  await expect
    .element(refine.getByRole('button', { name: 'Put Narnia back on the map' }))
    .toBeVisible();
});

test('Change opens the picker, and the set chosen there replaces the map as one undo step', async () => {
  // Counties with their states, so the rows match both the states and the counties set.
  const table =
    'County,State,Rate\nTarrant County,Texas,4.2\nCuyahoga County,Ohio,3.1\nMultnomah County,Oregon,2.9';
  const studio = await renderStudio({ project: await statesMap(table) });
  const refine = inspector(studio);
  await refine.getByRole('button', { name: 'Change', exact: true }).click();
  const picker = studio.getByRole('dialog', {
    name: 'Choose a geography for the map',
    exact: true,
  });
  await picker.getByRole('option', { name: /^US counties/ }).click();
  await picker.getByRole('button', { name: 'Use US counties', exact: true }).click();
  await expect.element(picker).not.toBeInTheDocument();

  await expectUndo(studio, 'Change the map to US counties');
  await expect.element(refine.getByText('US counties', { exact: true }).first()).toBeVisible();

  await undo(studio);
  await expect.element(refine.getByText('US states', { exact: true }).first()).toBeVisible();
  await expect.element(region(studio, 'Texas: 4.2')).toBeVisible();
});

test('A map whose places all matched says so in one line and lists nothing', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.matched) });
  const refine = inspector(studio);
  await expect.element(refine.getByText('All 3 places matched.', { exact: true })).toBeVisible();
  await expect
    .element(refine.getByRole('heading', { name: /^Not matched/ }))
    .not.toBeInTheDocument();
  await expect
    .element(refine.getByRole('heading', { name: /^Matches two regions/ }))
    .not.toBeInTheDocument();
  await expect
    .element(refine.getByRole('heading', { name: /^Several rows/ }))
    .not.toBeInTheDocument();
  await expect.element(refine.getByRole('combobox')).not.toBeInTheDocument();
});

test('A partly matched map shows its count, then the duplicate and unmatched places with their rows', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.partly) });
  const refine = inspector(studio);
  await expect.element(refine.getByText('3 of 6 places matched.', { exact: true })).toBeVisible();
  await expect.element(refine.getByText(PARTLY_BODY, { exact: true })).toBeVisible();

  await expect.element(group(refine, 'Several rows', '1')).toBeVisible();
  await expect.element(refine.getByText('2 rows for Texas', { exact: true })).toBeVisible();
  await expect.element(refine.getByText('4.1 and 4.3', { exact: true })).toBeVisible();
  await expect.element(refine.getByRole('button', { name: 'Sum', exact: true })).toBeVisible();
  await expect.element(refine.getByRole('button', { name: 'Average', exact: true })).toBeVisible();

  await expect.element(group(refine, 'Not matched', '3')).toBeVisible();
  for (const place of ['United States', 'Pennsylvnia', 'Narnia']) {
    await expect.element(refine.getByText(place, { exact: true })).toBeVisible();
    await expect
      .element(regionFor(refine, place))
      .toHaveAttribute('placeholder', 'Choose a region');
    await expect
      .element(refine.getByRole('button', { name: `Leave ${place} off the map`, exact: true }))
      .toBeVisible();
  }
  await expect.element(refine.getByText('1 row', { exact: true })).toHaveLength(3);
  await expect
    .element(refine.getByRole('button', { name: 'Leave all 3 off the map', exact: true }))
    .toBeVisible();
  await expect
    .element(refine.getByText('Each one can be put back from Left off the map.', { exact: true }))
    .toBeVisible();

  // The matched places are not listed, and Texas, with two rows, has no value on the map.
  await expect.element(refine.getByText('Ohio', { exact: true })).not.toBeInTheDocument();
  await expect.element(region(studio, 'Texas: no data')).toBeVisible();
  await expect.element(region(studio, 'Pennsylvania: no data')).toBeVisible();
});

test('Choosing a region for an unmatched place matches it, searchable by name, Undo unmatches it and Redo matches it again', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.unmatched) });
  const refine = inspector(studio);
  await expect.element(refine.getByText('3 of 6 places matched.', { exact: true })).toBeVisible();
  await expect.element(region(studio, 'Pennsylvania: no data')).toBeVisible();

  await regionFor(refine, 'Pennsylvnia').fill('Pennsyl');
  const options = studio.getByRole('listbox').getByRole('option');
  await expect.element(options).toHaveLength(1);
  await options.click();

  await expectUndo(studio, 'Match “Pennsylvnia” to Pennsylvania');
  await expect.element(refine.getByText('4 of 6 places matched.', { exact: true })).toBeVisible();
  await expect.element(group(refine, 'Not matched', '2')).toBeVisible();
  await expect.element(refine.getByText('Pennsylvnia', { exact: true })).not.toBeInTheDocument();
  await expect.element(region(studio, 'Pennsylvania: 3.8')).toBeVisible();

  await undo(studio);
  await expect.element(refine.getByText('3 of 6 places matched.', { exact: true })).toBeVisible();
  await expect.element(refine.getByText('Pennsylvnia', { exact: true })).toBeVisible();
  await expect.element(region(studio, 'Pennsylvania: no data')).toBeVisible();

  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.element(refine.getByText('4 of 6 places matched.', { exact: true })).toBeVisible();
  await expect.element(refine.getByText('Pennsylvnia', { exact: true })).not.toBeInTheDocument();
  await expect.element(region(studio, 'Pennsylvania: 3.8')).toBeVisible();
});

test('A region whose own place was left off the map can still be chosen for another place', async () => {
  const studio = await renderStudio({
    project: await statesMap(TABLES.unmatched, [leaveOff('Texas')]),
  });
  const refine = inspector(studio);
  await expect.element(region(studio, 'Texas: no data')).toBeVisible();

  await regionFor(refine, 'Narnia').fill('Tex');
  const texas = studio.getByRole('listbox').getByRole('option', { name: 'Texas', exact: true });
  await expect.element(texas).toBeEnabled();
  await texas.click();

  await expectUndo(studio, 'Match “Narnia” to Texas');
  await expect.element(region(studio, 'Texas: 2.0')).toBeVisible();
});

test('Leave off takes one place off the map, and Undo puts it back', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.unmatched) });
  const refine = inspector(studio);
  await expect.element(refine.getByText('United States', { exact: true })).toBeVisible();

  await refine
    .getByRole('button', { name: 'Leave United States off the map', exact: true })
    .click();

  await expectUndo(studio, 'Leave “United States” off the map');
  await expect.element(refine.getByText('3 of 5 places matched.', { exact: true })).toBeVisible();
  await expect.element(group(refine, 'Not matched', '2')).toBeVisible();
  await expect.element(refine.getByText('United States', { exact: true })).not.toBeInTheDocument();
  await expect
    .element(refine.getByRole('button', { name: /^Left off the map/ }))
    .toHaveAttribute('aria-expanded', 'false');

  await undo(studio);
  await expect.element(group(refine, 'Not matched', '3')).toBeVisible();
  await expect.element(refine.getByText('United States', { exact: true })).toBeVisible();
  await expect
    .element(refine.getByRole('button', { name: /^Left off the map/ }))
    .not.toBeInTheDocument();
});

test('Leave all takes every unmatched place off the map in one undo step', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.unmatched) });
  const refine = inspector(studio);
  await refine.getByRole('button', { name: 'Leave all 3 off the map', exact: true }).click();

  await expectUndo(studio, 'Leave 3 places off the map');
  await expect.element(refine.getByText('All 3 places matched.', { exact: true })).toBeVisible();
  await expect
    .element(refine.getByRole('heading', { name: /^Not matched/ }))
    .not.toBeInTheDocument();
  await expect.element(refine.getByRole('combobox')).not.toBeInTheDocument();

  await undo(studio);
  await expect.element(group(refine, 'Not matched', '3')).toBeVisible();
  await expect.element(refine.getByRole('combobox')).toHaveLength(3);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('A place left off the map is under a collapsed Left off the map, with Put back', async () => {
  const studio = await renderStudio({
    project: await statesMap(TABLES.unmatched, [leaveOff('United States')]),
  });
  const refine = inspector(studio);
  const disclosure = refine.getByRole('button', { name: /^Left off the map/ });
  await expect.element(group(refine, 'Not matched', '2')).toBeVisible();
  await expect.element(disclosure).toHaveAttribute('aria-expanded', 'false');

  await disclosure.click();
  await expect.element(disclosure).toHaveAttribute('aria-expanded', 'true');
  await expect.element(refine.getByText('United States', { exact: true })).toBeVisible();
  const putBack = refine.getByRole('button', {
    name: 'Put United States back on the map',
    exact: true,
  });
  await expect.element(putBack).toHaveTextContent('Put back');
  await putBack.click();

  await expectUndo(studio, 'Put “United States” back on the map');
  await expect.element(group(refine, 'Not matched', '3')).toBeVisible();
  await expect.element(regionFor(refine, 'United States')).toBeVisible();
  await expect
    .element(refine.getByRole('button', { name: /^Left off the map/ }))
    .not.toBeInTheDocument();
});

test.each([
  ['Sum', 'Summarize: sum of Rate by State', 'Texas: 8.4', 'Texas 8.4'],
  ['Average', 'Summarize: mean of Rate by State', 'Texas: 4.2', 'Texas 4.2'],
])(
  '%s combines the rows of a duplicate place and the duplicates list goes',
  async (button, label, texas, value) => {
    const studio = await renderStudio({ project: await statesMap(TABLES.partly) });
    const refine = inspector(studio);
    await expect.element(group(refine, 'Several rows', '1')).toBeVisible();
    await expect.element(region(studio, 'Texas: no data')).toBeVisible();

    await refine.getByRole('button', { name: button, exact: true }).click();
    await expect.element(refine.getByText(value, { exact: true })).toBeVisible();
    await expect.element(region(studio, 'Texas: no data')).toBeVisible();
    await refine.getByRole('button', { name: 'Apply', exact: true }).click();
    await expectUndo(studio, label);
    await expect.element(region(studio, texas)).toBeVisible();
    await expect
      .element(refine.getByRole('heading', { name: /^Several rows/ }))
      .not.toBeInTheDocument();
    await expect
      .element(refine.getByText('2 rows for Texas', { exact: true }))
      .not.toBeInTheDocument();
    await expect.element(group(refine, 'Not matched', '3')).toBeVisible();
  },
);

test('A table with several rows per place shows its sentence with Keep only, then the same two previews for a rate', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.yearly) });
  const refine = inspector(studio);
  await expect
    .element(
      refine.getByText(
        'Each place has several rows, one for each Year. Keep one Year or combine them.',
        {
          exact: true,
        },
      ),
    )
    .toBeVisible();
  await expect
    .poll(() =>
      refine
        .getByRole('button', { name: /^(Keep only 2024|Sum|Average)$/ })
        .elements()
        .map((button) => button.textContent),
    )
    .toEqual(['Keep only 2024', 'Sum', 'Average']);
  await expect
    .element(refine.getByRole('heading', { name: /^Several rows/ }))
    .not.toBeInTheDocument();

  await refine.getByRole('button', { name: 'Keep only 2024', exact: true }).click();

  await expectUndo(studio, 'Filter to Year 2024');
  await expect.element(refine.getByText(/^Each place has several rows/)).not.toBeInTheDocument();
  await expect.element(refine.getByText('All 3 places matched.', { exact: true })).toBeVisible();
});

test('A value column read as text shows its sentence with the fix that opens it in Data', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.textRates) });
  const refine = inspector(studio);
  await expect.element(refine.getByText(TEXT_RATES, { exact: true })).toBeVisible();
  await expect.element(refine.getByText('All 3 places matched.', { exact: true })).toBeVisible();

  await refine.getByRole('button', { name: 'Open Rate in Data', exact: true }).click();

  await expect
    .element(
      studio
        .getByRole('navigation', { name: 'Steps', exact: true })
        .getByRole('link', { name: 'Data', exact: true }),
    )
    .toHaveAttribute('aria-current', 'step');
});

test('A place cell left empty is reported separately from the named places', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.emptyPlace) });
  const refine = inspector(studio);
  await expect.element(refine.getByText('1 row with no place.', { exact: true })).toBeVisible();
  await expect.element(group(refine, 'Not matched', '1')).toBeVisible();
  await expect
    .element(refine.getByRole('button', { name: 'Leave No place off the map', exact: true }))
    .toBeVisible();
  // "Leave all" is for two places or more; one place has its own Leave off.
  await expect.element(refine.getByRole('button', { name: /^Leave all/ })).not.toBeInTheDocument();
});

test('The report follows a data edit', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.unmatched), hash: '#/data' });
  await editCell(studio, 'State', 5, 'Pennsylvania');
  await openRefine(studio);
  const refine = inspector(studio);
  await expect.element(refine.getByText('4 of 6 places matched.', { exact: true })).toBeVisible();
  await expect.element(group(refine, 'Not matched', '2')).toBeVisible();
  await expect.element(refine.getByText('Pennsylvnia', { exact: true })).not.toBeInTheDocument();
  await expect.element(region(studio, 'Pennsylvania: 3.8')).toBeVisible();
});

test('A long list of unmatched places shows the first three, counts the rest and finds a place by name', async () => {
  const studio = await renderStudio({
    project: await statesMap(tableWithUnmatched(3000), [
      { name: 'map.setMatchColumns', input: { columns: ['State'] } },
      { name: 'map.setMeasure', input: { field: 'Rate' } },
    ]),
  });
  const refine = inspector(studio);
  await expect
    .element(refine.getByText('3 of 3,003 places matched.', { exact: true }))
    .toBeVisible();
  await expect.element(group(refine, 'Not matched', '3,?000')).toBeVisible();
  await expect.element(refine.getByRole('combobox')).toHaveLength(3);
  await expect.element(refine.getByRole('button', { name: /^Show 2,?997 more$/ })).toBeVisible();
  await expect
    .element(refine.getByRole('button', { name: /^Leave all 3,?000 off the map$/ }))
    .toBeVisible();

  await refine
    .getByRole('searchbox', { name: 'Find a place that is not matched', exact: true })
    .fill('Place 2999');
  await expect.element(refine.getByRole('combobox')).toHaveLength(1);
  await expect.element(regionFor(refine, 'Place 2999')).toBeVisible();
});

test('A list for the last place opens below its row, never over a place name', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.unmatched) });
  const refine = inspector(studio);
  await regionFor(refine, 'Narnia').click();
  const list = studio.getByRole('listbox');
  await expect.element(list).toBeVisible();
  const open = boxOf(list);
  const headings = ['United States', 'Pennsylvnia', 'Narnia'].map((place) =>
    boxOf(refine.getByText(place, { exact: true })),
  );
  expect(headings.map((heading) => overlap(open, heading))).toEqual([false, false, false]);
  expect(open.top).toBeGreaterThanOrEqual(boxOf(regionFor(refine, 'Narnia')).bottom);
});

// The US counties set is 1.3 MB and loads once for this file, so the cases that need it sit here.
test('A two-part set shows a select for the county and one for the state', async () => {
  const studio = await renderStudio({
    project: await countiesMap(TABLES.baltimore, ['County', 'State']),
  });
  const refine = inspector(studio);
  await expect.element(placeSelect(refine, 'County')).toHaveTextContent('County');
  await expect.element(placeSelect(refine, 'State')).toHaveTextContent('State');
  await expect.element(placeSelect(refine, 'Places')).not.toBeInTheDocument();
});

test('An ambiguous place lists its candidates by name and assigns the one chosen', async () => {
  const studio = await renderStudio({
    project: await countiesMap(TABLES.baltimore, ['County', 'State']),
  });
  const refine = inspector(studio);
  await expect.element(refine.getByText('2 of 3 places matched.', { exact: true })).toBeVisible();
  await expect.element(group(refine, 'Matches two regions', '1')).toBeVisible();
  await expect.element(refine.getByText('Baltimore, Maryland', { exact: true })).toBeVisible();
  const city = refine.getByRole('button', { name: /^Use Baltimore city\b/ });
  const county = refine.getByRole('button', { name: /^Use Baltimore County\b/ });
  await expect.element(city).toMatchTextContent(/24510$/);
  await expect.element(county).toMatchTextContent(/24005$/);
  await expect.element(region(studio, 'Baltimore city, MD: 4.1')).not.toBeInTheDocument();

  await city.click();

  await expectUndo(studio, 'Match “Baltimore, Maryland” to Baltimore city');
  await expect.element(refine.getByText('All 3 places matched.', { exact: true })).toBeVisible();
  await expect
    .element(refine.getByRole('heading', { name: /^Matches two regions/ }))
    .not.toBeInTheDocument();
  await expect.element(region(studio, 'Baltimore city, MD: 4.1')).toBeVisible();
});

test('Counties matched by name alone show the sentence with a fix that matches by county and state', async () => {
  const studio = await renderStudio({ project: await countiesMap(TABLES.countyNames, ['County']) });
  const refine = inspector(studio);
  await expect.element(refine.getByText(COUNTY_NEEDS_STATE, { exact: true })).toBeVisible();
  await expect.element(placeSelect(refine, 'State')).toHaveTextContent('None');
  await expect
    .element(refine.getByRole('heading', { name: /^Matches two regions/ }))
    .not.toBeInTheDocument();
  await expect.element(region(studio, 'Washington County, OR: 3.3')).not.toBeInTheDocument();

  await refine.getByRole('button', { name: 'Match by County and State', exact: true }).click();

  await expectUndo(studio, 'Match map places by County and State');
  await expect
    .element(refine.getByText(COUNTY_NEEDS_STATE, { exact: true }))
    .not.toBeInTheDocument();
  await expect.element(placeSelect(refine, 'State')).toHaveTextContent('State');
  await expect.element(refine.getByText('All 3 places matched.', { exact: true })).toBeVisible();
  await expect.element(region(studio, 'Washington County, OR: 3.3')).toBeVisible();
  await expect.element(region(studio, 'Washington County, GA: 3.5')).toBeVisible();
});

test('An unweighted Ohio average previews 50% and explains pooling without changing the map', async () => {
  const project = await statesMap(
    'State,Approval rate,Surveyed\nOhio,10%,900\nOhio,90%,100\nTexas,20%,50\nFlorida,45%,400\nCalifornia,60%,300',
    [{ name: 'map.setMeasure', input: { field: 'Approval rate' } }],
  );
  const studio = await renderStudio({ project });
  const refine = inspector(studio);
  await refine.getByRole('button', { name: 'Average', exact: true }).click();
  await expect.element(refine.getByText('Ohio 50%', { exact: true })).toBeVisible();
  await expect
    .element(
      refine.getByText(
        'If the groups don’t overlap, divide the total count by the total sample size to get the pooled rate.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(refine.getByText('The summary leaves out Surveyed.', { exact: true }))
    .toBeVisible();
  await refine.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.element(refine.getByRole('button', { name: 'Average', exact: true })).toHaveFocus();
  await expect.element(region(studio, 'Ohio: no data')).toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('The Texas spelling change and sum can be cancelled, applied and undone together', async () => {
  const studio = await renderStudio({
    project: await statesMap('State,Applications\nTexas,21\nTX,32\nCalifornia,88\nNew York,5'),
  });
  const refine = inspector(studio);
  const sum = refine.getByRole('button', { name: 'Sum', exact: true });
  await sum.click();
  await expect
    .element(
      refine.getByText('Change TX to Texas. This changes the current source only.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(refine.getByText('Texas 53', { exact: true })).toBeVisible();
  await expect
    .element(refine.getByText('4 prepared rows become 3.', { exact: true }))
    .toBeVisible();
  await refine.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.element(region(studio, 'Texas: no data')).toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await sum.click();
  await refine.getByRole('button', { name: 'Apply', exact: true }).click();
  await expectUndo(studio, 'Correct place names and summarize Applications by State');
  await expect.element(region(studio, 'Texas: 53')).toBeVisible();
  await undo(studio);
  await expect.element(region(studio, 'Texas: no data')).toBeVisible();
  await expect.element(refine.getByText('2 rows for Texas', { exact: true })).toBeVisible();
  await sum.click();
  await expect.element(refine.getByText('Texas 53', { exact: true })).toBeVisible();
});

test('Publish takes the author to missing names and duplicate regions and counts the repaired values', async () => {
  const project = await statesMap(
    'State,Applications\nCalifornia,120\nTexs,85\nOhio,40\nOhio,60\nNew York,80\nNevada,35\nFlorida,95',
  );
  const studio = await renderStudio({ project, hash: '#/publish' });
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  const checks = studio.getByRole('region', { name: 'Checks', exact: true });
  await expect
    .element(
      checks.getByText('7 source rows. 5 of 6 names matched. 4 regions with values.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(checks.getByRole('button', { name: 'Checks 3 open' })).toBeVisible();
  await expect.element(studio.getByRole('link', { name: 'Publish, 3 checks' })).toBeVisible();
  await checks.getByRole('button', { name: 'Match Texs', exact: true }).click();
  const refine = inspector(studio);
  await expect.element(group(refine, 'Not matched', '1')).toHaveFocus();
  await refine.getByRole('button', { name: 'Use Texas', exact: true }).click();
  await expect
    .element(refine.getByText('7 source rows. 5 regions with values.', { exact: true }))
    .toBeVisible();
  await goToStep(studio, 'Publish');
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await expect
    .element(
      checks.getByText('7 source rows. 6 of 6 names matched. 5 regions with values.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await checks.getByRole('button', { name: 'Review Ohio', exact: true }).click();
  await expect.element(group(refine, 'Several rows', '1')).toHaveFocus();
  await refine.getByRole('button', { name: 'Sum', exact: true }).click();
  await expect.element(refine.getByText('Ohio 100', { exact: true })).toBeVisible();
  await refine.getByRole('button', { name: 'Apply', exact: true }).click();
  await goToStep(studio, 'Publish');
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await expect
    .element(
      checks.getByText('7 source rows. 6 of 6 names matched. 6 regions with values.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(checks.getByRole('button', { name: 'Checks 1 open' })).toBeVisible();
  await expect
    .element(
      checks.getByText('Readers will see the starter title “What does your data show?”', {
        exact: true,
      }),
    )
    .toBeVisible();
});

test('Replacing the source after an alias repair warns when TX and Texas return behind the summary', async () => {
  const table = 'State,Applications\nTexas,21\nTX,32\nCalifornia,88\nNew York,5';
  const project = await statesMap(table.replace('TX,32', 'Texas,32'), [
    { name: 'data.setSummary', input: { groupby: ['State'], field: 'Applications', op: 'sum' } },
  ]);
  const studio = await renderStudio({ project, hash: '#/data' });
  await importData(studio, table, {});
  await expect
    .element(notification(studio))
    .toHaveTextContent(
      'Texas and TX match Texas. A region needs one row to show a value. Review Match in Refine.Undo this change',
    );
  await goToStep(studio, 'Publish');
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Checks', exact: true })
        .getByText('Texas and TX match Texas. A region needs one row to show a value.', {
          exact: true,
        }),
    )
    .toBeVisible();
});

test('A conflicting summary cannot be applied and Review rows opens the source even after viewing prepared data', async () => {
  const project = await statesMap(
    'State,Applications\nTexas,21\nTX,32\nCalifornia,88\nNew York,5',
    [{ name: 'data.setSummary', input: { groupby: ['State'], field: 'Applications', op: 'mean' } }],
  );
  const studio = await renderStudio({ project, hash: '#/data' });
  await showData(studio, 'Prepared data');
  await openRefine(studio);
  const refine = inspector(studio);
  await refine.getByRole('button', { name: 'Sum', exact: true }).click();
  await expect
    .element(
      refine.getByText(
        'This would replace the current summary for every place. Review the summary in Data first.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(refine.getByRole('button', { name: 'Apply', exact: true }))
    .not.toBeInTheDocument();
  await refine.getByRole('button', { name: 'Review rows in Data', exact: true }).click();
  await expect
    .element(studio.getByRole('radio', { name: 'Source data', exact: true }))
    .toBeChecked();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('Review repeated places focuses the year choice when most regions repeat', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.yearly), hash: '#/publish' });
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await studio.getByRole('button', { name: 'Review repeated places', exact: true }).click();
  await expect
    .element(
      inspector(studio).getByText(
        'Each place has several rows, one for each Year. Keep one Year or combine them.',
        { exact: true },
      ),
    )
    .toHaveFocus();
});
