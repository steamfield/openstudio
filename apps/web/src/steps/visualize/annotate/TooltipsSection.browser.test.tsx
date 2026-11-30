/** Tooltip columns, their labels and the publication boundary. */

import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartOf } from '@openstudio/core/spec-kind';
import { expect, test } from 'vitest';
import { goToStep, goToTab } from '../../../test/data-step';
import { mountPublishedChart } from '../../../test/published-chart';
import { renderStudio } from '../../../test/studio';
import { readDocument, type Studio, sectionHead } from '../../../test/visualize-step';

async function addColumn(studio: Studio, field: string) {
  await studio.getByRole('button', { name: 'Add a column', exact: true }).click();
  await studio.getByRole('menu').getByRole('menuitem', { name: field, exact: true }).click();
}
test('columns, label and format edits each leave one undo step and removing the last restores Default', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  const head = sectionHead(studio, 'Tooltips Default');
  await expect.element(head).toHaveAttribute('aria-expanded', 'false');
  await head.click();
  await addColumn(studio, 'year');
  await addColumn(studio, 'revenue');
  await expect.element(sectionHead(studio, 'Tooltips year and revenue')).toBeVisible();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Show year and revenue in tooltips');
  const label = studio.getByRole('textbox', { name: 'revenue label in the tooltip', exact: true });
  await label.fill('Revenue ($bn)');
  await studio.userEvent.tab();
  await expect.element(undo).toHaveAccessibleDescription('Show year and revenue in tooltips');
  expect(chartOf(await readDocument(studio))?.encoding.tooltip).toEqual([
    { field: 'year', type: 'temporal' },
    { field: 'revenue', type: 'quantitative', title: 'Revenue ($bn)' },
  ]);
  await undo.click();
  await expect.element(label).toHaveValue('revenue');
  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.element(label).toHaveValue('Revenue ($bn)');
  const format = studio.getByRole('textbox', {
    name: 'revenue format in the tooltip',
    exact: true,
  });
  await format.fill(',.0f');
  await studio.userEvent.tab();
  expect(chartOf(await readDocument(studio))?.encoding.tooltip).toEqual([
    { field: 'year', type: 'temporal' },
    { field: 'revenue', type: 'quantitative', title: 'Revenue ($bn)', format: ',.0f' },
  ]);
  await studio.getByRole('button', { name: 'Remove year from the tooltip', exact: true }).click();
  await expect.element(undo).toHaveAccessibleDescription('Show revenue in tooltips');
  await studio
    .getByRole('button', { name: 'Remove revenue from the tooltip', exact: true })
    .click();
  await expect.element(undo).toHaveAccessibleDescription('Use the default tooltip');
  expect(chartOf(await readDocument(studio))?.encoding.tooltip).toBeUndefined();
  await expect.element(sectionHead(studio, 'Tooltips Default')).toBeVisible();
  await expect
    .element(
      studio.getByText('Readers see these when they hover the published chart.', { exact: true }),
    )
    .toBeVisible();
});
test('the published chart hover shows the year title followed by only the authored revenue row', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/annotate',
    project: newProject({
      ...revenueSpec,
      data: revenueSpec.data.filter((row) => row.company === 'Amazon'),
    }),
  });
  await sectionHead(studio, 'Tooltips Default').click();
  await addColumn(studio, 'year');
  await addColumn(studio, 'revenue');
  await studio
    .getByRole('textbox', { name: 'revenue label in the tooltip', exact: true })
    .fill('Revenue ($bn)');
  await studio.userEvent.tab();
  const saved = chartOf(await readDocument(studio));
  expect(saved?.encoding.tooltip).toEqual([
    { field: 'year', type: 'temporal' },
    { field: 'revenue', type: 'quantitative', title: 'Revenue ($bn)' },
  ]);
  // The editor's evidence reader replaces hover tooltips, so check the saved spec as an embed draws it.
  if (!saved) throw new Error('The document has no chart spec.');
  const published = mountPublishedChart(saved);
  const line = published.getByLabelText('Amazon: line with 6 data points', { exact: true });
  const bounds = (await line.findElement()).getBoundingClientRect();
  const area = (await published.findElement()).getBoundingClientRect();
  await published.hover({
    position: { x: bounds.right - 1 - area.left, y: bounds.top + 1 - area.top },
  });
  await expect
    .element(published.getByRole('tooltip'))
    .toMatchTextContent(/^2024Revenue \(\$bn\)638$/);
});
test('adding Note to tooltips changes the full published-data sentence', async () => {
  const project = newProject({
    ...revenueSpec,
    data: revenueSpec.data.map((row) => ({ ...row, Note: 'Editorial context' })),
  });
  const studio = await renderStudio({ hash: '#/publish', project });
  const sentence =
    'What leaves with the chart: the year, revenue and company columns, 30 rows. The Note column stays in this project.';
  await expect.element(studio.getByText(sentence, { exact: true })).toBeVisible();
  await goToTab(studio, 'Annotate');
  await sectionHead(studio, 'Tooltips Default').click();
  await addColumn(studio, 'Note');
  await goToStep(studio, 'Publish');
  await expect.element(studio.getByText(sentence, { exact: true })).not.toBeInTheDocument();
  await expect
    .element(
      studio.getByText(
        'What leaves with the chart: the year, revenue, company and Note columns, 30 rows.',
        { exact: true },
      ),
    )
    .toBeVisible();
});
