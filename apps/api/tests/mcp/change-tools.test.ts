/** Covers change_chart batches: ordered writes, refusals, competing writes and revisions. */
import { expect, spyOn, test } from 'bun:test';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { formatReport } from '@openstudio/core/render-report/format';
import { renderReport } from '@openstudio/core/render-report/report';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import { fixture } from '@openstudio/core/test/assistant-fixtures';
import { branchVisits } from '@openstudio/core/test/generate/branch-visits';
import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { applyAndSave } from '../../src/mcp/change-tools';
import { saveChart } from '../../src/mcp/chart-target';
import { textResult, writeResult } from '../../src/mcp/results';
import { mcpClient, mcpTestApp } from '../helpers/mcp-client';
import { textOf } from '../helpers/mcp-results';
import {
  calls,
  clean,
  competingProject,
  normalize,
  replacementAfterRace,
} from './change-tools.test-support';
import { revenueReport } from './receipt.test-support';
import { render } from './render.test-support';

test.each(['modern', 'legacy'] as const)(
  '%s applies each operation in order as one write',
  async (era) => {
    const { client, context, store } = await mcpClient({ era });
    try {
      let project = fixture('revenue');
      await saveChart(context, 'chart-1', project, { expectedRevision: null });
      for (const call of calls) {
        const result = applyOperation(project, call, context);
        if (!result.ok) throw new Error(result.message);
        project = result.project;
      }
      const result = await client.callTool({
        name: 'change_chart',
        arguments: { id: 'chart-1', operations: calls, image: false },
      });
      expect(clean(result)).toEqual(
        textResult(
          'Rename to “First”',
          'Set the vertical axis title to “Revenue”',
          'Rename to “Final”',
          'Chart: chart-1',
          'Revision: 2',
          'Editor: http://127.0.0.1/#/chart/chart-1',
          'File: /tmp/example/charts/chart-1.studio.json',
          revenueReport('Final', 'Revenue', '1 line'),
        ),
      );
      const saved = await store.get('chart-1');
      if (!saved) throw new Error('Missing chart');
      expect(saved.meta.revision).toBe(2);
      expect(parseProject(saved.body)).toEqual(project);
    } finally {
      await client.close();
    }
  },
);

test('a refused second operation preserves the entire record', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    const project = fixture('revenue');
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const before = await store.get('chart-1');
    const bad = { name: 'document.rename', input: { title: 42 } } as const;
    const message = 'Call 2 (document.rename): “title” must be text.';
    expect(
      clean(
        await client.callTool({
          name: 'change_chart',
          arguments: { id: 'chart-1', operations: [calls[0], bad] },
        }),
      ),
    ).toEqual({ ...textResult(message), isError: true });
    expect(await store.get('chart-1')).toEqual(before);
  } finally {
    await client.close();
  }
});

test.each(['unknown.operation', 'document.replaceSpec'])(
  'change_chart refuses unexposed %s',
  async (name) => {
    const { client, context, store } = await mcpClient({ era: 'modern' });
    try {
      const project = fixture('revenue');
      await saveChart(context, 'chart-1', project, { expectedRevision: null });
      const before = await store.get('chart-1');
      let input: Record<string, unknown> = {};
      if (name === 'document.replaceSpec') input = { spec: project.spec };
      if (name !== 'unknown.operation')
        expect(applyOperation(project, { name, input }, context).ok).toBe(true);
      const result = await client.callTool({
        name: 'change_chart',
        arguments: { id: 'chart-1', operations: [{ name, input }] },
      });
      expect(clean(result)).toEqual({
        ...textResult(
          `Call 1 (${name}): “${name}” is not an operation agents can use. list_operations lists them.`,
        ),
        isError: true,
      });
      expect(await store.get('chart-1')).toEqual(before);
    } finally {
      await client.close();
    }
  },
);

