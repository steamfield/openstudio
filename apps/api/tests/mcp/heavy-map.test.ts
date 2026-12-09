/**
 * A map too heavy to draw with every write: drawing is synchronous on the server, so a write
 * leaves the picture of a map past 4,000 shapes or 4 MB of boundaries out and says why, and
 * `render_chart` refuses a map past what an upload accepts (10,000 shapes or 10 MB). Below the
 * limits both draw as before. Through the in-process SDK client, over the real renderer.
 */
import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import type { CallToolResult } from '@modelcontextprotocol/server';
import type { StaticFont } from '@opendata-ai/openchart-vanilla/static-png';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { StudioProject } from '@openstudio/core/project';
import { FONT_FILES } from '@openstudio/fonts';
import { loadGeography } from '@openstudio/geography/load';
import { wardGrid, wardGridOfSize } from '@openstudio/geography/test/generated-uploads';
import { uploadedChoropleth } from '@openstudio/geography/test/uploaded-project';
import { saveChart } from '../../src/mcp/chart-target';
import { createRenderDeps } from '../../src/mcp/render';
import { mcpClient } from '../helpers/mcp-client';

const fonts: StaticFont[] = await Promise.all(
  FONT_FILES.map(async (face) => ({
    ...face,
    data: await readFile(new URL(import.meta.resolve(`@openstudio/fonts/files/${face.file}`))),
  })),
);
const render = createRenderDeps(fonts);

/** A 20-row ward choropleth on an uploaded file whose text is `text`. */
function wardMap(text: string): StudioProject {
  const rows = Array.from({ length: 20 }, (_, index) => ({
    Ward: `Ward ${index + 1}`,
    Rate: index,
  }));
  return uploadedChoropleth('wards', { features: JSON.parse(text), idField: 'name' }, rows);
}

/** A client over a store holding `project` as chart-1. */
async function clientWith(project: StudioProject) {
  const fixture = await mcpClient({ era: 'modern', render, loadGeography });
  await saveChart(fixture.context, 'chart-1', project, { expectedRevision: null });
  return fixture.client;
}

/** The kinds of a result's content blocks, and its last text block. */
function shape(result: unknown) {
  const { content, isError } = result as CallToolResult;
  const texts = content.flatMap((block) => (block.type === 'text' ? [block.text] : []));
  return {
    isError,
    kinds: content.map(({ type }) => type),
    last: texts.at(-1)?.split('\n\n').at(-1),
  };
}

const rename = {
  name: 'change_chart',
  arguments: {
    id: 'chart-1',
    operations: [{ name: 'document.rename', input: { title: 'Wards' } }],
  },
};

test('a write leaves out the picture of a map past 4,000 shapes and says to call render_chart, which draws it', async () => {
  const client = await clientWith(wardMap(wardGrid({ shapes: 4_500 })));

  const written = shape(await client.callTool(rename));
  expect(written.kinds).toEqual(['text']);
  expect(written.last).toMatch(
    /^The picture was left out: this map draws 4,500 shapes from [\d.]+ MB of boundaries, more than a write draws \(4,000 shapes or 4 MB\)\. Call render_chart to draw it\.$/,
  );

  const drawn = shape(
    await client.callTool({ name: 'render_chart', arguments: { id: 'chart-1' } }),
  );
  expect(drawn).toEqual({ isError: undefined, kinds: ['image'], last: undefined });
});

test('a write leaves out the picture of a map with few shapes but more than 4 MB of boundaries', async () => {
  const client = await clientWith(wardMap(wardGridOfSize(4_500_000, 1_000)));

  const written = shape(await client.callTool(rename));
  expect(written.kinds).toEqual(['text']);
  expect(written.last).toMatch(
    /^The picture was left out: this map draws 1,000 shapes from 4\.\d MB of boundaries, more than a write draws \(4,000 shapes or 4 MB\)\. Call render_chart to draw it\.$/,
  );
});

test('a write still draws a map under the limits, US counties included', async () => {
  const wards = await clientWith(wardMap(wardGrid({ shapes: 3_000 })));
  expect(shape(await wards.callTool(rename)).kinds).toEqual(['text', 'image']);

  const counties = await loadGeography('us-counties');
  const chosen = applyOperation(
    newChartFromText('County,State,Rate\nCook County,IL,2\nKing County,WA,3'),
    { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-counties' } },
    { now: () => 100, newId: () => 'x', geography: () => counties },
  );
  if (!chosen.ok) throw new Error(chosen.message);
  const county = await clientWith(chosen.project);
  expect(shape(await county.callTool(rename)).kinds).toEqual(['text', 'image']);
});

test('render_chart refuses a map past 10,000 shapes, with the sentence that says why', async () => {
  const client = await clientWith(wardMap(wardGrid({ shapes: 10_001 })));

  const refused = (await client.callTool({
    name: 'render_chart',
    arguments: { id: 'chart-1' },
  })) as CallToolResult;
  expect(refused.isError).toBe(true);
  expect(refused.content).toHaveLength(1);
  expect(refused.content[0]).toEqual({
    type: 'text',
    text: expect.stringMatching(
      /^This map draws 10,001 shapes from [\d.]+ MB of boundaries, more than the server draws \(10,000 shapes or 10 MB\)\. Export its image from the editor instead\.$/,
    ),
  });
});
