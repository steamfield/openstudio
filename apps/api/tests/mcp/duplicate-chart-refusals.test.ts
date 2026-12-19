/** Covers duplicate_chart refusals and failures: nothing is created, and a saved copy is always named. */
import { expect, test } from 'bun:test';
import type { CallToolResult } from '@modelcontextprotocol/server';
import { applyOperation } from '@openstudio/core/operations/apply';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createServerGeography } from '../../src/geography';
import { saveChart } from '../../src/mcp/chart-target';
import { textResult } from '../../src/mcp/results';
import { runTool } from '../../src/mcp/run';
import { MCP_TOOLS } from '../../src/mcp/tools';
import type { RouteStore } from '../../src/routes/charts';
import { mcpClient, mcpTestApp } from '../helpers/mcp-client';
import { textOf } from '../helpers/mcp-results';
import { clean } from './change-tools.test-support';
import { branchAssignment, sourceLines } from './duplicate-chart.test-support';
import { render } from './render.test-support';

const refusal = (message: string): CallToolResult => ({ ...textResult(message), isError: true });

/** The receipt lines naming the copy, as `writeResult` puts them after the source's. */
const copyLines = (id: string) => [
  `Chart: ${id}`,
  'Revision: 1',
  `Editor: http://127.0.0.1/#/chart/${id}`,
];

/** An MCP client with the branch chart saved as `source`, and a reader of every stored record. */
async function savedSource(options: Parameters<typeof mcpClient>[0]) {
  const fixture = await mcpClient(options);
  await saveChart(fixture.context, 'source', branchAssignment(), { expectedRevision: null });
  const duplicate = async (args: Record<string, unknown>) =>
    clean(await fixture.client.callTool({ name: 'duplicate_chart', arguments: args }));
  const charts = async () =>
    Promise.all((await fixture.store.list()).map(({ id }) => fixture.store.get(id)));
  return { ...fixture, duplicate, charts };
}

test.each(['modern', 'legacy'] as const)(
  '%s refuses a stale revision and creates nothing',
  async (era) => {
    const { client, context, duplicate, charts } = await savedSource({ era });
    try {
      const edited = applyOperation(
        branchAssignment(),
        { name: 'document.rename', input: { title: 'Edited' } },
        context,
      );
      if (!edited.ok) throw new Error(edited.message);
      await saveChart(context, 'source', edited.project, { expectedRevision: 1 });
      const current = await charts();
      expect(await duplicate({ id: 'source', revision: 1, image: false })).toEqual(
        refusal('The chart has changed. Read it again with read_chart.'),
      );
      expect(await charts()).toEqual(current);
    } finally {
      await client.close();
    }
  },
);

test.each([
  ['a missing chart', 'gone', 'There is no chart gone.'],
  ['an id that is not a chart id', 'bad!id', 'There is no chart bad!id.'],
])('refuses %s and creates nothing', async (_case, id, message) => {
  const { client, duplicate, charts } = await savedSource({ era: 'modern' });
  try {
    const current = await charts();
    expect(await duplicate({ id, revision: 1, image: false })).toEqual(refusal(message));
    expect(await charts()).toEqual(current);
  } finally {
    await client.close();
  }
});

test('refuses a deleted chart as missing and creates nothing', async () => {
  const { client, store, duplicate, charts } = await savedSource({ era: 'modern' });
  try {
    await store.delete('source', 200);
    const current = await charts();
    expect(await duplicate({ id: 'source', revision: 2, image: false })).toEqual(
      refusal('There is no chart source.'),
    );
    expect(await charts()).toEqual(current);
  } finally {
    await client.close();
  }
});

test.each([
  [
    'damaged',
    '{"format":"openchart-studio","spec": Rosa Diaz}',
    'Chart broken is damaged. Check the file in OpenStudio.',
  ],
  [
    'malformed hidden column',
    JSON.stringify({ ...branchAssignment(), columns: { Manager: { hidden: 'private' } } }),
    'Chart broken is damaged. Check the file in OpenStudio.',
  ],
  [
    'newer',
    JSON.stringify({
      format: 'openchart-studio',
      version: 99,
      writtenBy: 'Rosa Diaz',
      source: [{ Manager: 'Rosa Diaz' }],
    }),
    'Saved by a newer OpenStudio. Update this install to open it.',
  ],
])(
  'refuses a %s chart without quoting its file and creates nothing',
  async (_case, body, message) => {
    const store = createMemoryStore();
    await store.put({ meta: deriveMeta('broken', body, null, 100), body });
    const { client, duplicate, charts } = await savedSource({ era: 'modern', store });
    try {
      const current = await charts();
      expect(await duplicate({ id: 'broken', revision: 1, image: false })).toEqual(
        refusal(message),
      );
      expect(await charts()).toEqual(current);
    } finally {
      await client.close();
    }
  },
);

