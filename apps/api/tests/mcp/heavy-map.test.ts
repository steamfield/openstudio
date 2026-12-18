/**
 * A map too heavy to draw with every write: drawing is synchronous on the server, so a write
 * leaves the picture of a map past 4,000 shapes or 4 MB of boundaries out and says why, and
 * `render_chart` refuses a map past what an upload accepts (10,000 shapes or 10 MB). Below the
 * limits both draw as before. Through the in-process SDK client, over the real renderer, apart
 * from the check that US counties stays under the limit.
 */
import { expect, test } from 'bun:test';
import type { CallToolResult } from '@modelcontextprotocol/server';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { StudioProject } from '@openstudio/core/project';
import { loadGeography } from '@openstudio/geography/load';
import { wardGrid, wardGridOfSize } from '@openstudio/geography/test/generated-uploads';
import { uploadedChoropleth } from '@openstudio/geography/test/uploaded-project';
import { saveChart } from '../../src/mcp/chart-target';
import { mapWeight, pictureLeftOut, WRITE_PICTURE_LIMIT } from '../../src/mcp/map-weight';
import { mcpClient } from '../helpers/mcp-client';
import { textOf } from '../helpers/mcp-results';
import { render } from './render.test-support';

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

  const result = await client.callTool(rename);
  const written = shape(result);
  expect(
    textOf(result)
      .split('\n')
      .filter((line) => line.includes('Image not checked.')),
  ).toEqual([
    'chart (768 x 480 px check viewport). Image not checked. Use render_chart for a map this large.',
    'phone (320 x 400 px check viewport). Image not checked. Use render_chart for a map this large.',
  ]);
  expect(written.kinds).toEqual(['text']);
  expect(written.last).toMatch(
    /^The picture was left out: this map draws 4,500 shapes from [\d.]+ MB of boundaries, more than a write draws \(4,000 shapes or 4 MB\)\. Call render_chart to draw it\.$/,
  );

  const drawn = shape(
    await client.callTool({ name: 'render_chart', arguments: { id: 'chart-1' } }),
  );
  expect(drawn).toEqual({ isError: undefined, kinds: ['image'], last: undefined });
});

test('a map with few shapes but more than 4 MB of boundaries has its write picture left out', () => {
  // Reporting on 4.5 MB of boundaries takes seconds on a loaded host, so the rule a write applies
  // is checked directly; the write's own use of it is the 4,500-shape case above.
  const project = wardMap(wardGridOfSize(4_500_000, 1_000));
  expect(pictureLeftOut(project)).toMatch(
    /^The picture was left out: this map draws 1,000 shapes from 4\.\d MB of boundaries, more than a write draws \(4,000 shapes or 4 MB\)\. Call render_chart to draw it\.$/,
  );
  expect(pictureLeftOut(wardMap(wardGridOfSize(3_900_000, 1_000)))).toBeUndefined();
});

test('a write still draws a map under the limits', async () => {
  const wards = await clientWith(wardMap(wardGrid({ shapes: 3_000 })));
  expect(shape(await wards.callTool(rename)).kinds).toEqual(['text', 'image']);
});

test('the largest bundled set, US counties, stays under the write picture limit', async () => {
  const counties = await loadGeography('us-counties');
  const chosen = applyOperation(
    newChartFromText('County,State,Rate\nCook County,IL,2\nKing County,WA,3'),
    { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-counties' } },
    { now: () => 100, newId: () => 'x', geography: () => counties },
  );
  if (!chosen.ok) throw new Error(chosen.message);
  // Drawing 3,231 counties takes seconds on a loaded host, so the limit is checked, not drawn.
  const weight = mapWeight(chosen.project);
  expect(weight?.shapes).toBe(3_231);
  expect(weight?.bytes).toBeLessThan(WRITE_PICTURE_LIMIT.bytes);
  expect(pictureLeftOut(chosen.project)).toBeUndefined();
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

test('check_chart labels both viewports when a map exceeds the rendering limit', async () => {
  const client = await clientWith(wardMap(wardGrid({ shapes: 10_001 })));
  try {
    const checked = await client.callTool({ name: 'check_chart', arguments: { id: 'chart-1' } });
    expect(textOf(checked).split('\n\n').slice(3, 5)).toEqual(
      ['chart (768 x 480 px check viewport)', 'phone (320 x 400 px check viewport)'].map(
        (size) =>
          `${size}. Image unavailable. This map draws 10,001 shapes from 2.1 MB of boundaries, more than the server draws (10,000 shapes or 10 MB). Export its image from the editor instead.
title: "Rate by ward"; 1 line
Legend: "Rate", "5", "10", "15", "No data"
Map: 10001 regions`,
      ),
    );
  } finally {
    await client.close();
  }
});
