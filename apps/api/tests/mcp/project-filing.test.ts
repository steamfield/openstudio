/** Covers filing through the chart tools: a destination on create and duplicate, listing by project and edits that keep filing. */
import { expect, test } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import type { RouteStore } from '../../src/routes/charts';
import { mcpClient } from '../helpers/mcp-client';
import { clean, textOf } from '../helpers/mcp-results';

const eras = ['modern', 'legacy'] as const;
const csv = 'year,value\n2022,10\n2023,20\n2024,30';

/** The paragraphs of a result's text with `line` placed before the first paragraph starting `before`. */
function withLine(result: { content: unknown }, line: string, before: string) {
  const paragraphs = textOf(result).split('\n\n');
  const at = paragraphs.findIndex((paragraph) => paragraph.startsWith(before));
  if (at < 0) throw new Error(`Expected a paragraph starting ${before}`);
  paragraphs.splice(at, 0, line);
  return { content: [{ type: 'text', text: paragraphs.join('\n\n') }] };
}

/** The same call against a library without projects, for the receipt a filed call should extend. */
async function unfiledReceipt(
  era: (typeof eras)[number],
  name: string,
  args: Record<string, unknown>,
  setup?: (store: RouteStore) => Promise<unknown>,
) {
  const { client, store } = await mcpClient({ era });
  try {
    await setup?.(store);
    return await client.callTool({ name, arguments: args });
  } finally {
    await client.close();
  }
}

test.each(eras)('%s create_chart files the new chart in the named project', async (era) => {
  const { client, store } = await mcpClient({ era });
  try {
    const transit = await store.projects.create({ name: 'Transit' });
    const args = { csv, title: 'Riders', image: false };
    const result = await client.callTool({
      name: 'create_chart',
      arguments: { ...args, project: ' transit ' },
    });
    expect(clean(result)).toEqual(
      withLine(
        await unfiledReceipt(era, 'create_chart', args),
        'Filed in project "Transit".',
        'No visible editor tab.',
      ),
    );
    expect((await store.list()).map(({ id, projectId }) => ({ id, projectId }))).toEqual([
      { id: 'chart-1', projectId: transit.id },
    ]);
  } finally {
    await client.close();
  }
});

test.each([
  [
    'a project name nobody made',
    'Trains',
    'No project is named "Trains", so nothing was saved. Call list_projects for the names, or create_project to make it first.',
  ],
  [
    'an archived project',
    'Budget',
    'Project "Budget" is archived, so nothing was saved. Unarchive it with update_project, or choose another project.',
  ],
  [
    'a near miss of an existing name',
    'Transit desk',
    'No project is named "Transit desk", so nothing was saved. Call list_projects for the names, or create_project to make it first.',
  ],
])('create_chart refuses %s and saves nothing', async (_case, project, message) => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    await store.projects.create({ name: 'Transit' });
    const budget = await store.projects.create({ name: 'Budget' });
    await store.projects.update(budget.id, { archived: true });
    const result = await client.callTool({
      name: 'create_chart',
      arguments: { csv, project, image: false },
    });
    expect(clean(result)).toEqual({ content: [{ type: 'text', text: message }], isError: true });
    expect(await store.list({ includeDeleted: true })).toEqual([]);
    expect((await store.projects.list()).map(({ name }) => name)).toEqual(['Budget', 'Transit']);
  } finally {
    await client.close();
  }
});

test('create_chart names the saved chart when filing fails after the save', async () => {
  const library = createMemoryStore();
  const transit = await library.projects.create({ name: 'Transit' });
  // The author archives the project in the editor while the agent's chart is being saved.
  const store: RouteStore = {
    ...library,
    async put(record, options) {
      const saved = await library.put(record, options);
      await library.projects.update(transit.id, { archived: true });
      return saved;
    },
  };
  const { client } = await mcpClient({ era: 'modern', store });
  try {
    const args = { csv, title: 'Riders', image: false };
    const result = await client.callTool({
      name: 'create_chart',
      arguments: { ...args, project: 'Transit' },
    });
    expect(clean(result)).toEqual(
      withLine(
        await unfiledReceipt('modern', 'create_chart', args),
        'Chart chart-1 was saved but not filed in project "Transit": Unarchive this project before moving charts into it. File it with move_charts.',
        'No visible editor tab.',
      ),
    );
    expect((await library.list()).map(({ id, projectId }) => ({ id, projectId }))).toEqual([
      { id: 'chart-1', projectId: undefined },
    ]);
  } finally {
    await client.close();
  }
});

