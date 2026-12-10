/** Editor selection follows newly placed notes and list selection on the canvas. */
import { expect, test } from 'vitest';
import { annotationRow } from '../../test/annotate-step';
import { annotatedProject } from '../../test/fixtures/annotate-projects';
import { renderStudio } from '../../test/studio';
import { preview, type Studio } from '../../test/visualize-step';

async function outlineContains(studio: Studio, label: string, otherLabel: string) {
  const chart = await preview(studio).findElement();
  const note = (await preview(studio).getByText(label, { exact: true }).findElement()).closest(
    '[data-annotation-index]',
  );
  const other = (
    await preview(studio).getByText(otherLabel, { exact: true }).findElement()
  ).closest('[data-annotation-index]');
  if (!note || !other) throw new Error('Expected both rendered notes.');
  await expect
    .poll(() => {
      const outline = chart.querySelector('.oc-selection-overlay')?.getBoundingClientRect();
      const bounds = note.getBoundingClientRect();
      const otherBounds = other.getBoundingClientRect();
      return (
        !!outline &&
        outline.left <= bounds.left &&
        outline.right >= bounds.right &&
        outline.top <= bounds.top &&
        outline.bottom >= bounds.bottom &&
        !(
          outline.left <= otherBounds.left &&
          outline.right >= otherBounds.right &&
          outline.top <= otherBounds.top &&
          outline.bottom >= otherBounds.bottom
        )
      );
    })
    .toBe(true);
}

test('a placed range is outlined and selecting a different list note moves the outline', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/annotate',
    project: annotatedProject(),
  });
  await studio
    .getByRole('group', { name: 'Add a note', exact: true })
    .getByRole('button', { name: 'Range', exact: true })
    .click();
  const chart = preview(studio);
  const bounds = (await chart.findElement()).getBoundingClientRect();
  await studio.userEvent.pointer([
    {
      target: chart,
      coords: { x: bounds.width * 0.35, y: bounds.height * 0.5 },
      keys: '[MouseLeft>]',
    },
    { target: chart, coords: { x: bounds.width * 0.55, y: bounds.height * 0.5 } },
    { keys: '[/MouseLeft]' },
  ]);
  await expect.element(chart.getByRole('textbox')).toHaveFocus();
  await studio.userEvent.keyboard('New range{Enter}');
  await expect.element(annotationRow(studio, 'New range')).toHaveAttribute('aria-selected', 'true');
  await outlineContains(studio, 'New range', 'Later');
  await annotationRow(studio, 'Later').click();
  await expect.element(annotationRow(studio, 'Later')).toHaveAttribute('aria-selected', 'true');
  await expect
    .element(annotationRow(studio, 'New range'))
    .toHaveAttribute('aria-selected', 'false');
  await outlineContains(studio, 'Later', 'New range');
});

test('keyboard selection can leave a note and edit chart text', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/annotate',
    project: annotatedProject(),
  });
  await preview(studio).getByText('Peak', { exact: true }).click();
  // The first click focuses Text; the selected note's next click returns focus to the chart.
  await preview(studio).getByText('Peak', { exact: true }).click();
  await studio.userEvent.keyboard('{Shift>}{Tab}{/Shift}{Enter}');
  const editor = preview(studio).getByRole('textbox');
  await expect.element(editor).toBeVisible();
  const original = 'Rounded example data; fiscal-year reporting periods differ.';
  await expect.element(editor).toHaveValue(original);
  await editor.fill('Keyboard notes');
  await expect.element(editor).toHaveValue('Keyboard notes');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(preview(studio).getByText('Keyboard notes', { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(preview(studio).getByText(original, { exact: true })).toBeVisible();
});
