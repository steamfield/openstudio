/**
 * Refine's Geography and Match sections past the given cases: the report after redo and after a
 * local file changes outside the editor, the caption under Sum and Average, a long list a page at
 * a time, a place whose cell is empty, county display names in the region list, the ambiguous
 * buttons and undo labels, and a refusal shown under the control that caused it. Maps are built
 * the way the product builds them (`fixtures/match-projects.ts`). The last case makes the world
 * boundaries fail to load, which stays failed for the rest of the file.
 */

import { serializeProject } from '@openstudio/core/project';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../../../../app/routes';
import { expectUndo } from '../../../../test/refine-controls';
import { renderStudio } from '../../../../test/studio';
import { preview, type Studio } from '../../../../test/visualize-step';
import {
  countiesMap,
  savedWorldMap,
  statesMap,
  TABLES,
  tableWithUnmatched,
} from './fixtures/match-projects';

const WORLD_NOT_LOADED =
  'The World countries boundaries could not be loaded. Check the connection and try again.';
const NOT_LOADED_LINE = 'The match report appears once the boundaries load.';

function inspector(studio: Studio) {
  return studio.getByRole('tabpanel');
}

function region(studio: Studio, name: string) {
  return preview(studio).getByRole('listitem', { name, exact: true });
}

function button(studio: Studio, name: string) {
  return studio.getByRole('button', { name, exact: true });
}

function openedChartId(): string {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  return route.id;
}

/** The region list's option names, top to bottom. */
function regionList(studio: Studio) {
  return () =>
    studio
      .getByRole('listbox')
      .getByRole('option')
      .elements()
      .map((option) => option.textContent);
}

test('The region list puts names that start with the typed text first, then words, then the rest', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.unmatched) });
  const narnia = inspector(studio).getByRole('combobox', { name: 'Region for Narnia' });

  await narnia.fill('Wa');

  await expect.poll(regionList(studio)).toEqual(['Washington', 'Delaware', 'Hawaii', 'Iowa']);
  await narnia.fill('is');
  await expect
    .poll(regionList(studio))
    .toEqual([
      'Commonwealth of the Northern Mariana Islands',
      'Rhode Island',
      'United States Virgin Islands',
      'District of Columbia',
      'Illinois',
      'Louisiana',
      'Mississippi',
      'Missouri',
      'Wisconsin',
    ]);
});

test('The region list finds a region by its codes', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.unmatched) });
  const narnia = inspector(studio).getByRole('combobox', { name: 'Region for Narnia' });

  await narnia.fill('53');
  await expect.poll(regionList(studio)).toEqual(['Washington']);
  await narnia.fill('WA');
  await expect.poll(regionList(studio)).toEqual(['Washington', 'Delaware', 'Hawaii', 'Iowa']);
});

test('A place with a near match offers it as a button that matches it as choosing it from the list does', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.unmatched) });
  const refine = inspector(studio);
  await expect
    .element(refine.getByRole('button', { name: /^Use / }))
    .toHaveAccessibleName('Use Pennsylvania');
  await expect.element(region(studio, 'Pennsylvania: 3.80')).not.toBeInTheDocument();

  await button(studio, 'Use Pennsylvania').click();

  await expectUndo(studio, 'Match “Pennsylvnia” to Pennsylvania');
  await expect.element(refine.getByText('4 of 6 places matched.', { exact: true })).toBeVisible();
  await expect.element(region(studio, 'Pennsylvania: 3.80')).toBeVisible();
  await expect.element(refine.getByRole('button', { name: /^Use / })).not.toBeInTheDocument();
});

test('A place with two near matches offers both, closest first, and one with none offers no button', async () => {
  const table = 'State,Rate\nTexas,4.2\nW. Virginia,3.3\nNarnia,2';
  const studio = await renderStudio({ project: await statesMap(table) });
  const refine = inspector(studio);
  await expect.element(refine.getByText('Narnia', { exact: true })).toBeVisible();

  await expect
    .poll(() =>
      refine
        .getByRole('button', { name: /^Use / })
        .elements()
        .map((element) => element.textContent),
    )
    .toEqual(['Use West Virginia', 'Use Virginia']);
});

