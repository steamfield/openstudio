/** Covers duplicate_chart copies: the whole pinned project under a new id, an edited alternate, events and races. */
import { afterEach, expect, test } from 'bun:test';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import type { ChartEvent } from '@openstudio/library/events';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createFileStore, type FileStore } from '../../src/file-store/file-store';
import { saveChart } from '../../src/mcp/chart-target';
import { textResult, writeResult } from '../../src/mcp/results';
import { mcpClient } from '../helpers/mcp-client';
import { textOf } from '../helpers/mcp-results';
import { tempFolder } from '../helpers/temp-folder';
import { clean } from './change-tools.test-support';
import { branchAssignment, PRIVATE_TEXT, sourceLines } from './duplicate-chart.test-support';
import { attachedChoropleth, cleanups, STATES_CSV, stored, workspace } from './map.test-support';
import { estimate, starterWarning } from './receipt.test-support';

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const copyIds = () => {
  let next = 0;
  return () => `copy-${++next}`;
};

test('the copy log starts a fresh revision history for its own ID', async () => {
  const { client, context, records } = await mcpClient({ era: 'modern', newId: copyIds() });
  try {
    const project = branchAssignment();
    await saveChart(context, 'source', project, { expectedRevision: null });
    await saveChart(context, 'source', project, { expectedRevision: 1 });
    await client.callTool({
      name: 'duplicate_chart',
      arguments: { id: 'source', revision: 2, image: false },
    });
    expect(
      records
        .filter((record) => record.tool === 'duplicate_chart')
        .map(({ chartId, revisionBefore, revisionAfter, outcome }) => ({
          chartId,
          revisionBefore,
          revisionAfter,
          outcome,
        })),
    ).toEqual([{ chartId: 'copy-1', revisionBefore: null, revisionAfter: 1, outcome: 'ok' }]);
  } finally {
    await client.close();
  }
});

test.each(['modern', 'legacy'] as const)(
  '%s copies the whole pinned chart under a new id and leaves the source as it was',
  async (era) => {
    const { client, context, store } = await mcpClient({ era, newId: copyIds() });
    try {
      const project = branchAssignment();
      await saveChart(context, 'source', project, { expectedRevision: null });
      const before = await store.get('source');
      if (!before) throw new Error('Missing source');
      const result = await client.callTool({
        name: 'duplicate_chart',
        arguments: { id: 'source', revision: 1, image: false },
      });
      const view = (ticks: string, position: string) =>
        [
          'title: "What does your data show?"; 1 line',
          `x axis: ${ticks}`,
          'y axis: "Central", "Valley", "Lake"',
          'Series "Central" #1c5d87: 1 marks; labels 1 drawn, 0 hidden',
          'Series "Valley" #d4d4d8: 1 marks; labels 1 drawn, 0 hidden',
          'Series "Lake" #d4d4d8: 1 marks; labels 1 drawn, 0 hidden',
          'Legend: none',
          `Annotation 0: "2,000 ahead"; ${position}, 72 x 17 px`,
          starterWarning,
        ].join('\n');
      expect(clean(result)).toEqual(
        textResult(
          'Duplicated chart source at revision 1. The source was not changed, and later edits to it are not in the copy.',
          'Source chart: source',
          'Source revision: 1',
          'Source editor: http://127.0.0.1/#/chart/source',
          'Chart: copy-1',
          'Revision: 1',
          'Editor: http://127.0.0.1/#/chart/copy-1',
          'File: /tmp/example/charts/copy-1.studio.json',
          estimate +
            '\nBar chart showing What does your data show? with 3 series (Central, Valley, Lake) (3 data points)',
          `chart (768 x 480 px)\n${view('"0", "2k", "4k", "6k", "8k"', 'x 648, y 192')}`,
          'phone (320 x 400 px)\n' +
            view('"0", "5k"', 'x 226, y 220') +
            '\nCheck warning note.overlap: The note “2,000 ahead” covers a mark. Move the note or shorten it.; path /annotations/0',
        ),
      );
      expect(PRIVATE_TEXT.filter((text) => textOf(result).includes(text))).toEqual([]);
      expect(await store.get('source')).toEqual(before);
      expect(await store.get('copy-1')).toEqual({
        meta: { ...before.meta, id: 'copy-1' },
        body: before.body,
      });
      expect((await store.list()).map(({ id }) => id).sort()).toEqual(['copy-1', 'source']);
    } finally {
      await client.close();
    }
  },
);

test.each(['modern', 'legacy'] as const)(
  '%s saves a headline alternate as a copy and names only the operations in its receipt',
  async (era) => {
    const { client, context, store } = await mcpClient({ era, newId: copyIds() });
    try {
      const project = branchAssignment();
      await saveChart(context, 'source', project, { expectedRevision: null });
      const before = await store.get('source');
      const rename = {
        name: 'document.rename',
        input: { title: 'Central draws the most visits' },
      } as const;
      const renamed = applyOperation(project, rename, context);
      if (!renamed.ok) throw new Error(renamed.message);
      const result = await client.callTool({
        name: 'duplicate_chart',
        arguments: { id: 'source', revision: 1, operations: [rename], image: false },
      });
      expect(clean(result)).toEqual(
        await writeResult(context, {
          id: 'copy-1',
          revision: 1,
          labels: sourceLines('source', 1, 'document.rename'),
          project: renamed.project,
        }),
      );
      expect(await store.get('source')).toEqual(before);
      const copy = await store.get('copy-1');
      expect(copy?.body).toBe(serializeProject(renamed.project));
      expect(copy?.meta.title).toBe('Central draws the most visits');
    } finally {
      await client.close();
    }
  },
);

