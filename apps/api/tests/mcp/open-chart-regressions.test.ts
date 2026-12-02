import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fixture } from '@openstudio/core/test/assistant-fixtures';
import { createFileStore } from '../../src/file-store/file-store';
import { saveChart } from '../../src/mcp/chart-target';
import { mcpClient } from '../helpers/mcp-client';

test('a batch emits every change label and formatted target in operation order', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-agent-batch-'));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const store = await createFileStore(folder, { now: () => 100 });
  onTestFinished(() => store.close());
  const { client, context } = await mcpClient({ era: 'modern', store });
  onTestFinished(() => client.close());
  await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
  const events: unknown[] = [];
  onTestFinished(store.subscribe((event) => events.push(event)));
  const result = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [
        { name: 'document.rename', input: { title: 'Edited' } },
        { name: 'axis.setTitle', input: { axis: 'y', title: 'Amount' } },
      ],
      image: false,
    },
  });
  expect(result.isError).not.toBe(true);
  expect(events).toEqual([
    {
      id: 'chart-1',
      revision: 2,
      change: {
        by: 'test',
        changes: [
          { operation: 'document.rename', label: 'Rename to “Edited”', ref: 'chrome:title' },
          {
            operation: 'axis.setTitle',
            label: 'Set the vertical axis title to “Amount”',
            ref: 'axis:y',
          },
        ],
      },
    },
  ]);
});
