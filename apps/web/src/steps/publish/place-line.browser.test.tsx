/** The Publish step's "For your page": the line a served folder's `openstudio.json` writes for a chart. */

import { chartProject } from '@openstudio/core/test/generate/charts';
import { expect, test } from 'vitest';
import { renderFolder, writeFolderSettings } from '../../test/folder-settings.test-support';
import { openedChartId } from '../../test/opened-chart-id';

const project = chartProject('column', { refine: 0 });

test("Publish shows the folder's line with this chart's id, and Copy puts it on the clipboard", async () => {
  const studio = await renderFolder(
    { place: '<!-- {id} --><ChartFigure chart="{id}" />' },
    { project, hash: '#/publish' },
  );
  const publish = studio.getByRole('complementary', { name: 'Publish', exact: true });
  await expect
    .element(publish.getByRole('button', { name: 'For your page', exact: true }))
    .toHaveAttribute('aria-expanded', 'true');
  const line = `<!-- ${openedChartId()} --><ChartFigure chart="${openedChartId()}" />`;
  await expect
    .element(publish.getByRole('region', { name: 'Page line', exact: true }))
    .toHaveTextContent(line);
  await publish.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect.element(publish.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  expect(await navigator.clipboard.readText()).toBe(line);
});

test('"For your page" shows only while the folder sets a line', async () => {
  const studio = await renderFolder({ width: 680 }, { project, hash: '#/publish' });
  const publish = studio.getByRole('complementary', { name: 'Publish', exact: true });
  const section = publish.getByRole('button', { name: 'For your page', exact: true });
  await expect.element(publish.getByRole('button', { name: 'Image', exact: true })).toBeVisible();
  await expect.element(section).not.toBeInTheDocument();
  await writeFolderSettings(studio.local, { place: '{{< chart "{id}" >}}' });
  await expect
    .element(publish.getByRole('region', { name: 'Page line', exact: true }))
    .toHaveTextContent(`{{< chart "${openedChartId()}" >}}`);
  await writeFolderSettings(studio.local, { width: 680 });
  await expect.element(section).not.toBeInTheDocument();
});
