/**
 * A shared-chart change that would drop saved size adjustments asks first: the dialog names each
 * affected size and what it loses, Cancel changes nothing, and confirming removes the adjustments
 * with the change in one undo step that restores both.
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
import { openStore } from '../store/open-store';
import { annotationList } from '../test/annotate-step';
import { renderStudio } from '../test/studio';

/** The lines' first note moved on portrait and LinkedIn, and the second on portrait only. */
function adjustedChart() {
  return applied(notedChart(), [
    moveNote(PORTRAIT, 'note-1', 12, -8),
    moveNote(LINKEDIN, 'note-1', -20, 4),
    moveNote(PORTRAIT, 'note-2', 6, 6),
  ]);
}

const FIRST_NOTE = 'A new law takes effect';

async function opened() {
  const project = adjustedChart();
  const studio = await renderStudio({ hash: '#/visualize/annotate', project });
  const list = annotationList(studio);
  await expect.element(list.getByText(FIRST_NOTE, { exact: true })).toBeVisible();
  return { studio, list, project };
}

/** The size layouts of the library's one chart as autosave last wrote them. */
async function savedLayouts() {
  const { store } = await openStore();
  const [meta] = await store.list();
  const record = meta && (await store.get(meta.id));
  return record ? parseProject(record.body).socialLayouts : undefined;
}

test('removing a note with saved positions names the sizes it changes and Cancel keeps everything', async () => {
  const { studio, list } = await opened();
  await list.getByRole('button', { name: `Remove ${FIRST_NOTE}`, exact: true }).click();

  const dialog = studio.getByRole('dialog', { name: 'Remove 2 size adjustments?', exact: true });
  await expect.element(dialog).toBeVisible();
  const items = dialog.getByRole('list', { name: 'Adjustments removed' }).getByRole('listitem');
  expect(items.elements().map((item) => item.textContent)).toEqual([
    'Instagram portrait: 1 note position',
    'LinkedIn landscape: 1 note position',
  ]);

  const refusal = studio
    .getByRole('region', { name: 'Notification', exact: true })
    .getByText(/^This change would remove saved positions on/);
  await expect.element(refusal).not.toBeInTheDocument();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(refusal).not.toBeInTheDocument();
  await expect.element(list.getByText(FIRST_NOTE, { exact: true })).toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('confirming removes the note and its positions in one undo step that restores both', async () => {
  const { studio, list, project } = await opened();
  await list.getByRole('button', { name: `Remove ${FIRST_NOTE}`, exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Remove 2 size adjustments?', exact: true });
  await dialog.getByRole('button', { name: 'Remove and continue', exact: true }).click();

  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(list.getByText(FIRST_NOTE, { exact: true })).not.toBeInTheDocument();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription(`Remove the note “${FIRST_NOTE}”`);
  const [portrait] = project.socialLayouts ?? [];
  await expect
    .poll(() => savedLayouts())
    .toEqual([{ ...portrait, noteOffsets: [{ annotationId: 'note-2', dx: 6, dy: 6 }] }]);

  // Undo continues from the confirmed removal: one step brings back the note and both sizes.
  await undo.click();
  await expect.element(list.getByText(FIRST_NOTE, { exact: true })).toBeVisible();
  await expect.element(undo).toBeDisabled();
  await expect.poll(() => savedLayouts()).toEqual(project.socialLayouts);
});
