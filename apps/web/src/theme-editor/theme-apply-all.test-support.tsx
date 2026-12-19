/** Shared helpers for the apply-to-all-charts theme browser tests: chart records, the confirm and result lookups and the paused chart read. */

import { applyOperation } from '@openstudio/core/operations/apply';
import type { StudioProject } from '@openstudio/core/project';
import { chartProject } from '@openstudio/core/test/generate/charts';
import type { StudioTheme } from '@openstudio/core/theme/types';
import type { ChartRecord, ChartStore } from '@openstudio/library/types';
import { expect } from 'vitest';
import { createChartSession, openChart } from '../charts/chart-session';
import type { renderStudio } from '../test/studio';
import { herald } from '../test/theme-editor';

export type Studio = Awaited<ReturnType<typeof renderStudio>>;

export const changed: StudioTheme = {
  ...herald,
  config: { ...herald.config, colors: { ...herald.config.colors, background: '#f0e0d0' } },
};

export function named(title: string, theme = herald): StudioProject {
  return chartProject('column', { title, theme, refine: 0 });
}

export async function records(store: ChartStore): Promise<ChartRecord[]> {
  return Promise.all(
    (await store.list()).map(async ({ id }) => {
      const record = await store.get(id);
      if (!record) throw new Error(`Missing chart ${id}`);
      return record;
    }),
  );
}

export async function confirm(studio: Studio, name: string, count: number) {
  await studio.getByRole('button', { name: 'Apply to all charts', exact: true }).click();
  const dialog = studio.getByRole('dialog', {
    name: `Apply ${name} to ${count} ${count === 1 ? 'chart' : 'charts'}?`,
    exact: true,
  });
  await expect
    .poll(async () => (await dialog.findElement()).textContent)
    .toBe(
      `Apply ${name} to ${count} ${count === 1 ? 'chart' : 'charts'}?The theme replaces custom chart colors. Charts open in another tab are skipped. This can’t be undone from the chart.CancelApply to charts`,
    );
  await expect.element(dialog.getByRole('button', { name: 'Cancel', exact: true })).toHaveFocus();
  return dialog;
}

export async function result(studio: Studio, text: string) {
  await expect
    .poll(
      async () =>
        (
          await studio
            .getByRole('region', { name: 'Theme application results', exact: true })
            .findElement()
        ).textContent,
    )
    .toBe(text);
  await expect
    .element(studio.getByRole('region', { name: 'Theme application results', exact: true }))
    .toHaveFocus();
}

export async function saveChartTheme(store: ChartStore, id: string, theme: StudioTheme) {
  const opened = await openChart(store, id);
  if (opened.status !== 'ready') throw new Error('The chart is not readable');
  const applied = applyOperation(
    opened.project,
    { name: 'theme.apply', input: { theme } },
    { now: Date.now, newId: () => crypto.randomUUID() },
  );
  if (!applied.ok) throw new Error(applied.message);
  const saved = await createChartSession(
    store,
    opened,
    { now: Date.now },
    { kind: 'browser' },
  ).save(applied.project);
  expect(saved.status).toBe('saved');
  const record = await store.get(id);
  if (!record) throw new Error('The updated chart is missing');
  return record;
}
