/**
 * A chart type switch that would drop saved size adjustments asks first, in the same dialog that
 * names the notes the switch removes: Keep current changes nothing, and confirming switches and
 * removes the adjustments in one undo step that restores both.
 */

import {
  applied,
  LINKEDIN,
  moveNote,
  notedChart,
  PORTRAIT,
} from '@openstudio/core/operations/social-layout.test-support';
import { parseProject } from '@openstudio/core/project';
import { expect, test } from 'vitest';
import { openStore } from '../../../store/open-store';
import { renderStudio } from '../../../test/studio';

/** The lines' first note moved on portrait and LinkedIn, and the second on portrait only. */
function adjustedChart() {
  return applied(notedChart(), [
    moveNote(PORTRAIT, 'note-1', 12, -8),
    moveNote(LINKEDIN, 'note-1', -20, 4),
    moveNote(PORTRAIT, 'note-2', 6, 6),
  ]);
}

async function opened() {
  const project = adjustedChart();
  const studio = await renderStudio({ hash: '#/visualize/chart-type', project });
  const gallery = studio.getByRole('grid', { name: 'Tables and maps', exact: true });
  const table = gallery.getByRole('row', { name: 'Table', exact: true });
  await expect.element(table).toBeVisible();
  return { studio, table, project };
}

/** The saved chart as autosave last wrote it. */
async function saved() {
  const { store } = await openStore();
  const [meta] = await store.list();
  const record = meta && (await store.get(meta.id));
  return record ? parseProject(record.body) : undefined;
}

test('switching to a table names the notes and size adjustments it removes, and Keep current changes nothing', async () => {
  const { studio, table } = await opened();
  await table.click();

  const dialog = studio.getByRole('dialog', { name: 'Switch to Table?', exact: true });
  await expect.element(dialog).toBeVisible();
  await expect.element(dialog.getByText(/^Removes the note “.+” and 1 more\.$/)).toBeVisible();
  const items = dialog.getByRole('list', { name: 'Adjustments removed' }).getByRole('listitem');
  expect(items.elements().map((item) => item.textContent)).toEqual([
    'Instagram portrait: 2 note positions',
    'LinkedIn landscape: 1 note position',
  ]);

  await dialog.getByRole('button', { name: 'Keep current', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(table).toHaveAttribute('aria-selected', 'false');
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('confirming a switch to a table removes its size adjustments in one undo step that restores both', async () => {
  const { studio, table, project } = await opened();
  await table.click();
  const dialog = studio.getByRole('dialog', { name: 'Switch to Table?', exact: true });
  await dialog.getByRole('button', { name: 'Use Table', exact: true }).click();

  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(table).toHaveAttribute('aria-selected', 'true');
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Table');
  await expect
    .poll(async () => {
      const chart = await saved();
      return chart && { type: 'columns' in chart.spec, socialLayouts: chart.socialLayouts };
    })
    .toEqual({ type: true, socialLayouts: undefined });

  // One step back restores the lines, their notes and every size's positions together.
  await undo.click();
  await expect.element(table).toHaveAttribute('aria-selected', 'false');
  await expect.element(undo).toBeDisabled();
  await expect.poll(async () => (await saved())?.socialLayouts).toEqual(project.socialLayouts);
  expect((await saved())?.spec).toEqual(project.spec);
});
