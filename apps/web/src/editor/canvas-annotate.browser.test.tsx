/** Route-driven direct editing and reader behavior. */

import { expect, test } from 'vitest';
import { annotationRow } from '../test/annotate-step';
import { pinObservation } from '../test/canvas-step';
import { goToStep, goToTab, importData } from '../test/data-step';
import { SAMPLE_TITLE } from '../test/document-menu';
import { renderStudio } from '../test/studio';
import { preview, readDocument } from '../test/visualize-step';

test('no route exposes an Edit chart elements switch', async () => {
  const studio = await renderStudio();
  for (const step of ['Visualize', 'Publish', 'Data'] as const) {
    await goToStep(studio, step);
    await expect
      .element(studio.getByRole('switch', { name: 'Edit chart elements', exact: true }))
      .not.toBeInTheDocument();
  }
});
test('Annotate title editing has one named undo and restores reader behavior on Publish', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  const title = preview(studio).getByText(SAMPLE_TITLE, { exact: true });
  await title.dblClick();
  const editor = preview(studio).getByRole('textbox');
  await editor.fill('Edited headline');
  await studio.userEvent.keyboard('{Enter}');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Edit the title');
  await undo.click();
  await expect.element(title).toBeVisible();
  await expect.element(undo).toBeDisabled();
  const close = studio.getByRole('button', { name: 'Close observation details', exact: true });
  await goToStep(studio, 'Publish');
  await pinObservation(studio);
  await close.click();
  await expect.element(close).not.toBeInTheDocument();
  await goToTab(studio, 'Annotate');
  await expect.element(close).not.toBeInTheDocument();
  await goToStep(studio, 'Publish');
  await pinObservation(studio);
  await close.click();
  await expect.element(close).not.toBeInTheDocument();
});
test('toolbar hints change with Annotate and Refine', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  const editing = studio.getByText('Double-click text to edit. Drag notes to move them.');
  await expect.element(editing).toBeVisible();
  await goToTab(studio, 'Refine');
  await expect
    .element(studio.getByText('Double-click text to edit. Drag notes to move them.'))
    .not.toBeInTheDocument();
  await expect.element(studio.getByText('Click any part of the chart to change it.')).toBeVisible();
  await goToStep(studio, 'Publish');
  await expect
    .element(
      studio.getByText('Inspect values below. Open Annotate to edit text and notes on the chart.'),
    )
    .toBeVisible();
});
test('clicking a title selects without moving or editing it', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  const before = await readDocument(studio);
  await preview(studio).getByText(SAMPLE_TITLE, { exact: true }).click();
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});
test('a double-click note is listed with its row selected', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  const chart = preview(studio);
  const bounds = (await chart.findElement()).getBoundingClientRect();
  await chart.dblClick({ position: { x: bounds.width / 2, y: bounds.height / 2 } });
  await chart.getByRole('textbox').fill('Midpoint');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(chart.getByText('Midpoint', { exact: true })).toBeVisible();
  await expect.element(annotationRow(studio, 'Midpoint')).toHaveAttribute('aria-selected', 'true');
});
test('a note typed on a chart just made from pasted data stays', async () => {
  const studio = await renderStudio();
  await importData(studio, 'Team,Points\nReds,4\nBlues,9\nGreens,6');
  await goToTab(studio, 'Annotate');
  const chart = preview(studio);
  // Reds is the short bar, so its row is empty toward the right of the plot.
  const reds = chart.getByText('Reds', { exact: true }).first();
  await expect.element(reds).toBeVisible();
  const paper = (await chart.findElement()).getBoundingClientRect();
  const row = (await reds.findElement()).getBoundingClientRect();
  await chart.dblClick({
    position: { x: paper.width * 0.8, y: row.top + row.height / 2 - paper.top },
  });
  await chart.getByRole('textbox').fill('Midpoint');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(chart.getByText('Midpoint', { exact: true })).toBeVisible();
  await expect.element(annotationRow(studio, 'Midpoint')).toHaveAttribute('aria-selected', 'true');
});
