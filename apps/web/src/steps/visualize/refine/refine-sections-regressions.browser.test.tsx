/** Refine keeps split bars independent of a series legend. */

import { chartOf } from '@openstudio/core/spec-kind';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, test } from 'vitest';
import { choose, goToTab } from '../../../test/data-step';
import { editCell } from '../../../test/grid';
import { renderStudio } from '../../../test/studio';
import { readDocument } from '../../../test/visualize-step';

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
  const before = chartOf(await readDocument(studio));
  if (!before) throw new Error('Expected a chart.');
  const expected = structuredClone(before);
  const color = expected.encoding.color;
  if (!color || !('field' in color) || !color.scale?.range)
    throw new Error('Expected custom colors.');
  delete color.scale.range;
  await choose(studio, 'Palette', 'Theme');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Use the theme palette');
  expect(await readDocument(studio)).toEqual(expected);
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
