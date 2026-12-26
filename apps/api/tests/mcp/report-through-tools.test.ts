import { expect, test } from 'bun:test';
import { newProject } from '@openstudio/core/project';
import { formatReport } from '@openstudio/core/render-report/format';
import { renderReport } from '@openstudio/core/render-report/report';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { saveChart } from '../../src/mcp/chart-target';
import { mcpClient } from '../helpers/mcp-client';

test('check_chart reports an annotation outside the scale at both sizes', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const project = newProject({
      ...structuredClone(revenueSpec),
      annotations: [{ id: 'outside', type: 'text', x: 'not-a-date', y: 200, text: 'Outside' }],
    });
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const report = formatReport(renderReport(project, reportSizes(project)));
    expect(report).toContain('Position is not on the chart axes.');
    const result = await client.callTool({ name: 'check_chart', arguments: { id: 'chart-1' } });
    expect(result.isError).not.toBe(true);
    expect(result.content).toEqual([
      { type: 'text', text: `Chart: chart-1\n\nRevision: 1\n\n${report}` },
    ]);
  } finally {
    await client.close();
  }
});

test('a write includes the complete report of the saved revenue chart', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'chart-1', newProject(structuredClone(revenueSpec)), {
      expectedRevision: null,
    });
    const result = await client.callTool({
      name: 'change_chart',
      arguments: {
        id: 'chart-1',
        operations: [{ name: 'document.rename', input: { title: 'Revised revenue' } }],
        image: false,
      },
    });
    expect(result.isError).not.toBe(true);
    const saved = await store.get('chart-1');
    if (!saved) throw new Error('Missing saved chart');
    const { parseProject } = await import('@openstudio/core/project');
    const project = parseProject(saved.body);
    const report = formatReport(renderReport(project, reportSizes(project)));
    expect(result.content).toEqual([
      {
        type: 'text',
        text: `Rename to “Revised revenue”\n\nChart: chart-1\n\nRevision: 2\n\nEditor: http://127.0.0.1/#/chart/chart-1\n\nFile: /tmp/example/charts/chart-1.studio.json\n\n${report}`,
      },
    ]);
  } finally {
    await client.close();
  }
});

test.each(['table', 'map'] as const)('check_chart returns the complete %s report', async (kind) => {
  const { referencePatterns } = await import('@openstudio/core/samples/patterns');
  const pattern = referencePatterns.find((item) => item.id === kind);
  if (!pattern) throw new Error(`Missing ${kind} fixture`);
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const spec = structuredClone(pattern.spec);
    if (kind === 'map') {
      if (!('type' in spec) || spec.type !== 'map') throw new Error('Expected map spec');
      spec.data = [{ id: 'not-country', gdp: 5 }];
    }
    const project = newProject(spec);
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const report = formatReport(renderReport(project, reportSizes(project)));
    if (kind === 'map')
      expect(report).toContain('Map warning: 1 data row(s) matched no geo feature.');
    if (kind === 'table') expect(report).toContain('Table: 10 of 20 rows;');
    const result = await client.callTool({ name: 'check_chart', arguments: { id: 'chart-1' } });
    expect(result.isError).not.toBe(true);
    expect(result.content).toEqual([
      { type: 'text', text: `Chart: chart-1\n\nRevision: 1\n\n${report}` },
    ]);
  } finally {
    await client.close();
  }
});

test('a chart that cannot compile is still saved and returns its failure report', async () => {
  const { referencePatterns } = await import('@openstudio/core/samples/patterns');
  const { applyOperation } = await import('@openstudio/core/operations/apply');
  const { parseProject } = await import('@openstudio/core/project');
  const { writeResult } = await import('../../src/mcp/results');
  const pattern = referencePatterns.find((item) => item.id === 'map');
  if (!pattern || !('type' in pattern.spec) || pattern.spec.type !== 'map')
    throw new Error('Missing map');
  const spec = structuredClone(pattern.spec);
  spec.geo.features = {
    type: 'Topology',
    objects: {
      countries: {
        type: 'GeometryCollection',
        geometries: [{ type: 'Polygon', id: 'A', arcs: [[0]] }],
      },
    },
    arcs: [
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [0, 0],
      ],
    ],
  };
  spec.geo.objectKey = 'missing';
  const project = newProject(spec);
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const report = formatReport(renderReport(project, reportSizes(project)));
    expect(report).toContain('Could not draw this map:');
    const check = await client.callTool({ name: 'check_chart', arguments: { id: 'chart-1' } });
    expect(check.isError).not.toBe(true);
    expect(check.content).toEqual([
      { type: 'text', text: `Chart: chart-1\n\nRevision: 1\n\n${report}` },
    ]);
    const operation = applyOperation(
      project,
      { name: 'document.rename', input: { title: 'Still saved' } },
      context,
    );
    if (!operation.ok) throw new Error(operation.message);
    const result = await client.callTool({
      name: 'change_chart',
      arguments: {
        id: 'chart-1',
        operations: [{ name: 'document.rename', input: { title: 'Still saved' } }],
        image: false,
      },
    });
    expect(result.content).toEqual(
      (
        await writeResult(context, {
          id: 'chart-1',
          revision: 2,
          labels: [operation.label],
          project: operation.project,
        })
      ).content,
    );
    expect(result.isError).not.toBe(true);
    const saved = await store.get('chart-1');
    if (!saved) throw new Error('Missing chart');
    expect(saved.meta.revision).toBe(2);
    expect(parseProject(saved.body)).toEqual(operation.project);
  } finally {
    await client.close();
  }
});
