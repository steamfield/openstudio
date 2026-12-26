/** The canvas width and first chart height a served folder's `openstudio.json` sets. */

import { chartProject } from '@openstudio/core/test/generate/charts';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { expect, test } from 'vitest';
import { currentFolderSettings } from '../store/folder-settings';
import { assistantTable } from '../test/assistant-projects';
import { renderFolder, writeFolderSettings } from '../test/folder-settings.test-support';
import { expectUndo, typeNumber } from '../test/refine-controls';
import { preview, readDocument, type Studio } from '../test/visualize-step';

const widthField = (studio: Studio) => studio.getByRole('textbox', { name: 'Width in pixels' });

test("the canvas opens at the folder's width, keeps a changed width, and Enter resets to it", async () => {
  const studio = await renderFolder(
    { width: 680 },
    { project: chartProject('column', { refine: 0 }) },
  );
  await expect.element(widthField(studio)).toHaveValue('680');
  const paper = await preview(studio).findElement();
  if (!(paper instanceof HTMLElement)) throw new Error('Expected HTML paper.');
  await expect.poll(() => paper.offsetWidth).toBe(680);
  await typeNumber(studio, 'Width in pixels', '900');
  await expect.poll(() => paper.offsetWidth).toBe(900);
  // Another settings change must not move a width the author chose.
  await writeFolderSettings(studio.local, { width: 720 });
  await expect.poll(() => currentFolderSettings().settings.width).toBe(720);
  expect(paper.offsetWidth).toBe(900);
  const handle = studio.getByRole('separator', { name: 'Chart width', exact: true });
  (handle.element() as HTMLElement).focus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(widthField(studio)).toHaveValue('720');
});

test("the first chart type takes the folder's height, and one Undo takes both back", async () => {
  const studio = await renderFolder(
    { height: 460 },
    { project: pastedProject(assistantTable), hash: '#/visualize/chart-type' },
  );
  const before = await readDocument(studio);
  await studio
    .getByRole('grid', { name: 'Suggested for your data', exact: true })
    .getByRole('row', { name: 'Line', exact: true })
    .click();
  await expectUndo(studio, 'Change chart type to Line');
  expect(await readDocument(studio)).toMatchObject({ height: 460 });
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await readDocument(studio)).toEqual(before);
});
