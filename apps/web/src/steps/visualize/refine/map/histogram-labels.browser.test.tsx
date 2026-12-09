/**
 * The Color histogram's break labels on real data: the Bureau of Labor Statistics' October 2026
 * state unemployment rates (the site's maps table), at the inspector's default width. Every break
 * keeps its label where two labels would only sit close, and no two drawn labels overlap.
 */
import { expect, test } from 'vitest';
import { renderStudio } from '../../../../test/studio';
import { type Studio, sectionHead } from '../../../../test/visualize-step';
import { choroplethFrom } from './fixtures/color-map-project';

/** All 50 states and DC with their rates, lowest first, as the BLS page ranks them. */
const STATE_RATES = [
  'South Dakota,2.0',
  'North Dakota,2.2',
  'New Hampshire,2.5',
  'Vermont,2.6',
  'Hawaii,2.8',
  'Nebraska,2.8',
  'Montana,3.1',
  'Wyoming,3.1',
  'Georgia,3.3',
  'Iowa,3.3',
  'Maine,3.3',
  'Wisconsin,3.3',
  'Indiana,3.4',
  'Mississippi,3.4',
  'North Carolina,3.4',
  'Ohio,3.4',
  'Tennessee,3.4',
  'Alabama,3.5',
  'Pennsylvania,3.5',
  'Rhode Island,3.5',
  'Utah,3.5',
  'Missouri,3.6',
  'Virginia,3.6',
  'Idaho,3.7',
  'Arkansas,3.8',
  'Maryland,3.8',
  'Kansas,3.9',
  'Louisiana,3.9',
  'South Carolina,3.9',
  'West Virginia,4.0',
  'Oklahoma,4.1',
  'Massachusetts,4.2',
  'New Jersey,4.2',
  'New York,4.2',
  'Alaska,4.3',
  'Florida,4.3',
  'Colorado,4.4',
  'Texas,4.4',
  'Illinois,4.5',
  'Delaware,4.6',
  'Kentucky,4.6',
  'Minnesota,4.6',
  'Nevada,4.7',
  'Washington,4.7',
  'New Mexico,4.8',
  'Arizona,4.9',
  'Oregon,4.9',
  'California,5.0',
  'Michigan,5.0',
  'Connecticut,5.1',
  'District of Columbia,5.4',
];

const histogram = (studio: Studio) => studio.getByRole('group', { name: 'Values', exact: true });

/** The drawn label for `text` under the plot, read by its visible text. */
const label = (studio: Studio, text: string) => histogram(studio).getByText(text, { exact: true });

test('Five equal-count steps on the state unemployment rates label every break without overlap', async () => {
  const project = await choroplethFrom(['State,Rate', ...STATE_RATES].join('\n'), {
    name: 'map.setColorScale',
    input: { mode: 'stepped', method: 'quantile', classes: 5 },
  });
  const studio = await renderStudio({ project });
  await expect.element(sectionHead(studio, /^Color/)).toBeVisible();
  const markers = histogram(studio).getByRole('img', { name: /^Break at / });
  await expect.element(markers).toHaveLength(4);
  const names = markers.elements().map((marker) => marker.getAttribute('aria-label'));
  expect(names).toEqual(['Break at 3.30', 'Break at 3.50', 'Break at 4.10', 'Break at 4.60']);
  const texts = names.map((name) => String(name).replace('Break at ', ''));
  for (const text of texts) await expect.element(label(studio, text)).toBeVisible();
  const boxes = texts.map((text) => label(studio, text).element().getBoundingClientRect());
  // Measured from what the browser drew, so it holds whatever width the font renders at (7.2px a
  // character on macOS, 7px on Linux, where advances round to whole pixels): two labels on one
  // row keep the axis's 4px gap, and labels on different rows do not overlap.
  for (const [index, box] of boxes.entries())
    for (const other of boxes.slice(index + 1)) {
      const sameRow = box.top === other.top;
      const gap = Math.max(other.left - box.right, box.left - other.right);
      if (sameRow) expect(gap).toBeGreaterThanOrEqual(4);
      else
        expect(
          box.right <= other.left ||
            other.right <= box.left ||
            box.bottom <= other.top ||
            other.bottom <= box.top,
        ).toBe(true);
    }
});
