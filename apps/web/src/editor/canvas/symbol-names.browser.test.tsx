/**
 * What the editor's preview tells a reader about each symbol: its accessible name is its label
 * column's value, or "Symbol N of M" when no column labels it, and a pinned symbol or region shows
 * the place's name, once, and never the internal `Region id`.
 */
import { expect, test } from 'vitest';
import { choroplethFrom } from '../../steps/visualize/refine/map/fixtures/color-map-project';
import {
  symbolMapFrom,
  symbolMapProject,
} from '../../steps/visualize/refine/map/fixtures/symbol-map-project';
import { details } from '../../test/canvas-step';
import { symbolNamed, symbolNames } from '../../test/map-marks';
import { renderStudio } from '../../test/studio';
import { preview } from '../../test/visualize-step';

const NO_LABEL = 'Lat,Lon,Visits\n40.71,-74.01,48000\n41.88,-87.63,21000\n29.76,-95.37,15000';

/** The pinned evidence as label and value pairs, read from its definition list. */
function pinnedPairs(studio: Awaited<ReturnType<typeof renderStudio>>) {
  const terms = details(studio).getByRole('term').elements();
  const values = details(studio).getByRole('definition').elements();
  return terms.map((term, i) => [term.textContent, values[i]?.textContent]);
}

test('Symbols with no label column are named Symbol N of M', async () => {
  const studio = await renderStudio({ project: await symbolMapFrom(NO_LABEL) });
  await expect
    .poll(() => symbolNames(preview(studio)))
    .toEqual(['Symbol 1 of 3', 'Symbol 2 of 3', 'Symbol 3 of 3']);
});

test('A symbol is named by its label column', async () => {
  const studio = await renderStudio({ project: await symbolMapProject() });
  await expect
    .poll(() => symbolNames(preview(studio)).slice(0, 3))
    .toEqual(['New York', 'Los Angeles', 'Chicago']);
});

test('A pinned symbol at a region center shows its place and no Region id', async () => {
  const studio = await renderStudio({
    project: await symbolMapFrom('State,Visits\nTexas,120\nOhio,80\nKentucky,45'),
  });
  await (await symbolNamed(preview(studio), 'Texas')).click();
  await expect
    .element(details(studio).getByRole('heading', { name: 'Pinned evidence' }))
    .toBeVisible();
  expect(pinnedPairs(studio)).toEqual([
    ['State', 'Texas'],
    ['Visits', '120'],
  ]);
});

test('A pinned region whose row already names it shows the name once', async () => {
  const studio = await renderStudio({
    project: await choroplethFrom('State,Rate\nTexas,4\nOhio,3'),
  });
  await preview(studio)
    .getByRole('listitem', { name: /^Texas/ })
    .click();
  await expect
    .element(details(studio).getByRole('heading', { name: 'Pinned evidence' }))
    .toBeVisible();
  expect(pinnedPairs(studio)).toEqual([
    ['State', 'Texas'],
    ['Rate', '4'],
  ]);
});

test('A pinned region whose row names it by code shows the region’s name first', async () => {
  const studio = await renderStudio({ project: await choroplethFrom('State,Rate\nTX,4\nOH,3') });
  await preview(studio)
    .getByRole('listitem', { name: /^Texas/ })
    .click();
  await expect
    .element(details(studio).getByRole('heading', { name: 'Pinned evidence' }))
    .toBeVisible();
  expect(pinnedPairs(studio)).toEqual([
    ['Region', 'Texas'],
    ['State', 'TX'],
    ['Rate', '4'],
  ]);
});
