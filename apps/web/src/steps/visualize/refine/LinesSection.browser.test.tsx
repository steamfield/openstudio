/** Per-series line styling, ungrouped lines and area stacking. */

import { singleLineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, test } from 'vitest';
import {
  expectUndo,
  pressChoice,
  readChartDocument,
  typeNumber,
} from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { chooseSample, sectionHead } from '../../../test/visualize-step';

test('Each series has a width and a style row', async () => {
  const studio = await renderStudio();
  const lines = studio.getByRole('group', { name: 'Lines 5 lines, 2px', exact: true });
  await expect.element(sectionHead(studio, 'Lines 5 lines, 2px')).toBeVisible();
  const names = ['Amazon', 'Apple', 'Alphabet', 'Microsoft', 'Meta'];
  const widths = [3, 2, 2, 2, 2];
  const styles = ['Solid', 'Dashed', 'Dotted', 'Solid', 'Solid'];
  await expect.element(lines.getByRole('textbox')).toHaveLength(5);
  const groupNames = ['Line shape', 'Points', ...names.map((name) => `${name} line style`)];
  await expect.element(lines.getByRole('radiogroup')).toHaveLength(groupNames.length);
  for (const [index, name] of groupNames.entries())
    await expect.element(lines.getByRole('radiogroup').nth(index)).toHaveAccessibleName(name);
  for (const [index, name] of names.entries()) {
    await expect
      .element(lines.getByRole('textbox').nth(index))
      .toHaveAccessibleName(`${name} line width`);
    await expect.element(lines.getByRole('textbox').nth(index)).toHaveValue(String(widths[index]));
    const group = lines.getByRole('radiogroup', { name: `${name} line style`, exact: true });
    await expect.element(group).toHaveAccessibleName(`${name} line style`);
    await expect
      .element(group.getByRole('radio', { name: styles[index], exact: true }))
      .toBeChecked();
  }
});
test('Typing a width writes that series only', async () => {
  const studio = await renderStudio();
  await typeNumber(studio, 'Microsoft line width', '4');
  expect((await readChartDocument(studio)).seriesStyles).toEqual({
    Amazon: { strokeWidth: 3 },
    Apple: { lineStyle: 'dashed' },
    Alphabet: { lineStyle: 'dotted' },
    Microsoft: { strokeWidth: 4 },
  });
  await expectUndo(studio, 'Set the Microsoft line width to 4');
});
test('Dashed on Meta then Solid on Apple', async () => {
  const studio = await renderStudio();
  await pressChoice(studio, 'Meta line style', 'Dashed');
  expect((await readChartDocument(studio)).seriesStyles).toEqual({
    Amazon: { strokeWidth: 3 },
    Apple: { lineStyle: 'dashed' },
    Alphabet: { lineStyle: 'dotted' },
    Meta: { lineStyle: 'dashed' },
  });
  await expectUndo(studio, 'Dash the Meta line');
  await pressChoice(studio, 'Apple line style', 'Solid');
  expect((await readChartDocument(studio)).seriesStyles).toEqual({
    Amazon: { strokeWidth: 3 },
    Apple: { lineStyle: 'solid' },
    Alphabet: { lineStyle: 'dotted' },
    Meta: { lineStyle: 'dashed' },
  });
  await expectUndo(studio, 'Make the Apple line solid');
});
test('A line without series has one Line width row plus Shape and Points groups', async () => {
  const studio = await renderStudio({ project: singleLineProject() });
  const lines = studio.getByRole('group', { name: 'Lines 2px', exact: true });
  await expect.element(lines.getByRole('textbox')).toHaveLength(1);
  await expect
    .element(lines.getByRole('textbox', { name: 'Line width', exact: true }))
    .toHaveValue('2');
  await expect.element(lines.getByRole('radiogroup')).toHaveLength(2);
  for (const [index, name] of ['Line shape', 'Points'].entries())
    await expect.element(lines.getByRole('radiogroup').nth(index)).toHaveAccessibleName(name);
  await typeNumber(studio, 'Line width', '3');
  expect((await readChartDocument(studio)).mark).toEqual({ type: 'line', strokeWidth: 3 });
  await expectUndo(studio, 'Set line width to 3');
});
test('Area stack mode', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'Parts of the whole');
  const stack = studio.getByRole('radiogroup', { name: 'Stack mode', exact: true });
  const options = stack.getByRole('radio');
  await expect.element(options).toHaveLength(3);
  for (const [index, name] of ['Overlapping', 'Stacked', 'Percent'].entries())
    await expect.element(options.nth(index)).toHaveAccessibleName(name);
  await expect.element(stack.getByRole('radio', { name: 'Stacked', exact: true })).toBeChecked();
  await pressChoice(studio, 'Stack mode', 'Percent');
  expect((await readChartDocument(studio)).encoding.y).toMatchObject({
    stack: 'normalize',
    axis: { format: '.0%' },
  });
  await expectUndo(studio, 'Show areas as share of total');
  await pressChoice(studio, 'Stack mode', 'Overlapping');
  expect((await readChartDocument(studio)).encoding.y?.stack).toBeNull();
  await expectUndo(studio, 'Overlap the areas');
  await expect
    .element(
      studio
        .getByRole('tabpanel', { name: 'Refine', exact: true })
        .getByRole('button', { name: /Area comparison$/ }),
    )
    .not.toBeInTheDocument();
});
