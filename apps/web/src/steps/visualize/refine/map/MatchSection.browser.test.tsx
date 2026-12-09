/**
 * Refine's Geography and Match sections for a choropleth, in the rendered editor: the set and its
 * place columns, then the match report with a fix for each place that did not match. Maps are built
 * the way the product builds them (see `fixtures/match-projects.ts`) and seeded through
 * `renderStudio`, since the Choropleth tile and the picker are another lane's.
 *
 * Wording comes from core where core writes it (`data-checks/place-checks.ts`,
 * `operations/map-regressions.test.ts`) and from `plans/design/mocks/MapMatch.dc.html` otherwise.
 * The US counties set is large, so the cases that load it sit together. The last case makes the
 * world boundaries fail to load, which stays failed for the rest of the file.
 */
import { GEOGRAPHIES } from '@openstudio/geography/catalog';
import { expect, onTestFinished, test, vi } from 'vitest';
import type { Locator } from 'vitest/browser';
import { editCell } from '../../../../test/grid';
import { expectUndo } from '../../../../test/refine-controls';
import { renderStudio } from '../../../../test/studio';
import { goToStep, preview, type Studio } from '../../../../test/visualize-step';
import {
  countiesMap,
  leaveOff,
  savedWorldMap,
  statesMap,
  TABLES,
  tableWithUnmatched,
} from './fixtures/match-projects';

const STATES_SOURCE = `Source: ${GEOGRAPHIES.find(({ id }) => id === 'us-states')?.source}`;
const PARTLY_BODY =
  'The rest are gray on the map. Choose a region for each, or leave it off the map.';
const COUNTY_NEEDS_STATE =
  'Counties like “Washington County” are in 30 states. Add a state column, or use 5-digit county codes (FIPS).';
const TEXT_RATES =
  'Rate is read as text, with cells like “312*”. Read it as a number to color by it.';
const WORLD_NOT_LOADED =
  'The World countries boundaries could not be loaded. Check the connection and try again.';
const NOT_LOADED_LINE = 'The match report appears once the boundaries load.';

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

/** The region the map draws under `name`, as OpenChart labels it: "Texas: 4.20" or "Texas: no data". */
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
  await expect.element(region(studio, 'California: 5.40')).toBeVisible();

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
  await expect.element(region(studio, 'California: 5.40')).toBeVisible();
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
  await expect.element(region(studio, 'Texas: 4.20')).toBeVisible();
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

test('Choosing a region for an unmatched place matches it, searchable by name, and Undo unmatches it', async () => {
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
  await expect.element(region(studio, 'Pennsylvania: 3.80')).toBeVisible();

  await undo(studio);
  await expect.element(refine.getByText('3 of 6 places matched.', { exact: true })).toBeVisible();
  await expect.element(refine.getByText('Pennsylvnia', { exact: true })).toBeVisible();
  await expect.element(region(studio, 'Pennsylvania: no data')).toBeVisible();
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
  await expect.element(region(studio, 'Texas: 2')).toBeVisible();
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
  ['Sum', 'Summarize: sum of Rate by State', 'Texas: 8.40'],
  ['Average', 'Summarize: mean of Rate by State', 'Texas: 4.20'],
])('%s combines the rows of a duplicate place and the duplicates list goes', async (button, label, texas) => {
  const studio = await renderStudio({ project: await statesMap(TABLES.partly) });
  const refine = inspector(studio);
  await expect.element(group(refine, 'Several rows', '1')).toBeVisible();
  await expect.element(region(studio, 'Texas: no data')).toBeVisible();

  await refine.getByRole('button', { name: button, exact: true }).click();

  await expectUndo(studio, label);
  await expect.element(region(studio, texas)).toBeVisible();
  await expect
    .element(refine.getByRole('heading', { name: /^Several rows/ }))
    .not.toBeInTheDocument();
  await expect
    .element(refine.getByText('2 rows for Texas', { exact: true }))
    .not.toBeInTheDocument();
  await expect.element(group(refine, 'Not matched', '3')).toBeVisible();
});

