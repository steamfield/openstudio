/** Project changes are independent of authoring chart content. */
import { expect, test } from 'bun:test';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { mcpClient } from '../helpers/mcp-client';

test.each(['modern', 'legacy'] as const)(
  '%s files an existing chart with MCP without editing it',
  async (era) => {
    const { client, store } = await mcpClient({ era });
    try {
      const meta = await store.put(chartFixture());
      const before = await store.get(meta.id);
      if (!before) throw new Error('Expected a saved chart.');
      await client.callTool({
        name: 'create_project',
        arguments: { name: 'Transit', note: 'Runs Sunday' },
      });
      const [p] = await store.projects.list();
      expect(await store.projects.list()).toEqual([
        {
          id: p?.id,
          createdAt: p?.createdAt,
          name: 'Transit',
          note: 'Runs Sunday',
          visibility: 'workspace',
          archived: false,
        },
      ]);
      await client.callTool({
        name: 'move_charts',
        arguments: { ids: [meta.id], projectId: p.id },
      });
      expect(await store.get(meta.id)).toEqual({ ...before, meta: { ...meta, projectId: p.id } });
    } finally {
      await client.close();
    }
  },
);