test.each(eras)('%s duplicate_chart files the copy in the named project only', async (era) => {
  const { client, store } = await mcpClient({ era, newId: () => 'copy-1' });
  try {
    const transit = await store.projects.create({ name: 'Transit' });
    const budget = await store.projects.create({ name: 'Budget' });
    await store.put(chartFixture('source'));
    await store.projects.move('source', budget.id);
    const args = { id: 'source', revision: 1, image: false };
    const result = await client.callTool({
      name: 'duplicate_chart',
      arguments: { ...args, project: 'Transit' },
    });
    const unfiled = await (async () => {
      const fixture = await mcpClient({ era, newId: () => 'copy-1' });
      try {
        await fixture.store.put(chartFixture('source'));
        return await fixture.client.callTool({ name: 'duplicate_chart', arguments: args });
      } finally {
        await fixture.client.close();
      }
    })();
    expect(clean(result)).toEqual(
      withLine(unfiled, 'Filed in project "Transit".', 'Chart: copy-1'),
    );
    expect(
      (await store.list())
        .map(({ id, projectId }) => ({ id, projectId }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    ).toEqual([
      { id: 'copy-1', projectId: transit.id },
      { id: 'source', projectId: budget.id },
    ]);
  } finally {
    await client.close();
  }
});

test('duplicate_chart refuses an archived destination before copying', async () => {
  const { client, store } = await mcpClient({ era: 'modern', newId: () => 'copy-1' });
  try {
    const budget = await store.projects.create({ name: 'Budget' });
    await store.projects.update(budget.id, { archived: true });
    await store.put(chartFixture('source'));
    const result = await client.callTool({
      name: 'duplicate_chart',
      arguments: { id: 'source', revision: 1, project: 'budget', image: false },
    });
    expect(clean(result)).toEqual({
      content: [
        {
          type: 'text',
          text: 'Project "Budget" is archived, so nothing was saved. Unarchive it with update_project, or choose another project.',
        },
      ],
      isError: true,
    });
    expect((await store.list()).map(({ id }) => id)).toEqual(['source']);
  } finally {
    await client.close();
  }
});

/** A library of three charts: one in Transit, one in archived Budget and one unfiled. */
async function filedLibrary(store: RouteStore) {
  const transit = await store.projects.create({ name: 'Transit' });
  const budget = await store.projects.create({ name: 'Budget' });
  await store.put(chartFixture('fares', { title: 'Fares', updatedAt: 300 }));
  await store.put(chartFixture('levy', { title: 'Levy', updatedAt: 200 }));
  await store.put(chartFixture('loose', { title: 'Loose', updatedAt: 100 }));
  await store.projects.move('fares', transit.id);
  await store.projects.move('levy', budget.id);
  await store.projects.update(budget.id, { archived: true });
  const [meta] = await store.list();
  return { transit, budget, typeLabel: meta?.typeLabel ?? '' };
}

test.each(eras)('%s list_charts names the project each filed chart is in', async (era) => {
  const { client, store } = await mcpClient({ era });
  try {
    const { typeLabel } = await filedLibrary(store);
    const result = await client.callTool({ name: 'list_charts', arguments: {} });
    expect(clean(result)).toEqual({
      content: [
        {
          type: 'text',
          text: [
            '3 charts',
            `fares  Fares  ${typeLabel}  revision 1  in project "Transit"`,
            `levy  Levy  ${typeLabel}  revision 1  in project "Budget" (archived)`,
            `loose  Loose  ${typeLabel}  revision 1`,
          ].join('\n'),
        },
      ],
    });
  } finally {
    await client.close();
  }
});

test('list_charts narrows the listing to one project, archived ones included', async () => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    const { budget, typeLabel } = await filedLibrary(store);
    const result = await client.callTool({
      name: 'list_charts',
      arguments: { projectId: budget.id },
    });
    expect(clean(result)).toEqual({
      content: [
        {
          type: 'text',
          text: `1 chart\nlevy  Levy  ${typeLabel}  revision 1  in project "Budget" (archived)`,
        },
      ],
    });
    const empty = await client.callTool({
      name: 'list_charts',
      arguments: { projectId: budget.id, query: 'fares' },
    });
    expect(clean(empty)).toEqual({
      content: [{ type: 'text', text: 'No charts in project "Budget" match "fares".' }],
    });
  } finally {
    await client.close();
  }
});

test('list_charts refuses a project id no project has', async () => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    await filedLibrary(store);
    const result = await client.callTool({ name: 'list_charts', arguments: { projectId: 'gone' } });
    expect(clean(result)).toEqual({
      content: [
        {
          type: 'text',
          text: 'No project has the id gone. Call list_projects for the current ids.',
        },
      ],
      isError: true,
    });
  } finally {
    await client.close();
  }
});

test.each(eras)('%s change_chart keeps a filed chart in its project', async (era) => {
  const { client, store } = await mcpClient({ era });
  try {
    const { transit } = await filedLibrary(store);
    const result = await client.callTool({
      name: 'change_chart',
      arguments: {
        id: 'fares',
        revision: 1,
        operations: [{ name: 'document.rename', input: { title: 'Fares 2027' } }],
        image: false,
      },
    });
    expect(result.isError).toBeUndefined();
    expect(await store.getMeta('fares')).toMatchObject({
      title: 'Fares 2027',
      revision: 2,
      projectId: transit.id,
    });
  } finally {
    await client.close();
  }
});

test.each([false, true])(
  'duplicate_chart inherits only an active project (archived=%s)',
  async (archived) => {
    const { client, store } = await mcpClient({ era: 'modern', newId: () => 'copy-1' });
    try {
      const group = await store.projects.create({ name: 'Budget' });
      await store.put(chartFixture('source'));
      await store.projects.move('source', group.id);
      if (archived) await store.projects.update(group.id, { archived });
      const receipt = await client.callTool({
        name: 'duplicate_chart',
        arguments: { id: 'source', revision: 1, image: false },
      });
      expect(textOf(receipt).split('\n\n')[4]).toBe(
        archived
          ? 'The copy is unfiled because project "Budget" is archived.'
          : 'Filed in project "Budget".',
      );
      expect((await store.list()).map((c) => [c.id, c.projectId]).sort()).toEqual([
        ['copy-1', archived ? undefined : group.id],
        ['source', group.id],
      ]);
    } finally {
      await client.close();
    }
  },
);
