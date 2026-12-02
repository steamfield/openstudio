import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from '@hono/zod-openapi';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { ChartNotFoundError, StaleWriteError } from '@openstudio/library/errors';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import type { ChartMeta } from '@openstudio/library/types';
import { createFileStore } from '../../src/file-store/file-store';
import { readLiveChart, resolveChartId, saveChart } from '../../src/mcp/chart-target';
import { textResult } from '../../src/mcp/results';
import { type McpTool, runTool } from '../../src/mcp/run';
import { mcpClient, mcpTestApp } from '../helpers/mcp-client';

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

test.each([
  'memory',
  'folder',
] as const)('%s tool records capture read and saved revisions and reset between calls', async (kind) => {
  const folder = kind === 'folder' ? await mkdtemp(join(tmpdir(), 'openstudio-mcp-record-')) : null;
  const fileStore = folder ? await createFileStore(folder, { now: () => 100 }) : undefined;
  try {
    const { context, records } = mcpTestApp({ store: fileStore });
    await saveChart(context, 'chart-1', titledChart('First'), { expectedRevision: null });
    const tool: McpTool = {
      name: 'edit',
      description: 'Edit a chart.',
      inputSchema: z.strictObject({}),
      async handler(_input, context) {
        const { revision } = await readLiveChart(context, 'chart-1');
        await saveChart(context, 'chart-1', titledChart('Second'), { expectedRevision: revision });
        return textResult('Saved');
      },
    };
    expect(await runTool(tool, {}, context)).toEqual(textResult('Saved'));
    expect(
      await runTool(
        { ...tool, handler: async () => textResult('Unrelated') },
        { id: 'not-read' },
        context,
      ),
    ).toEqual(textResult('Unrelated'));
    const common = {
      level: 'info',
      time: expect.any(String),
      msg: 'mcp.tool',
      event: 'mcp.tool',
      tool: 'edit',
      client: 'An agent',
      outcome: 'ok',
      durationMs: expect.any(Number),
      imageBytes: 0,
    };
    expect(records).toEqual([
      { ...common, chartId: 'chart-1', revisionBefore: 1, revisionAfter: 2, resultChars: 5 },
      { ...common, chartId: null, revisionBefore: null, revisionAfter: null, resultChars: 9 },
    ]);
  } finally {
    await fileStore?.close();
    if (folder) await rm(folder, { recursive: true, force: true });
  }
});

test.each([
  'modern',
  'legacy',
] as const)('%s client defaults create distinct chart ids', async (era) => {
  const { client, context, store } = await mcpClient({ era });
  try {
    const projects = [titledChart('First'), titledChart('Second')];
    const saved: ChartMeta[] = [];
    for (const project of projects) {
      saved.push(await saveChart(context, context.newId(), project, { expectedRevision: null }));
    }
    expect(saved).toEqual(
      projects.map((project, index) => ({
        ...deriveMeta(`chart-${index + 1}`, serializeProject(project), null, 100),
        revision: 1,
      })),
    );
    expect(await Promise.all(['chart-1', 'chart-2'].map((id) => store.get(id)))).toEqual(
      projects.map((project, index) => ({ meta: saved[index], body: serializeProject(project) })),
    );
  } finally {
    await client.close();
  }
});

test('client forwards an injected store, clock and id factory', async () => {
  const store = createMemoryStore();
  const { app, client, context } = await mcpClient({
    era: 'modern',
    store,
    now: () => 200,
    newId: () => 'provided',
  });
  try {
    const project = titledChart('Injected');
    const body = serializeProject(project);
    const meta = { ...deriveMeta('provided', body, null, 200), revision: 1 };
    expect(await saveChart(context, context.newId(), project, { expectedRevision: null })).toEqual(
      meta,
    );
    expect(await store.get('provided')).toEqual({ meta, body });
    const response = await app.request('/_studio/v1/charts/provided', {
      headers: { host: '127.0.0.1', 'x-openstudio-token': 'test-token' },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ meta, body });
  } finally {
    await client.close();
  }
});

test('a 100 KB agent id has a bounded refusal through the SDK', async () => {
  const { client } = await mcpClient({ era: 'modern' });
  try {
    const result = await client.callTool({
      name: 'read_chart',
      arguments: { id: 'x'.repeat(100_000) },
    });
    expect({ content: result.content, isError: result.isError }).toEqual({
      ...textResult(`There is no chart ${'x'.repeat(80)}….`),
      isError: true,
    });
  } finally {
    await client.close();
  }
});
