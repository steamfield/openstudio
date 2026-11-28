import { onTestFinished } from 'vitest';
import { recordFor } from '../charts/chart-record';
import { newProject } from '../core/project';
import { revenueSpec } from '../patterns';
import { openStore } from '../store/open-store';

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
