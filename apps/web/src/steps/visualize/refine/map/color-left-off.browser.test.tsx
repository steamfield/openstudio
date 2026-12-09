/**
 * A place left off the map leaves the color scale: a pasted table's "United States" total row,
 * once left off, no longer stretches the legend, the histogram's place count or the equal-range
 * breaks, and Put back brings it into all three again. This needs core's scale to leave out rows
 * with no region; until that lands the first case fails at the legend.
 */
import { expect, test } from 'vitest';
import { expectUndo, pressChoice, typeNumber } from '../../../../test/refine-controls';
import { renderStudio } from '../../../../test/studio';
import { preview, type Studio } from '../../../../test/visualize-step';
import { choroplethFrom } from './fixtures/color-map-project';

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

test('A total row left off the map leaves the legend, the place count and the equal ranges, and Put back restores them', async () => {
  const studio = await renderStudio({ project: await choroplethFrom(WITH_TOTAL) });
  await expect
    .element(histogram(studio).getByText('6 places, 581,381 to 334,000,000.', { exact: true }))
    .toBeVisible();

  await refine(studio)
    .getByRole('button', { name: 'Leave United States off the map', exact: true })
    .click();

  await expectUndo(studio, 'Leave “United States” off the map');
  await expect.element(legend(studio)).toHaveAccessibleName(/to 39(\.0)?M$/);
  await expect
    .element(histogram(studio).getByText('5 places, 581,381 to 39,029,342.', { exact: true }))
    .toBeVisible();
  await pressChoice(studio, 'Scale', 'Steps');
  await pressChoice(studio, 'Split by', 'Equal ranges');
  await typeNumber(studio, 'Number of steps', '4');
  await expectUndo(studio, 'Color the map in 4 steps with equal ranges');
  await expect.poll(breaksInMillions(studio)).toHaveLength(3);
  for (const value of breaksInMillions(studio)()) expect(value).toBeLessThan(39.1);

  await refine(studio)
    .getByRole('button', { name: /^Left off the map/ })
    .click();
  await refine(studio)
    .getByRole('button', { name: 'Put United States back on the map', exact: true })
    .click();

  await expectUndo(studio, 'Put “United States” back on the map');
  await expect.poll(() => breaksInMillions(studio)().some((value) => value > 39.1)).toBe(true);
});
