/**
 * A row the map draws nothing for stays out of the color scale: a pasted table's "United States"
 * total row, which matches no state, never stretches the legend, the histogram's place count or
 * the equal-range breaks, whether it waits unmatched, is left off the map or is put back. Equal
 * counts split at a midpoint are the exception: OpenChart cuts those over every row, so the
 * histogram draws the breaks the map does and its caption names the rows off the map.
 */
import { expect, test } from 'vitest';
import { expectUndo, pressChoice, typeNumber } from '../../../../test/refine-controls';
import { renderStudio } from '../../../../test/studio';
import { preview, type Studio } from '../../../../test/visualize-step';
import { choroplethFrom, type Step } from './fixtures/color-map-project';

const WITH_TOTAL = [
  'State,Population',
  'California,39029342',
  'Texas,30029572',
  'Ohio,11756058',
  'Utah,3380800',
  'Wyoming,581381',
  'United States,334000000',
].join('\n');

const legend = (studio: Studio) => preview(studio).getByRole('img', { name: /^Color scale from / });
const histogram = (studio: Studio) => studio.getByRole('group', { name: 'Values', exact: true });
const refine = (studio: Studio) => studio.getByRole('tabpanel');

/** The break markers' values in millions, read from their names ("Break at 10.2M"). */
const breaksInMillions = (studio: Studio) => () =>
  histogram(studio)
    .getByRole('img', { name: /^Break at / })
    .elements()
    .map((marker) =>
      Number((marker.getAttribute('aria-label') ?? '').replace(/^Break at |M$/g, '')),
    );

/** The five states' four equal ranges: three breaks, all under California's 39M. */
async function expectStatesScale(studio: Studio) {
  await expect.poll(breaksInMillions(studio)).toHaveLength(3);
  for (const value of breaksInMillions(studio)()) expect(value).toBeLessThan(39.1);
}

test('A total row that matches no place stays out of the legend, the place count and the equal ranges, left off or put back', async () => {
  const studio = await renderStudio({ project: await choroplethFrom(WITH_TOTAL) });
  await expect
    .element(histogram(studio).getByText('5 places, 581,381 to 39,029,342.', { exact: true }))
    .toBeVisible();
  await expect.element(legend(studio)).toHaveAccessibleName(/to 39(\.0)?M$/);
  await pressChoice(studio, 'Scale', 'Steps');
  await pressChoice(studio, 'Split by', 'Equal ranges');
  await typeNumber(studio, 'Number of steps', '4');
  await expectUndo(studio, 'Color the map in 4 steps with equal ranges');
  await expectStatesScale(studio);

  await refine(studio)
    .getByRole('button', { name: 'Leave United States off the map', exact: true })
    .click();
  await expectUndo(studio, 'Leave “United States” off the map');
  await expectStatesScale(studio);

  await refine(studio)
    .getByRole('button', { name: /^Left off the map/ })
    .click();
  await refine(studio)
    .getByRole('button', { name: 'Put United States back on the map', exact: true })
    .click();
  await expectUndo(studio, 'Put “United States” back on the map');
  await expectStatesScale(studio);
});

const SKEWED = (total: boolean) =>
  [
    'State,Rate',
    'California,1',
    'Texas,1.5',
    'Ohio,2',
    'Utah,3',
    'Wyoming,5',
    'Oregon,8',
    'Iowa,13',
    'Maine,21',
    ...(total ? ['United States,400'] : []),
  ].join('\n');

const SPLIT_AT_4: Step[] = [
  { name: 'map.setPalette', input: { scheme: 'redBlue' } },
  {
    name: 'map.setColorScale',
    input: { mode: 'stepped', method: 'quantile', classes: 5, midpoint: 4 },
  },
];

const breakNames = (studio: Studio) => () =>
  histogram(studio)
    .getByRole('img', { name: /^Break at / })
    .elements()
    .map((marker) => marker.getAttribute('aria-label'));

const stepsCaption = (studio: Studio) => histogram(studio).getByText(/^Places per step/);

test('Equal counts split at a midpoint mark the breaks the map draws from every row and say a total row moved them', async () => {
  const studio = await renderStudio({ project: await choroplethFrom(SKEWED(true), ...SPLIT_AT_4) });
  // OpenChart cuts thirds of 5, 8, 13, 21 and the total's 400 above the midpoint: 9.67 and 18.33.
  await expect
    .poll(breakNames(studio))
    .toEqual(['Break at 1.50', 'Break at 2', 'Break at 4', 'Break at 9.67', 'Break at 18.33']);
  await expect
    .element(preview(studio).getByRole('img', { name: /^Map showing / }))
    .toHaveAccessibleName(
      'Map showing 56 regions with quantitative data. Color ranges: Less than 1.50; 1.50 inclusive to 2 exclusive; 2 inclusive to 4 exclusive; 4 inclusive to 9.67 exclusive; 9.67 inclusive to 18.33 exclusive; 18.33 or greater.',
    );
  await expect
    .element(stepsCaption(studio))
    .toHaveTextContent(
      'Places per step: 1, 1, 2, 2, 1, 1. The steps are cut from every row, including 1 row not on the map, so the counts are not equal.',
    );
});

test('Equal counts split at a midpoint with every row on the map blame ties for uneven counts, not rows off it', async () => {
  const studio = await renderStudio({
    project: await choroplethFrom(SKEWED(false), ...SPLIT_AT_4),
  });
  await expect
    .element(stepsCaption(studio))
    .toHaveTextContent('Places per step: 1, 1, 2, 1, 1, 2. Ties keep the counts from being equal.');
});
