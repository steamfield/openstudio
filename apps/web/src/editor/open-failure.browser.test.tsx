/** A chart the browser cannot read returns to the library with a fixed sentence and one log. */

import { StoreUnavailableError } from '@openstudio/library/errors';
import { expect, onTestFinished, test, vi } from 'vitest';
import { SAMPLE_TITLE } from '../test/document-menu';
import { renderStudio } from '../test/studio';

test('a chart that cannot be read shows a fixed sentence on the library, not the browser error', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const original = IDBObjectStore.prototype.get;
  const read = vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (
    this: IDBObjectStore,
    key,
  ) {
    if (this.name === 'bodies') throw new DOMException('Disk image is malformed', 'UnknownError');
    return original.call(this, key);
  });
  onTestFinished(() => {
    read.mockRestore();
    log.mockRestore();
  });

  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();

  await expect
    .element(
      studio.getByText(
        'The chart could not be opened. Chart storage is not working. Reload the page and try again.',
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(log.mock.calls).toEqual([
    ['Could not open the chart.', expect.any(StoreUnavailableError)],
  ]);
});
