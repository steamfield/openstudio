import { afterAll, expect, test } from 'bun:test';
import type { CallToolResult } from '@modelcontextprotocol/server';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { choroplethProject } from '@openstudio/core/test/fixtures/map-geographies';
import { saveChart } from '../../src/mcp/chart-target';
import { mcpClient } from '../helpers/mcp-client';
import { expectedPNG, pngDimensions, render } from './render.test-support';

const fixture = await mcpClient({ era: 'modern', render });
afterAll(() => fixture.client.close());

function expectDimensions(content: CallToolResult['content'], width: number, height: number) {
  expect(
    content.map((block) =>
      block.type === 'image' ? { type: block.type, mimeType: block.mimeType } : block,
    ),
  ).toEqual([{ type: 'image', mimeType: 'image/png' }]);
  const picture = content[0];
  if (picture.type !== 'image') throw new Error('Expected a PNG picture');
  const scale = Math.min(2, 1568 / Math.max(width, height));
  expect(pngDimensions(picture)).toEqual({
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  });
}

for (const [kind, original, phoneHeight] of [
  ['chart', newProject({ ...revenueSpec, chromeLayout: 'subtract' }), 532.25],
  ['map', choroplethProject(), 500],
] as const) {
  for (const [name, size, width, height] of [
    ['default', undefined, 768, 600],
    ['Phone', 'phone', 320, 600],
    ['Social', 'social', 1200, 630],
  ] as const) {
    test(`MCP sets a saved ${kind} height and draws ${name} at ${width} by ${height}`, async () => {
      const id = `saved-${kind}-${size ?? 'default'}`;
      const base = { ...original.spec, chromeLayout: 'subtract' as const };
      await saveChart(fixture.context, id, { ...original, spec: base }, { expectedRevision: null });
      const changed = await fixture.client.callTool({
        name: 'change_chart',
        arguments: {
          id,
          operations: [{ name: 'layout.setHeight', input: { height: 600 } }],
          ...(size ? { image: false } : {}),
        },
      });
      expect(changed.isError).toBeUndefined();
      if (size === undefined) {
        const picture = changed.content.at(-1);
        if (!picture) throw new Error('The write picture is missing');
        expectDimensions([picture], 768, 600);
      }
      const result = await fixture.client.callTool({
        name: 'render_chart',
        arguments: { id, ...(size ? { size } : {}) },
      });
      expect(result.isError).toBeUndefined();
      expectDimensions(result.content, width, height);
    });
  }

  for (const [name, size, width, height] of [
    ['default', undefined, 768, kind === 'map' ? 500 : 480],
    ['Phone', 'phone', 320, phoneHeight],
  ] as const) {
    test(`MCP Auto ${kind} draws the full ${name} SVG and PNG at ${width} by ${height}`, async () => {
      const id = `auto-${kind}-${size ?? 'default'}`;
      await saveChart(fixture.context, id, original, { expectedRevision: null });
      const project = await fixture.context.boundaries.attachedCopy(original);
      const { image, svg } = await expectedPNG(project, { width, height }, { preset: size });
      const draw = (format: 'svg' | 'png') =>
        fixture.client.callTool({
          name: 'render_chart',
          arguments: { id, format, ...(size ? { size } : {}) },
        });
      const vector = await draw('svg');
      expect({ content: vector.content, isError: vector.isError }).toEqual({
        content: [{ type: 'text', text: svg }],
        isError: undefined,
      });
      const raster = await draw('png');
      expectDimensions(raster.content, width, height);
      expect({ content: raster.content, isError: raster.isError }).toEqual({
        content: [image],
        isError: undefined,
      });
    });
  }
}