test('A table with several rows per place shows its sentence with Keep only, Sum and Average', async () => {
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
  await expect.element(refine.getByRole('button', { name: 'Sum', exact: true })).toBeVisible();
  await expect.element(refine.getByRole('button', { name: 'Average', exact: true })).toBeVisible();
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

test('A place cell left empty is one unmatched place, and the section still draws', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.emptyPlace) });
  const refine = inspector(studio);
  await expect.element(refine.getByText('2 of 3 places matched.', { exact: true })).toBeVisible();
  await expect.element(group(refine, 'Not matched', '1')).toBeVisible();
  await expect
    .element(refine.getByRole('button', { name: 'Leave all 1 off the map', exact: true }))
    .toBeVisible();
});

test('The report follows a data edit', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.unmatched), hash: '#/data' });
  await editCell(studio, 'State', 5, 'Pennsylvania');
  await openRefine(studio);
  const refine = inspector(studio);
  await expect.element(refine.getByText('4 of 6 places matched.', { exact: true })).toBeVisible();
  await expect.element(group(refine, 'Not matched', '2')).toBeVisible();
  await expect.element(refine.getByText('Pennsylvnia', { exact: true })).not.toBeInTheDocument();
  await expect.element(region(studio, 'Pennsylvania: 3.80')).toBeVisible();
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
    .element(refine.getByText('3 of 3003 places matched.', { exact: true }))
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
  await expect.element(region(studio, 'Baltimore: 4.10')).not.toBeInTheDocument();

  await city.click();

  await expectUndo(studio, 'Match “Baltimore, Maryland” to Baltimore city');
  await expect.element(refine.getByText('All 3 places matched.', { exact: true })).toBeVisible();
  await expect
    .element(refine.getByRole('heading', { name: /^Matches two regions/ }))
    .not.toBeInTheDocument();
  await expect.element(region(studio, 'Baltimore: 4.10')).toBeVisible();
});

test('Counties matched by name alone show the sentence with a fix that matches by county and state', async () => {
  const studio = await renderStudio({ project: await countiesMap(TABLES.countyNames, ['County']) });
  const refine = inspector(studio);
  await expect.element(refine.getByText(COUNTY_NEEDS_STATE, { exact: true })).toBeVisible();
  await expect.element(placeSelect(refine, 'State')).toHaveTextContent('None');
  await expect
    .element(refine.getByRole('heading', { name: /^Matches two regions/ }))
    .not.toBeInTheDocument();
  await expect.element(region(studio, 'Washington: 3.30')).not.toBeInTheDocument();

  await refine.getByRole('button', { name: 'Match by County and State', exact: true }).click();

  await expectUndo(studio, 'Match map places by County and State');
  await expect
    .element(refine.getByText(COUNTY_NEEDS_STATE, { exact: true }))
    .not.toBeInTheDocument();
  await expect.element(placeSelect(refine, 'State')).toHaveTextContent('State');
  await expect.element(refine.getByText('All 3 places matched.', { exact: true })).toBeVisible();
  await expect.element(region(studio, 'Washington: 3.30')).toBeVisible();
  await expect.element(region(studio, 'Washington: 3.50')).toBeVisible();
});

// The tests below fail the world boundaries' module, which stays failed for the rest of the file,
// so they run last. No earlier test loads that set.
test('A map whose set will not load says the report waits for it, leaving the sentence and Try again to the canvas', async () => {
  vi.doMock('world-atlas/countries-50m.json', () => {
    throw new Error('Failed to fetch dynamically imported module.');
  });
  onTestFinished(() => vi.doUnmock('world-atlas/countries-50m.json'));
  const studio = await renderStudio({ project: savedWorldMap() });
  const refine = inspector(studio);
  const canvas = studio.getByRole('main', { name: 'Canvas', exact: true });
  await expect.element(canvas.getByText(WORLD_NOT_LOADED, { exact: true })).toBeVisible();
  await expect
    .element(canvas.getByRole('button', { name: 'Try again', exact: true }))
    .toBeVisible();
  await expect
    .element(refine.getByRole('heading', { name: /^Match/ }))
    .toHaveTextContent('MatchNot loaded');
  await expect.element(refine.getByText(NOT_LOADED_LINE, { exact: true })).toBeVisible();
  await expect.element(refine.getByText(WORLD_NOT_LOADED, { exact: true })).not.toBeInTheDocument();
  await expect
    .element(refine.getByRole('button', { name: 'Try again', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(refine.getByText(/places matched/)).not.toBeInTheDocument();
  await expect
    .element(refine.getByRole('heading', { name: /^Not matched/ }))
    .not.toBeInTheDocument();
  await expect.element(refine.getByRole('combobox')).not.toBeInTheDocument();
});
