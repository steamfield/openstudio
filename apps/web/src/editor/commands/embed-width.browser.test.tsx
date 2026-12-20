/**
 * Download embed draws at the chart's saved width, or the embed default without one, never at the
 * editor's preview width, so the folder matches what a server publish of the same chart draws.
 */
import type { EmbedDocument } from '@openstudio/core/embed-document';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test } from 'vitest';
import { download, embed } from '../../steps/publish/EmbedSection.test-support';
import { captureProjectDownloadBytes, RENDERED_DOWNLOAD } from '../../test/document-menu';
import { renderStudio } from '../../test/studio';

/** Downloads the embed and reads its document, fallback image tag and PNG pixel width. */
async function downloadedEmbed(project: ReturnType<typeof chartProject>) {
  const studio = await renderStudio({ hash: '#/publish', project });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await expect.element(embed(studio)).toBeVisible();
  const downloads = captureProjectDownloadBytes();
  await download(studio).click();
  await expect.poll(() => downloads.length, RENDERED_DOWNLOAD).toBe(1);
  const files = unzipSync(await downloads[0].bytes);
  const slug = downloads[0].name.replace(/\.zip$/, '');
  const page = new DOMParser().parseFromString(strFromU8(files[`${slug}/index.html`]), 'text/html');
  const document: EmbedDocument = JSON.parse(
    page.getElementById('openstudio-chart')?.textContent ?? 'null',
  );
  const png = await createImageBitmap(
    new Blob([new Uint8Array(files[`${slug}/fallback.png`])], { type: 'image/png' }),
  );
  return {
    documentWidth: document.width,
    imageWidth: page.querySelector('img')?.getAttribute('width'),
    pngWidth: png.width,
  };
}

test('Download embed draws a chart at its saved width', async () => {
  const project = chartProject('bar', { seed: 4, rows: 4 });
  Object.assign(project.spec, { width: 600, height: 400 });
  expect(await downloadedEmbed(project)).toEqual({
    documentWidth: 600,
    imageWidth: '600',
    pngWidth: 1200,
  });
});

test('Download embed draws a chart without a saved width at the embed default', async () => {
  const project = chartProject('bar', { seed: 4, rows: 4 });
  delete (project.spec as { width?: number }).width;
  expect(await downloadedEmbed(project)).toEqual({
    documentWidth: 640,
    imageWidth: '640',
    pngWidth: 1280,
  });
});