/** A file store over a temporary folder, its chart events and an MCP client over it. */
async function fileWorkspace() {
  const store = (await createFileStore(tempFolder('openstudio-mcp-duplicate-'), {
    now: () => 100,
  })) as FileStore;
  const fixture = await mcpClient({ era: 'modern', store, newId: copyIds() });
  const events: ChartEvent[] = [];
  const stop = store.subscribe((event) => events.push(event));
  cleanups.push(async () => {
    stop();
    await fixture.client.close();
    await store.close();
  });
  return { ...fixture, store, events };
}

test('an exact copy announces the new chart with no agent change and an alternate announces its batch', async () => {
  const { client, context, store, events } = await fileWorkspace();
  await saveChart(context, 'source', branchAssignment(), { expectedRevision: null });
  const rename = { name: 'document.rename', input: { title: 'Central leads' } } as const;
  events.length = 0;
  for (const operations of [undefined, [rename]])
    await client.callTool({
      name: 'duplicate_chart',
      arguments: { id: 'source', revision: 1, image: false, ...(operations ? { operations } : {}) },
    });
  expect(events).toEqual([
    { id: 'copy-1', revision: 1 },
    {
      id: 'copy-2',
      revision: 1,
      change: {
        by: 'test',
        changes: [
          { operation: 'document.rename', label: 'Rename to “Central leads”', ref: 'chrome:title' },
        ],
      },
    },
  ]);
  expect((await store.list()).map(({ id }) => id).sort()).toEqual(['copy-1', 'copy-2', 'source']);
});

test('a copy leaves the source chart’s assistant record behind', async () => {
  const { client, context, store } = await fileWorkspace();
  await saveChart(context, 'source', branchAssignment(), { expectedRevision: null });
  const assistant = {
    sendRows: true,
    transcript: { entries: [{ role: 'you' as const, id: 'ask', text: 'Private prompt' }] },
  };
  await store.putAssistant('source', assistant);
  const result = await client.callTool({
    name: 'duplicate_chart',
    arguments: { id: 'source', revision: 1, image: false },
  });
  expect(result.isError).toBeUndefined();
  expect([await store.getAssistant('source'), await store.getAssistant('copy-1')]).toEqual([
    assistant,
    null,
  ]);
  expect(textOf(result)).not.toContain('Private prompt');
});

test('a bundled map copy is saved without its boundaries, exactly as the source file', async () => {
  const space = await workspace();
  await saveChart(space.context, 'states', await attachedChoropleth(STATES_CSV), {
    expectedRevision: null,
  });
  const result = await space.client.callTool({
    name: 'duplicate_chart',
    arguments: { id: 'states', revision: 1, image: false },
  });
  const source = await stored(space.folder, 'states');
  expect(clean(result)).toEqual(
    await writeResult(space.context, {
      id: 'chart-1',
      revision: 1,
      labels: sourceLines('states', 1),
      project: parseProject(source),
      image: false,
    }),
  );
  expect(await stored(space.folder, 'chart-1')).toBe(source);
});

test('a copy keeps the source sequence', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern', newId: copyIds() });
  try {
    const sequenced = applyOperation(
      monthlyRates(),
      { name: 'sequence.set', input: { sequence: springSequence() } },
      context,
    );
    if (!sequenced.ok) throw new Error(sequenced.message);
    await saveChart(context, 'rates', sequenced.project, { expectedRevision: null });
    const before = await store.get('rates');
    if (!before) throw new Error('Missing source');
    const result = await client.callTool({
      name: 'duplicate_chart',
      arguments: { id: 'rates', revision: 1, image: false },
    });
    expect(result.isError).toBeUndefined();
    expect(await store.get('copy-1')).toEqual({
      meta: { ...before.meta, id: 'copy-1' },
      body: before.body,
    });
    expect(parseProject(before.body).sequence).toEqual(sequenced.project.sequence);
  } finally {
    await client.close();
  }
});

test('a source edit that lands right after the read stays out of the copy', async () => {
  const underlying = createMemoryStore();
  let competing: (() => Promise<unknown>) | undefined;
  const store = {
    ...underlying,
    async get(id: string) {
      const record = await underlying.get(id);
      const edit = competing;
      competing = undefined;
      await edit?.();
      return record;
    },
  };
  const { client, context } = await mcpClient({ era: 'modern', store, newId: copyIds() });
  try {
    const project = branchAssignment();
    await saveChart(context, 'source', project, { expectedRevision: null });
    const snapshot = await underlying.get('source');
    if (!snapshot) throw new Error('Missing source');
    const edited = applyOperation(
      project,
      { name: 'document.rename', input: { title: 'Edited after the read' } },
      context,
    );
    if (!edited.ok) throw new Error(edited.message);
    competing = () => saveChart(context, 'source', edited.project, { expectedRevision: 1 });
    const result = await client.callTool({
      name: 'duplicate_chart',
      arguments: { id: 'source', revision: 1, image: false },
    });
    expect(textOf(result).split('\n\n').slice(0, 4)).toEqual(sourceLines('source', 1));
    expect(await underlying.get('copy-1')).toEqual({
      meta: { ...snapshot.meta, id: 'copy-1' },
      body: snapshot.body,
    });
    expect((await underlying.get('source'))?.body).toBe(serializeProject(edited.project));
  } finally {
    await client.close();
  }
});
