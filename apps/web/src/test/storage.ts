import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { recordFor } from '@openstudio/library/chart-record';
import type { ThemeRecord } from '@openstudio/library/theme-types';
import { wrap } from 'idb';
import { onTestFinished, vi } from 'vitest';
import { LIBRARY_DB, openStore } from '../store/open-store';
import { openThemeStore, THEMES_DB } from '../store/open-theme-store';

const originalPut = IDBObjectStore.prototype.put;

/** Seeds the original draft key before mounting the app. */
export function seedLegacyDraft(raw: string): void {
  localStorage.setItem('openchart.studio.draft.v1', raw);
}

/** Makes the browser reject body writes with a quota error until restored. */
export function failChartWrites(): void {
  IDBObjectStore.prototype.put = function (this: IDBObjectStore, value, key) {
    if (this.name === 'bodies')
      throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
    return originalPut.call(this, value, key);
  };
  onTestFinished(restoreChartWrites);
}

/** Makes theme body, asset and setting writes fail with a quota error. */
export function failThemeWrites(): void {
  IDBObjectStore.prototype.put = function (this: IDBObjectStore, value, key) {
    if (['themeBodies', 'themeAssets', 'settings'].includes(this.name))
      throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
    return originalPut.call(this, value, key);
  };
  onTestFinished(restoreChartWrites);
}

/** Restores the browser's regular IndexedDB writes. */
export function restoreChartWrites(): void {
  IDBObjectStore.prototype.put = originalPut;
}

/** Stores an unreadable chart using the same store as the mounted app. */
export async function seedDamagedChart(raw: string, id = 'damaged-chart'): Promise<void> {
  const { store } = await openStore();
  await store.put({
    meta: {
      ...recordFor(newProject(revenueSpec), null, Date.now()),
      id,
      title: 'Damaged chart',
      status: 'damaged',
      statusReason: "This chart's file is damaged and cannot be opened here.",
      formatVersion: null,
      bytes: new TextEncoder().encode(raw).length,
    },
    body: raw,
  });
}

/**
 * Holds completion of chart writes and body reads until release, without keeping IndexedDB busy.
 * The real requests and commit run normally; only the complete event that resolves
 * idb's transaction.done waits. Readonly transactions that include bodies also wait;
 * metadata-only reads remain available.
 */
export async function holdChartWrites(): Promise<() => Promise<void>> {
  const originalTransaction = IDBDatabase.prototype.transaction;
  const released = Promise.withResolvers<void>();
  const completions: Promise<void>[] = [];
  let holding = true;
  const gate = vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(function (
    this: IDBDatabase,
    stores,
    mode,
    options,
  ) {
    const transaction = originalTransaction.call(this, stores, mode, options);
    if (this.name === LIBRARY_DB && transaction.objectStoreNames.contains('bodies')) {
      transaction.addEventListener('complete', (event) => {
        if (!holding) return;
        event.stopImmediatePropagation();
        completions.push(
          released.promise.then(() => {
            transaction.dispatchEvent(new Event('complete'));
          }),
        );
      });
    }
    return transaction;
  });
  const release = async () => {
    holding = false;
    gate.mockRestore();
    released.resolve();
    await Promise.all(completions);
  };
  onTestFinished(release);
  return release;
}

/** Seeds themes and their default through the same store as the mounted app. */
export async function seedThemes({
  stored = [],
  defaultId = null,
  assets = [],
}: {
  stored?: StudioTheme[];
  assets?: Uint8Array[];
  defaultId?: string | null;
}): Promise<void> {
  const { themes, themesUnavailableReason } = await openThemeStore();
  if (themesUnavailableReason !== null) throw new Error(themesUnavailableReason);
  for (const asset of assets) await themes.putAsset(new Blob([new Uint8Array(asset)]));
  for (const theme of stored) {
    await themes.put(
      {
        meta: {
          id: theme.id,
          name: theme.name,
          revision: 0,
          updatedAt: Date.now(),
          status: 'ok',
          assetIds: theme.fonts.map(({ assetId }) => assetId),
          editable: true,
        },
        body: JSON.stringify(theme),
      },
      { expectedRevision: null },
    );
  }
  await themes.setDefaultId(defaultId);
}

/** Seeds already-stored theme bodies, including damaged or newer records that put refuses. */
export async function seedRawThemes(records: ThemeRecord[], factory: IDBFactory): Promise<void> {
  const db = await wrap(factory.open(THEMES_DB));
  if (!db) throw new Error('The theme database did not open.');
  try {
    const tx = db.transaction(['themes', 'themeBodies'], 'readwrite');
    for (const { meta, body } of records) {
      await tx.objectStore('themes').put(meta);
      await tx.objectStore('themeBodies').put({ id: meta.id, body, storedAt: Date.now() });
    }
    await tx.done;
  } finally {
    db.close();
  }
}
