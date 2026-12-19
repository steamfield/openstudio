/** Embed exports that are busy, cancelled or failing: disabled actions, failed fetches and renders, and retries. */
import { newProject } from '@openstudio/core/project';
import { expect, onTestFinished, test, vi } from 'vitest';
import { embedAssetURL } from '../../editor/commands/embed-download';
import { captureProjectDownloadBytes, RENDERED_DOWNLOAD } from '../../test/document-menu';
import { renderStudio } from '../../test/studio';
import { chart, download, embed } from './EmbedSection.test-support';

test('Making the embed folder disables every export action, across leaving Publish, until the zip lands', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const image = studio.getByRole('button', { name: 'Export image', exact: true });
  const local = embed(studio).getByRole('button', { name: 'Test locally', exact: true });
  await expect.element(download(studio)).toBeEnabled();
  const original = window.fetch.bind(window);
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const network = vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    if (String(input) === embedAssetURL('files.json')) await pending;
    return original(input, init);
  });
  onTestFinished(() => {
    release();
    network.mockRestore();
  });
  const files = captureProjectDownloadBytes();
  await download(studio).click();
  await expect
    .element(embed(studio).getByRole('button', { name: 'Making embed…', exact: true }))
    .toBeDisabled();
  await expect.element(local).toBeDisabled();
  await expect
    .element(studio.getByRole('button', { name: 'Exporting…', exact: true }))
    .toBeDisabled();
  await studio
    .getByRole('navigation', { name: 'Steps' })
    .getByRole('link', { name: 'Visualize', exact: true })
    .click();
  await studio
    .getByRole('navigation', { name: 'Steps' })
    .getByRole('link', { name: /^Publish/ })
    .click();
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await expect.element(download(studio)).toBeDisabled();
  expect(files).toEqual([]);
  release();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['rates-growth.zip']);
  await expect.element(download(studio)).toBeEnabled();
  await expect.element(local).toBeEnabled();
  await expect.element(image).toBeEnabled();
});

test('An image export disables both embed actions until the image lands', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const image = studio.getByRole('button', { name: 'Export image', exact: true });
  const local = embed(studio).getByRole('button', { name: 'Test locally', exact: true });
  await expect.element(download(studio)).toBeEnabled();
  await expect.element(local).toBeEnabled();
  const files = captureProjectDownloadBytes();
  let finishImage = () => {};
  const readyPromise = new Promise<FontFaceSet>((resolve) => {
    finishImage = () => resolve(document.fonts);
  });
  const ready = vi.spyOn(document.fonts, 'ready', 'get').mockReturnValue(readyPromise);
  onTestFinished(() => {
    finishImage();
    ready.mockRestore();
  });
  await image.click();
  await expect.element(download(studio)).toBeDisabled();
  await expect.element(local).toBeDisabled();
  finishImage();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['rates-growth.png']);
  await expect.element(download(studio)).toBeEnabled();
  await expect.element(local).toBeEnabled();
});

test('A manifest 404 shows one embed failure, no partial zip, and permits retry', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const files = captureProjectDownloadBytes();
  const fetchOriginal = window.fetch.bind(window);
  const network = vi
    .spyOn(window, 'fetch')
    .mockImplementation((input, init) =>
      String(input) === embedAssetURL('files.json')
        ? Promise.resolve(new Response('', { status: 404 }))
        : fetchOriginal(input, init),
    );
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    network.mockRestore();
    log.mockRestore();
  });
  await download(studio).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent("The embed couldn't be made.Try again.Try again");
  expect(log.mock.calls).toEqual([
    [
      'Embed export failed.',
      new Error(`Could not fetch ${embedAssetURL('files.json')}.`, {
        cause: new Error('HTTP 404'),
      }),
    ],
  ]);
  expect(files).toEqual([]);
  network.mockRestore();
  await download(studio).click();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['rates-growth.zip']);
});

test('A failed fallback render logs its path once and downloads no partial embed', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Export image', exact: true }))
    .toBeEnabled();
  const files = captureProjectDownloadBytes();
  const failure = new Error('Font readiness failed');
  const ready = vi
    .spyOn(document.fonts, 'ready', 'get')
    .mockImplementation(() => Promise.reject(failure));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    ready.mockRestore();
    log.mockRestore();
  });
  await download(studio).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent("The embed couldn't be made.Try again.Try again");
  expect(log.mock.calls).toEqual([
    ['Embed export failed.', new Error('Could not render fallback.png.', { cause: failure })],
  ]);
  expect(files).toEqual([]);
  await expect.element(download(studio)).toBeEnabled();
});

test('Leaving the chart cancels a pending download without a later zip or error notice', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const original = window.fetch.bind(window);
  let release = () => {};
  let signal: AbortSignal | null | undefined;
  let finished = false;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const network = vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    if (String(input) === embedAssetURL('files.json')) {
      signal = init?.signal;
      await gate;
      try {
        return await original(input, init);
      } finally {
        finished = true;
      }
    }
    return original(input, init);
  });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    release();
    network.mockRestore();
    log.mockRestore();
  });
  const files = captureProjectDownloadBytes();
  await download(studio).click();
  await expect.poll(() => signal !== undefined).toBe(true);
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect.poll(() => signal?.aborted).toBe(true);
  release();
  await expect.poll(() => finished).toBe(true);
  expect(files).toEqual([]);
  expect(log.mock.calls).toEqual([]);
});

for (const body of ['json', 'arrayBuffer'] as const) {
  test(`An asset ${body} failure reports its URL and produces no zip`, async () => {
    const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
    await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
    const original = window.fetch.bind(window);
    const path = embedAssetURL(body === 'json' ? 'files.json' : 'runtime/runtime.js');
    const failure = new Error('Response body disconnected');
    const network = vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
      if (String(input) !== path) return original(input, init);
      const response = await original(input, init);
      vi.spyOn(response, body).mockRejectedValue(failure);
      return response;
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    onTestFinished(() => {
      network.mockRestore();
      log.mockRestore();
    });
    const files = captureProjectDownloadBytes();
    await download(studio).click();
    await expect
      .element(studio.getByRole('alert'))
      .toHaveTextContent("The embed couldn't be made.Try again.Try again");
    expect(log.mock.calls).toEqual([
      ['Embed export failed.', new Error(`Could not fetch ${path}.`, { cause: failure })],
    ]);
    expect(files).toEqual([]);
  });
}
