/**
 * Why equal counts come out uneven, as the caption under the histogram says it: a midpoint split,
 * places that share a value at a break, or (in `color-left-off.browser.test.tsx`) rows off the map
 * the steps are still cut from. Counts that come out equal get no such sentence.
 */
import { expect, test } from 'vitest';
import { renderStudio } from '../../../../test/studio';
import type { Studio } from '../../../../test/visualize-step';
import { choroplethFrom, type Step } from './fixtures/color-map-project';

const histogram = (studio: Studio) => studio.getByRole('group', { name: 'Values', exact: true });
const stepsCaption = (studio: Studio) => histogram(studio).getByText(/^Places per step/);

const equalCounts = (classes: number): Step => ({
  name: 'map.setColorScale',
  input: { mode: 'stepped', method: 'quantile', classes },
});

/** `[state, rate]` pairs as a pasted table. */
const table = (rows: [string, number][]) =>
  ['State,Rate', ...rows.map(([state, rate]) => `${state},${rate}`)].join('\n');

test('Equal counts split at a midpoint over distinct values blame the split, not ties', async () => {
  const rows: [string, number][] = [
    ['California', 1],
    ['Texas', 1.5],
    ['Ohio', 2],
    ['Utah', 3],
    ['Wyoming', 5],
    ['Oregon', 8],
    ['Iowa', 13],
    ['Maine', 21],
  ];
  const project = await choroplethFrom(
    table(rows),
    { name: 'map.setPalette', input: { scheme: 'redBlue' } },
    {
      name: 'map.setColorScale',
      input: { mode: 'stepped', method: 'quantile', classes: 5, midpoint: 4 },
    },
  );
  const studio = await renderStudio({ project });
  await expect
    .element(stepsCaption(studio))
    .toHaveTextContent(
      'Places per step: 1, 1, 2, 1, 1, 2. The split at the midpoint keeps the counts from being equal.',
    );
});

test('Equal counts with several places on one value at a break blame ties', async () => {
  const rows: [string, number][] = [
    ['California', 1],
    ['Texas', 2],
    ['Ohio', 4],
    ['Utah', 4],
    ['Wyoming', 4],
    ['Oregon', 4],
    ['Iowa', 5],
    ['Maine', 6],
    ['Idaho', 7],
  ];
  const studio = await renderStudio({ project: await choroplethFrom(table(rows), equalCounts(3)) });
  await expect
    .element(stepsCaption(studio))
    .toHaveTextContent('Places per step: 2, 4, 3. Ties keep the counts from being equal.');
});

test('Equal counts that come out equal say only the counts', async () => {
  const rows: [string, number][] = [
    ['California', 1],
    ['Texas', 2],
    ['Ohio', 3],
    ['Utah', 4],
    ['Wyoming', 5],
    ['Oregon', 6],
  ];
  const studio = await renderStudio({ project: await choroplethFrom(table(rows), equalCounts(3)) });
  await expect
    .element(histogram(studio).getByText('Places per step: 2, 2, 2.', { exact: true }))
    .toBeVisible();
});
