/** Refine follows the gallery's section declarations. */

import { chartOf } from '@openstudio/core/spec-kind';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { describe, expect, test } from 'vitest';
import { choose, goToTab } from '../../../test/data-step';
import { editCell } from '../../../test/grid';
import { renderStudio } from '../../../test/studio';
import { chooseSample, readDocument } from '../../../test/visualize-step';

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
      'Colors Series, theme palette',
      'Labels Names at line ends',
      'Lines 5 lines, 2px',
      'Legend Automatic',
    ],
  ],
] as const)(
  '%s shows its complete section list without field pickers',
  async (_, sample, names) => {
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
  },
);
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
  await studio
    .getByRole('dialog', { name: 'Switch to Stacked bar?' })
    .getByRole('button', { name: 'Use Stacked bar' })
    .click();
  await goToTab(studio, 'Refine');
  const heads = studio.getByRole('tabpanel').getByRole('heading').getByRole('button');
  // Years are a temporal category axis, so the bars keep date order and Sorting stays hidden.
  const names = ['Horizontal axis', 'Vertical axis', 'Colors', 'Labels', 'Bars', 'Legend'];
  await expect.element(heads).toHaveLength(names.length);
  for (const [index, name] of names.entries())
    await expect.element(heads.nth(index)).toHaveAccessibleName(new RegExp(`^${name}(?: |$)`));
});

/** Refine keeps split bars independent of a series legend. */
describe('split bars, Theme colors and sections that stay available', () => {
  test('split bars show no Legend section', async () => {
    const studio = await renderStudio({ project: refineProject('split-bars') });
    const heads = studio.getByRole('tabpanel').getByRole('heading').getByRole('button');
    const names = [
      /^Horizontal axis/,
      /^Vertical axis/,
      'Colors One color',
      'Labels Values',
      'Bars Spacing 20',
    ];
    await expect.element(heads).toHaveLength(names.length);
    for (const [index, name] of names.entries())
      await expect.element(heads.nth(index)).toHaveAccessibleName(name);
    await expect
      .element(studio.getByRole('heading', { name: /^Legend(?: |$)/ }))
      .not.toBeInTheDocument();
  });

  test('choosing Theme replaces authored custom colors in one undo step', async () => {
    const studio = await renderStudio();
    const themed = await readDocument(studio);
    await studio.getByRole('textbox', { name: 'Amazon color', exact: true }).fill('#1b7fa3');
    await studio.userEvent.keyboard('{Enter}');
    const undo = studio.getByRole('button', { name: 'Undo', exact: true });
    await expect.element(undo).toBeEnabled();
    const before = await readDocument(studio);
    const color = chartOf(before)?.encoding.color;
    if (!color || !('field' in color) || !color.scale?.range)
      throw new Error('Expected custom colors.');
    await choose(studio, 'Palette', 'Theme');
    await expect.element(undo).toHaveAccessibleDescription('Use the theme palette');
    expect(await readDocument(studio)).toEqual(themed);
    await studio.getByRole('button', { name: /Palette$/ }).click();
    await expect
      .element(studio.getByRole('option', { name: 'Custom colors', exact: true }))
      .not.toBeInTheDocument();
    await studio.userEvent.keyboard('{Escape}');
    await studio.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(await readDocument(studio)).toEqual(before);
  });

  test('missing plotted values keep Refine and Undo available', async () => {
    const studio = await renderStudio({ project: refineProject('range'), hash: '#/data' });
    await editCell(studio, 'revenue', 1, '');
    await editCell(studio, 'revenue', 2, '');
    const beforeLastClear = await readDocument(studio);
    await editCell(studio, 'revenue', 3, '');
    await goToTab(studio, 'Refine');
    await expect
      .element(studio.getByRole('heading', { name: 'Colors One color', exact: true }))
      .toBeVisible();
    await expect
      .element(studio.getByRole('textbox', { name: 'Chart color', exact: true }))
      .not.toBeInTheDocument();
    await studio.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect
      .element(studio.getByRole('textbox', { name: 'Chart color', exact: true }))
      .toBeVisible();
    expect(await readDocument(studio)).toEqual(beforeLastClear);
  });

  test('every legend position fits when an authored extra is retained', async () => {
    const project = refineProject('line');
    const chart = chartOf(project.spec);
    if (!chart) throw new Error('Expected a chart.');
    chart.legend = { ...chart.legend, position: 'bottom-right' };
    const studio = await renderStudio({ project });
    const group = studio.getByRole('radiogroup', { name: 'Legend position', exact: true });
    const frame = (await group.findElement()).getBoundingClientRect();
    for (const name of ['Automatic', 'Top', 'Right', 'Bottom', 'Bottom right']) {
      const bounds = (
        await group.getByText(name, { exact: true }).findElement()
      ).getBoundingClientRect();
      expect(bounds.left).toBeGreaterThanOrEqual(frame.left);
      expect(bounds.right).toBeLessThanOrEqual(frame.right);
      expect(bounds.top).toBeGreaterThanOrEqual(frame.top);
      expect(bounds.bottom).toBeLessThanOrEqual(frame.bottom);
    }
  });
});