test('a competing write is retained when the batch retries', async () => {
  const underlying = createMemoryStore();
  let armed = false;
  const store = {
    ...underlying,
    async put(
      record: Parameters<typeof underlying.put>[0],
      options?: Parameters<typeof underlying.put>[1],
    ) {
      if (armed) {
        armed = false;
        const current = await underlying.get(record.meta.id);
        if (!current) throw new Error('Missing chart');
        const competing = applyOperation(
          parseProject(current.body),
          { name: 'document.rename', input: { title: 'Competing' } },
          { now: () => 100, newId: () => 'id' },
        );
        if (!competing.ok) throw new Error(competing.message);
        const { serializeProject } = await import('@openstudio/core/project');
        await underlying.put(
          { ...current, body: serializeProject(competing.project) },
          { expectedRevision: current.meta.revision },
        );
      }
      return underlying.put(record, options);
    },
  };
  const { client, context } = await mcpClient({ era: 'modern', store });
  try {
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    armed = true;
    const operation = { name: 'axis.setTitle', input: { axis: 'y', title: 'Final' } } as const;
    const result = await client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', operations: [operation], image: false },
    });
    expect(result.isError).not.toBe(true);
    const saved = await underlying.get('chart-1');
    expect(saved?.meta.revision).toBe(3);
    const competing = applyOperation(
      fixture('revenue'),
      { name: 'document.rename', input: { title: 'Competing' } },
      context,
    );
    if (!competing.ok) throw new Error(competing.message);
    const expected = applyOperation(competing.project, operation, context);
    if (!expected.ok || !saved) throw new Error('Expected saved project');
    expect(parseProject(saved.body)).toEqual(expected.project);
  } finally {
    await client.close();
  }
});

test('a supplied stale revision refuses the batch without writing', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: 1 });
    const before = await store.get('chart-1');
    const result = await client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', revision: 1, operations: [calls[0]] },
    });
    expect(clean(result)).toEqual({
      ...textResult(
        'This chart is at revision 2, not 1. Read it again with read_chart before changing it.',
      ),
      isError: true,
    });
    expect(await store.get('chart-1')).toEqual(before);
  } finally {
    await client.close();
  }
});

test('a second competing write is refused after one retry', async () => {
  const underlying = createMemoryStore();
  let races = 0;
  const store = {
    ...underlying,
    async put(
      record: Parameters<typeof underlying.put>[0],
      options?: Parameters<typeof underlying.put>[1],
    ) {
      if (races > 0) {
        races--;
        const current = await underlying.get(record.meta.id);
        if (!current) throw new Error('Missing chart');
        await underlying.put(current, { expectedRevision: current.meta.revision });
      }
      return underlying.put(record, options);
    },
  };
  const { client, context } = await mcpClient({ era: 'modern', store });
  try {
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    races = 2;
    const result = await client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', operations: [calls[0]] },
    });
    expect(clean(result)).toEqual({
      ...textResult(
        'The chart changed while saving. Nothing was saved. Call read_chart and check your change against the new revision.',
      ),
      isError: true,
    });
    const saved = await underlying.get('chart-1');
    if (!saved) throw new Error('Missing chart');
    expect(saved.meta.revision).toBe(3);
    expect(parseProject(saved.body)).toEqual(fixture('revenue'));
    const read = await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } });
    const revision = Number(/^Revision: (\d+)$/m.exec(textOf(read))?.[1]);
    expect(revision).toBe(3);
    expect(textOf(read)).toContain('Amazon pulls away from its peers');
    const retry = await client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', revision, operations: [calls[0]], image: false },
    });
    expect(retry.isError).toBeUndefined();
    const updated = await underlying.get('chart-1');
    expect([updated?.meta.title, updated?.meta.revision]).toEqual(['First', 4]);
  } finally {
    await client.close();
  }
});

test.each(['change_chart', 'replace_data'] as const)(
  '%s preserves the assistant conversation',
  async (name) => {
    const { client, context, store } = await mcpClient({ era: 'modern' });
    try {
      await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
      const assistant = {
        sendRows: true,
        transcript: {
          entries: [{ role: 'you' as const, id: 'entry-1', text: 'Keep this conversation' }],
        },
      };
      await store.putAssistant('chart-1', assistant);
      const arguments_ =
        name === 'change_chart'
          ? { id: 'chart-1', operations: [calls[0]], image: false }
          : { id: 'chart-1', csv: 'company,year,revenue\nAmazon,2024,100', image: false };
      const result = await client.callTool({ name, arguments: arguments_ });
      expect(result.isError).not.toBe(true);
      expect(await store.getAssistant('chart-1')).toEqual(assistant);
    } finally {
      await client.close();
    }
  },
);

test.each(['change_chart', 'replace_data', 'compute_rows', 'check_chart'] as const)(
  '%s refuses a trashed chart',
  async (name) => {
    const { client, context, store } = await mcpClient({ era: 'modern' });
    try {
      await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
      await store.delete('chart-1', 100);
      const before = await store.get('chart-1');
      const arguments_ = {
        id: 'chart-1',
        ...(name === 'change_chart' ? { operations: [calls[0]] } : {}),
        ...(name === 'replace_data' ? { csv: 'x\n1' } : {}),
        ...(name === 'compute_rows' ? { transforms: [] } : {}),
      };
      expect(clean(await client.callTool({ name, arguments: arguments_ }))).toEqual({
        ...textResult('There is no chart chart-1.'),
        isError: true,
      });
      expect(await store.get('chart-1')).toEqual(before);
    } finally {
      await client.close();
    }
  },
);

