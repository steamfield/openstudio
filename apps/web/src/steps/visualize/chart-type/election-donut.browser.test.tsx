/** Election donut selection through the chart type gallery. */
import { isChartSpec } from '@opendata-ai/openchart-core';
import { expect, test } from 'vitest';
import { goToTab, importData } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import { preview, readDocument } from '../../../test/visualize-step';

test('pasted election results can be drawn and reopened as an election donut', async () => {
  const studio = await renderStudio();
  await importData(studio, 'Party,Seats\nA,220\nB,100\nC,60\nD,35\nE,20');
  await goToTab(studio, 'Chart type');
  const group = studio.getByRole('tabpanel').getByRole('grid', { name: 'Parts of a whole' });
  const rows = group.getByRole('row');
  await expect.element(rows).toHaveLength(3);
  for (const [index, name] of ['Pie', 'Donut', 'Election donut'].entries())
    await expect.element(rows.nth(index)).toHaveAccessibleName(name);
  const drawing = preview(studio).getByRole('img', { name: /chart showing/i });
  const before = (await drawing.findElement()).innerHTML;
  const election = group.getByRole('row', { name: 'Election donut', exact: true });
  await election.click();
  await expect.element(election).toHaveAttribute('aria-selected', 'true');
  await expect
    .element(preview(studio).getByRole('img', { name: /^Pie chart showing/ }))
    .toBeVisible();
  await expect.poll(async () => (await drawing.findElement()).innerHTML).not.toBe(before);
  const spec = await readDocument(studio);
  if (!isChartSpec(spec)) throw new Error('Expected a chart');
  expect(spec.mark).toEqual({
    type: 'arc',
    innerRadius: 0.6,
    startAngle: -Math.PI / 2,
    endAngle: Math.PI / 2,
  });
  await goToTab(studio, 'Refine');
  await goToTab(studio, 'Chart type');
  await expect.element(election).toHaveAttribute('aria-selected', 'true');
});
