/** Export failures stay beside the control that started them. */

import { http } from 'msw';
import { expect, onTestFinished, test, vi } from 'vitest';
import { embedAssetURL } from '../../editor/commands/embed-download';
import { choose, openPublishedData } from '../../test/data-step';
import { captureProjectDownloadBytes, RENDERED_DOWNLOAD } from '../../test/document-menu';
import { network } from '../../test/network/browser';
import { pressChoice, typeNumber } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
function image(studio: Studio) {
  return studio.getByRole('group', { name: 'Image', exact: true });
}
function failDownload() {
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
    throw new Error('Browser download unavailable');
  });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    click.mockRestore();
    log.mockRestore();
  });
  return click;
}

test('A failed PNG explains the failure under Export image', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  failDownload();
  await studio.getByRole('button', { name: 'Image', exact: true }).click();
  await studio.getByRole('button', { name: 'Export image', exact: true }).click();
  const failure = image(studio).getByRole('alert');
  await expect
    .element(failure)
    .toHaveTextContent("The image couldn't be made.Try again, or export SVG.Try again");
  await expect
    .element(failure.getByText('Try again, or export SVG.', { exact: true }))
    .toBeVisible();
  await expect
    .element(failure.getByRole('button', { name: 'Try again', exact: true }))
    .toBeEnabled();
});

test('An embed failure offers Try again beside Download embed and clears after success', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  network.use(
    http.get(embedAssetURL('files.json'), () => new Response('', { status: 404 }), { once: true }),
  );
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    log.mockRestore();
  });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const embed = studio.getByRole('group', { name: 'Embed', exact: true });
  await embed.getByRole('button', { name: 'Download embed', exact: true }).click();
  const failure = embed.getByRole('alert');
  await expect
    .element(failure.getByText("The embed couldn't be made.", { exact: true }))
    .toBeVisible();
  await expect.element(failure.getByText('Try again.', { exact: true })).toBeVisible();
  const files = captureProjectDownloadBytes();
  await failure.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['amazon-pulls-away-from-its-peers.zip']);
  await expect.element(failure).not.toBeInTheDocument();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification' })
        .getByText('Your embed is ready.', { exact: true }),
    )
    .toBeVisible();
});

test('A CSV failure stays under Download data and clears after Try again', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const click = failDownload();
  await openPublishedData(studio);
  const data = studio.getByRole('group', { name: 'Published data', exact: true });
  await data.getByRole('button', { name: 'Download data', exact: true }).click();
  const failure = data.getByRole('alert');
  await expect
    .element(failure.getByText('The data could not be downloaded.', { exact: true }))
    .toBeVisible();
  await expect.element(failure.getByText('Try again.', { exact: true })).toBeVisible();
  click.mockRestore();
  const files = captureProjectDownloadBytes();
  await failure.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect
    .poll(() => files.map(({ name }) => name))
    .toEqual(['amazon-pulls-away-from-its-peers.csv']);
  await expect.element(failure).not.toBeInTheDocument();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification' })
        .getByText('Your CSV export is ready.', { exact: true }),
    )
    .toBeVisible();
});

test('Try again repeats the image format and scale that failed', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await pressChoice(studio, 'Format', 'PNG');
  await pressChoice(studio, 'Scale', '3x');
  // Fail at the encoder to avoid making a full 3x PNG just to reject its download.
  // Try again must produce the same size and format through the real browser encoder.
  const attempted: { width: number; type: string | undefined }[] = [];
  const encode = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    done,
    type,
  ) {
    attempted.push({ width: this.width, type });
    done(null);
  });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    encode.mockRestore();
    log.mockRestore();
  });
  await studio.getByRole('button', { name: 'Export image', exact: true }).click();
  const failure = image(studio).getByRole('alert');
  await expect
    .element(failure)
    .toHaveTextContent("The image couldn't be made.Try again, or export SVG.Try again");
  expect(attempted).toEqual([{ width: 2304, type: 'image/png' }]);
  encode.mockRestore();
  const files = captureProjectDownloadBytes();
  await failure.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['amazon-pulls-away-from-its-peers.png']);
  const png = await createImageBitmap(new Blob([await files[0].bytes], { type: 'image/png' }));
  expect({
    width: png.width,
    type: await new Blob([await files[0].bytes]).slice(1, 4).text(),
  }).toEqual({ width: 2304, type: 'PNG' });
  png.close();
  await expect.element(failure).not.toBeInTheDocument();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification' })
        .getByText('Your PNG export is ready.', { exact: true }),
    )
    .toBeVisible();
});

