import { expect, spyOn, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseProject } from '@openstudio/core/project';
import type { ChartEvent } from '@openstudio/library/events';
import { createFileStore } from '../../src/file-store/file-store';
import { mcpClient } from '../helpers/mcp-client';

test('create and change produce the same project in a folder and memory, with one event per write', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-mcp-tools-'));
  const store = await createFileStore(folder, { now: () => 100 });
  const events: ChartEvent[] = [];
  store.subscribe((event) => events.push(event));
  const file = await mcpClient({ era: 'modern', store });
  const memory = await mcpClient({ era: 'modern' });
  let nextRow = 0;
  const random = spyOn(crypto, 'randomUUID').mockImplementation(
    () => `00000000-0000-4000-8000-${String(++nextRow).padStart(12, '0')}`,
  );
  try {
    for (const client of [file.client, memory.client]) {
      nextRow = 0;
      const created = await client.callTool({
        name: 'create_chart',
        arguments: { csv: 'year,value\n2022,10\n2023,20', image: false },
      });
      expect(created.isError).not.toBe(true);
      const changed = await client.callTool({
        name: 'change_chart',
        arguments: {
          id: 'chart-1',
          operations: [{ name: 'document.rename', input: { title: 'Edited' } }],
          image: false,
        },
      });
      expect(changed.isError).not.toBe(true);
    }
    const body = await readFile(join(folder, 'charts', 'chart-1.studio.json'), 'utf8');
    expect(body.trimEnd()).toBe(JSON.stringify(JSON.parse(body), null, 2));
    const saved = await memory.store.get('chart-1');
    if (!saved) throw new Error('Missing memory chart');
    expect(parseProject(body)).toEqual(parseProject(saved.body));
    expect(events).toEqual([
      { id: 'chart-1', revision: 1 },
      {
        id: 'chart-1',
        revision: 2,
        change: {
          by: 'test',
          changes: [
            { operation: 'document.rename', label: 'Rename to “Edited”', ref: 'chrome:title' },
          ],
        },
      },
    ]);
  } finally {
    random.mockRestore();
    await file.client.close();
    await memory.client.close();
    await store.close();
    await rm(folder, { recursive: true, force: true });
  }
});
