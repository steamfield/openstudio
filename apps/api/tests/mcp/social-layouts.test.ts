/** Covers size-specific social layout calls through MCP: discovery, writes, refusals, copies and pictures. */
import { expect, test } from 'bun:test';
import { SOCIAL_CONTEXT_HEADING, socialContext } from '@openstudio/core/assistant/social-context';
import { TOOL_SPECS } from '@openstudio/core/assistant/tool-specs/index';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import { parseProject, type StudioProject, updateSpec } from '@openstudio/core/project';
import { SOCIAL_TARGETS } from '@openstudio/core/social-sizes';
import { chartOf } from '@openstudio/core/spec-kind';
import { monthlyRates } from '@openstudio/core/test/generate/sequence';
import { saveChart } from '../../src/mcp/chart-target';
import { SOCIAL_PICTURE_UNSUPPORTED } from '../../src/mcp/inspect-tools';
import { operationFailure, textResult, writeResult } from '../../src/mcp/results';
import type { ToolContext } from '../../src/mcp/run';
import { mcpClient } from '../helpers/mcp-client';
import { textOf } from '../helpers/mcp-results';
import { clean } from './change-tools.test-support';
import { render } from './render.test-support';

const [portrait, , , linkedin] = SOCIAL_TARGETS;
const id = 'branches';
const leadOffset = { target: portrait, annotationId: 'lead', dx: 8, dy: -16 };
const moveLead: OperationCall = { name: 'social.setNoteOffset', input: leadOffset };
const legendBottom: OperationCall = {
  name: 'social.setLegendPosition',
  input: { target: linkedin, position: 'bottom' },
};

/** A line chart by region, with the legend, and one text note as annotation.add leaves it. */
function withLead(): StudioProject {
  const project = monthlyRates();
  const chart = chartOf(project.spec);
  if (!chart) throw new Error('Expected a line chart');
  return updateSpec(project, {
    ...chart,
    annotations: [{ id: 'lead', type: 'text', x: '2024-04-01', y: 42, text: 'April low' }],
  });
}

function applied(project: StudioProject, calls: OperationCall[], context: ToolContext) {
  let current = project;
  for (const call of calls) {
    const result = applyOperation(current, call, {
      now: () => context.now(),
      newId: () => context.newId(),
      geography: context.boundaries.lookup,
    });
    if (!result.ok) throw new Error(result.message);
    current = result.project;
  }
  return current;
}

test.each(['modern', 'legacy'] as const)(
  '%s lists the social calls with their schemas under the social area',
  async (era) => {
    const { client } = await mcpClient({ era });
    try {
      const result = await client.callTool({
        name: 'list_operations',
        arguments: { area: 'social' },
      });
      expect(clean(result)).toEqual(
        textResult(
          JSON.stringify(
            (['social.setNoteOffset', 'social.setLegendPosition', 'social.reset'] as const).map(
              (name) => ({
                name,
                description: TOOL_SPECS[name]?.description,
                inputSchema: TOOL_SPECS[name]?.input,
              }),
            ),
          ),
        ),
      );
    } finally {
      await client.close();
    }
  },
);

test.each(['modern', 'legacy'] as const)(
  '%s saves size-specific choices without touching the shared chart',
  async (era) => {
    const { client, context, store } = await mcpClient({ era });
    try {
      const project = withLead();
      await saveChart(context, id, project, { expectedRevision: null });
      const expected = applied(project, [moveLead, legendBottom], context);

      const result = await client.callTool({
        name: 'change_chart',
        arguments: { id, revision: 1, operations: [moveLead, legendBottom], image: false },
      });

      expect(clean(result)).toEqual(
        await writeResult(context, {
          id,
          revision: 2,
          labels: ['Move note on Instagram portrait', 'Move legend on LinkedIn landscape'],
          project: expected,
        }),
      );
      const saved = parseProject((await store.get(id))?.body ?? '');
      expect(saved).toEqual(expected);
      expect(saved.spec).toEqual(project.spec);
      expect(saved.socialLayouts).toEqual([
        { target: portrait, noteOffsets: [{ annotationId: 'lead', dx: 8, dy: -16 }] },
        { target: linkedin, legendPosition: 'bottom' },
      ]);
    } finally {
      await client.close();
    }
  },
);

test('read_chart lists the adjusted sizes, and nothing for a chart with none', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const plain = withLead();
    const adjusted = applied(plain, [moveLead], context);
    await saveChart(context, 'plain', plain, { expectedRevision: null });
    await saveChart(context, id, adjusted, { expectedRevision: null });
    const read = async (chart: string) =>
      textOf(await client.callTool({ name: 'read_chart', arguments: { id: chart } }));

    const summary = await read(id);
    expect(summary).toContain(
      'Use social.setNoteOffset, social.setLegendPosition or social.reset for a specific target.',
    );
    expect(summary).not.toContain('In Visualize, choose Social');
    expect(summary).toContain(
      `${SOCIAL_CONTEXT_HEADING}\n${JSON.stringify(socialContext(adjusted))}`,
    );
    expect(socialContext(adjusted)).toEqual({
      sizes: [{ target: portrait, noteOffsets: [{ annotationId: 'lead', dx: 8, dy: -16 }] }],
    });
    expect(await read('plain')).not.toContain(SOCIAL_CONTEXT_HEADING);
  } finally {
    await client.close();
  }
});