test('Redo matches a place again after Undo, and the report follows each step', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.unmatched) });
  const refine = inspector(studio);
  await refine.getByRole('combobox', { name: 'Region for Pennsylvnia', exact: true }).fill('Penn');
  await studio
    .getByRole('listbox')
    .getByRole('option', { name: 'Pennsylvania', exact: true })
    .click();
  await expect.element(refine.getByText('4 of 6 places matched.', { exact: true })).toBeVisible();

  await button(studio, 'Undo').click();
  await expect.element(refine.getByText('3 of 6 places matched.', { exact: true })).toBeVisible();
  await expect.element(refine.getByText('Pennsylvnia', { exact: true })).toBeVisible();

  await button(studio, 'Redo').click();
  await expect.element(refine.getByText('4 of 6 places matched.', { exact: true })).toBeVisible();
  await expect.element(refine.getByText('Pennsylvnia', { exact: true })).not.toBeInTheDocument();
  await expect.element(region(studio, 'Pennsylvania: 3.80')).toBeVisible();
});

test('Change to a set with the place column chosen in the picker is one undo step for both', async () => {
  // FIPS matches US counties, and no column matches US states well, so the picker asks for the
  // place column. The world boundaries stay unloaded for the file's last case.
  const table = [
    'FIPS,Where,Rate',
    '48201,Alabama,4.2',
    '39049,Atlantis,3.1',
    '17031,Narnia,5.4',
    '48113,Mordor,4.6',
    '53033,Gondor,2.9',
  ].join('\n');
  const studio = await renderStudio({ project: await countiesMap(table, ['FIPS']) });
  const refine = inspector(studio);
  await expect.element(refine.getByRole('button', { name: 'FIPS County' })).toBeVisible();
  await button(studio, 'Change').click();
  const picker = studio.getByRole('dialog', { name: 'Choose a geography for the map' });
  await picker.getByRole('option', { name: /^US states/ }).click();
  await picker.getByRole('button', { name: /Places are in/ }).click();
  await studio
    .getByRole('listbox', { name: /Places are in/ })
    .getByRole('option', { name: 'Where', exact: true })
    .click();
  await picker.getByRole('button', { name: 'Use US states', exact: true }).click();
  await expect.element(picker).not.toBeInTheDocument();
  await expectUndo(studio, 'Change the map to US states');
  await expect.element(refine.getByRole('button', { name: 'Where Places' })).toBeVisible();
  await expect.element(region(studio, 'Alabama: 4.20')).toBeVisible();

  await button(studio, 'Undo').click();

  await expect.element(refine.getByRole('button', { name: 'FIPS County' })).toBeVisible();
  await expect.element(refine.getByRole('button', { name: /Places$/ })).not.toBeInTheDocument();
  await expect.element(button(studio, 'Undo')).toBeDisabled();
});

test('A local file changed outside the editor rematches its places in the report', async () => {
  const project = await statesMap(TABLES.unmatched);
  const studio = await renderStudio({ store: 'local', project });
  if (!studio.local) throw new Error('Expected a local server.');
  const refine = inspector(studio);
  await expect.element(refine.getByText('3 of 6 places matched.', { exact: true })).toBeVisible();
  const outside = {
    ...project,
    geography: {
      source: { kind: 'bundled' as const, id: 'us-states' as const },
      match: { columns: ['State'], assign: { Pennsylvnia: '42' } },
    },
  };

  await studio.local.writeFile(`charts/${openedChartId()}.studio.json`, serializeProject(outside));

  await expect
    .element(button(studio, 'Undo'))
    .toHaveAccessibleDescription('change made outside the editor');
  await expect.element(refine.getByText('4 of 6 places matched.', { exact: true })).toBeVisible();
  await expect.element(refine.getByText('Pennsylvnia', { exact: true })).not.toBeInTheDocument();
  await expect.element(region(studio, 'Pennsylvania: 3.80')).toBeVisible();
});

test('The caption under Sum and Average names the one place that is not colored', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.partly) });
  await expect
    .element(
      inspector(studio).getByText(
        'Texas is not colored until you choose. Either adds a step in Data that you can remove.',
        { exact: true },
      ),
    )
    .toBeVisible();
});

test('The caption under Sum and Average speaks of several places when several have two rows', async () => {
  const table =
    'State,Rate\nTexas,4.1\nTexas,4.3\nOhio,3.1\nOhio,3.3\nCalifornia,5.4\nGeorgia,3.5\nFlorida,3\nNarnia,2';
  const studio = await renderStudio({ project: await statesMap(table) });
  const refine = inspector(studio);
  await expect.element(refine.getByText('2 rows for Texas', { exact: true })).toBeVisible();
  await expect.element(refine.getByText('2 rows for Ohio', { exact: true })).toBeVisible();
  await expect
    .element(
      refine.getByText(
        'These places are not colored until you choose. Either adds a step in Data that you can remove.',
        { exact: true },
      ),
    )
    .toBeVisible();
});

