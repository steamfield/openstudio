/** Covers annotation.add drafts through check_chart previews and change_chart writes. */
import { expect, test } from 'bun:test';
import { applyOperations } from '@openstudio/core/operations/apply';
import { parseProject, type StudioProject, updateSpec } from '@openstudio/core/project';
import { chartOf } from '@openstudio/core/spec-kind';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { saveChart } from '../../src/mcp/chart-target';
import { measuredReport } from '../../src/mcp/render';
import { reportParts, textResult, writeResult } from '../../src/mcp/results';
import { mcpClient } from '../helpers/mcp-client';
import { clean } from './change-tools.test-support';

const id = 'branches';
const lead = {
  name: 'annotation.add',
  input: { draft: { kind: 'text', x: '8700', y: 'Central', text: '2,000 ahead of Valley' } },
};

/** A clean Bar of branch visits with Lake first and Central leading Valley by 2,000. */
function branchBar(): StudioProject {
  const table = pastedProject(
    dataTable([
      { Branch: 'Lake', Visits: 3200 },
      { Branch: 'Central', Visits: 8700 },
      { Branch: 'Hill', Visits: 4200 },
      { Branch: 'Valley', Visits: 6700 },
      { Branch: 'West', Visits: 3500 },
    ]),
  );
  const result = applyOperations(table, [{ name: 'chartType.choose', input: { type: 'bar' } }], {
    now: () => 0,
    newId: () => 'unused',
  });
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

/** The bar with the note an agent's axis-free text draft adds, written out by hand. */
function withLead(project: StudioProject): StudioProject {
  const chart = chartOf(project.spec);
  if (!chart) throw new Error('Expected a bar chart');
  return updateSpec(project, {
    ...chart,
    annotations: [
      { id: 'lead', type: 'text', x: 8700, y: 'Central', text: '2,000 ahead of Valley' },
    ],
  });
}

test.each([
  'modern',
  'legacy',
] as const)('%s previews an axis-free text note without saving, then saves it', async (era) => {
  const { client, context, store } = await mcpClient({ era, newId: () => 'lead' });
  try {
    const project = branchBar();
    await saveChart(context, id, project, { expectedRevision: null });
    const before = await store.get(id);
    const expected = withLead(project);
    const call = async (name: string, args: Record<string, unknown>) =>
      clean(await client.callTool({ name, arguments: args }));

    expect(await call('check_chart', { id, revision: 1, operations: [lead] })).toEqual(
      textResult(
        'Preview only. No changes saved.',
        `Chart: ${id}`,
        'Base revision: 1',
        ...reportParts(expected, measuredReport(expected, context.render)),
      ),
    );
    expect(await store.get(id)).toEqual(before);

    expect(
      await call('change_chart', { id, revision: 1, operations: [lead], image: false }),
    ).toEqual(
      await writeResult(context, {
        id,
        revision: 2,
        labels: ['Add the note “2,000 ahead of Valley”'],
        project: expected,
      }),
    );
    const saved = await store.get(id);
    expect(saved?.meta.revision).toBe(2);
    expect(parseProject(saved?.body ?? '')).toEqual(expected);
  } finally {
    await client.close();
  }
});

test('a text note missing its point refuses the whole batch and saves nothing', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern', newId: () => 'lead' });
  try {
    await saveChart(context, id, branchBar(), { expectedRevision: null });
    const before = await store.get(id);
    const missingPoint = {
      name: 'annotation.add',
      input: { draft: { kind: 'text', x: '6700', text: 'Valley trails' } },
    };
    expect(
      clean(
        await client.callTool({
          name: 'change_chart',
          arguments: { id, revision: 1, operations: [lead, missingPoint] },
        }),
      ),
    ).toEqual({
      ...textResult('Call 2 (annotation.add): “draft.y” must be text.'),
      isError: true,
    });
    expect(await store.get(id)).toEqual(before);
  } finally {
    await client.close();
  }
});