test.each([
  [
    'a built-in size with altered pixels',
    { ...moveLead, input: { ...leadOffset, target: { ...portrait, height: 1351 } } },
  ],
  ['a note the chart lacks', { ...moveLead, input: { ...leadOffset, annotationId: 'gone' } }],
  [
    'a reset of a size with no choices',
    { name: 'social.reset', input: { targetId: portrait.id, field: 'all' } },
  ],
] as const)('refuses %s and saves nothing', async (_name, call) => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    const project = withLead();
    await saveChart(context, id, project, { expectedRevision: null });
    const before = await store.get(id);
    const refusal = applyOperation(project, call, {
      now: () => context.now(),
      newId: () => context.newId(),
      geography: context.boundaries.lookup,
    });
    if (refusal.ok) throw new Error(`Expected ${call.name} to be refused`);

    const result = await client.callTool({
      name: 'change_chart',
      arguments: { id, revision: 1, operations: [legendBottom, call], image: false },
    });

    expect(clean(result)).toEqual(
      clean(operationFailure(refusal, context.logger, { index: 1, name: call.name })),
    );
    expect(await store.get(id)).toEqual(before);
  } finally {
    await client.close();
  }
});

test('a destructive change names the exact size resets and saves nothing', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    const project = applied(withLead(), [moveLead], context);
    await saveChart(context, id, project, { expectedRevision: null });
    const before = await store.get(id);
    const result = await client.callTool({
      name: 'change_chart',
      arguments: {
        id,
        revision: 1,
        operations: [{ name: 'annotation.remove', input: { ref: 'annotation:lead' } }],
        image: false,
      },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(
      JSON.stringify([
        {
          name: 'social.reset',
          input: { targetId: portrait.id, field: 'note', annotationId: 'lead' },
        },
      ]),
    );
    expect(await store.get(id)).toEqual(before);
  } finally {
    await client.close();
  }
});

test('a stale revision refuses a size-specific change without writing', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, id, withLead(), { expectedRevision: null });
    await saveChart(context, id, withLead(), { expectedRevision: 1 });
    const before = await store.get(id);
    const result = await client.callTool({
      name: 'change_chart',
      arguments: { id, revision: 1, operations: [moveLead] },
    });
    expect(clean(result)).toEqual({
      ...textResult(
        'This chart is at revision 2, not 1. Read it again with read_chart before changing it.',
      ),
      isError: true,
    });
    expect(await store.get(id)).toEqual(before);
  } finally {
    await client.close();
  }
});

test('a duplicate keeps the source sizes, and resetting the copy leaves the source adjusted', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern', newId: () => 'copy' });
  try {
    const adjusted = applied(withLead(), [moveLead, legendBottom], context);
    await saveChart(context, id, adjusted, { expectedRevision: null });

    const reset = { name: 'social.reset', input: { targetId: portrait.id, field: 'all' } };
    const result = await client.callTool({
      name: 'duplicate_chart',
      arguments: { id, revision: 1, operations: [reset], image: false },
    });

    expect(result.isError).toBeUndefined();
    expect(parseProject((await store.get('copy'))?.body ?? '').socialLayouts).toEqual([
      { target: linkedin, legendPosition: 'bottom' },
    ]);
    expect(parseProject((await store.get(id))?.body ?? '')).toEqual(adjusted);
  } finally {
    await client.close();
  }
});

test.each(['modern', 'legacy'] as const)(
  '%s refuses a social size picture instead of drawing the shared chart',
  async (era) => {
    const { client, context, store, records } = await mcpClient({ era, render });
    try {
      await saveChart(context, id, applied(withLead(), [moveLead], context), {
        expectedRevision: null,
      });
      const before = await store.get(id);

      const result = await client.callTool({
        name: 'render_chart',
        arguments: { id, socialSize: portrait.id },
      });

      expect(clean(result)).toEqual({ ...textResult(SOCIAL_PICTURE_UNSUPPORTED), isError: true });
      expect(await store.get(id)).toEqual(before);
      expect(JSON.stringify(records)).not.toContain(portrait.id);
    } finally {
      await client.close();
    }
  },
);

test('an ordinary picture of an adjusted chart is the shared chart', async () => {
  const { client, context } = await mcpClient({ era: 'modern', render });
  try {
    const plain = withLead();
    await saveChart(context, 'plain', plain, { expectedRevision: null });
    await saveChart(context, id, applied(plain, [moveLead, legendBottom], context), {
      expectedRevision: null,
    });
    const svg = async (chart: string) =>
      clean(
        await client.callTool({
          name: 'render_chart',
          arguments: { id: chart, format: 'svg', size: 'social' },
        }),
      );

    expect(await svg(id)).toEqual(await svg('plain'));
  } finally {
    await client.close();
  }
});
