/** Refine follows the gallery's section declarations. */

import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, test } from 'vitest';
import { goToTab } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import { chooseSample } from '../../../test/visualize-step';

test.each([
  [
    'bar',
    'A clear comparison',
    [
      /^Horizontal axis/,
      /^Vertical axis/,
      'Colors One color',
      'Labels Values',
      'Bars Spacing 20',
      'Sorting Data order',
    ],
  ],
  [
    'line',
    'Change over time',
    [
      /^Horizontal axis/,
      /^Vertical axis/,
      'Colors Series, custom colors',
      'Labels Names at line ends',
      'Lines 5 lines, 2px',
      'Legend Automatic',
    ],
  ],
] as const)('%s shows its complete section list without field pickers', async (_, sample, names) => {
  const studio = await renderStudio();
  await chooseSample(studio, sample);
  const panel = studio.getByRole('tabpanel', { name: 'Refine', exact: true });
  const heads = panel.getByRole('heading').getByRole('button');
  await expect.element(heads).toHaveLength(names.length);
  for (const [index, name] of names.entries())
    await expect.element(heads.nth(index)).toHaveAccessibleName(name);
  await expect.element(panel.getByText('Field', { exact: true })).not.toBeInTheDocument();
  for (const name of [/\b[XY] axis$/, /\bColor by$/, /Small multiples$/, /Interval endpoint$/])
    await expect.element(panel.getByRole('button', { name })).not.toBeInTheDocument();
});
test.each([
  ['pie', ['Colors', 'Labels', 'Legend']],
  ['point', ['Horizontal axis', 'Vertical axis', 'Colors', 'Labels', 'Legend']],
] as const)('%s shows only its declared sections', async (type, names) => {
  const studio = await renderStudio({ project: refineProject(type) });
  const heads = studio.getByRole('tabpanel').getByRole('heading').getByRole('button');
  await expect.element(heads).toHaveLength(names.length);
  for (const [index, name] of names.entries())
    await expect.element(heads.nth(index)).toHaveAccessibleName(new RegExp(`^${name}(?: |$)`));
});
test('choosing Stacked bar on the years sample shows a legend and Bars without sorting', async () => {
  const studio = await renderStudio();
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('grid', { name: 'Bars', exact: true })
    .getByRole('row', { name: 'Stacked bar', exact: true })
    .click();
  await goToTab(studio, 'Refine');
  const heads = studio.getByRole('tabpanel').getByRole('heading').getByRole('button');
  // Years are a temporal category axis, so the bars keep date order and Sorting stays hidden.
  const names = ['Horizontal axis', 'Vertical axis', 'Colors', 'Labels', 'Bars', 'Legend'];
  await expect.element(heads).toHaveLength(names.length);
  for (const [index, name] of names.entries())
    await expect.element(heads.nth(index)).toHaveAccessibleName(new RegExp(`^${name}(?: |$)`));
});
