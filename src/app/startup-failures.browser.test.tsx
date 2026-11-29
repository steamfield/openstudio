/** What the author sees when the library fails to open, a draft fails to move, or a screen throws. */

import { expect, onTestFinished, test, vi } from 'vitest';
import { render } from 'vitest-browser-react/pure';
import { announceLibraryChange } from '../charts/library-events';
import { serializeProject } from '../core/project';
import { openStore } from '../store/open-store';
import { titledChart } from '../test/chart-fixtures';
import { LEGACY_DRAFT_KEY, LIBRARY_MARKER_KEY } from '../test/legacy-storage';
import { seedLegacyDraft } from '../test/storage';
import { renderStudio } from '../test/studio';
import { App } from './App';

function silence(method: 'error' | 'warn') {
  const spy = vi.spyOn(console, method).mockImplementation(() => {});
  onTestFinished(() => spy.mockRestore());
  return spy;
}

test('a library that cannot be opened shows a full-page message, not a blank page', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await studio.unmount();
  const log = silence('error');
  // The clock is the one startup dependency bootstrapLibrary does not guard.
  vi.spyOn(Date, 'now').mockImplementationOnce(() => {
    throw new Error('The clock is unavailable.');
  });
  onTestFinished(() => {
    vi.restoreAllMocks();
  });

  const app = await render(<App />);

  await expect
    .element(app.getByText('Your charts could not be opened. Reload the page to try again.'))
    .toBeVisible();
  await expect.element(app.getByRole('button', { name: 'Reload', exact: true })).toBeVisible();
  expect(
    log.mock.calls.filter(([message]) => message === 'Could not open the chart library.'),
  ).toHaveLength(1);
});

test('a draft that cannot be moved into the library shows a warning and keeps the library usable', async () => {
  silence('warn');
  seedLegacyDraft(serializeProject(titledChart('Old draft')));
  const original = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    key: string,
    value: string,
  ) {
    if (key === LIBRARY_MARKER_KEY) throw new DOMException('Denied', 'SecurityError');
    original.call(this, key, value);
  });
  onTestFinished(() => {
    vi.restoreAllMocks();
  });

  const studio = await renderStudio({ hash: '#/' });

  await expect
    .element(
      studio.getByText(
        'Your earlier draft could not be moved into the library. It is still saved; reload to try again.',
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(localStorage.getItem(LEGACY_DRAFT_KEY)).not.toBeNull();
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
});

test('a library entry the screen cannot draw shows the route fallback, and leaving the route resets it', async () => {
  const studio = await renderStudio({ hash: '#/' });
  silence('error');
  const { store } = await openStore();
  const [stored] = await store.list();
  if (!stored) throw new Error('Expected the seeded chart in the library.');
  // An entry another build wrote with no title.
  await store.put(
    {
      meta: { ...stored, id: 'untitled-entry', title: undefined as unknown as string },
      body: '{}',
    },
    { expectedRevision: null },
  );

  announceLibraryChange('untitled-entry');

  await expect
    .element(studio.getByRole('heading', { name: 'Something went wrong on this page' }))
    .toBeVisible();
  await expect
    .element(studio.getByText('Your saved charts are safe. Go back to the library or reload.'))
    .toBeVisible();
  await expect
    .element(studio.getByRole('link', { name: 'Open library', exact: true }))
    .toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Reload', exact: true })).toBeVisible();

  location.hash = '#/new';
  await expect
    .element(studio.getByRole('heading', { name: 'Paste a table or drop a file' }))
    .toBeInTheDocument();
});
