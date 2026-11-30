/** What the author sees when the library fails to open, a draft fails to move, or a screen throws. */

import { serializeProject } from '@openstudio/core/project';
import { expect, onTestFinished, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { titledChart } from '../test/chart-fixtures';
import { LEGACY_DRAFT_KEY, LIBRARY_MARKER_KEY } from '../test/legacy-storage';
import { seedLegacyDraft } from '../test/storage';
import { renderStudio } from '../test/studio';
import { RouteBoundary } from './RouteBoundary';

function silence(method: 'error' | 'warn') {
  const spy = vi.spyOn(console, method).mockImplementation(() => {});
  onTestFinished(() => spy.mockRestore());
  return spy;
}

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
    .element(studio.getByText('Your earlier draft could not be moved into the library'))
    .toBeVisible();
  await expect.element(studio.getByText('It is still saved. Reload to try again.')).toBeVisible();
  await expect.element(studio.getByRole('status')).not.toBeInTheDocument();
  expect(localStorage.getItem(LEGACY_DRAFT_KEY)).not.toBeNull();
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
});

async function renderCrashed(hash: string) {
  silence('error');
  location.hash = hash;
  onTestFinished(async () => {
    await cleanup();
    location.hash = '';
  });
  return render(
    <RouteBoundary>
      <Crashes />
    </RouteBoundary>,
  );
}

function Crashes(): never {
  throw new Error('render failed');
}

// No stored record or document makes a real screen throw while drawing, so the boundary is
// tested with a child that throws.
test('a route that throws shows the fallback with a way out that works', async () => {
  const page = await renderCrashed('#/new');

  await expect
    .element(page.getByRole('heading', { name: 'Something went wrong on this page' }))
    .toBeVisible();
  await expect
    .element(page.getByText('Your saved charts are safe. Go back to the library or reload.'))
    .toBeVisible();
  await expect.element(page.getByRole('button', { name: 'Reload', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Open library', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/');
});

test('on the library the fallback offers Reload only, since Open library would go nowhere', async () => {
  const page = await renderCrashed('#/');

  await expect.element(page.getByRole('button', { name: 'Reload', exact: true })).toBeVisible();
  await expect.element(page.getByRole('link', { name: 'Open library' })).not.toBeInTheDocument();
});
