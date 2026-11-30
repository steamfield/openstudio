/** A failed export shows one danger notice with a fixed sentence, then a later export recovers. */

import { expect, test, vi } from 'vitest';
import { captureProjectDownload } from '../test/document-menu';
import { renderStudio } from '../test/studio';

test('a download the browser refuses shows a danger notice without the raw error, and the next export succeeds', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementationOnce(() => {
    throw new DOMException('Blocked by the sandbox', 'SecurityError');
  });
  const exportButton = studio
    .getByRole('group', { name: 'Export', exact: true })
    .getByRole('button', { name: 'Export', exact: true });
  await exportButton.click();

  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(notice.getByRole('alert'))
    .toHaveTextContent('The export could not be made. Switch to preview and try again.');
  await expect.element(notice).not.toHaveTextContent('Blocked by the sandbox');
  expect(log.mock.calls).toEqual([['Export failed.', expect.any(DOMException)]]);

  click.mockRestore();
  const files = captureProjectDownload();
  await exportButton.click();
  await expect.poll(() => files.map(({ name }) => name)).toEqual(['openchart.svg']);
  await expect.element(notice.getByText('Your SVG export is ready.')).toBeVisible();
  log.mockRestore();
});
