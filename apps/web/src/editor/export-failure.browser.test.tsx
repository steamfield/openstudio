/** A failed export shows one danger notice with a fixed sentence, then a later export recovers. */

import { expect, onTestFinished, test, vi } from 'vitest';
import { openPublishedData } from '../test/data-step';
import { captureProjectDownload, RENDERED_DOWNLOAD } from '../test/document-menu';
import { renderStudio } from '../test/studio';

test('a download the browser refuses shows a danger notice without the raw error, and the next export succeeds', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementationOnce(() => {
    throw new DOMException('Blocked by the sandbox', 'SecurityError');
  });
  const exportButton = studio
    .getByRole('group', { name: 'Image export', exact: true })
    .getByRole('button', { name: 'Export image', exact: true });
  await exportButton.click();

  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  // The image is drawn before the browser refuses it, so this waits as long as a download does.
  await expect
    .element(
      studio.getByRole('group', { name: 'Image', exact: true }).getByRole('alert'),
      RENDERED_DOWNLOAD,
    )
    .toHaveTextContent("The image couldn't be made.Try again, or export SVG.Try again");
  await expect
    .element(studio.getByRole('group', { name: 'Image', exact: true }).getByRole('alert'))
    .not.toHaveTextContent('Blocked by the sandbox');
  expect(log.mock.calls).toEqual([['Export failed.', expect.any(DOMException)]]);

  click.mockRestore();
  const files = captureProjectDownload();
  await exportButton.click();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['amazon-pulls-away-from-its-peers.png']);
  await expect.element(notice.getByText('Your PNG export is ready.')).toBeVisible();
  log.mockRestore();
});

test('a refused data download reports one failure and a later download succeeds', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const failure = new DOMException('Data download blocked', 'SecurityError');
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementationOnce(() => {
    throw failure;
  });
  onTestFinished(() => {
    click.mockRestore();
    log.mockRestore();
  });
  await openPublishedData(studio);
  const button = studio.getByRole('button', { name: 'Download data', exact: true });
  await button.click();
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(studio.getByRole('group', { name: 'Published data', exact: true }).getByRole('alert'))
    .toHaveTextContent('The data could not be downloaded.Try again.Try again');
  expect(log.mock.calls).toEqual([['Data download failed.', failure]]);
  await expect
    .element(notice.getByText('Your CSV export is ready.', { exact: true }))
    .not.toBeInTheDocument();
  click.mockRestore();
  const files = captureProjectDownload();
  await button.click();
  await expect
    .poll(() => files.map(({ name }) => name))
    .toEqual(['amazon-pulls-away-from-its-peers.csv']);
  await expect
    .element(notice.getByText('Your CSV export is ready.', { exact: true }))
    .toBeVisible();
});