test.each([
  ['change_chart', true, 1],
  ['replace_data', true, 1],
  ['replace_data', false, 2],
  ['replace_data', false, 1],
] as const)(
  '%s handles a competing write with revision=%s and %i races',
  async (name, guarded, count) => {
    const underlying = createMemoryStore();
    let pending = 0;
    const store = {
      ...underlying,
      async put(
        record: Parameters<typeof underlying.put>[0],
        options?: Parameters<typeof underlying.put>[1],
      ) {
        if (pending > 0) {
          pending--;
          const current = await underlying.get(record.meta.id);
          if (!current) throw new Error('Missing chart');
          const competing = applyOperation(
            parseProject(current.body),
            { name: 'document.rename', input: { title: 'Competing' } },
            { now: () => 100, newId: () => 'id' },
          );
          if (!competing.ok) throw new Error(competing.message);
          const { serializeProject } = await import('@openstudio/core/project');
          await underlying.put(
            { ...current, body: serializeProject(competing.project) },
            { expectedRevision: current.meta.revision },
          );
        }
        return underlying.put(record, options);
      },
    };
    const { client, context } = await mcpClient({ era: 'modern', store });
    let nextRow = 0;
    const random = spyOn(crypto, 'randomUUID').mockImplementation(
      () => `00000000-0000-4000-8000-${String(++nextRow).padStart(12, '0')}`,
    );
    try {
      const project = fixture('revenue');
      await saveChart(context, 'chart-1', project, { expectedRevision: null });
      pending = count;
      const input =
        name === 'change_chart'
          ? { operations: [{ name: 'axis.setTitle', input: { axis: 'y', title: 'After race' } }] }
          : { csv: 'company,year,revenue\nAmazon,2024,100' };
      const result = await client.callTool({
        name,
        arguments: { id: 'chart-1', ...input, ...(guarded ? { revision: 1 } : {}), image: false },
      });
      const saved = await underlying.get('chart-1');
      if (!saved) throw new Error('Missing chart');
      if (guarded || count === 2) {
        expect(clean(result)).toEqual({
          ...textResult(
            guarded
              ? 'This chart is at revision 2, not 1. Read it again with read_chart before changing it.'
              : 'The chart changed while saving. Nothing was saved. Call read_chart and check your change against the new revision.',
          ),
          isError: true,
        });
        expect(parseProject(saved.body)).toEqual(competingProject(project, context));
        expect(saved.meta.revision).toBe(guarded ? 2 : 3);
      } else {
        nextRow = 0;
        const expected = replacementAfterRace(competingProject(project, context), context);
        expect(clean(result)).toEqual(
          await writeResult(context, {
            id: 'chart-1',
            revision: 3,
            labels: ['Replace data'],
            project: expected.project,
          }),
        );
        expect(saved.meta.revision).toBe(3);
        expect(normalize(parseProject(saved.body))).toEqual(normalize(expected.project));
      }
    } finally {
      random.mockRestore();
      await client.close();
    }
  },
);

test('unexpected operation failures hide and log the cause once without writing', async () => {
  const cause = new Error('private failure from id generator');
  const { client, context, store, records } = await mcpClient({
    era: 'modern',
    newId: () => {
      throw cause;
    },
  });
  try {
    const project = fixture('revenue');
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const before = await store.get('chart-1');
    const call = {
      name: 'recipe.setFilter',
      input: { match: 'all', conditions: [{ column: 'revenue', op: 'gte', value: '300' }] },
    } as const;
    const operation = applyOperation(project, call, context);
    if (operation.ok || operation.reason !== 'unexpected')
      throw new Error('Expected unexpected operation failure');
    const result = await client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', operations: [call] },
    });
    expect(clean(result)).toEqual({
      ...textResult(
        'Call 1 (recipe.setFilter): OpenStudio could not finish that. The server log has the details.',
      ),
      isError: true,
    });
    expect(await store.get('chart-1')).toEqual(before);
    expect(records.filter((record) => record.level === 'error')).toEqual([
      {
        level: 'error',
        time: expect.any(String),
        msg: 'MCP operation failed',
        requestId: expect.any(String),
        cause: { type: 'Error', message: cause.message, stack: cause.stack },
      },
    ]);
  } finally {
    await client.close();
  }
});

