/**
 * The map reader settings through MCP: `list_operations` offers `map.setTooltip` and
 * `map.setKeys` with their schemas, and `change_chart` applies them to a stored symbol map with
 * their undo labels, or refuses with core's sentence and saves nothing. Runs through the
 * in-process SDK client over the real memory store and the real US states set.
 */
import { expect, test } from 'bun:test';
import { TOOL_SPECS } from '@openstudio/core/assistant/tool-specs/index';
import { loadGeography } from '@openstudio/geography/load';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { mcpClient } from '../helpers/mcp-client';

const SYMBOLS_CSV = 'City,Lat,Lon,Visits\nAustin,30.27,-97.74,5\nBoston,42.36,-71.06,9';

function textOf(result: { content: unknown }): string {
  const blocks = result.content as { type: string; text?: string }[];
  return blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n');
}

/** A client over a memory store holding the symbol map of the two cities as `chart-1`. */
async function symbolMapClient() {
  const store = createMemoryStore();
  let next = 0;
  const { client } = await mcpClient({
    era: 'modern',
    store,
    newId: () => `chart-${++next}`,
    loadGeography,
  });
  await client.callTool({
    name: 'create_chart',
    arguments: { csv: SYMBOLS_CSV, type: 'symbolMap', geography: 'us-states', image: false },
  });
  const stored = async () => {
    const record = await store.get('chart-1');
    if (!record) throw new Error('chart-1 is missing.');
    return JSON.parse(record.body);
  };
  return { client, stored };
}

test('list_operations offers the map tooltip and keys with their descriptions and schemas', async () => {
  const { client } = await symbolMapClient();
  try {
    const listed = JSON.parse(
      textOf(await client.callTool({ name: 'list_operations', arguments: { area: 'map' } })),
    ) as { name: string; description?: string; inputSchema: unknown }[];
    const readers = listed.filter(({ name }) => ['map.setTooltip', 'map.setKeys'].includes(name));
    expect(readers).toEqual(
      (['map.setTooltip', 'map.setKeys'] as const).map((name) => ({
        name,
        description: TOOL_SPECS[name]?.description,
        inputSchema: TOOL_SPECS[name]?.input,
      })),
    );
  } finally {
    await client.close();
  }
});

test('change_chart sets a symbol map’s tooltip and hides its size key with their labels', async () => {
  const { client, stored } = await symbolMapClient();
  try {
    const changed = await client.callTool({
      name: 'change_chart',
      arguments: {
        id: 'chart-1',
        operations: [
          { name: 'map.setTooltip', input: { fields: ['City', 'Visits'] } },
          { name: 'map.setKeys', input: { size: false } },
        ],
        image: false,
      },
    });
    expect(changed.isError).toBeUndefined();
    expect(textOf(changed).split('\n\n').slice(0, 2)).toEqual([
      'Show City and Visits in map tooltips',
      'Hide the size key',
    ]);
    const { spec } = await stored();
    expect(spec.points.tooltip).toEqual([
      { field: 'City', type: 'nominal' },
      { field: 'Visits', type: 'quantitative' },
    ]);
    expect(spec.legend).toEqual({ show: false });
  } finally {
    await client.close();
  }
});

test('change_chart refuses a tooltip on Region id with core’s sentence and saves nothing', async () => {
  const { client, stored } = await symbolMapClient();
  try {
    const before = await stored();
    const refused = await client.callTool({
      name: 'change_chart',
      arguments: {
        id: 'chart-1',
        operations: [{ name: 'map.setTooltip', input: { fields: ['Region id'] } }],
      },
    });
    expect({ isError: refused.isError, text: textOf(refused) }).toEqual({
      isError: true,
      text: 'Call 1 (map.setTooltip): Region id is written by the match and cannot show in a tooltip. Choose another column.',
    });
    expect(await stored()).toEqual(before);
  } finally {
    await client.close();
  }
});
