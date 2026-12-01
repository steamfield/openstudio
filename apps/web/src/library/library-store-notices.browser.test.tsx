/** How the library words and places notices about its storage: standing conditions and failures. */

import { expect, onTestFinished, test, vi } from 'vitest';
import { render } from 'vitest-browser-react/pure';
import { App } from '../app/App';
import { announceLibraryChange } from '../charts/library-events';
import { openStore } from '../store/open-store';
import { captureProjectDownload, SAMPLE_TITLE } from '../test/document-menu';
import { renderStudio } from '../test/studio';

test('a browser that cannot keep charts shows a banner that is not announced as an alert', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await studio.unmount();
  vi.stubGlobal('indexedDB', undefined);
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  onTestFinished(() => warn.mockRestore());

  const library = await render(<App />);

  await expect
    .element(library.getByText('This browser is not keeping charts', { exact: true }))
    .toBeVisible();
  await expect
    .element(library.getByText('Download projects to save your work.', { exact: true }))
    .toBeVisible();
  await expect.element(library.getByRole('alert')).not.toBeInTheDocument();
  await expect.element(library.getByRole('status')).not.toBeInTheDocument();
});

test('a failed list refresh replaces an earlier action failure instead of adding a second notice', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const { store } = await openStore();
  const [stored] = await store.list();
  if (!stored) throw new Error('Expected the seeded chart in the library.');
  await store.delete(stored.id, Date.now());
  captureProjectDownload();
  await studio.getByRole('button', { name: `Actions for ${SAMPLE_TITLE}`, exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Download project', exact: true }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      'Could not download the chart. This chart is no longer in this browser. Refresh the list.',
    );

  vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementationOnce(() => {
    throw new DOMException('Could not read the library', 'UnknownError');
  });
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  announceLibraryChange(stored.id);

  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      'Could not load your chartsChart storage is not working. Reload the page and try again.Try again',
    );
  expect(
    log.mock.calls.filter(([message]) => message === 'Could not load the chart library.'),
  ).toHaveLength(1);
});
