/** Route-driven direct editing and reader behavior. */

import { expect, onTestFinished, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { annotationRow } from '../test/annotate-step';
import { pinObservation } from '../test/canvas-step';
import { goToStep, goToTab } from '../test/data-step';
import { SAMPLE_TITLE } from '../test/document-menu';
import { renderStudio } from '../test/studio';
import type { Studio } from '../test/visualize-step';
import { preview, readDocument } from '../test/visualize-step';

async function visibleHint(scope: Pick<Studio, 'getByText'>, text: string) {
  const matches = scope.getByText(text, { exact: true });
  await expect
    .poll(() => matches.elements().filter((element) => element.checkVisibility()).length)
    .toBe(1);
  const index = matches.elements().findIndex((element) => element.checkVisibility());
  return matches.nth(index);
}

test('the desktop hint locator ignores its hidden responsive copy', async () => {
  onTestFinished(cleanup);
  const text = 'Double-click text to edit. Drag notes to move them.';
  const view = await render(
    <>
      <span className="hidden">{text}</span>
      <span>{text}</span>
    </>,
  );
  await expect.element(await visibleHint(view, text)).toBeVisible();
});

test.each([1280, 390])('no route exposes an Edit chart elements switch at %ipx', async (width) => {
  const studio = await renderStudio({ viewport: { width, height: 900 } });
  for (const step of ['Visualize', 'Publish', 'Data'] as const) {
    await goToStep(studio, step);
    if (width === 390 && step !== 'Data')
      await studio.getByRole('button', { name: 'Preview options', exact: true }).click();
    await expect
      .element(studio.getByRole('switch', { name: 'Edit chart elements', exact: true }))
      .not.toBeInTheDocument();
    if (width === 390 && step !== 'Data') await studio.userEvent.keyboard('{Escape}');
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
  const editing = await visibleHint(studio, 'Double-click text to edit. Drag notes to move them.');
  await expect.element(editing).toBeVisible();
  await goToTab(studio, 'Refine');
  await expect
    .element(studio.getByText('Double-click text to edit. Drag notes to move them.'))
    .not.toBeInTheDocument();
  await expect
    .element(await visibleHint(studio, 'Click any part of the chart to change it.'))
    .toBeVisible();
  await goToStep(studio, 'Publish');
  await expect
    .element(
      await visibleHint(
        studio,
        'Inspect values below. Open Annotate to edit text and notes on the chart.',
      ),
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