test.each([
  [{ operations: [] }, 'operations: Too small: expected array to have >=1 items'],
  [{ operations: 'wrong' }, 'operations: Invalid input: expected array, received string'],
  [
    { operations: [{ input: {} }] },
    'operations.0.name: Invalid input: expected string, received undefined',
  ],
  [{ operations: [calls[0]], revision: 0 }, 'revision: Too small: expected number to be >0'],
  [{ operations: [calls[0]], revision: -1 }, 'revision: Too small: expected number to be >0'],
  [
    { operations: [calls[0]], revision: 1.5 },
    'revision: Invalid input: expected int, received number',
  ],
  [
    { operations: [calls[0]], revision: Number.MAX_SAFE_INTEGER + 1 },
    'revision: Too big: expected int to be <=9007199254740991',
  ],
] as const)('change_chart rejects invalid input %#', async (arguments_, detail) => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    const baseline = await client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', operations: [calls[0]], image: false },
    });
    expect(baseline.isError).not.toBe(true);
    const before = await store.get('chart-1');
    const result = await client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', ...arguments_ },
    });
    expect(clean(result)).toEqual({
      ...textResult(`Input validation error: Invalid arguments for tool change_chart: ${detail}`),
      isError: true,
    });
    expect(await store.get('chart-1')).toEqual(before);
  } finally {
    await client.close();
  }
});

test('the saved batch retains each call label and target for subsequent editor feedback', async () => {
  const { context, store } = mcpTestApp();
  const initial = fixture('revenue');
  await saveChart(context, 'chart-1', initial, { expectedRevision: null });
  const calls = [
    { name: 'document.rename', input: { title: 'Updated revenue' } },
    { name: 'axis.setTitle', input: { axis: 'y', title: 'Sales' } },
  ] as const;
  const renamed = applyOperation(initial, calls[0], context);
  if (!renamed.ok) throw new Error(renamed.message);
  const titled = applyOperation(renamed.project, calls[1], context);
  if (!titled.ok) throw new Error(titled.message);
  expect(await applyAndSave(context, 'chart-1', calls)).toEqual({
    ok: true,
    revision: 2,
    project: titled.project,
    changes: [
      {
        operation: 'document.rename',
        label: 'Rename to “Updated revenue”',
        ref: { kind: 'chrome', key: 'title' },
      },
      {
        operation: 'axis.setTitle',
        label: 'Set the vertical axis title to “Sales”',
        ref: { kind: 'axis', axis: 'y' },
      },
    ],
  });
  const saved = await store.get('chart-1');
  if (!saved) throw new Error('Missing chart');
  expect(parseProject(saved.body)).toEqual(parseProject(serializeProject(titled.project)));
});

test.each(['modern', 'legacy'] as const)(
  '%s checks a sequence against a revision before writing it once',
  async (era) => {
    const { client, context, store } = await mcpClient({ era });
    try {
      const project = monthlyRates();
      const id = 'rates';
      await saveChart(context, id, project, { expectedRevision: null });
      const before = await store.get(id);
      const sequence = springSequence();
      const operations = [{ name: 'sequence.set', input: { sequence } }];
      const call = async (name: string, args: Record<string, unknown>) =>
        clean(await client.callTool({ name, arguments: args }));
      const proposal = { id, revision: 1, operations };
      expect(await call('check_chart', { id, operations })).toEqual({
        ...textResult(
          'To preview sequence.set, read the chart with read_chart, then resend this call with its id and revision.',
        ),
        isError: true,
      });
      const preview = await call('check_chart', proposal);
      expect(preview.isError).toBeFalsy();
      expect(preview.content).toEqual([
        {
          type: 'text',
          text: expect.stringMatching(
            /^Preview only\. No changes saved\.\n\nChart: rates\n\nBase revision: 1\n\n/,
          ),
        },
      ]);
      expect(JSON.stringify(preview.content)).toContain('zoom 7000–8000 ms');
      expect(await call('change_chart', { id, operations })).toEqual({
        ...textResult('Read the chart first and supply its id and revision for sequence changes.'),
        isError: true,
      });
      expect(await store.get(id)).toEqual(before);
      const write = await call('change_chart', { ...proposal, image: false });
      expect(write).toEqual(
        await writeResult(context, {
          id,
          revision: 2,
          labels: ['Create sequence'],
          project: { ...project, sequence },
        }),
      );
      const saved = await store.get(id);
      expect(parseProject(saved?.body ?? '')).toEqual({ ...project, sequence });
      const stale = {
        id,
        revision: 1,
        operations: [{ name: 'sequence.edit', input: { stepId: 'zoom', atMs: 7500 } }],
      };
      expect(await call('change_chart', stale)).toEqual({
        ...textResult(
          'This chart is at revision 2, not 1. Read it again with read_chart before changing it.',
        ),
        isError: true,
      });
      expect(await call('check_chart', stale)).toEqual({
        ...textResult('The chart has changed. Read it again with read_chart.'),
        isError: true,
      });
      const detail = await call('read_chart', { id, stepId: 'zoom' });
      expect(detail).toEqual(
        textResult(
          JSON.stringify({
            id,
            revision: 2,
            step: sequence.steps[2],
            annotations: sequence.annotations,
          }),
        ),
      );
      expect(await store.get(id)).toEqual(saved);
    } finally {
      await client.close();
    }
  },
);

