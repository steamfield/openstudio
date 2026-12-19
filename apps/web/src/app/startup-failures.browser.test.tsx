/** What the author sees when the library fails to open, a draft fails to move, or a screen throws. */

import { serializeProject } from '@openstudio/core/project';
import { titledChart } from '@openstudio/library/test/chart-fixtures';
import { deleteDB } from 'idb';
import { expect, onTestFinished, test, vi } from 'vitest';
import { page as browserPage } from 'vitest/browser';
import { cleanup, render } from 'vitest-browser-react/pure';
import { RecoveryScreen } from '../editor/RecoveryScreen';
import { LIBRARY_DB, LIBRARY_VERSION } from '../store/open-store';
import { LEGACY_DRAFT_KEY, LIBRARY_MARKER_KEY } from '../test/legacy-storage';
import { seedLegacyDraft, seedThemes } from '../test/storage';
import { renderStudio } from '../test/studio';
import { RouteBoundary, RouteFallback } from './RouteBoundary';
import { StoreProvider, useThemeStore } from './StoreProvider';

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
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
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

const UPDATED = 'OpenStudio was updated in another tab. Reload to keep saving.';

test.each(['openstudio', 'openstudio-themes'])(
  'upgrading %s shows a standing notice in the editor and library',
  async (name) => {
    const studio = await renderStudio();
    await expect.element(studio.getByText(UPDATED, { exact: true })).not.toBeInTheDocument();
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(name, name === LIBRARY_DB ? LIBRARY_VERSION + 1 : 2);
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
    await expect.element(studio.getByText(UPDATED, { exact: true })).toBeVisible();
    await expect
      .element(studio.getByRole('status').filter({ hasText: UPDATED }))
      .not.toBeInTheDocument();
    const canvas = await studio.getByRole('main', { name: 'Canvas', exact: true }).findElement();
    const inspector = await studio
      .getByRole('complementary', { name: 'Inspector', exact: true })
      .findElement();
    expect(canvas.getBoundingClientRect().bottom).toBeLessThanOrEqual(900);
    expect(inspector.getBoundingClientRect().bottom).toBeLessThanOrEqual(900);
    expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(900);
    expect(
      (await studio.getByText(UPDATED, { exact: true }).findElement()).getBoundingClientRect().left,
    ).toBeGreaterThanOrEqual(16);
    await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
    await expect
      .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
      .toBeVisible();
    await expect.element(studio.getByText(UPDATED, { exact: true })).toBeVisible();
    expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(900);
  },
);

test('a fresh app has no notice after a prior app was upgraded and its databases were deleted', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('openstudio-themes', 2);
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
    request.onerror = () => reject(request.error);
  });
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Application notice', exact: true })
        .getByText(UPDATED, { exact: true }),
    )
    .toBeVisible();
  await cleanup();
  await Promise.all([deleteDB('openstudio'), deleteDB('openstudio-themes')]);
  const fresh = await renderStudio({ hash: '#/' });
  await expect
    .element(fresh.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  await expect
    .element(fresh.getByRole('region', { name: 'Application notice', exact: true }))
    .not.toBeInTheDocument();
});

function ThemeStoreReader() {
  const { themes, themesUnavailableReason } = useThemeStore();
  return (
    <p>
      {themes.kind}: {themesUnavailableReason ?? 'Themes are saved'}
    </p>
  );
}

test.each([false, true])(
  'the theme hook exposes the active store and its fallback reason (unavailable: %s)',
  async (unavailable) => {
    onTestFinished(async () => {
      await cleanup();
      vi.restoreAllMocks();
      await Promise.all([deleteDB('openstudio'), deleteDB('openstudio-themes')]);
      localStorage.clear();
    });
    await Promise.all([deleteDB('openstudio'), deleteDB('openstudio-themes')]);
    if (unavailable) {
      silence('warn');
      const original = IDBFactory.prototype.open;
      vi.spyOn(IDBFactory.prototype, 'open').mockImplementation(function (
        this: IDBFactory,
        name,
        version,
      ) {
        if (name === 'openstudio-themes') throw new DOMException('Denied', 'SecurityError');
        return original.call(this, name, version);
      });
    }
    const studio = await render(
      <StoreProvider>
        <ThemeStoreReader />
      </StoreProvider>,
    );
    await expect
      .element(
        studio.getByText(
          unavailable
            ? 'memory: This browser is not keeping themes. Export themes to save them.'
            : 'indexeddb: Themes are saved',
          { exact: true },
        ),
      )
      .toBeVisible();
  },
);

test('seeding themes refuses temporary storage with the fallback reason', async () => {
  silence('warn');
  const original = IDBFactory.prototype.open;
  vi.spyOn(IDBFactory.prototype, 'open').mockImplementation(function (
    this: IDBFactory,
    name,
    version,
  ) {
    if (name === 'openstudio-themes') throw new DOMException('Denied', 'SecurityError');
    return original.call(this, name, version);
  });
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  await expect(seedThemes({ defaultId: 'wire' })).rejects.toThrow(
    'This browser is not keeping themes. Export themes to save them.',
  );
});

test.each(['route', 'editor'] as const)(
  '%s recovery fits below an updated-in-another-tab banner',
  async (screen) => {
    onTestFinished(async () => {
      await cleanup();
      await Promise.all([deleteDB('openstudio'), deleteDB('openstudio-themes')]);
      localStorage.clear();
    });
    await Promise.all([deleteDB('openstudio'), deleteDB('openstudio-themes')]);
    await browserPage.viewport(1280, 900);
    const page = await render(
      <StoreProvider>
        {screen === 'route' ? (
          <RouteFallback />
        ) : (
          <RecoveryScreen
            location={{ kind: 'browser' }}
            message=""
            onDownloadDraft={() => {}}
            onRestart={() => {}}
          />
        )}
      </StoreProvider>,
    );
    const primary = page.getByRole('button', {
      name: screen === 'route' ? 'Reload' : 'Download saved chart',
      exact: true,
    });
    await expect.element(primary).toBeVisible();
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('openstudio-themes', 2);
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
    await expect.element(page.getByText(UPDATED, { exact: true })).toBeVisible();
    const action = await primary.findElement();
    expect(action.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
    const content = action.closest('main')?.parentElement;
    if (!content) throw new Error('Recovery screen has no scroll container.');
    expect(content.scrollHeight).toBeLessThanOrEqual(content.clientHeight);
  },
);