test('Show more adds the next 50 places, and the count left goes down', async () => {
  const studio = await renderStudio({
    project: await statesMap(tableWithUnmatched(120), [
      { name: 'map.setMatchColumns', input: { columns: ['State'] } },
    ]),
  });
  const refine = inspector(studio);
  await expect.element(refine.getByRole('combobox')).toHaveLength(3);

  await button(studio, 'Show 117 more').click();
  await expect.element(refine.getByRole('combobox')).toHaveLength(53);
  await button(studio, 'Show 67 more').click();
  await expect.element(refine.getByRole('combobox')).toHaveLength(103);
  await button(studio, 'Show 17 more').click();
  await expect.element(refine.getByRole('combobox')).toHaveLength(120);
  await expect
    .element(refine.getByRole('button', { name: /^Show \d+ more$/ }))
    .not.toBeInTheDocument();
});

test('A place whose cell is empty is named "No place" and can be left off the map', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.emptyPlace) });
  const refine = inspector(studio);
  await expect.element(refine.getByText('No place', { exact: true })).toBeVisible();

  await button(studio, 'Leave No place off the map').click();

  await expectUndo(studio, 'Leave “” off the map');
  await expect.element(refine.getByText('All 2 places matched.', { exact: true })).toBeVisible();
});

test('Choosing a county for a place lists it by its Census name and code, and names it so in the undo label', async () => {
  const table = 'County,State,Rate\nMultnomah County,Oregon,2.9\nWashingtn County,Oregon,3.3';
  const studio = await renderStudio({ project: await countiesMap(table, ['County', 'State']) });
  const refine = inspector(studio);
  await refine
    .getByRole('combobox', { name: 'Region for Washingtn County, Oregon', exact: true })
    .fill('Washington County');
  const option = studio
    .getByRole('listbox')
    .getByRole('option', { name: 'Washington County', exact: true })
    .filter({ hasText: '41067' });
  await expect.element(option).toBeVisible();

  await option.click();

  await expectUndo(studio, 'Match “Washingtn County, Oregon” to Washington County');
  await expect.element(refine.getByText('All 2 places matched.', { exact: true })).toBeVisible();
});

test('Using one region for an ambiguous place matches it and the map colors it', async () => {
  const studio = await renderStudio({
    project: await countiesMap(TABLES.baltimore, ['County', 'State']),
  });
  const refine = inspector(studio);
  await expect.element(region(studio, 'Baltimore: 4.10')).not.toBeInTheDocument();

  await refine.getByRole('button', { name: /^Use Baltimore County\b/ }).click();

  await expectUndo(studio, 'Match “Baltimore, Maryland” to Baltimore County');
  await expect.element(refine.getByText('All 3 places matched.', { exact: true })).toBeVisible();
  await expect
    .element(refine.getByRole('heading', { name: /^Matches two regions/ }))
    .not.toBeInTheDocument();
  await expect.element(region(studio, 'Baltimore: 4.10')).toBeVisible();
});

// The world boundaries fail from here to the end of the file, so these cases run last.
test('A place column change that needs boundaries that will not load says so under Places', async () => {
  vi.doMock('world-atlas/countries-50m.json', () => {
    throw new Error('Failed to fetch dynamically imported module.');
  });
  onTestFinished(() => vi.doUnmock('world-atlas/countries-50m.json'));
  const studio = await renderStudio({ project: savedWorldMap() });
  const refine = inspector(studio);
  await expect.element(refine.getByText(NOT_LOADED_LINE, { exact: true })).toBeVisible();
  await expect
    .element(refine.getByRole('heading', { name: /^Match/ }))
    .toHaveTextContent('MatchNot loaded');
  await expect.element(refine.getByText(WORLD_NOT_LOADED, { exact: true })).not.toBeInTheDocument();

  await refine.getByRole('button', { name: /^Country Places$/ }).click();
  await studio.getByRole('listbox').getByRole('option', { name: 'Rate', exact: true }).click();

  await expect
    .element(refine.getByRole('alert').filter({ hasText: WORLD_NOT_LOADED }))
    .toBeVisible();
  await expect.element(button(studio, 'Undo')).toBeDisabled();
});