test.each(['check_chart', 'render_chart'] as const)(
  '%s warns about the exact edits lost on a proposed Pie without writing',
  async (name) => {
    const { client, context, store } = await mcpClient({ era: 'modern', render });
    try {
      const id = 'branches';
      await saveChart(context, id, branchVisits(), { expectedRevision: null });
      const before = await store.get(id);
      const result = await client.callTool({
        name,
        arguments: {
          id,
          revision: 1,
          operations: [{ name: 'chartType.choose', input: { type: 'pie' } }],
          ...(name === 'render_chart' ? { format: 'svg' } : {}),
        },
      });
      const first = result.content[0];
      if (first?.type !== 'text') throw Error('Expected a preview receipt.');
      expect(first.text.split('\n\n').slice(0, 4)).toEqual([
        'Preview only. No changes saved.',
        'Chart: branches',
        'Base revision: 1',
        'Removes the note “2,000 ahead of Valley”. Removes the highlight on Central. Resets the Branch sort.',
      ]);
      expect(await store.get(id)).toEqual(before);
    } finally {
      await client.close();
    }
  },
);

test.each(['modern', 'legacy'] as const)(
  '%s a rename preview without a revision says how to pin it, and the pinned preview writes nothing',
  async (era) => {
    const { client, context, store } = await mcpClient({ era });
    try {
      const id = 'revenue';
      const project = fixture('revenue');
      await saveChart(context, id, project, { expectedRevision: null });
      const before = await store.get(id);
      const operations = [{ name: 'document.rename' as const, input: { title: 'Updated sales' } }];
      expect(
        clean(await client.callTool({ name: 'check_chart', arguments: { id, operations } })),
      ).toEqual({
        ...textResult(
          'To preview document.rename, read the chart with read_chart, then resend this call with its id and revision.',
        ),
        isError: true,
      });
      const read = textOf(await client.callTool({ name: 'read_chart', arguments: { id } }));
      const revision = Number(/^Revision: (\d+)$/m.exec(read)?.[1]);
      expect(revision).toBe(1);
      const renamed = applyOperation(project, operations[0], context);
      if (!renamed.ok) throw new Error(renamed.message);
      expect(
        clean(
          await client.callTool({ name: 'check_chart', arguments: { id, revision, operations } }),
        ),
      ).toEqual(
        textResult(
          'Preview only. No changes saved.',
          'Chart: revenue',
          'Base revision: 1',
          formatReport(renderReport(renamed.project, reportSizes(renamed.project))),
        ),
      );
      expect(await store.get(id)).toEqual(before);
    } finally {
      await client.close();
    }
  },
);

test('a batch preview with neither id nor revision names its first call and counts the rest', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern', render });
  try {
    await saveChart(context, 'revenue', fixture('revenue'), { expectedRevision: null });
    const before = await store.get('revenue');
    const operations = [
      { name: 'document.rename', input: { title: 'Updated sales' } },
      { name: 'axis.setTitle', input: { axis: 'y', title: 'Amount' } },
    ];
    expect(
      clean(await client.callTool({ name: 'render_chart', arguments: { operations } })),
    ).toEqual({
      ...textResult(
        'To preview document.rename and 1 more operation, read the chart with read_chart, then resend this call with its id and revision.',
      ),
      isError: true,
    });
    expect(await store.get('revenue')).toEqual(before);
  } finally {
    await client.close();
  }
});