// The protocol schema refuses these first; the handler checks them again for direct callers.
test.each([
  [{ revision: 1 }, '“id” must be text.'],
  [{ id: 'source' }, '“revision” must be a finite number.'],
  [{ id: 'source', revision: 0 }, '“revision” must be a positive safe integer.'],
  [{ id: 'source', revision: 1.5 }, '“revision” must be a positive safe integer.'],
  [{ id: 'source', revision: 1, image: 'yes' }, '“image” must be true or false.'],
  [
    { id: 'source', revision: 1, operations: [] },
    '“operations” must be a nonempty array of calls.',
  ],
  [
    { id: 'source', revision: 1, operations: [{ name: 'document.replaceSpec', input: {} }] },
    '“document.replaceSpec” is not an operation agents can use. list_operations lists them.',
  ],
])('the handler refuses %j and creates nothing', async (input, message) => {
  const { context, store } = mcpTestApp();
  await saveChart(context, 'source', branchAssignment(), { expectedRevision: null });
  const before = await store.list();
  const tool = MCP_TOOLS.find(({ name }) => name === 'duplicate_chart');
  if (!tool) throw new Error('Missing duplicate_chart');
  expect(await runTool(tool, input, context)).toEqual(refusal(message));
  expect(await store.list()).toEqual(before);
});

test.each(['modern', 'legacy'] as const)(
  '%s refuses a call with no revision before the handler runs',
  async (era) => {
    const { client, duplicate, charts } = await savedSource({ era });
    try {
      const current = await charts();
      expect(await duplicate({ id: 'source', image: false })).toEqual(
        refusal(
          'Input validation error: Invalid arguments for tool duplicate_chart: revision: Invalid input: expected number, received undefined',
        ),
      );
      expect(await charts()).toEqual(current);
    } finally {
      await client.close();
    }
  },
);

test('a refused operation names its call and saves no copy', async () => {
  const { client, duplicate, charts } = await savedSource({ era: 'modern' });
  try {
    const current = await charts();
    const result = await duplicate({
      id: 'source',
      revision: 1,
      operations: [
        { name: 'document.rename', input: { title: 'Fine' } },
        { name: 'data.setColumnHidden', input: { column: 'Branch office', hidden: true } },
      ],
      image: false,
    });
    expect(result).toEqual(
      refusal(
        'Call 2 (data.setColumnHidden): “Branch office” is not in the table. Choose a column in the table to edit.',
      ),
    );
    expect(await charts()).toEqual(current);
  } finally {
    await client.close();
  }
});

test('a copy whose fresh id is taken is refused and leaves that chart as it was', async () => {
  const { client, duplicate, charts } = await savedSource({
    era: 'modern',
    newId: () => 'source',
  });
  try {
    const current = await charts();
    expect(await duplicate({ id: 'source', revision: 1, image: false })).toEqual(
      refusal(
        'The new chart ID was already in use, so no copy was saved. Call list_charts to see whether a copy already exists before duplicating again.',
      ),
    );
    expect(await charts()).toEqual(current);
  } finally {
    await client.close();
  }
});

test('a failed write says the fixed sentence, logs the cause and saves nothing', async () => {
  const underlying = createMemoryStore();
  let failing = false;
  const store: RouteStore = {
    ...underlying,
    async put(...args: Parameters<typeof underlying.put>) {
      if (failing) throw new Error('Injected disk failure');
      return underlying.put(...args);
    },
  };
  const { client, duplicate, charts, records } = await savedSource({ era: 'modern', store });
  try {
    const current = await charts();
    failing = true;
    expect(await duplicate({ id: 'source', revision: 1, image: false })).toEqual(
      refusal('OpenStudio could not finish that. The server log has the details.'),
    );
    expect(await charts()).toEqual(current);
    expect(
      records
        .filter((record) => record.msg === 'MCP tool failed')
        .map((record) => (record.cause as { message: string }).message),
    ).toEqual(['Injected disk failure']);
  } finally {
    await client.close();
  }
});

test('a picture that fails after the save still names both charts', async () => {
  const { client, store, duplicate } = await savedSource({
    era: 'modern',
    render: {
      ...render,
      png: async () => {
        throw new Error('Injected PNG failure');
      },
    },
  });
  try {
    const result = await duplicate({ id: 'source', revision: 1 });
    const parts = textOf(result).split('\n\n');
    expect([result.isError, (result.content as unknown[]).length]).toEqual([undefined, 1]);
    expect(parts.slice(0, 7)).toEqual([...sourceLines('source', 1), ...copyLines('chart-1')]);
    expect(parts.at(-1)).toBe(
      'The chart was saved, but its picture could not be rendered. The server log has the details.',
    );
    expect((await store.getMeta('chart-1'))?.revision).toBe(1);
  } finally {
    await client.close();
  }
});

test('a report that fails after the save still names both charts and logs the cause', async () => {
  const { client, store, duplicate, records } = await savedSource({
    era: 'modern',
    geography: {
      ...createServerGeography(),
      attachedCopy: async () => {
        throw new Error('Injected report failure');
      },
    },
  });
  try {
    expect(await duplicate({ id: 'source', revision: 1, image: false })).toEqual(
      textResult(
        ...sourceLines('source', 1),
        ...copyLines('chart-1'),
        'The copy was saved, but its report could not be produced. The server log has the details.',
      ),
    );
    expect((await store.getMeta('chart-1'))?.revision).toBe(1);
    expect(
      records
        .filter((record) => record.msg === 'MCP duplicate report failed')
        .map((record) => (record.cause as { message: string }).message),
    ).toEqual(['Injected report failure']);
  } finally {
    await client.close();
  }
});
