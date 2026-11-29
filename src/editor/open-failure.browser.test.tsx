/** A chart the browser cannot read returns to the library with a fixed sentence and one log. */

import { expect, onTestFinished, test, vi } from 'vitest';
import { SAMPLE_TITLE } from '../test/document-menu';
import { renderStudio } from '../test/studio';

test('a chart that cannot be read shows a fixed sentence on the library, not the browser error', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const read = vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(() => {
    throw new DOMException('Disk image is malformed', 'UnknownError');
  });
  onTestFinished(() => {
    read.mockRestore();
    log.mockRestore();
  });

  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();

  await expect
    .element(
      studio.getByText(
        'This browser could not open the chart. This browser could not use its chart storage. Reload the page and try again.',
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(log).toHaveBeenCalledTimes(1);
});
