import { expect, onTestFinished, test, vi } from 'vitest';
import { renderStudio } from '../../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

interface DownloadedFile {
  name: string;
  blob: Promise<Blob>;
}

function formats(studio: Studio) {
  return studio.getByRole('radiogroup', { name: 'Export format', exact: true });
}

/** Records each file the page hands to the browser, until the test ends. */
function recordDownloads(): DownloadedFile[] {
  const files: DownloadedFile[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({ name: this.download, blob: fetch(this.href).then((response) => response.blob()) });
  });
  onTestFinished(() => {
    click.mockRestore();
  });
  return files;
}

async function exportFromPublish(studio: Studio, format: string, ready: string) {
  await formats(studio).getByText(format, { exact: true }).click();
  await studio
    .getByRole('group', { name: 'Export', exact: true })
    .getByRole('button', { name: 'Export', exact: true })
    .click();
  await expect
    .element(studio.getByRole('region', { name: 'Notification' }).getByText(ready, { exact: true }))
    .toBeVisible();
}

async function openTableInPublish(studio: Studio) {
  const steps = studio.getByRole('navigation', { name: 'Steps' });
  await steps.getByRole('link', { name: 'Data', exact: true }).click();
  await studio.getByRole('button', { name: 'The details matter', exact: true }).click();
  await steps.getByRole('link', { name: /^Publish/ }).click();
}

test('a table exports a PNG image file named openchart.png', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await openTableInPublish(studio);
  const files = recordDownloads();

  await exportFromPublish(studio, 'PNG', 'Your PNG export is ready.');

  expect(files.map(({ name }) => name)).toEqual(['openchart.png']);
  const png = await files[0].blob;
  expect(png.type).toBe('image/png');
  const image = await createImageBitmap(png);
  expect(image.width).toBeGreaterThan(0);
  expect(image.height).toBeGreaterThan(0);
});

test('a chart still exports SVG as text and PNG as an image', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await expect.element(formats(studio).getByRole('radio')).toHaveLength(3);
  const files = recordDownloads();

  await exportFromPublish(studio, 'SVG', 'Your SVG export is ready.');
  await exportFromPublish(studio, 'PNG', 'Your PNG export is ready.');

  expect(files.map(({ name }) => name)).toEqual(['openchart.svg', 'openchart.png']);
  expect((await files[0].blob).type).toBe('image/svg+xml');
  expect((await files[1].blob).type).toBe('image/png');
});