test('A failed export shows nowhere else in the notice row', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const files = captureProjectDownloadBytes();
  await openPublishedData(studio);
  await studio.getByRole('button', { name: 'Download data', exact: true }).click();
  await expect
    .poll(() => files.map(({ name }) => name))
    .toEqual(['amazon-pulls-away-from-its-peers.csv']);
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(notice.getByText('Your CSV export is ready.', { exact: true }))
    .toBeVisible();
  await studio.getByRole('link', { name: /^Publish/ }).click();
  failDownload();
  await studio.getByRole('button', { name: 'Export image', exact: true }).click();
  await expect
    .element(
      image(studio).getByRole('alert').getByText("The image couldn't be made.", { exact: true }),
    )
    .toBeVisible();
  await expect.element(notice.getByRole('alert')).not.toBeInTheDocument();
  await expect.element(notice.getByText(/The image/)).not.toBeInTheDocument();
});

test('A new image measurement failure is shown after an earlier successful export', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const files = captureProjectDownloadBytes();
  await studio.getByRole('button', { name: 'Export image', exact: true }).click();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['amazon-pulls-away-from-its-peers.png']);
  const ready = vi
    .spyOn(document.fonts, 'ready', 'get')
    .mockRejectedValue(new Error('Fonts unavailable'));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    ready.mockRestore();
    log.mockRestore();
  });
  await pressChoice(studio, 'Background', 'Transparent');
  const failure = image(studio).getByRole('alert');
  await expect
    .element(failure)
    .toHaveTextContent("The image couldn't be made.Try again, or export SVG.Try again");
  await expect
    .element(failure.getByText('Try again, or export SVG.', { exact: true }))
    .toBeVisible();
  await expect
    .element(failure.getByRole('button', { name: 'Try again', exact: true }))
    .toBeEnabled();
  ready.mockRestore();
  await failure.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['amazon-pulls-away-from-its-peers.png', 'amazon-pulls-away-from-its-peers.png']);
  const png = await createImageBitmap(new Blob([await files[1].bytes], { type: 'image/png' }));
  const canvas = document.createElement('canvas');
  canvas.width = png.width;
  canvas.height = png.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The browser has no 2D canvas context.');
  context.drawImage(png, 0, 0);
  expect(Array.from(context.getImageData(1, 1, 1, 1).data)).toEqual([0, 0, 0, 0]);
  png.close();
  await expect.element(failure).not.toBeInTheDocument();
});

test('A too-large refusal has no Try again and clears after choosing 2x', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await choose(studio, 'Size', 'Custom width');
  await pressChoice(studio, 'Scale', '3x');
  await expect
    .element(studio.getByRole('button', { name: 'Export image', exact: true }))
    .toBeEnabled();
  const failure = new Error('Font readiness failed');
  const ready = vi.spyOn(document.fonts, 'ready', 'get').mockRejectedValue(failure);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    ready.mockRestore();
    log.mockRestore();
  });
  await typeNumber(studio, 'Width', '4000');
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent("The image couldn't be made.Try again, or export SVG.Try again");
  await expect
    .element(studio.getByRole('button', { name: 'Export image', exact: true }))
    .toBeEnabled();
  ready.mockRestore();
  const files = captureProjectDownloadBytes();
  await studio.getByRole('button', { name: 'Export image', exact: true }).click();
  await expect
    .element(studio.getByRole('group', { name: 'Image', exact: true }).getByRole('status'))
    .toHaveTextContent('Too large at 3x.Choose 2x or smaller.');
  await expect
    .element(image(studio).getByRole('button', { name: 'Try again', exact: true }))
    .not.toBeInTheDocument();
  await pressChoice(studio, 'Scale', '2x');
  await expect.element(image(studio).getByRole('status')).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Export image', exact: true }))
    .toBeEnabled();
  expect(files).toEqual([]);
  expect(log.mock.calls).toEqual([['Image measurement failed.', failure]]);
});

test.each(['Scale', 'Format', 'Size'] as const)(
  'Changing %s clears an image export failure',
  async (control) => {
    const studio = await renderStudio({ hash: '#/publish' });
    failDownload();
    await studio.getByRole('button', { name: 'Export image', exact: true }).click();
    const failure = image(studio).getByRole('alert');
    await expect
      .element(failure)
      .toHaveTextContent("The image couldn't be made.Try again, or export SVG.Try again");
    if (control === 'Size') await choose(studio, 'Size', 'Phone');
    else await pressChoice(studio, control, control === 'Scale' ? '1x' : 'SVG');
    await expect.element(failure).not.toBeInTheDocument();
  },
);
