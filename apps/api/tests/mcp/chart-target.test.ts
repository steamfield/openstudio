import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { ChartNotFoundError, StaleWriteError } from '@openstudio/library/errors';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import { createFileStore } from '../../src/file-store/file-store';
import { readLiveChart, resolveChartId, saveChart } from '../../src/mcp/chart-target';
import { mcpTestApp } from '../helpers/mcp-client';

test('resolves an explicit id and reads its project, revision and record', async () => {
  const { context, store } = mcpTestApp();
  const chart = chartFixture('chart-1');
  const meta = await store.put(chart);
  expect(resolveChartId({ id: 'chart-1' }, context)).toBe('chart-1');
  expect(await readLiveChart(context, 'chart-1')).toEqual({
    project: parseProject(chart.body),
    revision: meta.revision,
    record: { ...chart, meta },
  });
});

test.each([
  undefined,
  '',
  '../chart',
  'x'.repeat(65),
])('invalid or absent id is ChartNotFoundError: %s', (id) => {
  const { context } = mcpTestApp();
  expect(() => resolveChartId({ id }, context)).toThrow(ChartNotFoundError);
});

test('missing and trashed charts are ChartNotFoundError, including deletion at zero', async () => {
  const { context, store } = mcpTestApp();
  await expect(readLiveChart(context, 'missing')).rejects.toThrow(
    new ChartNotFoundError('missing'),
  );
  await store.put(chartFixture('chart-1'));
  await store.delete('chart-1', 0);
  await expect(readLiveChart(context, 'chart-1')).rejects.toThrow(
    new ChartNotFoundError('chart-1'),
  );
});

test('save derives metadata and refuses a stale revision without changing the chart', async () => {
  const { context, store } = mcpTestApp();
  const first = titledChart('First');
  const saved = await saveChart(context, 'chart-1', first, { expectedRevision: null });
  expect(saved).toEqual({
    ...deriveMeta('chart-1', serializeProject(first), null, 100),
    revision: 1,
  });
  const second = titledChart('Second');
  const revised = await saveChart(context, 'chart-1', second, { expectedRevision: 1 });
  expect(revised).toEqual({
    ...deriveMeta('chart-1', serializeProject(second), saved, 100),
    revision: 2,
  });
  const current = await store.get('chart-1');
  await expect(
    saveChart(context, 'chart-1', titledChart('Stale'), { expectedRevision: 1 }),
  ).rejects.toThrow(StaleWriteError);
  expect(await store.get('chart-1')).toEqual(current);
});

test('conditional save cannot update a trashed chart', async () => {
  const { context, store } = mcpTestApp();
  await saveChart(context, 'chart-1', titledChart('Live'), { expectedRevision: null });
  await store.delete('chart-1', 100);
  const trashed = await store.get('chart-1');
  await expect(
    saveChart(context, 'chart-1', titledChart('Changed'), {
      expectedRevision: trashed?.meta.revision ?? 0,
    }),
  ).rejects.toThrow(StaleWriteError);
  expect(await store.get('chart-1')).toEqual(trashed);
});

test('folder store derives its own metadata through the same save helper', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-mcp-save-'));
  const store = await createFileStore(folder, { now: () => 200 });
  try {
    const { context } = mcpTestApp({ store });
    const project = titledChart('Folder chart');
    const body = JSON.stringify(JSON.parse(serializeProject(project)), null, 2);
    const meta = await saveChart(context, 'folder-chart', project, { expectedRevision: null });
    expect(meta).toEqual({ ...deriveMeta('folder-chart', body, null, 200), revision: 1 });
    expect(await readLiveChart(context, 'folder-chart')).toEqual({
      project: parseProject(body),
      revision: 1,
      record: { meta, body },
    });
  } finally {
    await store.close();
    await rm(folder, { recursive: true, force: true });
  }
});
