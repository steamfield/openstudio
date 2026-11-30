/** Sorting lists only categories that the chart can draw. */

import { newProject } from '@openstudio/core/project';
import { expect, onTestFinished, test } from 'vitest';
import { expectUndo, pressChoice, readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { chooseSample, preview, type Studio } from '../../../test/visualize-step';

function drawnBars(studio: Studio) {
  // Marks have no accessible names; inspect their SVG geometry after choosing the named sample.
  return Array.from(
    preview(studio).query()?.querySelectorAll<SVGGraphicsElement>('[data-mark="bar"]') ?? [],
  );
}

function topBar(studio: Studio): string | null {
  const bars = drawnBars(studio).sort(
    (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top,
  );
  return bars[0]?.getAttribute('data-country') ?? null;
}

test('Value sort draws the largest bar at the top', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  await pressChoice(studio, 'Bar order', 'Name');
  await expect.poll(() => drawnBars(studio).length).toBe(10);
  await expect.poll(() => topBar(studio)).not.toBe('India');
  await pressChoice(studio, 'Bar order', 'Value');
  await expect.poll(() => topBar(studio)).toBe('India');
});

test('The first listed bar is drawn on top', async () => {
  const studio = await renderStudio();
  onTestFinished(async () => {
    await studio.userEvent.keyboard('{Escape}');
  });
  await chooseSample(studio, 'A clear comparison');
  await expect.poll(() => drawnBars(studio).length).toBe(10);
  expect(topBar(studio)).not.toContain('Bangladesh');
  (
    await studio.getByRole('button', { name: 'Move Bangladesh', exact: true }).findElement()
  ).focus();
  await studio.userEvent.keyboard('{Enter}');
  await studio.userEvent.keyboard('{Home}');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(
      studio
        .getByRole('grid', { name: 'Bar order, top first', exact: true })
        .getByRole('row')
        .first(),
    )
    .toHaveAccessibleName('Bangladesh');
  await expect.poll(() => topBar(studio)).toContain('Bangladesh');
});

test('missing categories do not add a blank row or prevent a manual order', async () => {
  const studio = await renderStudio({
    project: newProject({
      mark: 'bar',
      data: [
        { category: 'A', value: 4 },
        { category: null, value: 8 },
        { value: 3 },
        { category: 'B', value: 10 },
      ],
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'category', type: 'nominal' },
      },
    }),
  });
  const rows = studio
    .getByRole('grid', { name: 'Bar order, top first', exact: true })
    .getByRole('row');
  await expect.element(rows).toHaveLength(2);
  await expect.element(rows.nth(0)).toHaveAccessibleName('A');
  await expect.element(rows.nth(1)).toHaveAccessibleName('B');
  await pressChoice(studio, 'Bar order', 'By hand');
  expect((await readChartDocument(studio)).encoding.y?.sort).toEqual(['A', 'B']);
  await expectUndo(studio, 'Put the bars in a hand-set order');
  await expect.element(rows).toHaveLength(2);
  await expect.element(rows.nth(0)).toHaveAccessibleName('A');
  await expect.element(rows.nth(1)).toHaveAccessibleName('B');
});
